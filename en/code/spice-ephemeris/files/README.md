# Ephemerides for a site on Earth with NAIF SPICE

Python scripts that compute where the Sun, Moon, planets and minor planets stand in the sky of a place on Earth,
including rise, transit and set. 327 places worldwide are ready to use, and your own can be added.
Tutorial: https://year-in-the-sky.github.io/en/code/

    pip install -r requirements.txt
    python get_kernels.py                                   # once, about 70 MB from NAIF
    python make_sites.py                                    # sites.csv -> kernels/sites.tf, kernels/sites.bsp
    python first_example.py
    python ephemeris.py TOKYO "2027-01-15 21:00" --local
    python ephemeris.py TOKYO 2027-01-15 --events

| File | Purpose |
|---|---|
| `get_kernels.py` | downloads the kernels from NAIF |
| `sites.csv` | places: name, title, country, latitude, longitude, height, time zone |
| `make_sites.py` | builds the site kernels from the table |
| `first_example.py` | the shortest useful program |
| `ephemeris.py` | positions, refraction, rise, transit and set |
| `get_asteroid_spk.py` | fetches orbits of minor planets from JPL Horizons |
| `check_horizons.py` | compares everything with JPL Horizons |

Code: MIT licence. Place names and coordinates in `sites.csv`: mostly GeoNames (geonames.org), CC BY 4.0;
observatories and dark-sky sites were added by hand. The kernels are NASA/JPL products and are not included.
