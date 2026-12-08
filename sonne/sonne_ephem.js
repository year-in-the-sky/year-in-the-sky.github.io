// Sonnenephemeride fuer die Seite /sonne/: Sonnenort (Meeus Kap. 25, niedrige Genauigkeit), physische Ephemeride
// P, B0, L0 (Meeus Kap. 29), Carrington-Rotation, Hoehe/Azimut und parallaktischer Winkel fuer einen Beobachtungsort.
// Ohne DOM; laeuft auch in Node (Pruefung gegen SunPy: build/site/pruefung_sonne.py).
(function (wurzel) {
  'use strict';
  const RAD = Math.PI / 180;
  const n360 = x => ((x % 360) + 360) % 360;
  const DT_S = 69.5;                            // Delta T 2026 (s); wirkt auf L0 nur mit ~0,01°

  function jd(d) { return d.getTime() / 864e5 + 2440587.5; }

  function ephem(datum) {
    const JD = jd(datum), JDE = JD + DT_S / 86400, T = (JDE - 2451545) / 36525;
    // Sonne: geometrische Laenge, Anomalie, Abstand
    const Ls = n360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
    const M = n360(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M * RAD)
            + (0.019993 - 0.000101 * T) * Math.sin(2 * M * RAD) + 0.000289 * Math.sin(3 * M * RAD);
    const sonne = Ls + C, nu = M + C, e = 0.016708634 - 0.000042037 * T;
    const R = 1.000001018 * (1 - e * e) / (1 + e * Math.cos(nu * RAD));
    const Om = 125.04452 - 1934.136261 * T;
    const dpsi = -0.00478 * Math.sin(Om * RAD), deps = 0.00256 * Math.cos(Om * RAD);
    const lam = sonne - 20.4898 / 3600 / R;        // mit Aberration, ohne Nutation (fuer die heliographischen Groessen)
    const lamApp = lam + dpsi;                     // scheinbare Laenge (mit Nutation)
    const eps = 23.4392911 - 0.0130042 * T + deps; // wahre Schiefe
    // Rektaszension, Deklination (scheinbar, geozentrisch)
    const ra = n360(Math.atan2(Math.cos(eps * RAD) * Math.sin(lamApp * RAD), Math.cos(lamApp * RAD)) / RAD);
    const dec = Math.asin(Math.sin(eps * RAD) * Math.sin(lamApp * RAD)) / RAD;
    // Meeus Kap. 29
    const theta = (JDE - 2398220) * 360 / 25.38;
    const I = 7.25, K = 73.6667 + 1.3958333 * (JDE - 2396758) / 36525;
    const x = Math.atan(-Math.cos(lamApp * RAD) * Math.tan(eps * RAD)) / RAD;
    const y = Math.atan(-Math.cos((lam - K) * RAD) * Math.tan(I * RAD)) / RAD;
    const P = x + y;
    const B0 = Math.asin(Math.sin((lam - K) * RAD) * Math.sin(I * RAD)) / RAD;
    const eta = Math.atan2(-Math.sin((lam - K) * RAD) * Math.cos(I * RAD), -Math.cos((lam - K) * RAD)) / RAD;
    const L0 = n360(eta - theta);
    // Carrington-Rotation: Naeherung ueber die mittlere synodische Periode, Bruchteil aus L0
    const c = (JDE - 2398140.227) / 27.2752316;
    const CR = Math.round(c - (360 - L0) / 360);
    const radiusBogensek = 959.63 / R;
    return {jd: JD, P, B0, L0, R, ra, dec, eps, CR, radius: radiusBogensek};
}

  // Ort: lat, lon in Grad (Ost positiv). Liefert Hoehe, Azimut (von Nord ueber Ost), Stundenwinkel, parallakt. Winkel q
  function ort(datum, lat, lon, e) {
    e = e || ephem(datum);
    const JD = e.jd, T = (JD - 2451545) / 36525;
    const gmst = n360(280.46061837 + 360.98564736629 * (JD - 2451545) + 0.000387933 * T * T);
    const H = n360(gmst + lon - e.ra);           // Stundenwinkel (Grad), 0 = Meridian, > 180 = Osten
    const h = H * RAD, f = lat * RAD, d = e.dec * RAD;
    const hoehe = Math.asin(Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(h)) / RAD;
    const az = n360(Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(f) - Math.tan(d) * Math.cos(f)) / RAD + 180);
    const q = Math.atan2(Math.sin(h), Math.tan(f) * Math.cos(d) - Math.sin(d) * Math.cos(h)) / RAD;
    return {H: H > 180 ? H - 360 : H, hoehe, az, q};
  }

  const API = {ephem, ort, jd};
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else wurzel.SONNE_EPHEM = API;
})(typeof window !== 'undefined' ? window : this);
