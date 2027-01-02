#!/usr/bin/env python3
"""Compare ephemeris.py with JPL Horizons. Needs the internet and takes about a minute.

    python check_horizons.py                       positions at eight sites
    python check_horizons.py --events              rise, transit and set instead
    python check_horizons.py --sites TOKYO QUITO --spk kernels/20000001.bsp --times "2027-01-15 12:00"

The numbers are angles between the two directions in the sky. They are compared three ways:
    RA/Dec      astrometric direction from the site: orbits, light time, site position
    Az/Alt      as printed by ephemeris.py
    Az/Alt *    the same, but with north and the horizon referred to the Earth's rotation axis of the
                moment, as the numbers show Horizons does. ITRF93 uses a fixed pole. The difference is polar
                motion, up to about 0.5" and more in azimuth near the poles.

For dates beyond the prediction in earth_latest_high_prec.bpc (about three months ahead) Az/Alt differs by
several arcseconds, because nobody knows the Earth's exact rotation angle that far ahead.
"""
import argparse
import time
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
import spiceypy as sp

import ephemeris as eph

API = "https://ssd.jpl.nasa.gov/api/horizons.api"
SITES = ["TROMSO", "KIEL", "TOKYO", "MAUNA_KEA", "QUITO", "CAPE_TOWN", "USHUAIA", "MCMURDO"]
TIMES = ["2020-02-29 06:00", "2024-04-08 18:00", "2026-06-21 03:00", "2026-12-15 22:00"]
HORIZONS_ID = {"Sun": "10", "Moon": "301", "Venus": "299", "Mars": "4", "Jupiter": "5", "Saturn": "6",
               "Mercury": "199", "Uranus": "7", "Neptune": "8", "Pluto": "9"}
ARCSEC = 3600 * 180 / np.pi


def ask(command, site, **extra):
    query = {"format": "text", "EPHEM_TYPE": "'OBSERVER'", "OBJ_DATA": "'NO'", "COMMAND": f"'{command}'",
             "CENTER": "'coord@399'", "COORD_TYPE": "'GEODETIC'", "ANG_FORMAT": "'DEG'", "APPARENT": "'AIRLESS'",
             "SITE_COORD": f"'{site['lon']},{site['lat']},{float(site['height_m']) / 1000}'",
             "TIME_TYPE": "'UT'", "EXTRA_PREC": "'YES'", "CSV_FORMAT": "'YES'", **extra}
    url = API + "?" + urllib.parse.urlencode(query)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                text = r.read().decode()
            break
        except urllib.error.HTTPError:          # Horizons answers one request at a time; try again
            time.sleep(3)
    else:
        raise SystemExit("Horizons is not answering")
    if "$$SOE" not in text:
        raise SystemExit(text[-1500:])
    return [[x.strip() for x in line.split(",")] for line in
            text.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines()]


def unit(lon, lat):
    lon, lat = np.radians([lon, lat])
    return np.array([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)])


def apart(a, b):
    return 2 * np.arcsin(np.linalg.norm(a - b) / 2) * ARCSEC


def refer_to_true_pole(az, alt, et, site):
    """Turn a direction from the ITRF93 horizon to one based on the Earth's momentary rotation axis."""
    _, omega = sp.xf2rav(sp.sxform("J2000", "ITRF93", et))             # angular velocity, J2000 axes
    px, py, _ = sp.mxv(sp.pxform("J2000", "ITRF93", et), sp.vhat(omega))      # axis in ITRF93: px = xp, py = -yp
    lat, lon = np.radians(float(site["lat"])), np.radians(float(site["lon"]))
    dlat = px * np.cos(lon) + py * np.sin(lon)                         # shift of the site's latitude
    rot = (py * np.cos(lon) - px * np.sin(lon)) / np.cos(lat)          # turn of the north direction
    n, e, u = unit(az, alt)
    v = np.array([n + rot * e + dlat * u, e - rot * n, u - dlat * n])
    return v / np.linalg.norm(v)


def check_positions(names, bodies, ids, times):
    worst = {}
    print(f"{'largest difference, arcsec':28s}{'RA/Dec':>9s}{'Az/Alt':>9s}{'Az/Alt *':>10s}{'distance':>12s}")
    for name in names:
        site, rows = eph.sites()[name], []
        for body, spice_name in bodies.items():
            answer = ask(ids[body], site, QUANTITIES="'1,4,20'", RANGE_UNITS="'KM'", TLIST=" ".join(f"'{t}'" for t in times))
            for t, line in zip(times, answer):
                h = [float(x) for x in line[3:8]]
                et = sp.str2et(t + " UTC")
                ra, dec, az, alt, dist = eph.position(spice_name, et, name)
                seen = unit(h[2], h[3])
                row = (apart(unit(ra, dec), unit(h[0], h[1])), apart(unit(az, alt), seen),
                       apart(refer_to_true_pole(az, alt, et, site), seen), abs(dist - h[4]))
                rows.append(row)
                worst.setdefault(body, []).append(row)
        r = np.max(rows, axis=0)
        print(f"{name:28s}{r[0]:9.4f}{r[1]:9.3f}{r[2]:10.3f}{r[3]:9.3f} km")
    print()
    for body, rows in worst.items():
        r = np.max(rows, axis=0)
        print(f"{body:28s}{r[0]:9.4f}{r[1]:9.3f}{r[2]:10.3f}{r[3]:9.3f} km")


def is_lower_transit(body, et, site):
    x, _, z = sp.spkpos(body, et, f"{site}_TOPO", "CN+S", site)[0]
    lat = np.radians(float(eph.sites()[site]["lat"]))
    return z * np.cos(lat) - x * np.sin(lat) < 0


def check_events(names, bodies, ids, day):
    """Horizons names the first full minute after an event, so the differences should lie between -60 and 0 s.
    GEO means: flat horizon with refraction, as in ephemeris.py, not lowered for sites on mountains.
    Horizons marks the transit "t" and the greatest altitude "e", or only "e" if both fall into one minute.
    For the Moon they can be minutes apart. It also lists lower transits above the horizon."""
    t0 = sp.str2et(day + " 00:00 UTC")
    kinds, diffs, only_ours, only_theirs = {"r": "rise", "t": "transit", "e": "transit", "s": "set"}, [], 0, 0
    for name in names:
        for body, spice_name in bodies.items():
            answer = ask(ids[body], eph.sites()[name], QUANTITIES="'4'", START_TIME=f"'{day}'",
                         STOP_TIME=f"'{day} 23:59'", STEP_SIZE="'1m'", R_T_S_ONLY="'GEO'")
            theirs = [(kinds[x[2]], sp.str2et(x[0] + " UTC"), x[2]) for x in answer if len(x) > 2 and x[2] in kinds]
            line = []
            for et, kind, _, alt in eph.events(spice_name, name, t0, t0 + 86340):
                match = min((h for h in theirs if h[0] == kind),
                            key=lambda h: abs(et - h[1]) + (600 if h[2] == "e" else 0), default=None)
                text = f"{kind} {eph.from_et(et):%H:%M:%S}"
                if match and abs(et - match[1]) < 300:
                    theirs.remove(match)
                    diffs.append(et - match[1])
                    line.append(f"{text} ({et - match[1]:+.0f} s)")
                elif alt < -1:
                    line.append(f"{text} (below the horizon, not listed by Horizons)")
                else:
                    only_ours += 1
                    line.append(f"{text} (NOT IN HORIZONS)")
            for kind, et, mark in theirs:
                if mark == "e" or mark == "t" and is_lower_transit(spice_name, et, name):
                    continue
                only_theirs += 1
                line.append(f"{kind} {eph.from_et(et):%H:%M} (ONLY IN HORIZONS)")
            print(f"{name:12s}{body:9s}" + ", ".join(line or ["no events"]))
    span = f"differences from {min(diffs):.0f} to {max(diffs):+.0f} s, " if diffs else ""
    print(f"\n{len(diffs)} events in both, {span}{only_ours} only here, {only_theirs} only in Horizons")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--sites", nargs="+", default=SITES)
    ap.add_argument("--bodies", nargs="+", default=["Sun", "Moon", "Venus", "Mars", "Jupiter", "Saturn"])
    ap.add_argument("--times", nargs="+", default=TIMES)
    ap.add_argument("--spk", nargs="+", default=[])
    ap.add_argument("--events", metavar="DATE", nargs="?", const="2027-01-15")
    args = ap.parse_args()
    eph.load_kernels()
    bodies, ids = {b: eph.BODIES[b] for b in args.bodies}, dict(HORIZONS_ID)
    for path in args.spk:
        for name, spice_id in eph.load_minor_planet(path).items():
            bodies[name], ids[name] = spice_id, f"DES={spice_id};"
    (check_events(args.sites, bodies, ids, args.events) if args.events
     else check_positions(args.sites, bodies, ids, args.times))


if __name__ == "__main__":
    main()
