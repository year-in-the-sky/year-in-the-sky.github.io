#!/usr/bin/env python3
"""Turn a table of places into SPICE kernels: sites.tf (names and frames) and sites.bsp (positions).

    python make_sites.py                  build from sites.csv
    python make_sites.py my_sites.csv     build from your own table

Columns: name, title, country, lat, lon, height_m, tz
    name      SPICE name: A-Z, 0-9 and _, at most 21 characters, e.g. CAPE_TOWN
    lat, lon  geodetic latitude and longitude on WGS84 in degrees, north and east positive
    height_m  height in metres
    tz        IANA time zone, e.g. Africa/Johannesburg

Every place becomes a SPICE body (399101, 399102, ...) with its own frame <name>_TOPO:
+X points north, +Y west, +Z to the zenith.
"""
import csv
import re
import sys
from pathlib import Path

import numpy as np
import spiceypy as sp

HERE = Path(__file__).resolve().parent
KERNELS = HERE / "kernels"
WGS84_A, WGS84_F = 6378.137, 1 / 298.257223563      # equatorial radius in km, flattening
FIRST_ID, LAST_ID = 399101, 399999                  # 399001-399099 are NASA's Deep Space Network stations
START, STOP = "1850-01-01 TDB", "2150-01-01 TDB"


def read_sites(path):
    with open(path, encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    if len(rows) > LAST_ID - FIRST_ID + 1:
        sys.exit(f"{path}: {len(rows)} places, but only {LAST_ID - FIRST_ID + 1} IDs; split the table")
    seen = set()
    for i, r in enumerate(rows):
        if not re.fullmatch(r"[A-Z][A-Z0-9_]{0,20}", r["name"]) or r["name"] in seen:
            sys.exit(f"{path}: name {r['name']!r} is invalid or used twice")
        try:
            sys.exit(f"{path}: {r['name']} is already a SPICE body ({sp.bodn2c(r['name'])}), e.g. a planet or spacecraft")
        except sp.exceptions.NotFoundError:
            pass
        seen.add(r["name"])
        r["id"] = FIRST_ID + i
        r["lat"], r["lon"], r["height_m"] = float(r["lat"]), float(r["lon"]), float(r["height_m"])
        if not (-90 <= r["lat"] <= 90 and -180 <= r["lon"] <= 360):
            sys.exit(f"{path}: {r['name']} has impossible coordinates")
    return rows


def frame_kernel(sites):
    """Text of the frame kernel. The long keywords use the frame ID, because SPICE allows only 32 characters."""
    out = ["KPL/FK", "", "   Sites on Earth, written by make_sites.py. Frames: +X north, +Y west, +Z zenith.", "",
           "\\begindata", ""]
    for s in sites:
        body, frame = s["id"], 1000000 + s["id"]
        out += [f"NAIF_BODY_NAME += '{s['name']}'",
                f"NAIF_BODY_CODE += {body}",
                f"FRAME_{s['name']}_TOPO = {frame}",
                f"FRAME_{frame}_NAME = '{s['name']}_TOPO'",
                f"FRAME_{frame}_CLASS = 4",                      # class 4: fixed offset from another frame
                f"FRAME_{frame}_CLASS_ID = {frame}",
                f"FRAME_{frame}_CENTER = {body}",
                f"OBJECT_{body}_FRAME = '{s['name']}_TOPO'",
                f"TKFRAME_{frame}_RELATIVE = 'ITRF93'",
                f"TKFRAME_{frame}_SPEC = 'ANGLES'",
                f"TKFRAME_{frame}_UNITS = 'DEGREES'",
                f"TKFRAME_{frame}_AXES = ( 3, 2, 3 )",
                f"TKFRAME_{frame}_ANGLES = ( {-s['lon']:.8f}, {-(90 - s['lat']):.8f}, 180.0 )", ""]
    return "\n".join(out + ["\\begintext", ""])


def position_kernel(sites, path):
    """One segment per site: the same position twice, at the start and the end, at rest in ITRF93."""
    t0, t1 = sp.str2et(START), sp.str2et(STOP)
    path.unlink(missing_ok=True)
    handle = sp.spkopn(str(path), "sites on Earth", 0)
    for s in sites:
        states = np.zeros((2, 6))
        states[:, :3] = sp.georec(np.radians(s["lon"]), np.radians(s["lat"]), s["height_m"] / 1000, WGS84_A, WGS84_F)
        sp.spkw08(handle, s["id"], 399, "ITRF93", t0, t1, s["name"], 1, 2, states, t0, t1 - t0)
    sp.spkcls(handle)


def main():
    table = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "sites.csv"
    sites = read_sites(table)
    sp.furnsh(str(KERNELS / "naif0012.tls"))
    (KERNELS / "sites.tf").write_text(frame_kernel(sites), encoding="ascii", newline="\n")
    position_kernel(sites, KERNELS / "sites.bsp")
    # ephemeris.py takes titles and time zones from this copy, so they always match the kernels
    if table.resolve() != (KERNELS / "sites.csv").resolve():
        (KERNELS / "sites.csv").write_bytes(table.read_bytes())
    print(f"{len(sites)} sites -> {KERNELS / 'sites.tf'}, {KERNELS / 'sites.bsp'}")


if __name__ == "__main__":
    main()
