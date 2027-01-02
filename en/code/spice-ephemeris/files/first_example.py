"""The Moon over Tokyo: the shortest useful SPICE ephemeris. Run get_kernels.py and make_sites.py first."""
import numpy as np
import spiceypy as sp

for name in ("naif0012.tls", "de442s.bsp", "earth_latest_high_prec.bpc", "sites.tf", "sites.bsp"):
    sp.furnsh("kernels/" + name)

et = sp.str2et("2027-01-15 12:00 UTC")
p, light_time = sp.spkpos("MOON", et, "TOKYO_TOPO", "CN+S", "TOKYO")
distance, azimuth, altitude = sp.recazl(p, False, True)

print(f"azimuth {np.degrees(azimuth):.4f}, altitude {np.degrees(altitude):.4f}, distance {distance:.0f} km")
