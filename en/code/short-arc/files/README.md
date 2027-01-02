# Orbits from a handful of observations

Python scripts that find the orbits which fit the first observations of a new asteroid, and compute where they
enter the Earth's atmosphere. Tested with asteroids that were discovered before they hit the Earth.
Tutorial: https://year-in-the-sky.github.io/en/code/short-arc/

    pip install -r requirements.txt
    python get_kernels.py                                   # once, about 70 MB from NAIF
    python short_arc.py "2024 BX1" --first 7
    python short_arc.py C4755C1 --height 30

`get_kernels.py` is in the ZIP file on the website. On GitHub it is in the folder `spice-ephemeris`; kernels
downloaded there are found automatically.

| File | Purpose |
|---|---|
| `short_arc.py` | fetches observations, scans distance and radial speed, computes the entry |
| `check_known.py` | compares the computed motion with JPL Horizons |
| `observations/C4755C1.txt` | the four observations of C4755C1, from the Minor Planet Center |

This is a tutorial, not a warning service. For real objects see JPL Scout and ESA Meerkat.

Code: MIT licence. Observations: IAU Minor Planet Center, freely available to the public.
