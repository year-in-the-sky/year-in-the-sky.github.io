#!/usr/bin/env python3
"""Sun, Moon, planets and minor planets as seen from a site on Earth, computed with NAIF SPICE.

    python ephemeris.py TOKYO "2027-03-01 20:00"             positions, time in UTC
    python ephemeris.py TOKYO "2027-03-01 20:00" --local     the same, time in the site's own time zone
    python ephemeris.py TOKYO 2027-03-01 --events            rise, transit and set on that local date
    python ephemeris.py --find santiago                      search the list of sites
    python ephemeris.py TOKYO "2027-03-01 20:00" --spk kernels/20000001.bsp     add a minor planet

Run get_kernels.py and make_sites.py first.
"""
import argparse
import csv
import datetime as dt
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import spiceypy as sp
from spiceypy.utils.callbacks import SpiceUDFUNB, SpiceUDFUNS

KERNELS = Path(__file__).resolve().parent / "kernels"
UTC = dt.timezone.utc
# From Mars outwards de442s holds the centre of mass of the planet with its moons ("barycenter").
# Seen from Earth it lies within about 0.1" of the planet's own centre.
BODIES = {"Sun": "SUN", "Moon": "MOON", "Mercury": "MERCURY", "Venus": "VENUS", "Mars": "MARS BARYCENTER",
          "Jupiter": "JUPITER BARYCENTER", "Saturn": "SATURN BARYCENTER", "Uranus": "URANUS BARYCENTER",
          "Neptune": "NEPTUNE BARYCENTER", "Pluto": "PLUTO BARYCENTER"}
AU = 149597870.7
HORIZON_REFRACTION = 34 / 60            # degrees, the usual convention for rise and set


def load_kernels():
    """Load everything. If two kernels cover the same time, SPICE uses the one loaded LAST:
    the long-term Earth orientation first, then the accurate one."""
    combined = sorted(KERNELS.glob("earth_1962_*_combined.bpc"))
    files = [KERNELS / "naif0012.tls", KERNELS / "pck00011.tpc", KERNELS / "de442s.bsp", *combined[-1:],
             KERNELS / "earth_latest_high_prec.bpc", KERNELS / "sites.tf", KERNELS / "sites.bsp"]
    missing = [f.name for f in files if not f.exists()]
    if missing or not combined:
        sys.exit(f"Missing kernels {missing}: run get_kernels.py and make_sites.py first")
    for f in files:
        sp.furnsh(str(f))


def load_minor_planet(path):
    """Load a SPK file from get_asteroid_spk.py and return {name: SPICE ID}."""
    sp.furnsh(str(path))
    return {Path(path).stem: str(i) for i in sp.spkobj(str(path))}


def sites():
    with open(KERNELS / "sites.csv", encoding="utf-8", newline="") as f:
        return {r["name"]: r for r in csv.DictReader(f)}


def to_et(t):
    """Aware datetime -> ephemeris time (TDB seconds past J2000)."""
    return sp.str2et(t.astimezone(UTC).strftime("%Y-%m-%d %H:%M:%S.%f") + " UTC")


def from_et(et):
    return dt.datetime.fromisoformat(sp.et2utc(et, "ISOC", 3)).replace(tzinfo=UTC)


def refraction(alt, pressure=1010.0, temperature=10.0):
    """Refraction in degrees for the airless altitude alt (Saemundsson 1986). SPICE itself knows no atmosphere."""
    if alt < -1:
        return 0.0
    r = 1.02 / np.tan(np.radians(alt + 10.3 / (alt + 5.11))) / 60
    return max(0.0, r * pressure / 1010 * 283 / (273 + temperature))


def position(body, et, site):
    """RA, Dec (astrometric, ICRF), azimuth, altitude (apparent, airless) in degrees, distance in km."""
    # CN: where the body was when the light left it. +S: stellar aberration, including the Earth's rotation.
    p, _ = sp.spkpos(body, et, "J2000", "CN", site)
    _, ra, dec = sp.recrad(p)
    p, _ = sp.spkpos(body, et, f"{site}_TOPO", "CN+S", site)
    dist, az, alt = sp.recazl(p, False, True)       # azimuth from north through east, altitude upwards
    return np.degrees(ra), np.degrees(dec), np.degrees(az), np.degrees(alt), dist


def semidiameter(body, et, site):
    """Angular radius in degrees for the Sun and Moon; everything else counts as a point."""
    if body not in ("SUN", "MOON"):
        return 0.0
    radius = sp.bodvrd(body, "RADII", 3)[1][0]
    return np.degrees(np.arcsin(radius / position(body, et, site)[4]))


def find_times(run, t0, t1, step=600.0):
    """Run one of SPICE's geometry finder searches between t0 and t1 and return the times found.
    step must be shorter than the time the body spends on either side of the limit."""
    window, result = sp.cell_double(2), sp.cell_double(1000)
    sp.wninsd(t0, t1, window)
    run(step, 500, window, result)
    return [sp.wnfetd(result, i)[0] for i in range(sp.wncard(result))]


def upper_limb(body, et, site):
    """Altitude of the body's upper edge in degrees, lifted by 34' of refraction. Zero means: rising or setting."""
    return position(body, et, site)[3] + semidiameter(body, et, site) + HORIZON_REFRACTION


def horizon_crossings(body, site, t0, t1):
    """Times at which the upper edge is on the horizon."""
    errors = []

    def limb(et):
        try:
            return upper_limb(body, et, site)
        except sp.exceptions.SpiceyError as e:      # an error inside a callback would get lost: keep it
            errors.append(e)
            return 0.0

    # SPICE calls these two functions from C: the quantity itself, and whether it is decreasing
    value = SpiceUDFUNS(limb)
    decreasing = SpiceUDFUNB(lambda f, et: limb(et + 1) < limb(et - 1))
    found = find_times(lambda *a: sp.gfuds(value, decreasing, "=", 0.0, 0.0, *a), t0, t1)
    if errors:
        raise errors[0]
    return found


def meridian_crossings(body, site, t0, t1):
    """Times at which the body is exactly north or south: y = 0 in the site's frame (+Y is west)."""
    return find_times(lambda *a: sp.gfposc(body, f"{site}_TOPO", "CN+S", site, "RECTANGULAR", "Y", "=", 0.0, 0.0, *a), t0, t1)


def events(body, site, t0, t1):
    """Rise, upper transit and set between t0 and t1: [(et, kind, azimuth, altitude)]."""
    found = []
    for et in horizon_crossings(body, site, t0, t1):
        rising = position(body, et + 1, site)[3] > position(body, et - 1, site)[3]
        found.append((et, "rise" if rising else "set"))
    lat = np.radians(float(sites()[site]["lat"]))
    if np.cos(lat) > 1e-4:                                     # within 600 m of a pole: no usable meridian
        for et in meridian_crossings(body, site, t0, t1):
            x, _, z = sp.spkpos(body, et, f"{site}_TOPO", "CN+S", site)[0]
            if z * np.cos(lat) - x * np.sin(lat) > 0:          # upper, not lower transit
                found.append((et, "transit"))
    return [(et, kind, *position(body, et, site)[2:4]) for et, kind in sorted(found)]


def read_time(text, zone):
    """'2027-03-01 20:00' in the given zone, or with its own offset: '2027-03-01 20:00+09:00'."""
    t = dt.datetime.fromisoformat(text)
    if t.tzinfo:
        return t
    t = t.replace(tzinfo=zone)
    if t.astimezone(UTC).astimezone(zone).replace(tzinfo=None) != t.replace(tzinfo=None):
        sys.exit(f"{text} does not exist in {zone}: the clocks are put forward")
    if t.utcoffset() != t.replace(fold=1).utcoffset():
        print(f"Note: {text} occurs twice in {zone}. This is the first; for the second, add its UTC offset, e.g. +01:00")
    return t


def hms(ra):
    s = round(ra / 15 * 36000) % 864000
    return f"{s // 36000:02d} {s // 600 % 60:02d} {s % 600 / 10:04.1f}"


def dms(dec):
    s = round(abs(dec) * 3600)
    return f"{'-' if dec < 0 else '+'}{s // 3600:02d} {s // 60 % 60:02d} {s % 60:02d}"


def print_positions(site, t, bodies, pressure, temperature):
    et = to_et(t)
    print(f"{'':10s}{'RA (ICRF)':>12s}{'Dec (ICRF)':>12s}{'Distance':>14s}{'Azimuth':>10s}"
          f"{'Altitude':>10s}{'Refraction':>12s}{'Seen at':>10s}")
    for name, body in bodies.items():
        ra, dec, az, alt, dist = position(body, et, site)
        r = refraction(alt, pressure, temperature)
        d = f"{dist:,.0f} km" if dist < 1e7 else f"{dist / AU:.6f} au"
        print(f"{name:10s}{hms(ra):>12s}{dms(dec):>12s}{d:>14s}{az:10.4f}{alt:10.4f}{r:12.4f}{alt + r:10.4f}")


def print_events(site, day, zone, bodies):
    t0 = dt.datetime.combine(day, dt.time(), zone)
    t1 = dt.datetime.combine(day + dt.timedelta(days=1), dt.time(), zone)
    for name, body in bodies.items():
        found = events(body, site, to_et(t0), to_et(t1))
        if not any(kind in ("rise", "set") for _, kind, *_ in found):
            up = upper_limb(body, to_et(t0), site) > 0
            print(f"{name:10s}{'above' if up else 'below'} the horizon all day")
        for et, kind, az, alt in found:
            where = f"altitude {alt:.1f}" if kind == "transit" else f"azimuth {az:.1f}"
            print(f"{name:10s}{kind:8s} {from_et(et).astimezone(zone):%H:%M:%S}   {where}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("site", nargs="?", help="name from sites.csv, e.g. CAPE_TOWN")
    ap.add_argument("time", nargs="?", help='"YYYY-MM-DD hh:mm[:ss]", or a date with --events')
    ap.add_argument("--local", action="store_true", help="time is given in the site's time zone")
    ap.add_argument("--events", action="store_true", help="rise, transit and set on a local date")
    ap.add_argument("--bodies", nargs="+", metavar="NAME", help="e.g. Moon Mars")
    ap.add_argument("--spk", nargs="+", default=[], metavar="FILE", help="minor planets from get_asteroid_spk.py")
    ap.add_argument("--pressure", type=float, default=1010.0, help="hPa, for the refraction")
    ap.add_argument("--temperature", type=float, default=10.0, help="degrees Celsius, for the refraction")
    ap.add_argument("--find", metavar="TEXT", help="search names, titles, countries and time zones")
    args = ap.parse_args()
    load_kernels()
    table = sites()
    if args.find:
        for s in table.values():
            if args.find.lower() in " ".join(s.values()).lower():
                print(f"{s['name']:22s}{float(s['lat']):9.4f}{float(s['lon']):10.4f}{float(s['height_m']):7.0f} m  {s['title']}")
        return
    if not args.site or not args.time:
        ap.error("site and time are required")
    site = args.site.upper()
    if site not in table:
        sys.exit(f"Unknown site {site}; try: python ephemeris.py --find {args.site}")
    bodies = {b.capitalize(): BODIES[b.capitalize()] for b in args.bodies} if args.bodies else dict(BODIES)
    for path in args.spk:
        bodies.update(load_minor_planet(path))
    zone = ZoneInfo(table[site]["tz"])
    try:
        run(args, table, site, zone, bodies)
    except sp.exceptions.SpiceyError as e:
        sys.exit(f"SPICE has no data for this time. Places on Earth work from 1962 to 2126, minor planets for the "
                 f"period you downloaded.\n{e.short or ''} {e.long or ''}")


def run(args, table, site, zone, bodies):
    if args.events:
        day = dt.datetime.fromisoformat(args.time).date()
        print(f"{table[site]['title']}, {day}, times in {zone.key}\n")
        print_events(site, day, zone, bodies)
    else:
        t = read_time(args.time, zone if args.local else UTC)
        print(f"{table[site]['title']}, {t.astimezone(UTC):%Y-%m-%d %H:%M:%S} UTC = "
              f"{t.astimezone(zone):%Y-%m-%d %H:%M:%S} {zone.key}\n")
        print_positions(site, t, bodies, args.pressure, args.temperature)


if __name__ == "__main__":
    main()
