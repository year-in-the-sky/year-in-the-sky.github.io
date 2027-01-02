#!/usr/bin/env python3
"""Download the SPICE kernels needed for ephemerides at a site on Earth (about 70 MB).

    python get_kernels.py            download what is missing
    python get_kernels.py --update   also refresh the Earth orientation data

All files come unchanged from NAIF, https://naif.jpl.nasa.gov/pub/naif/generic_kernels/
"""
import argparse
import re
import urllib.request
from pathlib import Path

NAIF = "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/"
KERNELS = Path(__file__).resolve().parent / "kernels"

FIXED = [
    "lsk/naif0012.tls",              # leap seconds: UTC <-> TDB
    "pck/pck00011.tpc",              # radii of the Sun, Moon and planets
    "spk/planets/de442s.bsp",        # Sun, Moon, planets, 1850-2150
]
LATEST = "pck/earth_latest_high_prec.bpc"    # measured Earth orientation plus about 3 months of prediction


def combined_name():
    """The long-term Earth orientation file carries its dates in its name, so look the name up."""
    with urllib.request.urlopen(NAIF + "pck/", timeout=60) as r:
        names = re.findall(r'href="(earth_1962_\d+_\d+_combined\.bpc)"', r.read().decode())
    return "pck/" + sorted(names)[-1]


def fetch(path, force=False):
    target = KERNELS / Path(path).name
    if target.exists() and not force:
        print(f"  have     {target.name}")
        return
    part = target.with_suffix(".part")       # never leave a half-finished kernel behind
    urllib.request.urlretrieve(NAIF + path, part)
    part.replace(target)
    print(f"  fetched  {target.name}  {target.stat().st_size / 1e6:.1f} MB")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--update", action="store_true", help="refresh the Earth orientation data")
    args = ap.parse_args()
    KERNELS.mkdir(exist_ok=True)
    for path in FIXED:
        fetch(path)
    if args.update or not list(KERNELS.glob("earth_1962_*_combined.bpc")):
        fetch(combined_name())
    fetch(LATEST, force=args.update)


if __name__ == "__main__":
    main()
