"""Check short_arc.py against JPL Horizons, for asteroids that really hit the Earth: the motion and the directions.

python check_known.py
Year in the Sky, MIT licence
"""
import re
import urllib.parse

import numpy as np
import spiceypy as sp

import short_arc as sa

# name, start, a moment shortly before the impact (TDB)
CASES = [("2008 TC3", "2008-10-06 07:00", "2008-10-07 02:40"),
         ("2014 AA", "2014-01-01 07:00", "2014-01-02 02:00"),
         ("2024 BX1", "2024-01-20 22:00", "2024-01-21 00:30"),
         ("2024 RW1", "2024-09-04 06:00", "2024-09-04 16:35")]


def horizons(name, time, **more):
    """One line of numbers from Horizons."""
    q = {"format": "text", "COMMAND": f"'DES={name};'", "TLIST": f"'{sp.j2000() + sp.str2et(time + ' TDB') / 86400:.9f}'",
         "CSV_FORMAT": "YES", "OBJ_DATA": "NO"} | more
    text = sa.ask("https://ssd.jpl.nasa.gov/api/horizons.api?" + urllib.parse.urlencode(q))
    found = re.search(r"\$\$SOE\s*(.*?)\s*\$\$EOE", text, re.S)
    if not found:
        raise SystemExit(text[-800:])
    return found[1].split(",")


def state(name, time):
    """Position and velocity seen from the centre of the Earth, in J2000."""
    x = horizons(name, time, EPHEM_TYPE="VECTORS", CENTER="'500@399'", REF_PLANE="FRAME", REF_SYSTEM="ICRF",
                 VEC_TABLE="2", OUT_UNITS="KM-S")
    return np.array([float(v) for v in x[2:8]])


def sky(name, time):
    """Astrometric right ascension and declination in radians, seen from station 703."""
    x = horizons(name, time, EPHEM_TYPE="OBSERVER", CENTER="'703@399'", QUANTITIES="'1'", ANG_FORMAT="DEG",
                 EXTRA_PREC="YES", TIME_TYPE="TT")
    return np.radians([float(v) for v in x[3:5]])


def main():
    for k in sa.KERNEL_FILES:
        sp.furnsh(str(sa.KERNELS / k))
    for name, start, end in CASES:
        t0, t1 = [sp.str2et(t + " TDB") for t in (start, end)]
        first = state(name, start)
        y = sa.move(first[:, None], t0, t1)[:, 0]
        true = state(name, end)
        print(f"{name}: after {(t1 - t0) / 3600:4.1f} hours, {np.linalg.norm(true[:3]) - 6371:7,.0f} km above ground: "
              f"{np.linalg.norm(y[:3] - true[:3]):.2f} km and {np.linalg.norm(y[3:] - true[3:]) * 1000:.2f} m/s from Horizons")
        ra, dec = sa.direction(first[:, None], t0, sa.observer("703", t0)[:3])
        ra_h, dec_h = sky(name, start)
        off = np.degrees(((ra[0] - ra_h + np.pi) % (2 * np.pi) - np.pi) * np.cos(dec_h)), np.degrees(dec[0] - dec_h)
        print(f"           direction at the start, {np.linalg.norm(first[:3]):9,.0f} km away: "
              f"{np.hypot(*off) * 3600:.3f} arcsec from Horizons")


if __name__ == "__main__":
    main()
