"""Find the orbits that fit a handful of observations of a new asteroid, and see where they hit the Earth.

python short_arc.py "2024 BX1" --first 3          observations from the Minor Planet Center
python short_arc.py "2024 BX1" --first 30
python short_arc.py C4755C1                       an object on the NEO Confirmation Page

Meant for short arcs: a few observations, up to about five hours.
Method: systematic ranging (Chesley 2005; Farnocchia, Chesley and Micheli 2015).
Year in the Sky, MIT licence
"""
import argparse
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from collections import Counter
from functools import lru_cache
from pathlib import Path

import numpy as np
import spiceypy as sp

HERE = Path(__file__).parent
KERNELS = HERE / "kernels"
if not KERNELS.exists():                                                 # shared with the other programs
    KERNELS = HERE.parent / "spice-ephemeris" / "kernels"
KERNEL_FILES = ["naif0012.tls", "pck00011.tpc", "de442s.bsp",
                "earth_1962_260806_2126_combined.bpc", "earth_latest_high_prec.bpc"]

GM_SUN, GM_EARTH, GM_MOON = 1.32712440018e11, 398600.4418, 4902.8001     # km^3/s^2
EARTH_A, EARTH_F, J2 = 6378.137, 1 / 298.257223563, 1.08262668e-3
LIGHT = 299792.458                                                       # km/s
ENTRY_HEIGHT = 100.0                                                     # km, where we say the atmosphere begins
SIGMA = {"703": 0.8, "G96": 0.5}         # typical errors in arcseconds (Veres and others 2017, from 2014 on)
SIGMA_OTHER = 1.0


# ---------------------------------------------------------------- observations

def ask(url, body=None):
    request = urllib.request.Request(url, data=body and json.dumps(body).encode(), method="GET",
                                     headers={"Content-Type": "application/json", "User-Agent": "short-arc-tutorial"})
    try:
        with urllib.request.urlopen(request, timeout=60) as answer:
            return answer.read().decode()
    except OSError as e:
        sys.exit(f"{urllib.parse.urlsplit(url).netloc} did not answer ({e}). Is the name right?")


def save(file, text):
    """Write a file completely before it gets its name, so that no other run reads half of it."""
    file.parent.mkdir(exist_ok=True)
    part = file.with_suffix(f".{os.getpid()}")
    part.write_text(text, encoding="utf-8", newline="\n")
    try:
        part.replace(file)
    except PermissionError:                             # Windows: another run has just saved the same file
        part.unlink()


def get_observations(name):
    """The observations as 80-column lines, from the Minor Planet Center; kept in a file for the next run."""
    file = HERE / "observations" / (re.sub(r"\W", "_", name) + ".txt")
    if not file.exists():
        if " " in name:
            answer = json.loads(ask("https://data.minorplanetcenter.net/api/get-obs",
                                    {"desigs": [name], "output_format": ["OBS80"]}))
            text = answer[0]["OBS80"]
        else:                                           # temporary name: still on the NEO Confirmation Page
            text = ask("https://cgi.minorplanetcenter.net/cgi-bin/showobsorbs.cgi?"
                       + urllib.parse.urlencode({"Obj": name, "obs": "y"}))
        lines = [x for x in text.splitlines() if len(x) >= 80 and x[14] in "CBVnN "]
        if not lines:
            sys.exit(f"The Minor Planet Center has no observations under the name {name}.")
        save(file, "\n".join(lines) + "\n")
    return file.read_text(encoding="ascii").splitlines()


@lru_cache(maxsize=None)
def get_station(code):
    """Longitude and the two parallax constants of an observatory; None for spacecraft and travelling observers."""
    file = HERE / "observations" / f"station_{code}.json"
    if not file.exists():
        save(file, ask("https://data.minorplanetcenter.net/api/obscodes", {"obscode": code}))
    s = json.loads(file.read_text(encoding="utf-8"))
    values = [s["longitude"], s["rhocosphi"], s["rhosinphi"]]
    return None if None in values else [float(v) for v in values]


def read_observations(lines, first=None):
    """Time, direction, error and observer's position for each line, or for the first ones only."""
    obs = []
    for x in lines:
        year, month, day = x[15:19], x[20:22], float(x[23:32])
        et = sp.str2et(f"{year}-{month}-{int(day):02d} 00:00:00 UTC") + (day % 1) * 86400
        ra = [float(v) for v in (x[32:34], x[35:37], x[38:44])]
        dec = [float(v) for v in (x[45:47], x[48:50], x[51:56])]
        obs.append({"et": et, "station": x[77:80],
                    "ra": np.radians(15 * (ra[0] + ra[1] / 60 + ra[2] / 3600)),
                    "dec": np.radians((dec[0] + dec[1] / 60 + dec[2] / 3600) * (-1 if x[44] == "-" else 1)),
                    "sigma": np.radians(SIGMA.get(x[77:80], SIGMA_OTHER) / 3600)})
    obs.sort(key=lambda o: o["et"])
    used = []
    for o in obs:
        if len(used) == first:
            break
        if get_station(o["station"]):
            used.append(o | {"site": observer(o["station"], o["et"])[:3]})
    return used


def share_errors(obs):
    """More than four observations from one observatory count like four: they share the same small errors."""
    count = Counter(o["station"] for o in obs)
    for o in obs:
        o["sigma"] *= max(1, count[o["station"]] / 4) ** 0.5


def observer(code, et):
    """Position and velocity of the observatory, seen from the centre of the Earth, in J2000."""
    lon, rho_cos, rho_sin = get_station(code)
    fixed = EARTH_A * np.array([rho_cos * np.cos(np.radians(lon)), rho_cos * np.sin(np.radians(lon)), rho_sin])
    return sp.sxform("ITRF93", "J2000", et) @ np.concatenate([fixed, np.zeros(3)])


# ---------------------------------------------------------------- motion

@lru_cache(maxsize=None)
def sun_and_moon(et):
    return [(gm, sp.spkgps(body, et, "J2000", 399)[0]) for body, gm in ((10, GM_SUN), (301, GM_MOON))]


def acceleration(r, et):
    """Gravity of the Earth (with its flattening), the Sun and the Moon. r has one column per orbit.
    The Earth's axis is taken as the z axis of J2000; the small tilt between them does not matter here."""
    d = np.maximum(np.linalg.norm(r, axis=0), 6000)             # below ground the result does not matter
    z2 = (r[2] / d) ** 2
    a = -GM_EARTH * r / d**3
    a -= 1.5 * J2 * GM_EARTH * EARTH_A**2 / d**5 * r * np.array([1 - 5 * z2, 1 - 5 * z2, 3 - 5 * z2])
    for gm, body in sun_and_moon(et):
        to_body = body[:, None] - r
        a += gm * (to_body / np.linalg.norm(to_body, axis=0) ** 3 - body[:, None] / np.linalg.norm(body) ** 3)
    return a


def step(y, et, h):
    """One Runge-Kutta step of h seconds for all orbits together."""
    def f(y, et):
        return np.vstack([y[3:], acceleration(y[:3], et)])
    k1 = f(y, et)
    k2 = f(y + h / 2 * k1, et + h / 2)
    k3 = f(y + h / 2 * k2, et + h / 2)
    k4 = f(y + h * k3, et + h)
    return y + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)


def step_length(y):
    """Seconds: short steps near the Earth, longer ones far away."""
    return np.clip(np.linalg.norm(y[:3], axis=0).min() / 1000, 10, 600)


def move(y, et, end):
    while et < end:
        h = min(step_length(y), end - et)
        y, et = step(y, et, h), et + h
    return y


# ---------------------------------------------------------------- orbits that fit

def start_state(p, site):
    """State at the start from RA, Dec, their rates, distance and radial speed, all seen from the observatory."""
    ra, dec, ra_rate, dec_rate, dist, speed = p
    u = np.array([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)])
    east = np.array([-np.sin(ra), np.cos(ra), 0 * ra])
    north = np.array([-np.sin(dec) * np.cos(ra), -np.sin(dec) * np.sin(ra), np.cos(dec)])
    return np.vstack([site[:3, None] + dist * u,
                      site[3:, None] + speed * u + dist * (ra_rate * np.cos(dec) * east + dec_rate * north)])


def direction(y, et, site):
    """Right ascension and declination as in star catalogues (astrometric), seen from the observatory.

    The light left the object a little earlier. Meanwhile the object moved, and so did the Earth on its way
    around the Sun. Without that second part all directions would be wrong by up to 20 arcseconds."""
    earth_speed = sp.spkgeo(399, et, "J2000", 0)[0][3:]
    d = y[:3] - site[:, None]
    for _ in range(3):
        d = y[:3] - (y[3:] + earth_speed[:, None]) * np.linalg.norm(d, axis=0) / LIGHT - site[:, None]
    return np.arctan2(d[1], d[0]), np.arctan2(d[2], np.hypot(d[0], d[1]))


def residuals(y, et, obs):
    """Computed minus observed direction, divided by the error: two rows per observation."""
    rows = []
    for o in obs:
        y = move(y, et, o["et"])
        et = o["et"]
        ra, dec = direction(y, et, o["site"])
        d_ra = (ra - o["ra"] + np.pi) % (2 * np.pi) - np.pi
        rows += [d_ra * np.cos(o["dec"]) / o["sigma"], (dec - o["dec"]) / o["sigma"]]
    return np.array(rows)


STEPS = np.array([1e-6, 1e-6, 1e-9, 1e-9, 1.0, 1e-4])           # for numerical derivatives


def fit_direction(p, et, site, obs, rounds=4):
    """Least squares for many orbits at once. Distance and radial speed stay; the other four numbers change."""
    def f(q):
        return residuals(start_state(q, site), et, obs)
    free, m = 4, p.shape[1]
    for _ in range(rounds):
        trial = np.hstack([p] + [p + np.eye(6)[:, [k]] * STEPS[k] for k in range(free)])
        r = f(trial).reshape(-1, free + 1, m)
        jac = (r[:, 1:] - r[:, :1]).transpose(2, 0, 1)          # change of the residuals per step
        change = np.array([np.linalg.lstsq(j, -v, rcond=1e-10)[0] for j, v in zip(jac, r[:, 0].T)]).T
        p = p.copy()
        p[:free] += change * STEPS[:free, None]
    return p, f(p)


def best_orbit(p, et, site, obs, extra=None):
    """Least squares for one orbit with all six numbers free. The damping keeps the steps short
    where the observations say little (Levenberg-Marquardt)."""
    def f(q):
        y = start_state(q, site)
        r = residuals(y, et, obs)
        return r if extra is None else np.vstack([r, extra(y, et)])
    p = p[:, None]
    r, damping = f(p)[:, 0], 1e-3
    for _ in range(200):
        jac = f(p + np.diag(STEPS)) - r[:, None]
        normal = jac.T @ jac
        change = np.linalg.solve(normal + damping * np.diag(np.diag(normal)), -jac.T @ r)
        q = p + (STEPS * change)[:, None]
        new = f(q)[:, 0] if q[4, 0] > 0 else r * np.inf
        if new @ new < r @ r:
            done = r @ r - new @ new < 1e-9
            p, r, damping = q, new, damping / 10
            if done:
                break
        elif damping > 1e12:
            break
        else:
            damping *= 10
    return p[:, 0], r


def scan(obs, et, site):
    """Try many distances and radial speeds; fit the other four numbers; keep what agrees with the observations."""
    t = np.array([o["et"] - et for o in obs])
    near = t - t[0] < 1800                                      # the first half hour gives the first guess
    ra = np.unwrap([o["ra"] for o in obs])
    dec = np.array([o["dec"] for o in obs])
    (ra_rate, ra0), (dec_rate, dec0) = [np.polyfit(t[near], v[near], 1) for v in (ra, dec)]

    def look(box, grid):
        dist, speed = [v.ravel() for v in np.meshgrid(np.exp(np.linspace(*box[0], grid)), np.linspace(*box[1], grid))]
        one = np.ones_like(dist)
        p = np.array([ra0 * one, dec0 * one, ra_rate * one, dec_rate * one, dist, speed])
        p, r = fit_direction(p, et, site, obs)
        chi2 = np.nan_to_num((r**2).sum(0), nan=1e99, posinf=1e99)
        return p, chi2, chi2 < chi2.min() + 9.2                 # roughly 99 percent for two numbers

    def around(p, wanted, grid):
        """The part of the map that holds the wanted points, and one grid step more."""
        new = []
        for (low, high), v in zip(box, (np.log(p[4]), p[5])):
            margin = (high - low) / (grid - 1)
            new.append((v[wanted].min() - margin, v[wanted].max() + margin))
        return new

    box = [np.log([8e3, 8e6]), (-35.0, 15.0)]                   # distance in km (logarithm), radial speed in km/s
    for _ in range(15):
        p, chi2, good = look(box, 25)
        if good.sum() > 25:
            break
        box = around(p, chi2 <= np.sort(chi2)[12], 25)          # only a narrow valley fits: look closer
    return look(around(p, good, 25), 60)


def bound_to_sun(y, et):
    """True where the object is slower than the escape speed from the Sun."""
    sun = sp.spkgeo(10, et, "J2000", 399)[0]
    r, v = y[:3] - sun[:3, None], y[3:] - sun[3:, None]
    return (v**2).sum(0) < 2 * GM_SUN / np.linalg.norm(r, axis=0)


# ---------------------------------------------------------------- entry into the atmosphere

def height(r, et):
    """Height above the ellipsoid in km (good to about 0.05 km)."""
    z = (sp.pxform("J2000", "ITRF93", et) @ r)[2]
    d = np.linalg.norm(r, axis=0)
    return d - EARTH_A * (1 - EARTH_F * (z / d) ** 2)


def find_entries(y, et, hours=36, level=ENTRY_HEIGHT):
    """For each orbit: time, latitude, longitude, speed and angle at 100 km height, or None."""
    entries = [None] * y.shape[1]
    waiting = np.arange(y.shape[1])
    end = et + hours * 3600
    while et < end and len(waiting):
        h = step_length(y)
        after = step(y, et, h)
        for k in np.flatnonzero(height(after[:3], et + h) < level):
            entries[waiting[k]] = entry(y[:, [k]], et, h, level)
        keep = height(after[:3], et + h) >= level
        y, et, waiting = after[:, keep], et + h, waiting[keep]
        inbound = (y[:3] * y[3:]).sum(0) < 0                    # what moves away will not come back
        y, waiting = y[:, inbound], waiting[inbound]
    return entries


def entry(y, et, h, level):
    low, high = 0.0, h
    while high - low > 0.001:
        mid = (low + high) / 2
        if height(step(y, et, mid)[:3], et + mid)[0] < level:
            high = mid
        else:
            low = mid
    et += high
    fixed = sp.sxform("J2000", "ITRF93", et) @ step(y, et - high, high)[:, 0]
    lon, lat, _ = sp.recgeo(fixed[:3], EARTH_A, EARTH_F)
    v = np.linalg.norm(fixed[3:])
    up = np.array([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)])
    return et, np.degrees(lat), np.degrees(lon), v, np.degrees(np.arcsin(-fixed[3:] @ up / v))


# ---------------------------------------------------------------- program

def rms(r, obs):
    """Root mean square of the residuals in arcseconds."""
    sigma = np.repeat([o["sigma"] for o in obs], 2)
    return np.degrees(np.sqrt(np.mean((r[:len(sigma)] * sigma) ** 2))) * 3600


def describe(title, p, r, obs, et, site, level):
    y = start_state(p[:, None], site)
    print(f"\n{title}")
    print(f"  distance at the start {p[4]:,.0f} km, radial speed {p[5]:.2f} km/s, "
          f"mean deviation {rms(r, obs):.2f} arcsec")
    hit = find_entries(y, et, level=level)[0]
    if hit:
        t, lat, lon, v, angle = hit
        print(f"  at {level:.0f} km height: {sp.et2utc(t, 'ISOC', 0).replace('T', ' ')} UTC, "
              f"latitude {lat:.2f}, longitude {lon:.2f}, {v:.1f} km/s, {angle:.0f} degrees steep")
    else:
        print("  does not enter the atmosphere within 36 hours")


def flash_condition(text):
    """Extra residuals: at the given time the orbit should be at the given point, with an error of about 10 km."""
    time, lat, lon, km = text.split(",")
    et = sp.str2et(time + " UTC")
    fixed = sp.georec(np.radians(float(lon)), np.radians(float(lat)), float(km), EARTH_A, EARTH_F)
    point = sp.pxform("ITRF93", "J2000", et) @ fixed
    return lambda y, start: (move(y, start, et)[:3] - point[:, None]) / 10


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("name", help='designation such as "2024 BX1", or a temporary name')
    a.add_argument("--first", type=int, help="use only the first N observations")
    a.add_argument("--flash", help="TIME,LAT,LON,HEIGHT_KM: also fit an orbit that passes near this point")
    a.add_argument("--height", type=float, default=ENTRY_HEIGHT, help="give the places at this height (km)")
    a.add_argument("--save", help="write the entry points to this CSV file")
    a = a.parse_args()
    if not (KERNELS / KERNEL_FILES[2]).exists():
        sys.exit("The SPICE kernels are missing. Please run get_kernels.py first.")
    for k in KERNEL_FILES:
        sp.furnsh(str(KERNELS / k))

    obs = read_observations(get_observations(a.name), a.first)
    if len(obs) < 3:
        sys.exit("At least three observations are needed.")
    share_errors(obs)
    et = obs[0]["et"] - 60                                      # start one minute early: room for the light time
    site = observer(obs[0]["station"], et)
    print(f"{a.name}: {len(obs)} observations in {(obs[-1]['et'] - obs[0]['et']) / 60:.1f} minutes, "
          f"first {sp.et2utc(obs[0]['et'], 'ISOC', 0).replace('T', ' ')} UTC")

    p, chi2, good = scan(obs, et, site)
    y = start_state(p, site)
    good &= bound_to_sun(y, et)
    if chi2.min() > 30 + 4 * len(obs) or not good.any():
        sys.exit("No orbit around the Sun fits these observations. Perhaps they belong to different objects.")
    hits = [h for h in find_entries(y[:, good], et, level=a.height) if h]
    d = p[4][good]
    print(f"{good.sum()} of {good.size} grid points fit, distance {d.min():,.0f} to {d.max():,.0f} km. "
          f"{len(hits)} of them hit the Earth.")
    if hits:
        h = np.array(sorted(hits))
        for k, word in ((0, "first"), (len(h) // 2, "middle"), (-1, "last")):
            print(f"  {word:6} {sp.et2utc(h[k, 0], 'ISOC', 0).replace('T', ' ')} UTC  "
                  f"latitude {h[k, 1]:6.1f}  longitude {h[k, 2]:7.1f}")
        if a.save:
            rows = [f"{sp.et2utc(t, 'ISOC', 1)},{lat:.3f},{lon:.3f},{v:.2f},{w:.1f}" for t, lat, lon, v, w in h]
            Path(a.save).write_text("\n".join(["utc,lat,lon,speed_km_s,angle_deg"] + rows) + "\n", newline="\n")

    start = p[:, np.argmin(np.where(good, chi2, np.inf))]
    describe("Best orbit", *best_orbit(start, et, site, obs), obs, et, site, a.height)
    if a.flash:
        describe("Best orbit that also passes near the flash",
                 *best_orbit(start, et, site, obs, flash_condition(a.flash)), obs, et, site, a.height)


if __name__ == "__main__":
    main()
