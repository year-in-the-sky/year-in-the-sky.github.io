#!/usr/bin/env python3
"""Fetch the orbit of a minor planet from JPL Horizons as a SPICE kernel (SPK).

    python get_asteroid_spk.py 1 433                        (1) Ceres and (433) Eros, last month to 13 months ahead
    python get_asteroid_spk.py 99942 --start 2029-04-01 --stop 2029-04-30
    python get_asteroid_spk.py "2024 YR4"                   provisional designation

Each file is saved as kernels/<SPICE ID>.bsp; numbered minor planets have the ID 20000000 + number.
A new download replaces the earlier file for the same object.
Use it with:  python ephemeris.py TOKYO "2027-03-01 20:00" --spk kernels/20000001.bsp
"""
import argparse
import base64
import datetime as dt
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

API = "https://ssd.jpl.nasa.gov/api/horizons.api"
KERNELS = Path(__file__).resolve().parent / "kernels"


def fetch_spk(designation, start, stop):
    command = f"{designation};" if designation.isdigit() else f"DES={designation};"      # ";" means: small body
    query = {"format": "json", "EPHEM_TYPE": "SPK", "OBJ_DATA": "NO", "COMMAND": f"'{command}'",
             "START_TIME": f"'{start}'", "STOP_TIME": f"'{stop}'"}
    with urllib.request.urlopen(API + "?" + urllib.parse.urlencode(query), timeout=120) as r:
        answer = json.load(r)
    if "spk" not in answer:
        raise SystemExit(f"{designation}: Horizons sent no SPK file:\n{answer.get('result', answer.get('error', answer))}")
    path = KERNELS / f"{answer['spk_file_id']}.bsp"
    part = path.with_suffix(".part")
    part.write_bytes(base64.b64decode(answer["spk"]))
    part.replace(path)
    return path


def main():
    today = dt.date.today()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("designation", nargs="+", help="number or provisional designation")
    ap.add_argument("--start", default=str(today - dt.timedelta(days=30)))
    ap.add_argument("--stop", default=str(today + dt.timedelta(days=400)))
    args = ap.parse_args()
    KERNELS.mkdir(exist_ok=True)
    for i, d in enumerate(args.designation):
        if i:
            time.sleep(1)               # Horizons asks for one request at a time
        path = fetch_spk(d, args.start, args.stop)
        print(f"{d}: {path}  {path.stat().st_size / 1000:.0f} kB, {args.start} to {args.stop}")


if __name__ == "__main__":
    main()
