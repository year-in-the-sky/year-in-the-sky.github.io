/*
 * himmel.js - interaktive Himmelsansicht fuer Year in the Sky (SVG, Vanilla-JS, keine Fremdbibliothek)
 *
 *   const h = new HimmelAnsicht(svgElement, daten, {ort, orte, zeit, ansicht, az, alt, sprache, objekt});
 *     ort: {name, lat, lon, h, tz} (frei) oder id/Kuerzel aus orte; orte: Inhalt von data/orte.json (Standard dessen
 *     "standard", ohne Liste Kiel/KIELSTW); az/alt: Blickrichtung der Horizontansicht (az allein schaltet auf Horizont)
 *   h.setzeOrt({name, lat, lon, h, tz});   h.waehleOrt('kiel');  h.setzeZeit(msUTC);  h.setzeAnsicht('ganzhimmel'|'horizont'|'karte')
 *   h.setzeBlick(az, alt); h.blick()       h.setzeSprache('de'|'en');  h.setzeObjekt(name);  h.tippe(clientX, clientY)
 *   h.optionen.grenzen = true; h.zeichne() h.optionen.deepsky = false  Messier-Ebene aus (OpenNGC CC BY-SA 4.0)
 *   h.optionen.radianten = false           Meteor-Radianten aus
 *   h.optionen.milch = false               Milchstrasse aus (sternkatalog.json "milchstrasse", d3-celestial BSD-3-Clause)
 *   h.setzePolarlicht([{lat, lon, baender: [{von, bis, band: [[az, lo, hi], ...], art, text}]}])  geschaetztes
 *     Polarlicht-Band (aus /sat/polarlicht.json); gezeigt mit h.optionen.polarlicht = true (Adresse: &polarlicht=1),
 *     nur in Horizont-/Ganzhimmelansicht, fuer einen Ort nahe (< 1 Grad) und eine Zeit innerhalb eines Bandes
 *   Radianten aktiver Meteorstroeme (sternkatalog.json "meteore", IMO, mit Drift) in Horizont- und Ganzhimmelansicht;
 *   Horizontsilhouette (Huegel, Baeume, Haeuser, nur angedeutet) in der Horizontansicht
 *   h.adresse()                            Suchteil der Adresse fuer replaceState (t, ort|lat/lon/tz, az/alt, ansicht)
 *   HimmelAnsicht.ausAdresse(location.search, orte)  -> Optionen fuer den Konstruktor
 *   HimmelAnsicht.laden({katalog, bahnen, orte})     -> Promise der Daten (fetch der Kompaktdateien)
 *   HimmelAnsicht.steuerung(container, h)  baut Ort-, Datums- und Zeitregler (lokale Zeit der gewaehlten Zone)
 *   HimmelAnsicht.lokalNachUtc(j, m, t, std, min, tz)  Wandzeit -> ms UTC (Sommerzeit ueber Intl)
 *   HimmelAnsicht.orteZusammen(orte, weltorte)       orte.json + weltorte.json (Ortssuche in der Steuerung)
 *   HimmelAnsicht.zonenUrl = ".../zonenpunkte.json"; await HimmelAnsicht.zoneErgaenzen(opt)  Zone fuer freie Koordinaten
 *
 * daten, eine von zwei Formen:
 *   kompakt {katalog, bahnen[, orte]}: sternkatalog.json (sternkatalog.py, J2000; hier auf das Datum der Jahresmitte
 *     praezediert) + bahnen_<J>.json (bahnen.py, grobes Raster, kubisch interpoliert), zusammen ~170 KB je Jahr
 *   voll: JSON aus build/tools/himmel/export.py (Aequinoktium des Datums zur Jahresmitte, mit Kometen/Kleinplaneten).
 * Rechnung wie himmel/kern.py, vereinfacht: Sternzeit IAU 2006, Nutation in Laenge (Hauptterm), WGS84-Ort,
 * topozentrische Korrektur fuer alle Koerper, Refraktion nach Saemundsson. Genauigkeit am Bildschirm < 1'.
 */
(function (global) {
  "use strict";
  const D2R = Math.PI / 180, R2D = 180 / Math.PI, NS = "http://www.w3.org/2000/svg";
  const TT_UTC = 69.184 / 86400;
  const ZOOM_MAX = 1500;
  // Ordner dieses Skripts (…/himmel/): dort liegen die DSS-Vorschaubilder dss/M001.jpg … (dss_vorschau.py)
  const BASIS = (typeof document !== "undefined" && document.currentScript && document.currentScript.src || "").replace(/[^/?#]*([?#].*)?$/, "");
  let DSS_INFO = null;                    // dss/dss.json {quelle, objekte: {m: {fov, b, h[, quelle]}}}, einmal geladen
  if (BASIS && typeof fetch !== "undefined")
    fetch(BASIS + "dss/dss.json").then(a => a.ok ? a.json() : null).then(j => { DSS_INFO = j; }).catch(() => {});
  const HIPS2FITS = "https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2FDSS2%2Fcolor&projection=TAN&coordsys=icrs&format=jpg";                 // bis etwa 0,05 Grad Bildbreite (Teleskop- und Kamerafelder)
  // Standardgeraet: Okular (Teleskop- und Okularbrennweite in mm, Eigengesichtsfeld in Grad) oder Kamera (Sensor in mm,
  // Brennweite = ft); Montierung parallaktisch (Polachse, Norden im Bild fest) oder azimutal (Feld dreht sich)
  const GERAET0 = { art: "okular", ft: 1200, fo: 25, af: 52, sb: 23.5, sh: 15.6, dr: 0, mo: "azimutal", bi: "seitenrichtig" };
  // Kreisfeld von d Grad, Norden oben (fuer &feld=): Okular mit Eigengesichtsfeld 100 d bei 1000/10 mm
  function feldGeraet(d) { return { art: "okular", ft: 1000, fo: 10, af: 100 * d, mo: "parallaktisch", bi: "seitenrichtig" }; }
  // Geraetevorlagen der Steuerung (auch fuer heute.js: HimmelAnsicht.VORLAGEN)
  const GERAET_VORLAGEN = {     // Sternwarte: Ritchey-Chretien 406/3250 (f/8) oben in der Liste
    v_stw_vf: { art: "kamera", ft: 3250, sb: 36, sh: 24, dr: 0, mo: "parallaktisch", bi: "seitenrichtig" },
    v_stw_apsc: { art: "kamera", ft: 3250, sb: 23.5, sh: 15.6, dr: 0, mo: "parallaktisch", bi: "seitenrichtig" },
    v_stw_canon: { art: "kamera", ft: 3250, sb: 22.3, sh: 14.9, dr: 0, mo: "parallaktisch", bi: "seitenrichtig" },
    v_stw_ok40: { art: "okular", ft: 3250, fo: 40, af: 70, mo: "parallaktisch", bi: "gespiegelt" },
    v_bino: { art: "okular", ft: 250, fo: 25, af: 65, mo: "azimutal", bi: "seitenrichtig" },
    v_dob: { art: "okular", ft: 1200, fo: 25, af: 52, mo: "azimutal", bi: "gedreht" }, v_dob2: { art: "okular", ft: 1200, fo: 10, af: 52, mo: "azimutal", bi: "gedreht" },
    v_refr: { art: "kamera", ft: 480, sb: 23.5, sh: 15.6, dr: 0, mo: "parallaktisch", bi: "seitenrichtig" },
    v_tele: { art: "kamera", ft: 300, sb: 36, sh: 24, dr: 0, mo: "parallaktisch", bi: "seitenrichtig" },
    v_sct: { art: "kamera", ft: 2032, sb: 5.6, sh: 3.2, dr: 0, mo: "azimutal", bi: "seitenrichtig" } };

  // ------------------------------------------------------------ Zeit und Zeitzonen
  function jdAusMs(ms) { return ms / 86400000 + 2440587.5; }
  const _fmt = {};
  function versatzMin(ms, tz) {          // Ortszeit minus UTC in Minuten zum Zeitpunkt ms
    if (!_fmt[tz]) _fmt[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric",
      month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const p = {};
    for (const x of _fmt[tz].formatToParts(new Date(ms))) p[x.type] = x.value;
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ms) / 60000);
  }
  // Wandzeit -> UTC. Doppelte Stunde (Ende der Sommerzeit): die erste, also noch Sommerzeit, in jeder Zone gleich
  // (wie referenz.py). Fehlende Stunde (Beginn): mit dem Versatz davor gelesen, 02:30 MEZ -> 03:30 MESZ.
  function lokalNachUtc(j, m, t, std, min, tz) {
    const w = Date.UTC(j, m - 1, t, std, min), tag = 86400000;
    const vor = versatzMin(w - tag, tz), offs = [vor, versatzMin(w, tz), versatzMin(w + tag, tz)];
    const gut = offs.map(o => w - o * 60000).filter((u, i) => versatzMin(u, tz) === offs[i]);
    return gut.length ? Math.min(...gut) : w - vor * 60000;
  }
  function wandzeit(ms, tz) {             // {j, m, t, std, min} in der Zone
    const d = new Date(ms + versatzMin(ms, tz) * 60000);
    return { j: d.getUTCFullYear(), m: d.getUTCMonth() + 1, t: d.getUTCDate(), std: d.getUTCHours(),
      min: d.getUTCMinutes() };
  }
  function utcText(min) {                // 540 -> "UTC+9", -210 -> "UTC−3:30", 0 -> "UTC"
    if (!min) return "UTC";
    const a = Math.abs(min), m = a % 60;
    return `UTC${min < 0 ? "−" : "+"}${Math.floor(a / 60)}${m ? ":" + String(m).padStart(2, "0") : ""}`;
  }
  function sommerzeit(ms, tz) {          // gilt gerade Sommerzeit? (Versatz groesser als der kleinere von Jan./Juli)
    const j = new Date(ms).getUTCFullYear();
    return versatzMin(ms, tz) > Math.min(versatzMin(Date.UTC(j, 0, 1), tz), versatzMin(Date.UTC(j, 6, 1), tz));
  }
  // Zonenkuerzel fuer die Anzeige: in Europa das gewohnte Kuerzel (MEZ, MESZ, BST); sonst Kuerzel mit UTC-Versatz
  // (JST gibt es nicht in allen Browsern, daher nur lateinische Kuerzel aus englischen Formaten: "HST (UTC−10)"),
  // ohne Kuerzel nur der Versatz, bei Sommerzeit mit Hinweis ("UTC−3 Sommerzeit")
  // gebraeuchliche Kuerzel, die Intl in englischen Formaten nicht liefert ("GMT+9" statt JST): [Normalzeit, Sommerzeit]
  const ZONEN_KUERZEL = { "Asia/Tokyo": ["JST"], "Asia/Seoul": ["KST"], "Asia/Shanghai": ["CST"], "Asia/Hong_Kong": ["HKT"],
    "Asia/Taipei": ["CST"], "Asia/Singapore": ["SGT"], "Asia/Kuala_Lumpur": ["MYT"], "Asia/Bangkok": ["ICT"], "Asia/Ho_Chi_Minh": ["ICT"],
    "Asia/Jakarta": ["WIB"], "Asia/Manila": ["PHT"], "Asia/Kolkata": ["IST"], "Asia/Kathmandu": ["NPT"], "Asia/Karachi": ["PKT"],
    "Asia/Dhaka": ["BST"], "Asia/Dubai": ["GST"], "Asia/Tehran": ["IRST"], "Asia/Jerusalem": ["IST", "IDT"], "Asia/Riyadh": ["AST"],
    "Asia/Almaty": ["ALMT"], "Asia/Tashkent": ["UZT"], "Asia/Ulaanbaatar": ["ULAT"], "Asia/Vladivostok": ["VLAT"],
    "Europe/Moscow": ["MSK"], "Europe/Istanbul": ["TRT"], "Africa/Cairo": ["EET", "EEST"], "Africa/Nairobi": ["EAT"],
    "Africa/Lagos": ["WAT"], "Africa/Johannesburg": ["SAST"], "Africa/Casablanca": ["WET", "WEST"],
    "America/Santiago": ["CLT", "CLST"], "America/Sao_Paulo": ["BRT"], "America/Argentina/Buenos_Aires": ["ART"],
    "America/Lima": ["PET"], "America/Bogota": ["COT"], "America/Caracas": ["VET"], "America/La_Paz": ["BOT"],
    "America/Montevideo": ["UYT"], "Pacific/Auckland": ["NZST", "NZDT"], "Pacific/Fiji": ["FJT"], "Atlantic/Canary": ["WET", "WEST"] };
  function zonenKuerzel(ms, tz, sprache) {
    let ab = null;
    if (PAKET[sprache]) return utcText(versatzMin(ms, tz));
    const zk = ZONEN_KUERZEL[tz];
    if (zk) { const v = utcText(versatzMin(ms, tz)), s = sommerzeit(ms, tz) && zk[1] ? zk[1] : zk[0]; return /^(Europe|Atlantic)\//.test(tz) ? s : `${s} (${v})`; }
    const loc = (sprache === "de" ? ["de-DE"] : []).concat(["en-US", "en-GB", "en-AU", "en-NZ", "en-IN", "en-ZA"]);
    try {
      for (const l of loc) {
        const p = new Intl.DateTimeFormat(l, { timeZone: tz, timeZoneName: "short" })
          .formatToParts(new Date(ms)).find(x => x.type === "timeZoneName");
        if (p && /^[A-Z]{2,5}$/.test(p.value) && p.value !== "GMT" && p.value !== "UTC") { ab = p.value; break; }
        if (p && /^(GMT|UTC)$/.test(p.value) && /^(Europe|Atlantic)\//.test(tz)) { ab = "GMT"; break; }
      }
    } catch (e) { return tz; }
    const v = utcText(versatzMin(ms, tz));
    if (ab && /^(Europe|Atlantic)\//.test(tz)) return ab;
    if (ab) return `${ab} (${v})`;
    return sommerzeit(ms, tz) ? `${v} ${sprache === "de" ? "Sommerzeit" : "DST"}` : v;
  }
  function zonenListe() {                // alle IANA-Zonen des Browsers, sonst eine Auswahl
    try { if (Intl.supportedValuesOf) return Intl.supportedValuesOf("timeZone").concat(["UTC"]); } catch (e) { /* alt */ }
    return ["Europe/Berlin", "Europe/London", "Europe/Vienna", "Europe/Zurich", "Europe/Paris", "Europe/Helsinki", "Atlantic/Reykjavik",
      "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Asia/Tokyo", "Australia/Sydney", "UTC"];
  }
  function zoneGueltig(tz) { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch (e) { return false; } }
  // Zone fuer freie Koordinaten: naechste Stadt aus zonenpunkte.json (weltorte_bauen.py, GeoNames: je 0,5 Grad die
  // groesste Stadt ab 15 000 Einwohnern, {zonen, p: [lat*10, lon*10, zone, ...]}); weiter als 600 km von jeder Stadt
  // (offene See, Antarktis) die nautische Zone Etc/GMT nach der Laenge. -> {tz, km, see}
  function zoneAus(lat, lon, zp) {
    let best = -1, bd = Infinity;
    const p = zp && zp.p || [], cl = Math.cos(lat * D2R);
    for (let i = 0; i + 2 < p.length; i += 3) {
      let dl = Math.abs(p[i + 1] / 10 - lon); if (dl > 180) dl = 360 - dl;
      const db = p[i] / 10 - lat, c = (cl + Math.cos(p[i] / 10 * D2R)) / 2, d = db * db + dl * dl * c * c;
      if (d < bd) { bd = d; best = i; }
    }
    const km = best < 0 ? Infinity : Math.sqrt(bd) * 111.2;
    if (km <= 600) return { tz: zp.zonen[p[best + 2]], km: Math.round(km), see: false };
    const h = Math.round(lon / 15);
    return { tz: h === 0 ? "UTC" : `Etc/GMT${h > 0 ? "-" : "+"}${Math.abs(h)}`, km: Math.round(km), see: true };
  }
  let _zonenpunkte = null;
  async function zoneFuer(lat, lon, url) {   // laedt zonenpunkte.json einmal (HimmelAnsicht.zonenUrl)
    url = url || HimmelAnsicht.zonenUrl;
    if (!url) return null;
    if (!_zonenpunkte) _zonenpunkte = fetch(url).then(r => r.ok ? r.json() : null).catch(() => null);
    const zp = await _zonenpunkte;
    if (!zp) { _zonenpunkte = null; return null; }
    const z = zoneAus(lat, lon, zp);
    return zoneGueltig(z.tz) ? z : null;
  }
  // Suchtext vergleichbar machen: klein, ohne Akzente, ß -> ss, ä -> a (auch "ae" wird gefunden, siehe suchSchluessel)
  function suchNorm(s) {
    return String(s || "").toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3099\u309a\u30fc\p{Script=Devanagari}\p{Script=Arabic}]+/gu, " ").trim();
  }

  // ------------------------------------------------------------ Astronomie
  function gast(jd) {                    // scheinbare Sternzeit Greenwich in Grad
    const du = jd - 2451545.0, T = (jd + TT_UTC - 2451545.0) / 36525;
    const era = 360 * ((0.7790572732640 + 0.00273781191135448 * du + du) % 1);
    const gmst = era + (0.014506 + 4612.156534 * T + 1.3915817 * T * T) / 3600;
    const om = (125.04452 - 1934.136261 * T) * D2R, ls = (280.4665 + 36000.7698 * T) * D2R;
    const dpsi = (-17.20 * Math.sin(om) - 1.32 * Math.sin(2 * ls)) / 3600;
    return ((gmst + dpsi * Math.cos(23.4393 * D2R)) % 360 + 360) % 360;
  }
  function refraktion(h) {                // Grad, fuer die wahre Hoehe
    if (h < -2) return 0;
    const hh = Math.max(h, -1.9);
    return 1.02 / Math.tan((hh + 10.3 / (hh + 5.11)) * D2R) / 60;
  }
  function beobachter(ort, lst) {         // geozentrischer Ortsvektor (km) im Aequatorsystem des Datums
    const a = 6378.137, f = 1 / 298.257223563, e2 = f * (2 - f), p = ort.lat * D2R;
    const n = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2), hk = (ort.h || 0) / 1000;
    const rxy = (n + hk) * Math.cos(p);
    return [rxy * Math.cos(lst * D2R), rxy * Math.sin(lst * D2R), (n * (1 - e2) + hk) * Math.sin(p)];
  }
  function azalt(ra, dec, lst, lat) {    // -> [az, alt] ohne Refraktion
    const H = (lst - ra) * D2R, d = dec * D2R, p = lat * D2R;
    const sd = Math.sin(d), cd = Math.cos(d), sp = Math.sin(p), cp = Math.cos(p), cH = Math.cos(H);
    const alt = Math.asin(sp * sd + cp * cd * cH) * R2D;
    const az = Math.atan2(-cd * Math.sin(H), sd * cp - cd * sp * cH) * R2D;
    return [(az + 360) % 360, alt];
  }
  function aequatorial(az, alt, lst, lat) {   // Umkehrung von azalt: [az, alt] -> [ra, dec] des Datums
    const A = az * D2R, h = alt * D2R, p = lat * D2R;
    const dec = Math.asin(Math.sin(p) * Math.sin(h) + Math.cos(p) * Math.cos(h) * Math.cos(A)) * R2D;
    const H = Math.atan2(-Math.cos(h) * Math.sin(A), Math.sin(h) * Math.cos(p) - Math.cos(h) * Math.sin(p) * Math.cos(A)) * R2D;
    return [((lst - H) % 360 + 360) % 360, dec];
  }
  function galaktisch(ra, dec) {          // -> [l, b] (Pol J2000; fuer Innen-Pruefungen, Ringe und Punkt im selben System)
    const a = (ra - 192.85948) * D2R, d = dec * D2R, g = 27.12825 * D2R;
    const b = Math.asin(Math.sin(d) * Math.sin(g) + Math.cos(d) * Math.cos(g) * Math.cos(a)) * R2D;
    const l = 122.93192 - Math.atan2(Math.cos(d) * Math.sin(a), Math.sin(d) * Math.cos(g) - Math.cos(d) * Math.sin(g) * Math.cos(a)) * R2D;
    return [(l % 360 + 360) % 360, b];
  }
  function innenMilch(stufe, l, b) {     // Gerade-Ungerade-Regel auf der Kugel: Strahl von (l, b) zum galaktischen Nordpol
    let drin = false;
    const w = x => ((x + 540) % 360) - 180;
    for (const r of stufe) {
      const g = r.g;
      for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
        const s1 = w(g[j][0] - l), s2 = w(g[i][0] - l);
        if ((s1 > 0) === (s2 > 0) || Math.abs(s1 - s2) > 180) continue;
        if (g[j][1] + (g[i][1] - g[j][1]) * (0 - s1) / (s2 - s1) > b) drin = !drin;
      }
    }
    return drin;
  }
  // Horizontsilhouette: Hoehe (Grad) je 0,1 Grad Azimut, sanfte Huegel mit Baumgruppen und einzelnen Haeusern,
  // fest (jeder Ort gleich), hoechstens gut 2 Grad, damit nichts Wichtiges dahinter verschwindet
  let PROFIL = null;
  function profil() {
    if (PROFIL) return PROFIL;
    const n = 3600, h = new Float32Array(n), ix = a => ((Math.round(a * 10) % n) + n) % n;
    const huegel = a => {
      const x = a * D2R;
      return Math.max(0.12, 0.65 + 0.35 * Math.sin(3 * x + 0.8) + 0.22 * Math.sin(7 * x + 2.1) + 0.1 * Math.sin(17 * x + 0.3)
        + 0.04 * Math.sin(43 * x + 1.7));
    };
    for (let i = 0; i < n; i++) h[i] = huegel(i / 10);
    // Baumgruppen [Mitte, Anzahl, Hoehe]: runde Kronen nebeneinander
    for (const [m, k, hh] of [[24, 5, 1.8], [63, 3, 1.5], [117, 6, 2.0], [201, 4, 1.7], [246, 7, 1.9], [307, 4, 1.6], [339, 3, 1.4]]) {
      // Gebuesch unter der Gruppe, damit die Kronen nicht als einzelne Saeulen dastehen
      const breite = (k - 1) * 0.8 + 1.6;
      for (let x = 0; x <= breite + 1e-6; x += 0.1) {
        const i = ix(m - 0.8 + x), y = huegel(m - 0.8 + x) + 0.5 * Math.sin(Math.PI * x / breite) ** 0.6;
        if (y > h[i]) h[i] = y;
      }
      for (let j = 0; j < k; j++) {
        const c = m + j * 0.8 + 0.2 * Math.sin(j * 2.3 + m), fuss = huegel(c);
        const rand = j === 0 || j === k - 1 ? 0.75 : 1;     // aussen etwas kleiner
        const t = hh * rand * (0.8 + 0.2 * Math.sin(j * 3.1 + m));
        if (j % 3 === 2) {                 // Nadelbaum: schmales Dreieck
          const r = 0.45;
          for (let x = -r; x <= r + 1e-6; x += 0.1) {
            const i = ix(c + x), y = fuss + 0.15 + (t * 1.15) * (1 - Math.abs(x) / r);
            if (y > h[i]) h[i] = y;
          }
          continue;
        }
        const r = 0.6 + 0.12 * Math.sin(j * 1.7 + m), rv = Math.min(t * 0.6, r * 0.95);   // Laubbaum: runde Krone
        for (let x = -r; x <= r + 1e-6; x += 0.1) {
          const i = ix(c + x), y = fuss + t - rv + rv * Math.sqrt(Math.max(0, 1 - (x / r) ** 2));
          if (y > h[i]) h[i] = y;
        }
      }
    }
    // Haeuser [Mitte, Breite, Wandhoehe]: Satteldach
    for (const [m, b, wh] of [[92.5, 2.0, 0.6], [95.4, 1.5, 0.5], [97.6, 1.8, 0.55], [157.5, 2.4, 0.7], [160.2, 0.6, 1.3], [284, 2.0, 0.55]]) {
      const fuss = Math.min(huegel(m - b / 2), huegel(m + b / 2)), turm = b < 0.8;
      for (let x = -b / 2; x <= b / 2 + 1e-6; x += 0.1) {
        const i = ix(m + x), y = fuss + wh + (turm ? 0.8 : 0.22 * b) * (1 - Math.abs(x) / (b / 2));
        if (y > h[i]) h[i] = y;
      }
    }
    return (PROFIL = h);
  }
  function winkel(ra1, d1, ra2, d2) {
    const a = d1 * D2R, b = d2 * D2R, c = (ra2 - ra1) * D2R;
    return Math.acos(Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(c))) * R2D;
  }
  const MONDNAMEN = {                    // Planetenmonde (tools/monde, NAIF-Namen)
    de: { IO: "Io", EUROPA: "Europa", GANYMEDE: "Ganymed", CALLISTO: "Kallisto", TETHYS: "Tethys", DIONE: "Dione",
      RHEA: "Rhea", TITAN: "Titan", IAPETUS: "Iapetus" },
    en: { IO: "Io", EUROPA: "Europa", GANYMEDE: "Ganymede", CALLISTO: "Callisto", TETHYS: "Tethys", DIONE: "Dione",
      RHEA: "Rhea", TITAN: "Titan", IAPETUS: "Iapetus" } };
  function lagrange4(y0, y1, y2, y3, f) {  // kubisch durch Stuetzstellen -1, 0, 1, 2; f relativ zu Stelle 0
    return (-f * (f - 1) * (f - 2) * y0 + 3 * (f + 1) * (f - 1) * (f - 2) * y1
      - 3 * (f + 1) * f * (f - 2) * y2 + (f + 1) * f * (f - 1) * y3) / 6;
  }
  function stelle(e, jd) {                // Interpolation einer Bahntabelle -> {ra, dec, d, mag} oder null
    const n = e.ra.length, x = (jd - e.t0) / e.dt;
    if (!(x >= 0 && x <= n - 1)) return null;
    let r;
    if (n >= 4) {                         // kubisch (4 Punkte); RA um Stelle i entfaltet
      const i = Math.max(1, Math.min(n - 3, Math.floor(x))), f = x - i, k = [i - 1, i, i + 1, i + 2];
      const a = k.map(j => e.ra[i] + ((e.ra[j] - e.ra[i] + 540) % 360) - 180);
      const w = arr => lagrange4(arr[k[0]], arr[k[1]], arr[k[2]], arr[k[3]], f);
      r = { ra: (lagrange4(a[0], a[1], a[2], a[3], f) % 360 + 360) % 360, dec: w(e.dec), d: w(e.d) };
    } else {                              // linear (kurze Tabellen)
      const i = Math.min(n - 2, Math.floor(x)), f = x - i, dra = ((e.ra[i + 1] - e.ra[i] + 540) % 360) - 180;
      r = { ra: (e.ra[i] + f * dra + 360) % 360, dec: e.dec[i] + f * (e.dec[i + 1] - e.dec[i]),
        d: e.d[i] + f * (e.d[i + 1] - e.d[i]) };
    }
    if (e.mag) {
      if (e.mdt) {                        // eigenes Raster (bahnen.py), linear
        const y = Math.max(0, Math.min(e.mag.length - 1, (jd - e.mt0) / e.mdt)), j = Math.min(e.mag.length - 2, Math.floor(y));
        r.mag = e.mag.length > 1 ? e.mag[j] + (y - j) * (e.mag[j + 1] - e.mag[j]) : e.mag[0];
      } else r.mag = e.mag[Math.min(e.mag.length - 1, Math.max(0, Math.round(jd - e.t0)))];
    }
    return r;
  }
  function j2000NachDatum(jd) {           // -> f(ra, dec) J2000 -> wahres Aequinoktium des Datums (Grad)
    const T = (jd + TT_UTC - 2451545.0) / 36525, as = D2R / 3600;  // Praezession IAU 1976, Nutation Hauptterme
    const ze = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * as;
    const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * as;
    const th = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * as;
    const cz = Math.cos(z), sz = Math.sin(z), ct = Math.cos(th), st = Math.sin(th), cZ = Math.cos(ze), sZ = Math.sin(ze);
    const P = [[cz * ct * cZ - sz * sZ, -cz * ct * sZ - sz * cZ, -cz * st],
      [sz * ct * cZ + cz * sZ, -sz * ct * sZ + cz * cZ, -sz * st], [st * cZ, -st * sZ, ct]];
    const om = (125.04452 - 1934.136261 * T) * D2R, L = (280.4665 + 36000.7698 * T) * D2R, Lm = (218.3165 + 481267.8813 * T) * D2R;
    const dpsi = (-17.20 * Math.sin(om) - 1.32 * Math.sin(2 * L) - 0.23 * Math.sin(2 * Lm) + 0.21 * Math.sin(2 * om)) * as;
    const deps = (9.20 * Math.cos(om) + 0.57 * Math.cos(2 * L) + 0.10 * Math.cos(2 * Lm) - 0.09 * Math.cos(2 * om)) * as;
    const eps = (23.439291 - 0.0130042 * T) * D2R + deps, ce = Math.cos(eps), se = Math.sin(eps);
    return (ra, dec) => {
      const a = ra * D2R, d = dec * D2R, v = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
      let [x, y, w] = P.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
      // Nutation: Drehung um dpsi um die Ekliptikachse und um deps um die x-Achse (erste Ordnung)
      const dx = -dpsi * (ce * y + se * w), dy = dpsi * ce * x - deps * w, dw = dpsi * se * x + deps * y;
      x += dx; y += dy; w += dw;
      return [((Math.atan2(y, x) * R2D) % 360 + 360) % 360, Math.asin(Math.max(-1, Math.min(1, w / Math.hypot(x, y, w)))) * R2D];
    };
  }
  function topo(p, ort, lst) {            // geozentrisch -> topozentrisch
    const c = Math.cos(p.dec * D2R), v = [p.d * c * Math.cos(p.ra * D2R), p.d * c * Math.sin(p.ra * D2R),
      p.d * Math.sin(p.dec * D2R)], o = beobachter(ort, lst);
    const w = [v[0] - o[0], v[1] - o[1], v[2] - o[2]], d = Math.hypot(w[0], w[1], w[2]);
    return { ra: (Math.atan2(w[1], w[0]) * R2D + 360) % 360, dec: Math.asin(w[2] / d) * R2D, d: d, mag: p.mag };
  }

  // ------------------------------------------------------------ Texte
  // Weitere Sprachen: HimmelAnsicht.sprachpaket(kennung, {locale, rtl, komma, r16, txt, htxt, dso, namen}); was fehlt, erscheint englisch.
  // namen: {"B:AND": Sternbild, "S:32349": Stern (Hipparcos), "M:31": Messier, "T:IO": Planetenmond, "R:GEM": Meteorstrom, "K:MARS": Koerper}
  const PAKET = {};
  const ortText = (o, sp) => o.name[sp] || (PAKET[sp] && ((PAKET[sp].orte || {})[o.id] || o.name.en)) || o.name.de;
  const eigen = (sp, k) => (PAKET[sp] && PAKET[sp].namen[k]) || "";
  const TXT = {
    de: { bildbreite: "Bildbreite", fotoQ: "Foto: DSS2 (STScI/NASA), CDS hips2fits", zenit: "Zenit", N: "N", NO: "NO", O: "O", SO: "SO", S: "S", SW: "SW", W: "W", NW: "NW", mag: "mag", hoehe: "Höhe",
      az: "Azimut", abstand: "Abstand", ae: "AE", unter: "unter dem Horizont", stern: "Stern", ekl: "Ekliptik",
      richtung: "Richtung", ueber: "über dem Horizont", hell: "Helligkeit", heller: "je kleiner, desto heller",
      koord: "Himmelskoordinaten", aeL: "Astronomische Einheiten", radiant: "Radiant der {n}", aktiv: "aktiv",
      zhr: "bis zu {z} Meteore je Stunde (ZHR, ideale Bedingungen)", ausbruch: "möglicher Ausbruch (Vorhersage)",
      radiantL: "Von diesem Punkt scheinen die Sternschnuppen des Stroms auszugehen; sie leuchten überall am Himmel auf.",
      mondVon: { JUPITER: "Mond des Jupiter", SATURN: "Mond des Saturn" }, vorScheibe: "zieht gerade vor der Planetenscheibe vorbei",
      bedeckt: "steht gerade hinter dem Mond (Bedeckung)", foto: "Foto: ", sTotal: "Totale Sonnenfinsternis", sTeil: "Sonnenfinsternis, {p} bedeckt",
      sTeilL: "Sonnenfinsternis: {p} der Sonnenscheibe bedeckt", mTotal: "Totale Mondfinsternis: ganz im Kernschatten der Erde",
      mTeil: "Partielle Mondfinsternis: zu {p} im Kernschatten", mHalb: "Halbschatten-Mondfinsternis: im Halbschatten der Erde, leicht abgedunkelt", km: "km" },
    en: { bildbreite: "image width", fotoQ: "Photo: DSS2 (STScI/NASA), CDS hips2fits", zenit: "Zenith", N: "N", NO: "NE", O: "E", SO: "SE", S: "S", SW: "SW", W: "W", NW: "NW", mag: "mag", hoehe: "Altitude",
      az: "Azimuth", abstand: "Distance", ae: "au", unter: "below the horizon", stern: "Star", ekl: "Ecliptic",
      richtung: "Direction", ueber: "above the horizon", hell: "Brightness", heller: "smaller is brighter",
      koord: "Sky coordinates", aeL: "astronomical units", radiant: "{n} radiant", aktiv: "active",
      zhr: "up to {z} meteors per hour (ZHR, ideal conditions)", ausbruch: "possible outburst (prediction)",
      radiantL: "The shower's meteors seem to come from this point; they appear all over the sky.",
      mondVon: { JUPITER: "Moon of Jupiter", SATURN: "Moon of Saturn" }, vorScheibe: "now passing in front of the planet's disk",
      bedeckt: "currently hidden behind the Moon (occultation)", foto: "Photo: ", sTotal: "Total solar eclipse", sTeil: "Solar eclipse, {p} covered",
      sTeilL: "Solar eclipse: {p} of the Sun's disk covered", mTotal: "Total lunar eclipse: fully in Earth's umbra",
      mTeil: "Partial lunar eclipse: {p} in Earth's umbra", mHalb: "Penumbral lunar eclipse: in Earth's penumbra, slightly dimmed", km: "km" }
  };
  const DSO_TXT = {                     // Deep-Sky-Typen wie kataloge.DSO_TYP (export.py: deepsky)
    de: { G: "Galaxie", OC: "offener Sternhaufen", GC: "Kugelsternhaufen", NB: "Nebel", CN: "Sternhaufen mit Nebel",
      PN: "planetarischer Nebel", AS: "Sterngruppe" },
    en: { G: "galaxy", OC: "open cluster", GC: "globular cluster", NB: "nebula", CN: "cluster with nebula",
      PN: "planetary nebula", AS: "asterism" }
  };
  // gebraeuchliche Namen bekannter Messier-Objekte (OpenNGC hat nur englische, und nicht fuer alle)
  const MESSIER_NAMEN = {
    1: ["Krebsnebel", "Crab Nebula"], 6: ["Schmetterlingshaufen", "Butterfly Cluster"], 7: ["Ptolemäus-Haufen", "Ptolemy Cluster"],
    8: ["Lagunennebel", "Lagoon Nebula"], 11: ["Wildentenhaufen", "Wild Duck Cluster"], 13: ["Herkuleshaufen", "Hercules Cluster"],
    16: ["Adlernebel", "Eagle Nebula"], 17: ["Omeganebel", "Omega Nebula"], 20: ["Trifidnebel", "Trifid Nebula"],
    24: ["Schütze-Sternwolke", "Sagittarius Star Cloud"], 27: ["Hantelnebel", "Dumbbell Nebula"],
    31: ["Andromedagalaxie", "Andromeda Galaxy"], 33: ["Dreiecksgalaxie", "Triangulum Galaxy"], 42: ["Orionnebel", "Orion Nebula"],
    43: ["De Mairans Nebel", "De Mairan's Nebula"], 44: ["Praesepe (Krippe)", "Beehive Cluster"], 45: ["Plejaden", "Pleiades"],
    51: ["Whirlpool-Galaxie", "Whirlpool Galaxy"], 57: ["Ringnebel", "Ring Nebula"], 63: ["Sonnenblumengalaxie", "Sunflower Galaxy"],
    64: ["Black-Eye-Galaxie", "Black Eye Galaxy"], 76: ["Kleiner Hantelnebel", "Little Dumbbell Nebula"],
    81: ["Bodes Galaxie", "Bode's Galaxy"], 82: ["Zigarrengalaxie", "Cigar Galaxy"], 83: ["Südliche Feuerradgalaxie", "Southern Pinwheel Galaxy"],
    87: ["Virgo A", "Virgo A"], 97: ["Eulennebel", "Owl Nebula"], 101: ["Feuerradgalaxie", "Pinwheel Galaxy"],
    104: ["Sombrerogalaxie", "Sombrero Galaxy"] };
  function messierName(o, sp, mitNummer) {   // deepsky-Eintrag -> "M 31 Andromedagalaxie" bzw. nur Name ("" ohne)
    const t = MESSIER_NAMEN[o[0]], n = eigen(sp, "M:" + o[0]) || (t ? t[sp === "de" ? 0 : 1] : sp === "de" ? "" : o[8] || "");
    return mitNummer ? "M " + o[0] + (n ? " " + n : "") : n;
  }
  const HTXT = {                        // Hinweise, Knoepfe und Legende der Ansicht
    de: { laedt: "Bahndaten {j} werden geladen …", fehlt: "Für {j} liegen keine Bahndaten vor: Sonne, Mond und Planeten fehlen (verfügbar 2026–2040).",
      strg: "Zum Zoomen Strg + Mausrad oder die Knöpfe + und − verwenden", zu: "Schließen", rein: "Vergrößern", raus: "Verkleinern", zurueck: "Ansicht zurücksetzen",
      legende: "Legende", sterne: "Sterne, Punktgröße nach Helligkeit", planet: "Sonne, Mond (mit Lichtgestalt) und Planeten",
      ekl: "Ekliptik: scheinbare Bahn der Sonne, nahe ihr laufen Mond und Planeten", netzH: "Höhenkreise alle 10° und Richtungslinien (Azimut)",
      netzA: "Netz der Himmelskoordinaten: senkrecht Rektaszension (Stunden), waagrecht Deklination (Grad)",
      ganz: "Ganzer Himmel: Mitte = Zenit (senkrecht über dir), Kreisrand = Horizont. Karte über den Kopf halten und nach Norden ausrichten – dann liegt Osten links.",
      hor: "Horizont: Blick in eine Richtung wie aus dem Fenster; unten der Boden, am Horizont die Himmelsrichtungen.",
      karte: "Aufsuchkarte: Ausschnitt um das gewählte Objekt, Norden oben, Osten links (wie am Himmel gesehen).", ziel: "gewähltes Objekt der Aufsuchkarte", linien: "Sternbildfiguren", grenzen: "Sternbildgrenzen",
      milch: "Milchstraße (nur bei dunklem Himmel)", radiant: "Radiant eines gerade aktiven Meteorstroms: von hier scheinen die Sternschnuppen zu kommen",
      huegel: "Landschaft am Horizont (nur angedeutet, nicht ortsgetreu)",
      polar: "Polarlicht: geschätzter Bereich, in dem es zu suchen ist (Richtung etwa ±10°, Höhe ±5–10°); Farbe und Helligkeit sind nicht der wirkliche Anblick", polarText: "Polarlicht (Schätzung)",
      monde: "Monde von Jupiter und Saturn: erscheinen beim Heranzoomen an den Planeten, Abstände maßstabsgerecht; schwarzer Punkt = Schatten eines Mondes auf der Scheibe",
      messier: "Messier-Objekte:", klick: "Klick oder Tipp auf ein Objekt zeigt Helligkeit, Richtung (Azimut) und Höhe über dem Horizont. Ziehen verschiebt, Strg + Mausrad, zwei Finger oder + / − zoomen.",
      dso: { G: "Galaxie", OC: "offener Sternhaufen", GC: "Kugelsternhaufen", NB: "Nebel", PN: "planetarischer Nebel" },
      feldOk: "Gesichtsfeld {d}, {v}-fach.", feldKam: "Bildfeld {b} × {h}.",
      drehAz: "Azimutal: Himmelsnorden ist im Bild um {q}° {s} gedreht; das Feld dreht sich um {r}° je Minute.",
      drehPar: "Parallaktisch: Himmelsnorden bleibt im Bild fest (Feld gegen den Horizont um {q}° geneigt).",
      durchOben: "Blick durchs Gerät: oben ist {o}.", oZenit: "der Zenit", oNord: "Himmelsnorden",
      biG: " Bild seitenverkehrt (Zenitspiegel).", durchUnten: "Blick durchs Gerät, Bild um 180° gedreht: unten ist {o}.",
      durch: "Blick durchs Gerät: nur der Ausschnitt im Okular bzw. auf dem Kamerasensor, gedreht wie im Gerät: azimutal zeigt der Zenit nach oben, parallaktisch der Himmelsnorden; bei 180°-Umkehr (Newton) nach unten, mit Zenitspiegel seitenverkehrt. Kompass unten links: N Himmelsnorden, O Osten, Zenit.",
      westl: "nach links", oestl: "nach rechts", auswahl: "ausgewählt", fov: "Gesichtsfeld: dieser Ausschnitt passt ins Okular bzw. auf den Kamerasensor; innen der Ring um das ausgewählte Objekt; N = Himmelsnorden",
      massstab: "Maßstab" },
    en: { laedt: "Loading orbit data for {j} …", fehlt: "No orbit data for {j}: Sun, Moon and planets are missing (available 2026–2040).",
      strg: "To zoom use Ctrl + mouse wheel or the + and − buttons", zu: "Close", rein: "Zoom in", raus: "Zoom out", zurueck: "Reset view",
      legende: "Legend", sterne: "Stars, dot size by brightness", planet: "Sun, Moon (with phase) and planets",
      ekl: "Ecliptic: apparent path of the Sun; Moon and planets stay close to it", netzH: "Altitude circles every 10° and azimuth lines",
      netzA: "Sky coordinate grid: vertical lines right ascension (hours), horizontal lines declination (degrees)",
      ganz: "Whole sky: centre = zenith (straight overhead), rim = horizon. Hold the map overhead and turn it to the north – east is then on the left.",
      hor: "Horizon: looking one way as through a window; ground at the bottom, compass points along the horizon.",
      karte: "Finder chart: field around the selected object, north up, east left (as seen in the sky).", ziel: "selected object of the finder chart", linien: "Constellation figures", grenzen: "Constellation boundaries",
      milch: "Milky Way (dark sky only)", radiant: "Radiant of an active meteor shower: the meteors seem to come from here",
      huegel: "Horizon landscape (schematic, not the real view from this place)",
      polar: "Aurora: estimated area where to look (direction about ±10°, height ±5–10°); colour and brightness are not what you will actually see", polarText: "Aurora (estimate)",
      monde: "Moons of Jupiter and Saturn: appear when you zoom in on the planet, distances to scale; black dot = shadow of a moon on the disk",
      messier: "Messier objects:", klick: "Click or tap an object for its brightness, direction (azimuth) and altitude above the horizon. Drag to pan; Ctrl + mouse wheel, two fingers or + / − to zoom.",
      dso: { G: "galaxy", OC: "open cluster", GC: "globular cluster", NB: "nebula", PN: "planetary nebula" },
      feldOk: "Field of view {d}, {v}×.", feldKam: "Field {b} × {h}.",
      drehAz: "Alt-azimuth: celestial north is turned {q}° {s} in the field; the field rotates {r}° per minute.",
      drehPar: "Equatorial: celestial north stays fixed in the field (field tilted {q}° against the horizon).",
      durchOben: "View through the device: up is {o}.", oZenit: "the zenith", oNord: "celestial north",
      biG: " Image mirrored (star diagonal).", durchUnten: "View through the device, image rotated 180°: {o} is down.",
      durch: "View through the device: only what fits into the eyepiece or onto the camera sensor, turned as in the device: alt-azimuth puts the zenith up, equatorial puts celestial north up; with 180° inversion (Newtonian) down, with a star diagonal mirrored. Compass bottom left: N celestial north, E east, zenith.",
      westl: "to the left", oestl: "to the right", auswahl: "selected", fov: "Field of view: this is what fits into the eyepiece or onto the camera sensor; inside, the ring around the selected object; N = celestial north",
      massstab: "Scale" }
  };
  function richtung16(az, sp) {           // Azimut -> Himmelsrichtung (16 Striche)
    const de = ["N", "NNO", "NO", "ONO", "O", "OSO", "SO", "SSO", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    const en = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return ((PAKET[sp] && PAKET[sp].r16) || (sp === "de" ? de : en))[Math.round(((az % 360) + 360) % 360 / 22.5) % 16];
  }
  function zahl(v, n, sp) { const s = v.toFixed(n).replace("-", "−"); return sp === "de" || (PAKET[sp] && PAKET[sp].komma) ? s.replace(".", ",") : s; }
  function hms(ra, sp) { const h = ra / 15, m = (h - Math.floor(h)) * 60; return `${Math.floor(h)}h ${zahl(m, 1, sp)}m`; }
  function gms(d, sp) {
    const s = d < 0 ? "−" : "+", a = Math.abs(d), g = Math.floor(a), m = Math.round((a - g) * 60);
    return `${s}${m === 60 ? g + 1 : g}° ${m === 60 ? 0 : m}′`;
  }
  function el(tag, attr, eltern) {
    const e = document.createElementNS(NS, tag);
    for (const k in attr) e.setAttribute(k, attr[k]);
    if (eltern) eltern.appendChild(e);
    return e;
  }

  // ------------------------------------------------------------ Daten und Orte
  const KIEL = { id: "kiel", kuerzel: "KIELSTW", name: { de: "Kiel", en: "Kiel" }, lat: 54.3333, lon: 10.1803, h: 20,
    tz: "Europe/Berlin" };                // wie data/orte.json (KIELSTW), falls keine Ortsliste da ist
  function ortNorm(o) {                   // [name, lat, lon, h, tz] | orte.json-Eintrag | {name, lat, lon, h, tz}
    if (Array.isArray(o)) return { id: String(o[0]).toLowerCase(), kuerzel: "", name: { de: o[0], en: o[0] }, lat: +o[1], lon: +o[2],
      h: +(o[3] || 0), tz: o[4] || "Europe/Berlin" };
    const nm = typeof o.name === "object" && o.name ? o.name : null;
    // Anzeige: name_* aus orte.json ("Kiel"; "STW Kiel" war fuer Besucher unverstaendlich), sonst kurz_*, lang_*
    const de = o.name_de || o.kurz_de || o.lang_de || (nm ? nm.de : o.name) || o.kurz || o.id || "";
    const en = o.name_en || o.kurz_en || o.lang_en || (nm ? nm.en : "") || de;
    const tz = o.tz || o.zeitzone || "Europe/Berlin";
    // land (ISO) und gruppe (de, stw, eu, as, af, na, sa, oc) aus weltorte.json; Orte aus orte.json ohne Angabe:
    // Zone Europe/Berlin -> Deutschland
    const land = o.land || (tz === "Europe/Berlin" ? "DE" : "");
    return { id: String(o.id || de).toLowerCase(), kuerzel: o.kuerzel || "", name: { de: de, en: en },
      lat: +(o.lat ?? o.breite), lon: +(o.lon ?? o.laenge), h: +(o.hoehe ?? o.h ?? 0), tz: tz,
      land: land, gruppe: o.gruppe || (land === "DE" ? "de" : "") };
  }
  // orte.json ({standard, orte}) und weltorte.json ({orte}) zu einer Liste; Eintraege aus orte.json gehen vor
  function orteZusammen(orte, welt) {
    const a = orte ? (Array.isArray(orte) ? orte : orte.orte || []) : [], ids = new Set(a.map(o => String(o.id || "").toLowerCase()));
    const b = welt ? (Array.isArray(welt) ? welt : welt.orte || []) : [];
    return { standard: orte && !Array.isArray(orte) ? orte.standard : undefined,
      orte: a.concat(b.filter(o => !ids.has(String(o.id || "").toLowerCase()))) };
  }
  function orteNorm(q) {                  // orte.json ({standard, orte}) oder Liste -> {liste, standard}
    if (!q) return { liste: [KIEL], standard: KIEL };
    const roh = Array.isArray(q) ? q : (q.orte || []), liste = roh.map(ortNorm).filter(o => isFinite(o.lat) && isFinite(o.lon));
    if (!liste.length) liste.push(KIEL);
    const s = !Array.isArray(q) && q.standard ? String(q.standard).toLowerCase() : null;
    return { liste: liste, standard: (s && findeOrt(liste, s)) || liste[0] };
  }
  function findeOrt(liste, k) {           // id ("kiel") oder Kuerzel ("KIELSTW")
    if (!k) return null;
    k = String(k).toLowerCase();
    return liste.find(o => o.id === k || (o.kuerzel && o.kuerzel.toLowerCase() === k)) || null;
  }
  // Kompaktdaten (sternkatalog.json J2000 + bahnen_<J>.json) -> Arbeitsform wie export.py (Aequinoktium des Datums)
  function datenAus(katalog, bahnen, orte) {
    const jahr = bahnen.jahr, jdm = jdAusMs(Date.UTC(jahr, 6, 2)), f = j2000NachDatum(jdm);
    const s = katalog.sterne, n = s.felder ? s.felder.length : 5, d = s.d || s, sterne = [];
    for (let i = 0; i + n <= d.length; i += n) {
      const [ra, dec] = f(d[i], d[i + 1]);
      sterne.push([ra, dec, d[i + 2], d[i + 3], d[i + 4]]);
    }
    const namen = {};                     // katalog: [de, en, bayer] -> [de, bayer, en] (Arbeitsform [eigen, bayer])
    for (const k in katalog.namen || {}) { const x = katalog.namen[k]; namen[k] = x.length > 2 ? [x[0], x[2], x[1]] : x; }
    const um = pk => pk.map(p => f(p[0], p[1]));
    const ds = katalog.deepsky || bahnen.deepsky || null;
    // Milchstrasse: Ringe je Stufe, dazu galaktische Lage jedes Punkts fuer die Innen-Pruefung (_milchstrasse)
    const milch = (katalog.milchstrasse || []).map(st => st.map(r => {
      const p = um(r);
      return { p: p, g: p.map(q => galaktisch(q[0], q[1])) };
    }));
    // Meteorstroeme: {k, de, en, von, bis, zhr, p: [[MM-TT, ra, dec] des Datums]}
    const meteore = (katalog.meteore || []).map(m => ({ k: m[0], de: m[1], en: m[2], von: m[3], bis: m[4], zhr: m[5],
      p: m[6].map(x => [x[0]].concat(f(x[1], x[2]))), jahr: m[7] || null }));   // jahr: nur dann (Ausbruch)
    return { version: 2, jahr: jahr, vmax: katalog.vmax || 5.0, sterne: sterne, namen: namen, linien: katalog.linien || [],
      milch: milch.length ? milch : null, meteore: meteore.length ? meteore : null,
      bilder: (katalog.bilder || []).map(b => [b[0], b[1], b[2], um(b[3] || [])]), grenzen: (katalog.grenzen || []).map(um),
      deepsky: ds ? ds.map(o => { const [ra, dec] = f(o[2], o[3]); return [o[0], o[1], ra, dec].concat(o.slice(4)); }) : null,
      koerper: bahnen.koerper, objekte: bahnen.objekte || {}, orte: orte || null,
      quelle: [katalog.quelle, bahnen.quelle].filter(Boolean).join(" · ") };
  }

  // ------------------------------------------------------------ Ansicht
  class HimmelAnsicht {
    constructor(svg, daten, opt) {
      opt = opt || {};
      if (daten.katalog && daten.bahnen) daten = datenAus(daten.katalog, daten.bahnen, daten.orte);
      this.svg = svg; this.d = daten;
      this.sprache = opt.sprache || "de";
      const ol = orteNorm(opt.orte || daten.orte);
      this.orte = ol.liste;
      const o = (typeof opt.ort === "string" ? findeOrt(this.orte, opt.ort) : null) || ol.standard;
      this.ort = opt.ort && typeof opt.ort === "object" ? opt.ort :
        { id: o.id, name: ortText(o, this.sprache), lat: o.lat, lon: o.lon, h: o.h, tz: o.tz };
      // ohne ?t= "jetzt", wenn das Jahr passt oder nachgeladen werden kann (sonst 1. Maerz 21 Uhr des Datenjahrs)
      this.zeit = opt.zeit || (daten._bahnenUrl || new Date().getUTCFullYear() === daten.jahr ? Date.now() :
        lokalNachUtc(daten.jahr, 3, 1, 21, 0, this.ort.tz));
      this.legende = opt.legende !== false;
      if (opt.az != null && isFinite(opt.az)) this.lon0h = ((+opt.az % 360) + 360) % 360;
      if (opt.alt != null && isFinite(opt.alt)) this.lat0h = Math.max(-10, Math.min(89, +opt.alt));
      if (!opt.ansicht && this.lon0h != null) opt.ansicht = "horizont";
      this.optionen = Object.assign({ linien: true, grenzen: false, namen: true, raster: true, ekliptik: true,
        vmax: 6.0, deepsky: !(typeof window !== "undefined" && window.innerWidth < 600) }, opt.optionen || {});  // Handy: Messier aus
      this.objekt = opt.objekt || Object.keys(daten.objekte || {})[0] || "K:JUPITER";
      // Auswahl (Klick oder Suche): Ring, optional mitgefuehrt; Gesichtsfeld eines Geraets um das Objekt
      this.auswahl = opt.auswahl || null;
      this.folgen = !!opt.folgen;
      this.fov = !!opt.fov;
      this.durch = !!opt.durch && !!this.auswahl; this.dz = 1;
      this.dssFoto = opt.dssFoto !== false;
      this.fotoHg = !!opt.fotoHg;                   // Foto-Hintergrund der ganzen Karte (Mellinger bzw. DSS2, &foto=1)          // Foto (DSS2 farbig, CDS hips2fits) im Blick durchs Geraet   // Blick durchs Geraet (Maske, Drehung wie im Okular/Sensor)
      this.geraet = Object.assign({}, GERAET0, opt.geraet || {});
      this.feld = opt.feld || null;                  // &feld=<Grad>: Gesichtsfeld fuer den Blick durchs Geraet (heute.js)
      if (this.feld) this.geraet = Object.assign({}, this.geraet, feldGeraet(this.feld));
      if (this.auswahl && opt.ansicht === "karte") this.objekt = this.auswahl;
      this.hipIndex = new Map(daten.sterne.map((s, i) => [s[4], i]));
      this.beiAenderung = opt.beiAenderung || null;
      this._fehlt = new Set();
      this._baue();
      this._steckbrief(opt.hinweis);
      this._jahr();
      this.setzeAnsicht(this.durch ? "horizont" : opt.ansicht || "ganzhimmel");
    }

    // Bahndaten des Jahres der eingestellten Zeit nachladen (sonst fehlen Sonne, Mond und Planeten nach einem Jahreswechsel)
    _jahr() {
      const j = new Date(this.zeit).getUTCFullYear(), d = this.d, T = HTXT[this.sprache];
      if (j === d.jahr) { this._hinweis(""); return; }
      if (!d._bahnenUrl) return;                       // feste Daten (Jahresseiten)
      if (this._fehlt.has(j)) { this._hinweis(T.fehlt.replace("{j}", j)); return; }
      if (this._laedt === j) return;
      this._laedt = j;
      this._hinweis(T.laedt.replace("{j}", j));
      fetch(d._bahnenUrl.replace(/bahnen_\d{4}/, "bahnen_" + j)).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(b => {
          if (this._laedt !== j) return;
          this._laedt = null;
          d.koerper = b.koerper; d.objekte = b.objekte || {}; d.jahr = b.jahr || j;
          if (new Date(this.zeit).getUTCFullYear() === d.jahr) this._hinweis("");
          this.zeichne(); this._melde();
        }).catch(() => {
          if (this._laedt !== j) return;
          this._laedt = null; this._fehlt.add(j);
          if (new Date(this.zeit).getUTCFullYear() === j) this._hinweis(T.fehlt.replace("{j}", j));
        });
    }
    _texteUI() {                         // Beschriftung der Knoepfe und Legende in der aktuellen Sprache
      const T = HTXT[this.sprache];
      if (this.zk) for (const b of this.zk.children) { b.title = T[b.dataset.k]; b.setAttribute("aria-label", T[b.dataset.k]); }
      for (const e of [this.tip, this.leg]) if (e && PAKET[this.sprache]) e.dir = PAKET[this.sprache].rtl ? "rtl" : "ltr";
      if (!this.leg) return;
      const ic = (inhalt, w) => `<svg width="${w || 34}" height="18" viewBox="0 0 ${w || 34} 18" aria-hidden="true"><rect width="${w || 34}" height="18" rx="3" fill="#0a1022"/>${inhalt}</svg>`;
      const dso = {
        G: '<ellipse cx="17" cy="9" rx="7" ry="3.5" class="h-dso"/>',
        OC: '<circle cx="17" cy="9" r="5" class="h-dso h-dso-oc"/>',
        GC: '<circle cx="17" cy="9" r="5" class="h-dso"/><path d="M17 4V14M12 9H22" class="h-dso"/>',
        NB: '<rect x="12.5" y="4.5" width="9" height="9" class="h-dso"/>',
        PN: '<circle cx="17" cy="9" r="3.5" class="h-dso"/><path d="M17 3V5.5M17 12.5V15M11 9H13.5M20.5 9H23" class="h-dso"/>' };
      const zeile = (i, s) => `<li>${i}<span>${s}</span></li>`;
      const offen = this.leg.open;
      this.leg.innerHTML = `<summary>${T.legende}</summary><p>${T[this._durchJetzt ? "durch" : this.ansicht === "karte" ? "karte" : this.ansicht === "horizont" ? "hor" : "ganz"]}</p><ul>` +
        (this.ansicht === "karte" ? zeile(ic('<circle cx="17" cy="9" r="6.5" class="h-zielring"/>'), T.ziel) : "") +
        zeile(ic('<circle cx="6" cy="9" r="3.2" class="h-stern h-bv1"/><circle cx="15" cy="9" r="2.2" class="h-stern h-bv1"/><circle cx="23" cy="9" r="1.4" class="h-stern h-bv1"/><circle cx="29.5" cy="9" r="0.8" class="h-stern h-bv1"/>'), T.sterne) +
        zeile(ic('<circle cx="7" cy="9" r="4.5" class="h-sonne"/><circle cx="18" cy="9" r="4.5" class="h-mond-hell"/><circle cx="28" cy="9" r="3" class="h-planet"/>'), T.planet) +
        zeile(ic('<ellipse cx="17" cy="9" rx="9" ry="2.5" class="h-ring"/><circle cx="17" cy="9" r="4" class="h-planet"/><circle cx="16" cy="9" r="1.1" class="h-mondschatten"/><circle cx="3" cy="9" r="1.8" class="h-trabant"/><circle cx="31" cy="8" r="1.8" class="h-trabant"/>'), T.monde) +
        zeile(ic('<path d="M2 13L32 5" class="h-ekliptik"/>'), T.ekl) +
        zeile(ic('<path d="M2 13Q17 3 32 13M17 1V17" class="h-netz" fill="none"/>'), this.ansicht === "karte" ? T.netzA : T.netzH) +
        zeile(ic('<path d="M4 12L12 6L22 10L30 4" class="h-linie"/><circle cx="4" cy="12" r="1.5" class="h-stern h-bv1"/><circle cx="12" cy="6" r="1.5" class="h-stern h-bv1"/><circle cx="22" cy="10" r="1.5" class="h-stern h-bv1"/><circle cx="30" cy="4" r="1.5" class="h-stern h-bv1"/>'), T.linien) +
        (this.g && this.g.milch && this.g.milch.firstChild ? zeile(ic('<path d="M0 13C9 6 22 3 34 4V10C22 9 10 12 0 18Z" class="h-milch h-milch0"/><path d="M6 12C13 8 22 6 30 6V8C22 8 14 10 7 14Z" class="h-milch h-milch2"/>'), T.milch) : "") +
        (this.g && this.g.radiant && this.g.radiant.firstChild ? zeile(ic('<path d="M20 9A3 3 0 1 0 14 9A3 3 0 1 0 20 9M22.1 10.6L25.3 11.9M18.6 14.1L19.9 17.3M15.4 14.1L14.1 17.3M11.9 10.6L8.7 11.9M11.9 7.4L8.7 6.1M15.4 3.9L14.1 0.7M18.6 3.9L19.9 0.7M22.1 7.4L25.3 6.1" class="h-radiant"/>'), T.radiant) : "") +
        (this.g && this.g.polar && this.g.polar.firstChild ? zeile(ic('<path d="M0 17V12C8 6 26 6 34 12V17Z" class="h-polar"/>'), T.polar) : "") +
        (this.ansicht === "horizont" ? zeile(ic('<path d="M0 18V13C4 11 7 12 9 10C10 7 13 7 13 10C15 11 18 9 21 11V8L24 6L27 8V11C30 11 32 12 34 12V18Z" class="h-silhouette"/>'), T.huegel) : "") +
        (this.d.grenzen && this.d.grenzen.length ? zeile(ic('<path d="M2 9H32" class="h-grenze"/>'), T.grenzen) : "") +
        (this.fov ? zeile(ic('<circle cx="17" cy="9" r="7" class="h-fov"/><circle cx="17" cy="9" r="3" class="h-auswahl"/>'), T.fov) : "") +
        (this.d.deepsky ? `<li class="breit"><span>${T.messier}</span>` + Object.keys(dso).map(k => `<span class="paar">${ic(dso[k])}${T.dso[k]}</span>`).join("") + "</li>" : "") +
        `</ul><p>${T.klick}</p>`;
      this.leg.open = offen;
    }
    // Steckbrief (Adresse &hinweis=..., z. B. aus /heute/): bleibender Kasten unten links, schliessbar; nur Text
    _steckbrief(s) {
      this.steckbrief = s ? String(s).slice(0, 300) : null;
      if (!this.steckbrief || !this.svg.parentNode) return;
      const b = document.createElement("div"), t = document.createElement("span"), x = document.createElement("button");
      b.className = "himmel-steckbrief"; t.textContent = this.steckbrief;
      x.type = "button"; x.textContent = "×"; x.setAttribute("aria-label", HTXT[this.sprache].zu);
      x.addEventListener("click", () => { b.remove(); this.steckbrief = null; this._melde && this._melde(); });
      b.append(t, x); this.svg.parentNode.appendChild(b);
    }
    _hinweis(s) { if (this.hinw) { this.hinw.textContent = s; this.hinw.style.display = s ? "block" : "none"; } }

    _baue() {
      const s = this.svg;
      s.setAttribute("class", (s.getAttribute("class") || "") + " himmel");
      while (s.firstChild) s.removeChild(s.firstChild);
      this.g = {};
      for (const n of ["grund", "foto", "milch", "polar", "raster", "grenzen", "ekliptik", "linien", "deepsky", "spur", "sterne", "huegel",
        "radiant", "koerper", "zusatz", "boden", "feld", "text", "maske", "oben", "rand"]) this.g[n] = el("g", { class: "h-" + n }, s);
      this.tip = document.createElement("div");
      this.tip.className = "himmel-tip";
      this.tip.style.display = "none";
      (s.parentNode || document.body).appendChild(this.tip);
      this.tip.addEventListener("click", e => { if (e.target.classList.contains("h-tip-zu")) this.tip.style.display = "none"; });   // Schliessen am Handy
      if (s.parentNode && getComputedStyle(s.parentNode).position === "static") s.parentNode.style.position = "relative";
      // Maus: ziehen, Rad, Hover, Doppelklick
      const box = s.parentNode || document.body, T = () => HTXT[this.sprache];
      this.hinw = document.createElement("div");
      this.hinw.className = "himmel-hinweis"; this.hinw.style.display = "none"; this.hinw.setAttribute("role", "status");
      box.appendChild(this.hinw);
      // Zoom ueber Knoepfe (Mausrad nur mit Strg, sonst scrollt die Seite)
      this.zk = document.createElement("div");
      this.zk.className = "himmel-zoom";
      for (const [k, f] of [["rein", 1.5], ["raus", 1 / 1.5], ["zurueck", 0]]) {
        const b = document.createElement("button");
        b.type = "button"; b.dataset.k = k; b.textContent = k === "rein" ? "+" : k === "raus" ? "−" : "⟲";
        b.addEventListener("click", () => {
          if (!f) { this.setzeAnsicht(this.ansicht); return; }
          this._zoom({ clientX: null, faktor: f });
        });
        this.zk.appendChild(b);
      }
      box.appendChild(this.zk);
      if (this.legende && box.parentNode) {
        this.leg = document.createElement("details");
        this.leg.className = "himmel-legende himmel";   // "himmel": Farben der Zeichen wie in der Ansicht
        box.insertAdjacentElement("afterend", this.leg);
      }
      this._texteUI();
      // Zeiger: einer zieht, zwei zoomen (Pinch um die Mitte der Finger); gezeichnet wird hoechstens einmal je Frame (_bald)
      let zug = null, start = null, pinch = null;
      const pz = new Map(), abst = () => { const [a, b] = [...pz.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
      s.addEventListener("pointerdown", e => {
        pz.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { s.setPointerCapture(e.pointerId); } catch (x) { /* ohne Capture weiter */ }
        if (pz.size === 2) { pinch = { d: abst() || 1 }; zug = null; start = null; this.tip.style.display = "none"; }
        else if (pz.size === 1) { zug = { x: e.clientX, y: e.clientY }; start = zug; }
      });
      const los = e => {
        pz.delete(e.pointerId);
        if (pinch) { if (pz.size < 2) pinch = null; else pinch.d = abst() || 1; zug = null; start = null; return true; }
        return false;
      };
      s.addEventListener("pointercancel", e => { los(e); zug = null; start = null; });
      s.addEventListener("pointerup", e => {
        if (los(e)) return;
        const klick = start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6;
        zug = null; start = null;
        if (this._gedreht) { this._gedreht = false; this._melde(); }
        if (klick) {                                   // Klick oder Tipp: Angaben zum naechsten Objekt, und auswaehlen
          const t = this._hover(e);
          if (t && t.n) this.waehle(t.n);
        }
      });
      s.addEventListener("pointermove", e => {
        if (pz.has(e.pointerId)) pz.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch) {
          if (pz.size < 2) return;
          const d = abst(), [a, b] = [...pz.values()];
          if (d > 0) this._zoom({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2, faktor: d / pinch.d });
          pinch.d = d || pinch.d;
          return;
        }
        if (zug) {
          if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
          this._ziehe(e.clientX - zug.x, e.clientY - zug.y); zug = { x: e.clientX, y: e.clientY }; this.tip.style.display = "none";
        }
        else if (e.pointerType === "mouse") this._hover(e);
      });
      s.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") this.tip.style.display = "none"; });
      s.addEventListener("wheel", e => {
        if (!(e.ctrlKey || e.metaKey)) {               // Seite scrollen lassen, kurz zeigen, wie man zoomt
          this._hinweis(T().strg); clearTimeout(this._hz);
          this._hz = setTimeout(() => this._jahr() || (this.hinw.textContent === T().strg && this._hinweis("")), 1500);
          return;
        }
        e.preventDefault(); this._zoom(e);
      }, { passive: false });
      s.addEventListener("dblclick", () => this.setzeAnsicht(this.ansicht));
      this._ro = new ResizeObserver(() => this.zeichne());
      this._ro.observe(s);
    }

    // --- oeffentliche API
    setzeOrt(o) { this.ort = Object.assign({}, this.ort, o); this.zeichne(); this._melde(); }
    setzeZeit(ms) { this.zeit = ms; this._jahr(); this.zeichne(); this._melde(); }
    setzeSprache(sp) {
      this.sprache = sp; this._texteUI();
      const o = this.ort.id && findeOrt(this.orte, this.ort.id);
      if (o && o.lat === this.ort.lat && o.lon === this.ort.lon) this.ort.name = ortText(o, sp);
      this.zeichne(); this._melde();
    }
    _eigenname(n, hip) { return n ? (hip && eigen(this.sprache, "S:" + hip)) || (this.sprache !== "de" && n[2] ? n[2] : n[0]) : ""; }   // namen: [de, bayer, en?]
    waehleOrt(k) {                       // Ort der Liste ueber id oder Kuerzel; gleiche Wandzeit am neuen Ort
      const o = findeOrt(this.orte, k);
      if (!o) return false;
      const w = wandzeit(this.zeit, this.ort.tz);
      this.ort = { id: o.id, name: ortText(o, this.sprache), lat: o.lat, lon: o.lon, h: o.h, tz: o.tz };
      this.zeit = lokalNachUtc(w.j, w.m, w.t, w.std, w.min, o.tz);
      this.zeichne(); this._melde();
      return true;
    }
    blick() {                            // {ansicht, az, alt} (az/alt der Bildmitte in der Horizontansicht)
      return { ansicht: this.ansicht, az: this.ansicht === "horizont" ? this.lon0 : this.lon0h ?? null,
        alt: this.ansicht === "horizont" ? this.lat0 : this.lat0h ?? null };
    }
    setzeBlick(az, alt) {                // Blickrichtung (Azimut N=0, O=90) und Hoehe der Bildmitte; schaltet auf Horizont
      if (az != null) this.lon0h = ((+az % 360) + 360) % 360;
      if (alt != null) this.lat0h = Math.max(-10, Math.min(89, +alt));
      this.setzeAnsicht("horizont");
    }
    tippe(x, y) {                        // Info zum naechsten Objekt an Bildschirmpunkt (clientX/Y), wie Hover
      this._hover({ clientX: x, clientY: y });
    }
    adresse() {                          // Suchteil der Adresse (ohne "?") fuer den aktuellen Zustand
      const w = wandzeit(this.zeit, this.ort.tz), z = n => String(n).padStart(2, "0"), q = new URLSearchParams();
      q.set("t", `${w.j}-${z(w.m)}-${z(w.t)}T${z(w.std)}:${z(w.min)}`);
      const o = this.ort.id && findeOrt(this.orte, this.ort.id);
      if (o && o.lat === this.ort.lat && o.lon === this.ort.lon) q.set("ort", o.id);
      else {
        q.set("lat", (+this.ort.lat).toFixed(4)); q.set("lon", (+this.ort.lon).toFixed(4)); q.set("tz", this.ort.tz);
        if (this.ort.h) q.set("h", Math.round(this.ort.h));
        if (this.ort.name) q.set("name", this.ort.name);
      }
      if (this.ansicht === "horizont") { q.set("az", Math.round(this.lon0)); q.set("alt", Math.round(this.lat0)); }
      else if (this.ansicht !== "ganzhimmel") q.set("ansicht", this.ansicht);
      if (this.optionen.polarlicht) q.set("polarlicht", "1");
      if (this.auswahl) q.set("obj", this.auswahl);
      if (this.folgen) q.set("folgen", "1");
      if (this.fov) q.set("fov", "1");
      if (this.durch) q.set("durch", "1");
      if (this.fotoHg) q.set("foto", "1");
      if (!this.dssFoto) q.set("foto", "0");
      if (this.feld) q.set("feld", String(this.feld));
      if (this.steckbrief) q.set("hinweis", this.steckbrief);
      return q.toString();
    }
    setzeObjekt(n) { this.objekt = n; if (this.ansicht === "karte") this.setzeAnsicht("karte"); else this.zeichne(); }
    setzeAnsicht(a) {
      this.ansicht = a;
      this.tx = 0; this.ty = 0; this.zoomf = 1; this.dz = 1;
      if (a === "ganzhimmel") { this.lon0 = 180; this.lat0 = 90; this.rahmen = "hor"; this.spiegeln = false; }
      else if (a === "horizont") {
        this.lon0 = this.lon0h ?? 180; this.lat0 = this.lat0h ?? 20; this.rahmen = "hor"; this.spiegeln = false;
      }
      else {
        this.rahmen = "aeq"; this.spiegeln = true; this.lat0 = 0; this.lon0 = 0;
        if (this.auswahl) this.objekt = this.auswahl;      // Karte um die Auswahl (Klick oder Suche)
        const p = this._ziel(this.objekt);
        if (p) { this.lon0 = p.ra; this.lat0 = p.dec; }
      }
      this._texteUI();
      if (this.hinw) this.hinw.classList.toggle("h-links", a === "ganzhimmel");
      this.zeichne(); this._melde();
    }
    ziele() {                            // Auswahl der Aufsuchkarte: [wert, anzeigename]
      const sp = this.sprache, r = [];
      for (const n in this.d.objekte || {}) r.push([n, this.d.objekte[n][sp] || n]);
      for (const n in this.d.koerper || {}) if (n !== "SONNE") r.push(["K:" + n, this.d.koerper[n][sp] || this.d.koerper[n].de || n]);
      for (const o of this.d.deepsky || []) r.push(["M:" + o[0], "M " + o[0]]);
      return r;
    }
    _ziel(w) {                           // Rektaszension/Deklination des gewaehlten Ziels zur eingestellten Zeit
      if (!w) return null;
      if (w.startsWith("K:")) {
        this.jd = jdAusMs(this.zeit); this.lst = (gast(this.jd) + this.ort.lon + 360) % 360;
        return this._koerperStelle(w.slice(2));
      }
      if (w.startsWith("M:")) { const o = (this.d.deepsky || []).find(o => String(o[0]) === w.slice(2)); return o ? { ra: o[2], dec: o[3] } : null; }
      if (w.startsWith("S:")) { const i = this.hipIndex.get(+w.slice(2)), s = i === undefined ? null : this.d.sterne[i]; return s ? { ra: s[0], dec: s[1], v: s[2] } : null; }
      const o = this.d.objekte && this.d.objekte[w];
      return o ? stelle(o, jdAusMs(this.zeit)) : null;
    }
    // --- Auswahl, Mitfuehren, Gesichtsfeld
    name(w) {                            // Anzeigename eines Auswahlschluessels (K:, M:, S:, Objekt der Jahresdaten)
      const sp = this.sprache;
      if (!w) return "";
      if (w.startsWith("K:")) { const e = this.d.koerper[w.slice(2)]; return e ? eigen(sp, w) || e[sp] || e.en || e.de : w.slice(2); }
      if (w.startsWith("M:")) { const o = (this.d.deepsky || []).find(o => String(o[0]) === w.slice(2)); return o ? messierName(o, sp, true) : w; }
      if (w.startsWith("S:")) {
        const n = this.d.namen[w.slice(2)], e = this._eigenname(n, w.slice(2));
        return n ? (e ? e + (n[1] ? ` (${n[1]})` : "") : n[1] || "HIP " + w.slice(2)) : "HIP " + w.slice(2);
      }
      const o = this.d.objekte && this.d.objekte[w];
      return o ? o[sp] || w : w;
    }
    objektListe() {                      // fuer die Suche: [[schluessel, name]] Sonne/Mond/Planeten, Objekte, Sterne, Messier
      const r = [];
      for (const n in this.d.koerper || {}) r.push(["K:" + n, this.name("K:" + n)]);
      for (const n in this.d.objekte || {}) r.push([n, this.name(n)]);
      const st = this.d.sterne.filter(s => s[4] && this.d.namen[s[4]] && this._eigenname(this.d.namen[s[4]])).sort((a, b) => a[2] - b[2]);
      for (const s of st) r.push(["S:" + s[4], this.name("S:" + s[4])]);
      for (const o of this.d.deepsky || []) r.push(["M:" + o[0], this.name("M:" + o[0])]);
      return r;
    }
    waehle(w, zentrieren) {              // Objekt auswaehlen (null: aufheben); zentrieren: gleich in die Bildmitte
      this.auswahl = w && this._ziel(w) ? w : null;
      if (!this.auswahl) { this.folgen = false; this.durch = false; }
      else if (this.ansicht === "karte" || zentrieren) this.objekt = this.auswahl;
      if (zentrieren && this.auswahl) this.zentriere();
      else { this.zeichne(); this._melde(); }
      if (this.beiAuswahl) this.beiAuswahl(this);
    }
    setzeFolgen(an) { this.folgen = !!an && !!this.auswahl; if (this.folgen) this.zentriere(); else this._melde(); }
    setzeGeraet(g) { this.geraet = Object.assign({}, GERAET0, this.geraet, g || {}); this.zeichne(); this._melde(); }
    setzeDurch(an) {                     // Blick durchs Geraet ein/aus (braucht eine Auswahl); Ansicht Horizont, Feld fuellt das Bild
      this.durch = !!an && !!this.auswahl; this.dz = 1;
      if (this.durch && this.ansicht !== "horizont") {
        this.ansicht = "horizont"; this.rahmen = "hor"; this.spiegeln = false; this.tx = 0; this.ty = 0;
        if (this.hinw) this.hinw.classList.remove("h-links");
        this._texteUI();
      }
      this.zeichne(); this._melde();
      if (this.beiAuswahl) this.beiAuswahl(this);
    }
    _durchAktiv() { return this.durch && !!this.auswahl && this.ansicht === "horizont" && !!this.gesichtsfeld(); }
    // Bildmitte aufs Objekt, Massstab so, dass Okularkreis bzw. Sensor das Bild fuellen, Drehung wie im Geraet:
    // azimutal Zenit oben, parallaktisch Himmelsnorden oben, dazu Kameradrehung, Zenitspiegel bzw. 180°-Umkehr
    _durchVorbereiten() {
      const p = this._ziel(this.auswahl), fd = this.gesichtsfeld();
      if (!p || !fd) return false;
      const [az, a0] = azalt(p.ra, p.dec, this.lst, this.ort.lat), alt = a0 + refraktion(a0);
      this.lon0 = this.lon0h = az; this.lat0 = this.lat0h = Math.max(-89, Math.min(89.5, alt)); this.tx = 0; this.ty = 0;
      const W = this.W, H = this.H;
      const sF = fd.art === "okular" ? 0.9 * Math.min(W, H) / (fd.d * D2R) : 0.9 * Math.min(W / (fd.b * D2R), H / (fd.h * D2R));
      this.s = sF * this.dz; this.zoomf = this.s / this._grundmass();
      let th = 0;
      if (this.geraet.mo === "parallaktisch") {
        const h = 0.05, vz = p.dec > 89 ? -1 : 1, qn = this._radec(p.ra, p.dec + vz * h);
        if (qn.p) th = Math.PI / 2 - Math.atan2(-(qn.p[1] - H / 2) * vz, (qn.p[0] - W / 2) * vz);
      }
      if (fd.art === "kamera") th += (fd.dr || 0) * D2R;
      if (this.geraet.bi === "gedreht") th += Math.PI;
      this._dt = { c: Math.cos(th), s: Math.sin(th), m: this.geraet.bi === "gespiegelt" };
      this._fd = fd; this._dp = p; this._daz = [az, alt];
      return true;
    }
    _foto() {
      if (!this.dssFoto || !this._durchJetzt) return;
      const p = this._dp, fd = this._fd, Fd = (fd.art === "okular" ? fd.d : Math.hypot(fd.b, fd.h)) * 1.04, F = Fd * 1.5;
      const f = j2000NachDatum(this.jd);
      // Bildmitte nach J2000 (Umkehrung durch Iteration)
      let ra = p.ra, de = p.dec;
      for (let i = 0; i < 3; i++) { const [r2, d2] = f(ra, de); ra += ((p.ra - r2 + 540) % 360) - 180; de += p.dec - d2; }
      ra = (ra + 360) % 360;
      const px = Math.max(200, Math.min(1000, Math.round(F * D2R * this.s / 100) * 100)), soll = { Fd, F, px, ra, de };
      // Das geladene Bild bleibt stehen (wird mitskaliert und mitgedreht), solange es passt; sonst 300 ms nach der letzten
      // Aenderung ein neues vorladen und erst nach dem Dekodieren tauschen (kein leeres Bild beim Zoomen)
      const alt = this._fotoAbf;
      const passt = alt && alt.Fd === Fd && winkel(alt.ra, alt.de, ra, de) <= Fd / 20 && (alt.px >= 0.75 * px || alt.px >= 1000);
      if (!alt) { this._fotoAbf = soll; this._fotoEl = this._fotoBild(soll); }
      else if (passt) { clearTimeout(this._fotoT); this._fotoLaedt = null; }   // veralteten Wunsch verwerfen
      else if (!(alt.Fd === Fd && winkel(alt.ra, alt.de, ra, de) <= Fd / 20 && (alt.px >= 0.75 * px || alt.px >= 1000))) {
        clearTimeout(this._fotoT); this._fotoT = setTimeout(() => this._fotoLaden(soll), 300);
      }
      const a = this._fotoAbf, [rd, dd] = f(a.ra, a.de), q = this._radec(rd, dd);
      if (!q.p) return;
      const h = 0.05, vz = a.de > 89 ? -1 : 1, qn = this._radec(...f(a.ra, a.de + vz * h)), qe = this._radec(...f(a.ra + h / Math.max(0.02, Math.cos(a.de * D2R)), a.de));   // Nord/Ost in J2000
      if (!qn.p || !qe.p) return;
      const k = this.s * D2R * a.F / a.px;
      let nx = (qn.p[0] - q.p[0]) * vz, ny = (qn.p[1] - q.p[1]) * vz, ex = qe.p[0] - q.p[0], ey = qe.p[1] - q.p[1];
      const ln = Math.hypot(nx, ny), le = Math.hypot(ex, ey);
      nx /= ln; ny /= ln; ex /= le; ey /= le;
      // Bild: oben Norden, links Osten -> rechts = -Ost, unten = -Nord
      const m = [-k * ex, -k * ey, -k * nx, -k * ny, q.p[0], q.p[1]].map(v => v.toFixed(4)).join(" ");
      this._fotoEl.setAttribute("transform", `matrix(${m})`);
      this.g.foto.appendChild(this._fotoEl);
      this._fotoTeil = true;
    }
    // Foto-Hintergrund: die Karte ist stereographisch um (lon0, lat0). hips2fits liefert per WCS dieselbe Projektion (STG) um
    // denselben Punkt (CRVAL, in J2000), CRPIX/NAXIS schneiden genau das Fenster heraus -> Karte und Foto unterscheiden sich
    // nur durch Drehung/Spiegelung; Matrix aus Nord- und Ostrichtung und dem oertlichen Massstab am Projektionspunkt.
    _hgRahmen(ra, de) {                                  // J2000 -> {x, y, ex, ey, nx, ny, L (px je Grad)}
      const f = this._hgF, q0 = this._radec(...f(ra, de));
      if (!q0.p) return null;                            // Nord/Ost im J2000-System (das Foto ist J2000 nordoben), erst dann aufs Datum
      const h = 0.05, qn = this._radec(...f(ra, de + (de > 89 ? -h : h))), qe = this._radec(...f(ra + h / Math.max(0.02, Math.cos(de * D2R)), de));
      if (!qn.p || !qe.p) return null;
      const vz = de > 89 ? -1 : 1;
      let nx = (qn.p[0] - q0.p[0]) * vz, ny = (qn.p[1] - q0.p[1]) * vz, ex = qe.p[0] - q0.p[0], ey = qe.p[1] - q0.p[1];
      const ln = Math.hypot(nx, ny), le = Math.hypot(ex, ey);
      if (!(ln > 0 && le > 0)) return null;
      return { x: q0.p[0], y: q0.p[1], ex: ex / le, ey: ey / le, nx: nx / ln, ny: ny / ln, L: (ln + le) / (2 * h) };
    }
    _hgUV(r, k, X, Y) {                                  // Bildschirm -> Bildpixel (u nach rechts = West, v nach unten = Sued)
      const dx = (X - r.x) / -k, dy = (Y - r.y) / -k, det = r.ex * r.ny - r.nx * r.ey;
      return [(dx * r.ny - dy * r.nx) / det, (r.ex * dy - r.ey * dx) / det];
    }
    _fotoHg() {
      const W = this.W, H = this.H, aeq = this.rahmen === "aeq";
      let sa = 1;
      if (this.sonne) {                                  // Tag aus, Daemmerung blasser
        const hs = azalt(this.sonne.ra, this.sonne.dec, this.lst, this.ort.lat)[1];
        if (hs > 0) return;
        sa = Math.min(1, -hs / 12);
      }
      let rd, dd;
      if (aeq) { rd = this.lon0; dd = this.lat0; }
      else [rd, dd] = aequatorial(this.lon0, this.lat0 - refraktion(this.lat0), this.lst, this.ort.lat);
      const f = this._hgF = j2000NachDatum(this.jd);
      let ra = rd, de = dd;                              // Projektionspunkt in J2000
      for (let i = 0; i < 3; i++) { const [r2, d2] = f(ra, de); ra += ((rd - r2 + 540) % 360) - 180; de += dd - d2; }
      ra = (ra + 360) % 360;
      const r = this._hgRahmen(ra, de);
      if (!r) return;
      const Fv = Math.hypot(W, H) / (this.s * D2R), hips = Fv > 10 ? "CDS%2FP%2FMellinger%2Fcolor" : "CDS%2FP%2FDSS2%2Fcolor";
      const ecken = (k, z) => [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => this._hgUV(r, k, W / 2 + (x - W / 2) * z, H / 2 + (y - H / 2) * z));
      let uv = ecken(1, 1.5), bu = Math.max(...uv.map(e => e[0])) - Math.min(...uv.map(e => e[0])), bv = Math.max(...uv.map(e => e[1])) - Math.min(...uv.map(e => e[1]));
      const kk = Math.max(1, Math.max(bu, bv) / 1400), cd = kk / r.L;        // Bildschirmpixel je Bildpixel, Grad je Bildpixel
      uv = ecken(kk, 1.5);
      const u0 = Math.floor(Math.min(...uv.map(e => e[0]))), v0 = Math.floor(Math.min(...uv.map(e => e[1])));
      const soll = { ra, de, hips, cd, u0, v0, w: Math.ceil(Math.max(...uv.map(e => e[0]))) - u0, h: Math.ceil(Math.max(...uv.map(e => e[1]))) - v0 };
      const alt = this._hgAbf;
      let passt = alt && alt.hips === hips && alt.cd <= 1.6 * cd && winkel(alt.ra, alt.de, ra, de) <= Math.max(0.02, Fv / 50);
      if (passt) {                                       // Fenster noch ganz im alten Bild?
        const ra2 = this._hgRahmen(alt.ra, alt.de);
        passt = !!ra2 && [[0, 0], [W, 0], [0, H], [W, H]].every(([x, y]) => {
          const [u, v] = this._hgUV(ra2, ra2.L * alt.cd, x, y);
          return u >= alt.u0 && v >= alt.v0 && u <= alt.u0 + alt.w && v <= alt.v0 + alt.h; });
      }
      if (!alt) { this._hgAbf = soll; this._hgEl = this._hgBild(soll); }
      else if (passt) { clearTimeout(this._hgT); this._hgLaedt = null; }
      else { clearTimeout(this._hgT); this._hgT = setTimeout(() => this._hgLaden(soll), 300); }
      const a = this._hgAbf, q = a === soll ? r : this._hgRahmen(a.ra, a.de);
      if (!q) return;
      const k = q.L * a.cd, m = [-k * q.ex, -k * q.ey, -k * q.nx, -k * q.ny, q.x, q.y].map(v => v.toFixed(4)).join(" ");
      this._hgEl.setAttribute("transform", `matrix(${m})`);
      this._hgEl.setAttribute("opacity", (0.85 * sa).toFixed(2));
      this.g.foto.appendChild(this._hgEl);
      this._hgTeil = a.hips;
    }
    _hgUrl(a) {                                          // Pixel (Spalte i, Zeile j von oben) deckt u in [u0+i, u0+i+1]; FITS: X = i+1, Y = h-j
      const wcs = { NAXIS: 2, NAXIS1: a.w, NAXIS2: a.h, CTYPE1: "RA---STG", CTYPE2: "DEC--STG", CRVAL1: +a.ra.toFixed(6), CRVAL2: +a.de.toFixed(6),
        CRPIX1: 0.5 - a.u0, CRPIX2: a.h + a.v0 + 0.5, CDELT1: -a.cd.toPrecision(8), CDELT2: +a.cd.toPrecision(8) };
      return `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=${a.hips}&format=jpg&wcs=${encodeURIComponent(JSON.stringify(wcs))}`;
    }
    _hgBild(a) {
      const b = document.createElementNS(NS, "image");
      b.setAttribute("href", this._hgUrl(a));
      b.setAttribute("x", a.u0); b.setAttribute("y", a.v0); b.setAttribute("width", a.w); b.setAttribute("height", a.h);
      b.setAttribute("preserveAspectRatio", "none"); b.setAttribute("class", "h-foto");
      return b;
    }
    _hgLaden(a) {
      const url = this._hgUrl(a);
      this._fotoFehl = this._fotoFehl || new Set();
      if (this._hgLaedt === url || this._fotoFehl.has(url)) return;
      this._hgLaedt = url;
      const img = new Image();
      img.src = url;
      img.decode().then(() => {
        if (this._hgLaedt !== url) return;
        this._hgLaedt = null; this._hgAbf = a; this._hgEl = this._hgBild(a); this._bald();
      }).catch(() => { this._fotoFehl.add(url); if (this._hgLaedt === url) this._hgLaedt = null; });
    }
    setzeFotoHg(an) { this.fotoHg = !!an; this.zeichne(); this._melde(); }
    _fotoUrl(a) { return `${HIPS2FITS}&ra=${a.ra.toFixed(5)}&dec=${a.de.toFixed(5)}&fov=${a.F.toFixed(4)}&width=${a.px}&height=${a.px}`; }
    _fotoBild(a) {
      const b = document.createElementNS(NS, "image");
      b.setAttribute("href", this._fotoUrl(a));
      // hips2fits: CRPIX = px/2 (FITS, 1-basiert, y nach oben) -> Tangentialpunkt liegt 0,5 px links und 0,5 px unter der Bildmitte
      b.setAttribute("x", -a.px / 2 + 0.5); b.setAttribute("y", -a.px / 2 - 0.5); b.setAttribute("width", a.px); b.setAttribute("height", a.px);
      b.setAttribute("preserveAspectRatio", "none"); b.setAttribute("class", "h-foto");
      return b;
    }
    _fotoLaden(a) {
      const url = this._fotoUrl(a);
      this._fotoFehl = this._fotoFehl || new Set();
      if (this._fotoLaedt === url || this._fotoFehl.has(url)) return;
      this._fotoLaedt = url;
      const img = new Image();
      img.src = url;
      img.decode().then(() => {
        if (this._fotoLaedt !== url) return;
        this._fotoLaedt = null; this._fotoAbf = a; this._fotoEl = this._fotoBild(a); this._bald();
      }).catch(() => { this._fotoFehl.add(url); if (this._fotoLaedt === url) this._fotoLaedt = null; });
    }
    _inOben(fn) { const t = this.g.text; this.g.text = this.g.oben; try { fn(); } finally { this.g.text = t; } }
    _durchMaske() {                      // dunkle Maske ausserhalb von Okularkreis/Sensor, Rand, Richtungspfeile N/O/Zenit
      const W = this.W, H = this.H, fd = this._fd, p = this._dp, f = n => n.toFixed(1), cx = W / 2, cy = H / 2;
      let loch;
      if (fd.art === "okular") {
        const r = fd.d / 2 * D2R * this.s;
        loch = `M${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}Z`;
      } else {
        const bw = fd.b / 2 * D2R * this.s, bh = fd.h / 2 * D2R * this.s;
        loch = `M${f(cx - bw)} ${f(cy - bh)}H${f(cx + bw)}V${f(cy + bh)}H${f(cx - bw)}Z`;
      }
      el("path", { d: `M-2 -2H${f(W + 2)}V${f(H + 2)}H-2Z` + loch, class: "h-maske", "fill-rule": "evenodd" }, this.g.maske);
      el("path", { d: loch, class: "h-fov" }, this.g.maske);
      // Richtungen am Objekt: Himmelsnorden, Osten, Zenit
      const h = 0.05, vz = p.dec > 89 ? -1 : 1, rel = q => q && q.p ? [q.p[0] - cx, q.p[1] - cy] : null;
      const nord = rel(this._radec(p.ra, p.dec + vz * h)), ost = rel(this._radec(p.ra + h / Math.max(0.02, Math.cos(p.dec * D2R)), p.dec));
      const zp = this._p(this._daz[0], Math.min(89.99, this._daz[1] + h)), zen = this._daz[1] < 89.9 && zp ? [zp[0] - cx, zp[1] - cy] : null;
      if (nord) { nord[0] *= vz; nord[1] *= vz; }
      const T = TXT[this.sprache], kl = W < 600, R0 = kl ? 38 : 52, x0 = R0 + 6, y0 = H - R0 - 6, L = kl ? 19 : 28, g = this.g.oben;
      el("circle", { cx: x0, cy: y0, r: R0, class: "h-kompassgrund" }, g);
      const pf = [];
      for (const [v, txt, k] of [[nord, T.N, ""], [ost, T.O, ""], [zen, T.zenit, " h-kompassz"]]) {
        const l = v ? Math.hypot(v[0], v[1]) : 0;
        if (l > 1e-9) pf.push({ w: Math.atan2(v[1] / l, v[0] / l), lw: Math.atan2(v[1] / l, v[0] / l), txt, k });
      }
      // Beschriftungen auseinanderruecken, wenn zwei Pfeile eng beieinander liegen (N und Zenit oft nur 20° auseinander)
      const ab = (a, b) => ((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI, MIN = 50 * D2R;
      for (let n = 0; n < 4; n++) for (let i = 0; i < pf.length; i++) for (let j = i + 1; j < pf.length; j++) {
        const d = ab(pf[j].lw, pf[i].lw);
        if (Math.abs(d) < MIN) { const m = (MIN - Math.abs(d)) / 2 * (d >= 0 ? 1 : -1); pf[i].lw -= m; pf[j].lw += m; }
      }
      this._inOben(() => {
        for (const o of pf) {
          const ux = Math.cos(o.w), uy = Math.sin(o.w), ex = x0 + ux * L, ey = y0 + uy * L, k = o.k;
          el("path", { d: `M${f(x0)} ${f(y0)}L${f(ex)} ${f(ey)}M${f(ex - 6 * ux + 3.5 * uy)} ${f(ey - 6 * uy - 3.5 * ux)}L${f(ex)} ${f(ey)}` +
            `L${f(ex - 6 * ux - 3.5 * uy)} ${f(ey - 6 * uy + 3.5 * ux)}`, class: "h-kompass" + k }, g);
          const lx = Math.cos(o.lw), ly = Math.sin(o.lw), rl = L + (o.txt.length > 2 ? (kl ? 12 : 14) : 9);
          this._text(x0 + lx * rl + (o.txt.length > 2 ? lx * 8 : 0), y0 + ly * rl + 4, o.txt, "h-kompasstext" + k, "middle", false);
        }
      });
      this.boxen.push([0, H - 2 * R0 - 12, 2 * R0 + 12, H]);
      if (this._fotoTeil) this._inOben(() => this._text(W / 2, H - 6, T.fotoQ, "h-fotoquelle", "middle", false));
    }
    setzeFeld(an) { this.fov = !!an; this._texteUI(); this.zeichne(); this._melde(); }
    zentriere() {                        // Auswahl in die Bildmitte; im ganzen Himmel in die Horizontansicht wechseln
      const p = this.auswahl && this._ziel(this.auswahl);
      if (!p) return;
      if (this.ansicht === "ganzhimmel") {
        const [az, a0] = azalt(p.ra, p.dec, this.lst, this.ort.lat);
        this.lon0h = az; this.lat0h = Math.max(-10, Math.min(89, a0 + refraktion(a0)));
        const z = this.zoomf;
        this.setzeAnsicht("horizont");
        this.zoomf = Math.max(1, z); this.zeichne(); this._melde();
        return;
      }
      if (this.ansicht === "karte") this.objekt = this.auswahl;
      this.tx = 0; this.ty = 0;
      this._nachfuehren(); this.zeichne(); this._melde();
    }
    _nachfuehren() {                     // Bildmitte auf die Auswahl (zur eingestellten Zeit)
      const p = this._ziel(this.auswahl);
      if (!p) return;
      if (this.rahmen === "aeq") { this.lon0 = p.ra; this.lat0 = p.dec; return; }
      const [az, a0] = azalt(p.ra, p.dec, this.lst, this.ort.lat), alt = a0 + refraktion(a0);
      if (this.ansicht === "horizont") {
        this.lon0 = this.lon0h = az; this.lat0 = this.lat0h = Math.max(-10, Math.min(89, alt));
      } else if (alt > -0.5) {
        this.tx = 0; this.ty = 0;
        const q = this._p(az, alt);
        if (q) { this.tx = this.W / 2 - q[0]; this.ty = this.H / 2 - q[1]; }
      }
    }
    // Gesichtsfeld des Geraets in Grad: Okular wahres Feld = Eigengesichtsfeld / Vergroesserung, Kamera Sensor/Brennweite
    gesichtsfeld() {
      const g = this.geraet, z = v => +String(v).replace(",", ".");
      if (g.art === "kamera") {
        const f = z(g.ft), b = z(g.sb), h = z(g.sh);
        if (!(f > 0 && b > 0 && h > 0)) return null;
        return { art: "kamera", b: 2 * Math.atan(b / 2 / f) * R2D, h: 2 * Math.atan(h / 2 / f) * R2D, dr: z(g.dr) || 0 };
      }
      const ft = z(g.ft), fo = z(g.fo), af = z(g.af);
      if (!(ft > 0 && fo > 0 && af > 0)) return null;
      return { art: "okular", d: af * fo / ft, v: ft / fo };
    }
    // parallaktischer Winkel (Grad) eines Punkts zur eingestellten Zeit und seine Aenderung je Minute
    parallaktisch(ra, dec) {
      const q = H => Math.atan2(Math.sin(H * D2R), Math.tan(this.ort.lat * D2R) * Math.cos(dec * D2R) - Math.sin(dec * D2R) * Math.cos(H * D2R)) * R2D;
      const H0 = this.lst - ra, a = q(H0), b = q(H0 + 0.250684);
      return { q: a, rate: ((b - a + 540) % 360) - 180 };
    }
    feldInfo() {                         // fuer die Steuerung: Gesichtsfeld, Vergroesserung, Drehung des Bildfelds
      const f = this.gesichtsfeld(), sp = this.sprache, T = HTXT[sp];
      if (!f) return "";
      const gr = v => v >= 1 ? zahl(v, v < 10 ? 2 : 1, sp) + "°" : zahl(v * 60, v * 60 < 10 ? 1 : 0, sp) + "′";
      let s = f.art === "okular" ? T.feldOk.replace("{d}", gr(f.d)).replace("{v}", zahl(f.v, 0, sp)) :
        T.feldKam.replace("{b}", gr(f.b)).replace("{h}", gr(f.h));
      const p = this.auswahl && this._ziel(this.auswahl);
      if (this._durchAktiv()) {
        const o = this.geraet.mo === "parallaktisch" ? T.oNord : T.oZenit;
        s = (this.geraet.bi === "gedreht" ? T.durchUnten.replace("{o}", o) : T.durchOben.replace("{o}", o) +
          (this.geraet.bi === "gespiegelt" ? T.biG : "")) + " " + s;
      }
      if (p) {
        const pa = this.parallaktisch(p.ra, p.dec);
        s += " " + (this.geraet.mo === "parallaktisch" ? T.drehPar : T.drehAz)
          .replace("{q}", zahl(Math.abs(pa.q), 0, sp)).replace("{r}", zahl(Math.abs(pa.rate), 2, sp))
          .replace("{s}", (pa.q >= 0) !== (this._durchAktiv() && this.geraet.bi === "gespiegelt") ? T.oestl : T.westl);
      }
      return s;
    }
    zoomAufFeld() {                      // Zoom so, dass das Gesichtsfeld gut drei Viertel der kurzen Bildseite fuellt
      const f = this.gesichtsfeld();
      if (!f || !this.auswahl) return;
      const F = f.art === "okular" ? f.d : Math.hypot(f.b, f.h);
      if (this.ansicht === "ganzhimmel") { this.zentriere(); }
      const z = 0.78 * Math.min(this.W, this.H) / (F * D2R) / this._grundmass();
      this.zoomf = Math.max(0.5, Math.min(ZOOM_MAX, z));
      this.fov = true;
      this.tx = 0; this.ty = 0;
      this._nachfuehren(); this.zeichne(); this._melde();
    }
    // Ring um die Auswahl (bzw. das Ziel der Aufsuchkarte) und, wenn eingeschaltet, das Gesichtsfeld mit Nordmarke
    _auswahlMarke() {
      const w = this.auswahl || (this.ansicht === "karte" ? this.objekt : null);
      if (!w || this._durchJetzt) return;
      if (this.ansicht === "karte" && w === this.objekt) this._zielMarke();
      const p = this._ziel(w);
      if (!p) return;
      const q = this._radec(p.ra, p.dec);
      if (!q.p || !this._drin(q.p, 400)) return;
      const [x, y] = q.p, g = this.g.feld, f = n => n.toFixed(1);
      if (!(this.ansicht === "karte" && w === this.objekt) && this._drin(q.p, 2)) {
        const t = this.treffer.find(t => t.n === w), rr = Math.max(12, (t && t.n.startsWith("K:") ? t.r : 0) + 5);
        el("circle", { cx: x, cy: y, r: rr, class: "h-auswahl" }, g);
        this.boxen.push([x - rr - 1, y - rr - 1, x + rr + 1, y + rr + 1]);
      }
      const fd = this.fov && this.gesichtsfeld();
      if (!fd) return;
      // Bildschirmrichtungen am Ort des Objekts: Himmelsnorden und Zenit (Einheitsvektoren), Pixel je Grad
      const h = 0.05, vz = p.dec > 89 ? -1 : 1, qn = this._radec(p.ra, p.dec + vz * h);
      if (!qn.p) return;
      let nx = (qn.p[0] - x) * vz, ny = (qn.p[1] - y) * vz;
      const jeGrad = Math.hypot(nx, ny) / h || this.s * D2R;
      nx /= jeGrad * h; ny /= jeGrad * h;
      let zx = 0, zy = -1;
      const [az, a0] = azalt(p.ra, p.dec, this.lst, this.ort.lat);
      const [r2, d2] = aequatorial(az, Math.min(89.9, a0 + h), this.lst, this.ort.lat), qz = this._radec(r2, d2);
      if (qz.p) { const l = Math.hypot(qz.p[0] - x, qz.p[1] - y); if (l > 1e-9) { zx = (qz.p[0] - x) / l; zy = (qz.p[1] - y) / l; } }
      // "oben" im Okular/Sensor: parallaktisch Himmelsnorden, azimutal der Zenit; dazu die Drehung der Kamera
      let ux = this.geraet.mo === "parallaktisch" ? nx : zx, uy = this.geraet.mo === "parallaktisch" ? ny : zy;
      let R;
      if (fd.art === "kamera") {
        const w0 = fd.dr * D2R, c = Math.cos(w0), s = Math.sin(w0);
        const ru = [c * ux - s * uy, s * ux + c * uy];       // Drehung im Uhrzeigersinn am Bildschirm
        ux = ru[0]; uy = ru[1];
        const vx = -uy, vy = ux, bw = fd.b / 2 * jeGrad, bh = fd.h / 2 * jeGrad;
        const ecke = (a, b) => `${f(x + a * bw * vx + b * bh * ux)} ${f(y + a * bw * vy + b * bh * uy)}`;
        el("path", { d: `M${ecke(-1, 1)}L${ecke(1, 1)}L${ecke(1, -1)}L${ecke(-1, -1)}Z`, class: "h-fov" }, g);
        // Oberkante markieren (kleines Dreieck), damit man die Drehung des Sensors sieht
        el("path", { d: `M${f(x + bh * ux + 5 * vx)} ${f(y + bh * uy + 5 * vy)}L${f(x + (bh + 6) * ux)} ${f(y + (bh + 6) * uy)}` +
          `L${f(x + bh * ux - 5 * vx)} ${f(y + bh * uy - 5 * vy)}Z`, class: "h-fovmarke" }, g);
        R = Math.hypot(bw, bh);
      } else {
        R = fd.d / 2 * jeGrad;
        el("circle", { cx: x, cy: y, r: R, class: "h-fov" }, g);
      }
      // Himmelsnorden am Feldrand: zeigt, wie das Feld gegen den Himmel liegt
      const rn = fd.art === "kamera" ? Math.min(R, Math.abs(fd.h / 2 * jeGrad / Math.max(0.2, Math.abs(nx * ux + ny * uy)))) : R;
      if (R > 18) {
        el("path", { d: `M${f(x + nx * (rn - 10))} ${f(y + ny * (rn - 10))}L${f(x + nx * (rn + 2))} ${f(y + ny * (rn + 2))}`, class: "h-fovnord" }, g);
        this._text(x + nx * (rn + 11), y + ny * (rn + 11) + 4, TXT[this.sprache].N, "h-fovtext", "middle", false);
      }
    }
    _zielMarke() {                       // Aufsuchkarte: Ring um das gewaehlte Ziel (auch wenn Messier ausgeblendet ist)
      const p = this._ziel(this.objekt);
      if (!p) return;
      const q = this._radec(p.ra, p.dec);
      if (!this._sichtbar(q)) return;
      const [x, y] = q.p, z = this.ziele().find(z => z[0] === this.objekt);
      el("circle", { cx: x, cy: y, r: 14, class: "h-zielring" }, this.g.koerper);
      this.boxen.push([x - 15, y - 15, x + 15, y + 15]);
      if (z && !this.objekt.startsWith("K:") && !(this.objekt.startsWith("M:") && this.optionen.deepsky)) this._marke(x, y, 17, z[1], "h-objekttext", true);
    }
    _melde() { if (this._feldInfo) this._feldInfo(); if (this.beiAenderung) this.beiAenderung(this); }

    // --- Projektion
    _grundmass() {
      const W = this.W, H = this.H;
      if (this.ansicht === "ganzhimmel") return Math.min(W, H) / 2 / 2.12;
      if (this.ansicht === "horizont") return W / 2 / (2 * Math.tan(55 / 2 * D2R));
      return Math.min(W, H) / 2 / (2 * Math.tan(12 / 2 * D2R));
    }
    _p(lon, lat) {                       // -> [x, y] Bildschirm oder null
      const l = (lon - this.lon0) * D2R, b = lat * D2R, b0 = this.lat0 * D2R;
      const cb = Math.cos(b), cosc = Math.sin(b0) * Math.sin(b) + Math.cos(b0) * cb * Math.cos(l);
      if (cosc < -0.5) return null;
      const k = 2 / (1 + cosc);
      let x = k * cb * Math.sin(l);
      let y = k * (Math.cos(b0) * Math.sin(b) - Math.sin(b0) * cb * Math.cos(l));
      if (this.spiegeln) x = -x;
      if (this._dt) { const d = this._dt, X = d.c * x - d.s * y; y = d.s * x + d.c * y; x = d.m ? -X : X; }   // Blick durchs Geraet
      return [this.W / 2 + this.tx + this.s * x, this.H / 2 + this.ty - this.s * y];
    }
    _drin(p, rand) { rand = rand || 0; return p && p[0] > -rand && p[0] < this.W + rand && p[1] > -rand && p[1] < this.H + rand; }
    _radec(ra, dec) {                    // Aequatorsystem des Datums -> {p, az, alt}
      if (this.rahmen === "aeq") return { p: this._p(ra, dec) };
      const [az, a0] = azalt(ra, dec, this.lst, this.ort.lat);
      const alt = a0 + refraktion(a0);
      return { p: this._p(az, alt), az: az, alt: alt };
    }
    _sichtbar(q) {
      if (!q.p || !this._drin(q.p, 2)) return false;
      if (this.rahmen === "hor" && q.alt < -0.3) return false;
      if (this.ansicht === "ganzhimmel") return Math.hypot(q.p[0] - this.W / 2 - this.tx, q.p[1] - this.H / 2 - this.ty) <= this.s * 2.0 + 1;
      return true;
    }

    // --- Interaktion
    _ziehe(dx, dy) {
      if (this._durchJetzt) return;                      // Blick durchs Geraet: das Objekt bleibt in der Mitte
      if (this.folgen) { this.folgen = false; if (this.beiAuswahl) this.beiAuswahl(this); }   // Ziehen beendet das Mitfuehren
      if (this.ansicht === "ganzhimmel") { this.tx += dx; this.ty += dy; }
      else {
        const f = R2D / this.s * (this.ansicht === "karte" ? 1 / Math.max(0.2, Math.cos(this.lat0 * D2R)) : 1);
        this.lon0 = (this.lon0 + (this.spiegeln ? 1 : -1) * dx * f + 360) % 360;
        this.lat0 = Math.max(this.ansicht === "horizont" ? -10 : -89, Math.min(89, this.lat0 + dy * R2D / this.s));
        if (this.ansicht === "horizont") { this.lon0h = this.lon0; this.lat0h = this.lat0; this._gedreht = true; }
      }
      this._bald();
    }
    _bald() {                            // neu zeichnen hoechstens einmal je Bild (Ziehen, Pinch, Mausrad)
      if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.zeichne(); });
    }
    _zoom(e) {
      const r = this.svg.getBoundingClientRect();
      const mx = e.clientX == null ? 0 : e.clientX - r.left - this.W / 2, my = e.clientX == null ? 0 : e.clientY - r.top - this.H / 2;
      if (this._durchJetzt) {
        this.dz = Math.max(0.25, Math.min(40, this.dz * (e.faktor || Math.exp(-e.deltaY * 0.0015)))); this._bald(); return;
      }
      const f = e.faktor || Math.exp(-e.deltaY * 0.0015), z = Math.max(0.5, Math.min(ZOOM_MAX, this.zoomf * f)), g = z / this.zoomf;
      this.zoomf = z;
      this.tx = mx - (mx - this.tx) * g; this.ty = my - (my - this.ty) * g;
      this._bald();
    }
    _hover(e) {
      if (!this.treffer) return;
      const r = this.svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      let best = null, bd = 10;
      for (const t of this.treffer) {
        const dd = Math.hypot(t.x - x, t.y - y) - (t.r || 0);
        if (dd < bd) { bd = dd; best = t; }
      }
      if (!best) { this.tip.style.display = "none"; return null; }
      this.tip.innerHTML = `<button type="button" class="h-tip-zu" aria-label="${HTXT[this.sprache].zu}">×</button>` + best.info();
      this.tip.style.display = "block";
      const pr = this.svg.parentNode.getBoundingClientRect();
      // im Kasten halten und nicht ueber die Zoomknoepfe rechts legen
      let lx = e.clientX - pr.left + 14, ly = e.clientY - pr.top + 10;
      const tw = this.tip.offsetWidth, th = this.tip.offsetHeight;
      if (lx + tw > pr.width - 52) lx = Math.max(4, e.clientX - pr.left - 14 - tw);
      if (ly + th > pr.height - 4) ly = Math.max(4, e.clientY - pr.top - 10 - th);
      this.tip.style.left = lx + "px";
      this.tip.style.top = ly + "px";
      return best;
    }

    // --- Zeichnen
    zeichne() {
      const bb = this.svg.getBoundingClientRect();
      this.W = bb.width || 800; this.H = bb.height || 600;
      if (!this.W || !this.H) return;
      this.svg.setAttribute("viewBox", `0 0 ${this.W} ${this.H}`);
      this.s = this._grundmass() * this.zoomf;
      this.jd = jdAusMs(this.zeit);
      this.lst = (gast(this.jd) + this.ort.lon + 360) % 360;
      this._dt = null; this._durchJetzt = false;
      if (this._durchAktiv()) this._durchJetzt = this._durchVorbereiten();
      else if (this.folgen && this.auswahl) this._nachfuehren();      // mitfuehren: Bildmitte folgt dem Objekt
      for (const k in this.g) while (this.g[k].firstChild) this.g[k].removeChild(this.g[k].firstChild);
      this.boxen = []; this.treffer = [];
      this.sonne = this._koerperStelle("SONNE");
      this._sperren();
      this._grund();
      this._fotoTeil = false;
      this._hgTeil = false;
      if (this._durchJetzt) this._foto();
      else if (this.fotoHg) this._fotoHg();
      if (!this._hgTeil && this.d.milch && this.optionen.milch !== false) this._milchstrasse();
      if (this.optionen.polarlicht && this.rahmen === "hor") this._polarlicht();
      if (this.optionen.raster) this._raster();
      if (this.optionen.grenzen) this._grenzen();
      if (this.optionen.ekliptik) this._ekliptik();
      if (this.optionen.linien) this._linien();
      this._dsoSicht = [];
      if (this.optionen.deepsky && this.d.deepsky) this._deepsky();
      this._sterne();
      this._koerper();
      this._monde();
      this._objekte();
      if (this.d.meteore && this.rahmen === "hor" && this.optionen.radianten !== false) this._radianten();
      this._auswahlMarke();
      if (this.rahmen === "hor") this._horizont();
      if (this.optionen.namen) { this._bildnamen(); this._sternnamen(); this._deepskyNamen(); }
      if (this.zusatz) this.zusatz(this, this.g.zusatz);   // Overlay des Aufrufers (z. B. Satellitenspuren /sat/)
      if (this._durchJetzt) this._durchMaske();
      else if (this._hgTeil) this._text(this.W / 2, this.H - 6, TXT[this.sprache].foto + (this._hgTeil.includes("Mellinger") ? "Mellinger (Milky Way Panorama), CDS" :
        "DSS STScI/NASA, CDS"), "h-fotoquelle", "middle", false);
      // Legende nur mit dem, was gerade zu sehen ist (Milchstrasse, Radianten)
      const leg = `${!!this._durchJetzt}|${!!this.g.milch.firstChild}|${!!this.g.radiant.firstChild}|${!!this.g.polar.firstChild}`;
      if (leg !== this._legZustand) { this._legZustand = leg; this._texteUI(); }
      this._einpassen();
    }
    punkt(az, alt) {                     // oeffentlich: Azimut (N=0, O=90), scheinbare Hoehe -> [x, y] oder null
      return this.rahmen === "hor" ? this._p(az, alt) : null;
    }
    // Polarlicht: Daten setzen und das Band zur eingestellten Zeit am eingestellten Ort finden
    setzePolarlicht(liste) {
      this.polarDaten = Array.isArray(liste) ? liste : [];
      if (this.beiPolarlicht) this.beiPolarlicht();
      this.zeichne();
    }
    polarlichtHier() {                   // gibt es fuer diesen Ort ueberhaupt ein Band? (Schalter zeigen)
      return (this.polarDaten || []).some(d => Math.abs(d.lat - this.ort.lat) < 1 && Math.abs(d.lon - this.ort.lon) < 1 &&
        (d.baender || []).length);
    }
    _polarBand() {
      const t = this.zeit;
      let best = null;
      for (const d of this.polarDaten || []) {
        if (Math.abs(d.lat - this.ort.lat) >= 1 || Math.abs(d.lon - this.ort.lon) >= 1) continue;
        for (const b of d.baender || []) {
          if (t < b.von || t >= b.bis || !b.band || !b.band.length) continue;
          if (!best || (b.art === "jetzt" && best.art !== "jetzt")) best = b;    // Kurzfristvorhersage vor dem Modell
        }
      }
      return best;
    }
    _polarlicht() {
      const b = this._polarBand();
      if (!b) return;
      // Band in Bogenreihenfolge: an der groessten Luecke im Kreis aufschneiden
      const az = b.band.map(x => x[0]).sort((u, v) => u - v);
      let iL = 0, gross = -1;
      az.forEach((a, i) => { const l = ((az[(i + 1) % az.length] - a) + 360) % 360 || 360; if (l > gross) { gross = l; iL = i; } });
      const start = az.length * 5 >= 360 ? 0 : az[(iL + 1) % az.length];
      const roh = b.band.slice().sort((u, v) => ((u[0] - start + 360) % 360) - ((v[0] - start + 360) % 360));
      const ganz = az.length * 5 >= 360;
      // Kanten leicht glaetten (1-2-1): die Fächer stammen aus 1-Grad-Rasterfeldern und wirken sonst treppig
      const glatt = (i, k) => {
        const n = roh.length, a = roh[ganz ? (i - 1 + n) % n : Math.max(0, i - 1)], c = roh[ganz ? (i + 1) % n : Math.min(n - 1, i + 1)];
        return (a[k] + 2 * roh[i][k] + c[k]) / 4;
      };
      const reihe = roh.map((x, i) => [x[0], glatt(i, 1), glatt(i, 2)]);
      // fein unterteilt, damit die Kanten der Projektion folgen; an unsichtbaren Punkten Pfad trennen
      const kante = (wahl) => {
        const pkt = [];
        for (let i = 0; i < reihe.length + (ganz ? 1 : 0); i++) {
          const a = reihe[i % reihe.length], n = reihe[(i + 1) % reihe.length];
          const schritte = i < reihe.length - 1 || ganz ? 4 : 1;
          for (let k = 0; k < schritte; k++) {
            const f = k / schritte, azi = a[0] + f * (((n[0] - a[0]) + 360) % 360 || 0);
            pkt.push([azi, wahl(a) + f * (wahl(n) - wahl(a))]);
          }
        }
        return pkt;
      };
      const oben = kante(x => Math.min(89.5, x[2])), unten = kante(x => Math.max(0, x[1]));
      const zug = oben.concat(unten.reverse()).map(([a, h]) => this._p(a, h));
      if (zug.some(q => !q)) return;
      const d = "M" + zug.map(q => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L") + "Z";
      el("path", { d: d, class: "h-polar" + (b.art === "jetzt" ? " h-polar-jetzt" : "") }, this.g.polar);
      // Beschriftung am hoechsten Punkt (gerade sichtbar)
      const top = reihe.reduce((m, x) => x[2] > m[2] ? x : m, reihe[0]);
      const q = this._p(top[0], Math.min(85, top[2]) + 1.5);
      if (q && this._drin(q, -20)) this._marke(q[0], q[1], 10, HTXT[this.sprache].polarText, "h-polartext", true);
    }

    // Kopfzeile und Himmelsrichtungen zuerst eintragen und fuer andere Beschriftungen sperren
    // (vorher lagen "Wega", "Betelgeuse" oder M-Objekte unter der Kopfzeile, "Großer Hund" auf "SW")
    _sperren() {
      this.sperr = []; this._ri = []; this.kboxen = []; this._hsp = null;
      if (this._durchJetzt) this._inOben(() => { this._kopf(); this._massstab(); });
      else { this._kopf(); this._massstab(); }
      if (this.rahmen !== "hor" || this._durchJetzt) return;   // Aufsuchkarte, Blick durchs Geraet: keine Himmelsrichtungen
      const t = TXT[this.sprache], hor = this.ansicht !== "ganzhimmel";
      if (hor) this._horizontSpalten();
      for (const [n, a] of [["N", 0], ["NO", 45], ["O", 90], ["SO", 135], ["S", 180], ["SW", 225], ["W", 270], ["NW", 315]]) {
        const p = this._p(a, hor ? 0 : -4);
        if (!p || (hor && !this._drin(p))) continue;
        const w = t[n].length * 13 * 0.7 + 6;
        const x = Math.min(Math.max(p[0], w / 2 + 2), this.W - w / 2 - 2);
        let y = Math.min(Math.max(hor ? p[1] + 21 : p[1] + 4, 16), this.H - 4);
        const k = this.sperr[0];                         // Kopfzeile: Richtung daneben, nicht darunter
        if (k && x - w / 2 < k[2] && x + w / 2 > k[0] && y - 14 < k[3] && y + 4 > k[1])
          y = k[1] > this.H / 2 ? k[1] - 5 : k[3] + 15;
        const b = [x - w / 2 - 5, y - 17, x + w / 2 + 5, y + 6];
        this.boxen.push(b); this.sperr.push(b); this._ri.push([x, y, t[n]]);
      }
    }

    // Massstab unten rechts (neben den Zoomknoepfen): runde Laenge in Grad, Bogenminuten oder -sekunden; Bildmitte,
    // im ganzen Himmel erst ab Zoom 3 (vorher ist die Verzerrung zum Rand hin zu gross)
    _massstab() {
      if (this.ansicht === "ganzhimmel" && this.zoomf < 3) return;
      const jeGrad = this.s * D2R, klein = this.W < 600;
      const stufen = [1 / 60, 2 / 60, 5 / 60, 10 / 60, 15 / 60, 30 / 60, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 18000, 36000];
      let L = null;
      for (const m of stufen) if (m / 60 * jeGrad <= (klein ? 90 : 130)) L = m;        // Bogenminuten
      if (L === null || L / 60 * jeGrad < 25) return;
      const px = L / 60 * jeGrad, sp = this.sprache;
      const txt = L >= 60 ? zahl(L / 60, 0, sp) + "°" : L >= 1 ? zahl(L, 0, sp) + "′" : zahl(L * 60, 0, sp) + "″";
      const x1 = this.W - 54, x0 = x1 - px, y = this.H - 12, f = n => n.toFixed(1);
      el("path", { d: `M${f(x0)} ${y - 4}V${y}H${f(x1)}V${y - 4}`, class: "h-massstab" }, this.g.text);
      this._text((x0 + x1) / 2, y - 6, txt, "h-massstabtext", "middle", false);
      const b = [x0 - 4, y - 20, x1 + 4, this.H];
      this.boxen.push(b); this.sperr.push(b);
    }

    // Horizontlinie je Bildspalte (y-Werte), damit Beschriftungen nicht von ihr durchschnitten werden
    // ("Adhara", "M 68", "Steinbock" lagen auf der Linie)
    _horizontSpalten() {
      const W = Math.ceil(this.W), sp = new Array(W + 1);
      let alt = null;
      for (let i = 0; i <= 1440; i++) {
        const p = this._p(this.lon0 + 180 + i / 4, 0);
        if (p && alt && Math.abs(p[0] - alt[0]) < this.W / 2) {
          const x0 = Math.max(0, Math.ceil(Math.min(p[0], alt[0]))), x1 = Math.min(W, Math.floor(Math.max(p[0], alt[0])));
          for (let x = x0; x <= x1; x++) {
            const f = p[0] === alt[0] ? 0 : (x - alt[0]) / (p[0] - alt[0]);
            (sp[x] = sp[x] || []).push(alt[1] + f * (p[1] - alt[1]));
          }
        }
        alt = p;
      }
      this._hsp = sp;
    }
    _aufHorizont(b) {
      const sp = this._hsp;
      if (!sp) return false;
      for (let x = Math.max(0, Math.floor(b[0])); x <= Math.min(sp.length - 1, Math.ceil(b[2])); x++)
        if (sp[x] && sp[x].some(y => y > b[1] - 1.5 && y < b[3] + 1.5)) return true;
      return false;
    }

    // Beschriftungen, die (gemessen, nicht geschaetzt) ueber den Rand ragen, nach innen schieben ("Nept…" am Rand)
    _einpassen() {
      const r = 2;
      if (!this.svg.querySelectorAll) return;
      for (const t of this.svg.querySelectorAll("text")) {
        let b;
        try { b = t.getBBox(); } catch (e) { return; }      // nicht dargestellt (display:none): nichts zu messen
        if (!b || !b.width) continue;
        const dx = b.x < r ? r - b.x : b.x + b.width > this.W - r ? this.W - r - b.x - b.width : 0;
        const dy = b.y < r ? r - b.y : b.y + b.height > this.H - r ? this.H - r - b.y - b.height : 0;
        if (dx) t.setAttribute("x", (+t.getAttribute("x") + dx).toFixed(1));
        if (dy) t.setAttribute("y", (+t.getAttribute("y") + dy).toFixed(1));
      }
    }

    _koerperStelle(n) {
      const e = this.d.koerper[n];
      const g = e && stelle(e, this.jd);
      return g ? topo(g, this.ort, this.lst) : null;
    }

    // Himmelshelligkeit 0 (Nacht) ... 1 (Tag) aus der Sonnenhoehe, fliessend durch die Daemmerung; bei einer
    // Sonnenfinsternis nach dem bedeckten Anteil der Sonnenscheibe gedaempft (total: wie tiefe buergerliche Daemmerung)
    _tageslicht() {
      if (!this.sonne) return 0;
      const a = azalt(this.sonne.ra, this.sonne.dec, this.lst, this.ort.lat)[1];
      const st = [[-18, 0], [-12, 0.1], [-6, 0.32], [0, 0.68], [8, 0.92], [20, 1]];
      let t = a <= -18 ? 0 : 1;
      if (a > -18) for (let i = 1; i < st.length; i++) if (a < st[i][0]) { const [a0, t0] = st[i - 1], [a1, t1] = st[i]; t = t0 + (t1 - t0) * (a - a0) / (a1 - a0); break; }
      const K = this.d.koerper;
      if (t > 0 && K.MOND) {                            // bedeckter Anteil der Sonnenscheibe (Kreisflaechen-Schnitt)
        const m = this._koerperStelle("MOND");
        if (m) {
          const R = Math.asin(K.SONNE.r / this.sonne.d), r = Math.asin(K.MOND.r / m.d), d = winkel(m.ra, m.dec, this.sonne.ra, this.sonne.dec) * D2R;
          let f = 0;
          if (d < R + r) {
            if (d <= r - R) f = 1;
            else if (d <= R - r) f = (r * r) / (R * R);
            else {
              const a1 = Math.acos((d * d + R * R - r * r) / (2 * d * R)), a2 = Math.acos((d * d + r * r - R * R) / (2 * d * r));
              f = (R * R * (a1 - Math.sin(2 * a1) / 2) + r * r * (a2 - Math.sin(2 * a2) / 2)) / (Math.PI * R * R);
            }
          }
          // das Auge merkt erst ab etwa 90 % Bedeckung etwas, die Totalitaet ist dann schlagartig dunkel
          this.bedeckung = f;
          t *= f >= 1 ? 0.18 : 1 - 0.75 * Math.pow(Math.max(0, f - 0.6) / 0.4, 3);
        }
      }
      return t;
    }
    _grund() {
      // Nacht #0a1022, Daemmerung #34507f, Tag #5b80bb: dezent, damit weisse Sterne und Beschriftungen lesbar bleiben
      const st = [[0, [10, 16, 34]], [0.1, [18, 27, 51]], [0.32, [33, 49, 86]], [0.68, [62, 92, 146]], [1, [86, 121, 180]]];
      // Aufsuchkarte bleibt eine Nachtkarte (Ausschnitt zum Aufsuchen, nicht der Anblick)
      this.bedeckung = 0;
      const hell = this.rahmen === "hor" ? this._tageslicht() : 0;
      let c = st[0][1];
      for (let i = 1; i < st.length; i++) if (hell <= st[i][0]) {
        const [t0, c0] = st[i - 1], [t1, c1] = st[i], f = (hell - t0) / (t1 - t0);
        c = c0.map((v, j) => Math.round(v + (c1[j] - v) * f)); break;
      }
      const farbe = `rgb(${c.join(",")})`;
      this.hell = hell;
      this.svg.style.background = this.ansicht === "ganzhimmel" ? "#0c0f16" : farbe;
      if (this.ansicht === "ganzhimmel") {
        const cx = this.W / 2 + this.tx, cy = this.H / 2 + this.ty, R = this.s * 2;
        el("circle", { cx: cx, cy: cy, r: R, fill: farbe }, this.g.grund);
        // am Tag zum Horizont hin heller (Dunst), nachts nichts
        if (hell > 0.2) {
          const gid = "h-dunst" + (this._clipNr = (this._clipNr || 0) + 1), gr = el("radialGradient", { id: gid }, this.g.grund);
          el("stop", { offset: "0.55", "stop-color": "#b9cbe6", "stop-opacity": 0 }, gr);
          el("stop", { offset: "1", "stop-color": "#b9cbe6", "stop-opacity": (0.42 * hell).toFixed(2) }, gr);
          el("circle", { cx: cx, cy: cy, r: R, fill: `url(#${gid})` }, this.g.grund);
        }
      } else if (this.rahmen === "hor" && hell > 0.2) {   // Horizontansicht: Dunststreifen ueber dem Horizont
        const p0 = this._p(this.lon0, 0), p1 = this._p(this.lon0, 12);
        if (p0 && p1 && p0[1] > p1[1]) {
          const gid = "h-dunst" + (this._clipNr = (this._clipNr || 0) + 1);
          const gr = el("linearGradient", { id: gid, x1: 0, y1: p1[1].toFixed(1), x2: 0, y2: p0[1].toFixed(1), gradientUnits: "userSpaceOnUse" }, this.g.grund);
          el("stop", { offset: "0", "stop-color": "#b9cbe6", "stop-opacity": 0 }, gr);
          el("stop", { offset: "1", "stop-color": "#b9cbe6", "stop-opacity": (0.45 * hell).toFixed(2) }, gr);
          el("rect", { x: 0, y: 0, width: this.W, height: this.H, fill: `url(#${gid})` }, this.g.grund);
        }
      }
      this.himmelFarbe = farbe;
    }

    _pfad(punkte, gruppe, attr) {        // Punkte [[lon, lat] im Rahmen] -> Pfad mit Unterbrechungen
      let d = "", vor = null;
      const sprung = Math.max(this.W, this.H) * 0.6;
      for (const q of punkte) {
        const p = q ? this._p(q[0], q[1]) : null;
        if (!p) { vor = null; continue; }
        if (vor && Math.hypot(p[0] - vor[0], p[1] - vor[1]) < sprung) d += `L${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
        else d += `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
        vor = p;
      }
      if (d) el("path", Object.assign({ d: d, fill: "none" }, attr), gruppe);
    }
    _inRahmen(ra, dec) {                 // RA/Dec des Datums -> [lon, lat] im Rahmen (Hoehe mit Refraktion)
      if (this.rahmen === "aeq") return [ra, dec];
      const [az, a] = azalt(ra, dec, this.lst, this.ort.lat);
      return [az, a + refraktion(a)];
    }

    _raster() {
      const g = this.g.raster, a = { class: "h-netz" };
      if (this.rahmen === "hor") {
        for (let h = 0; h < 90; h += (this.zoomf > 3 ? 5 : 10)) {
          const p = []; for (let az = 0; az <= 360; az += 2) p.push([az, h]);
          this._pfad(p, g, h === 0 ? { class: "h-horizontlinie" } : a);
          // Zahl am Hoehenkreis: Horizontansicht an der Bildmitte, ganzer Himmel zwischen S und SW (frei von Richtungslinien)
          if (h > 0 && (this.ansicht === "horizont" ? h % (this.zoomf > 3 ? 5 : 10) === 0 : h % 30 === 0)) {
            // Horizontansicht: am linken Bildrand (in der Mitte steht oft das zentrierte Objekt)
            let q = this.ansicht === "horizont" ? null : this._p(202.5, h);
            if (this.ansicht === "horizont") for (let d = 0; d <= 120; d += 0.5) {
              const r = this._p(this.lon0 - d * (this.spiegeln ? -1 : 1) / Math.max(1, this.zoomf / 4), h);
              if (!r || r[0] < 6) break;
              q = r;
            }
            if (q && this._drin(q, -12)) {
              const t = this._text(q[0] + 3, q[1] - 3, zahl(h, 0, this.sprache) + "°", "h-netztext h-hoehenzahl", "start", false);
              this.boxen.push([q[0] + 2, q[1] - 13, q[0] + 26, q[1] - 1]);
              void t;
            }
          }
        }
        for (let az = 0; az < 360; az += 15) {
          const p = []; for (let h = 0; h <= (az % 90 ? 80 : 90); h += 2) p.push([az, h]);
          this._pfad(p, g, a);
        }
      } else {
        const sd = this.zoomf > 3 ? 1 : 5, sr = this.zoomf > 3 ? 7.5 : 15;
        for (let dec = -80; dec <= 80; dec += sd) {
          const p = []; for (let ra = 0; ra <= 360; ra += 1) p.push([ra, dec]);
          this._pfad(p, g, a);
          const q = this._p(this.lon0, dec);                  // Deklination am linken Rand (Norden oben)
          if (q && q[1] > 30 && q[1] < this.H - 20) {
            this._text(4, q[1] - 3, (dec > 0 ? "+" : "") + zahl(dec, 0, this.sprache) + "°", "h-netztext", "start", false);
            this.boxen.push([2, q[1] - 13, 34, q[1] - 1]);
          }
        }
        for (let ra = 0; ra < 360; ra += sr) {
          const p = []; for (let dec = -88; dec <= 88; dec += 1) p.push([ra, dec]);
          this._pfad(p, g, a);
          const q = this._p(ra, Math.max(-80, Math.min(80, this.lat0 - 0.0)));
          if (this._drin(q, -10)) this._text(q[0], this.H - 6, `${Math.round(ra / 15 * 10) / 10}h`, "h-netztext", "middle", false);
        }
      }
    }
    _ekliptik() {
      const p = [], e = 23.4393 * D2R;
      for (let l = 0; l <= 360; l += 2) {
        const x = Math.cos(l * D2R), y = Math.sin(l * D2R) * Math.cos(e), z = Math.sin(l * D2R) * Math.sin(e);
        p.push(this._inRahmen((Math.atan2(y, x) * R2D + 360) % 360, Math.asin(z) * R2D));
      }
      this._pfad(p, this.g.ekliptik, { class: "h-ekliptik" });
    }

    // --- Milchstrasse: drei Stufen als Flaechen (Gerade-Ungerade-Regel). Punkte weiter als 154 Grad von der Bildmitte
    // werden auf diesen Kreis geklemmt, damit jeder Ring geschlossen bleibt; liegt der Gegenpunkt der Bildmitte in der
    // Stufe, kehrt ein grosses Aussenrechteck die Fuellung um (sonst waeren z. B. die Pole statt des Bands gefuellt).
    _pK(lon, lat) {
      const l = (lon - this.lon0) * D2R, b = lat * D2R, b0 = this.lat0 * D2R, cb = Math.cos(b);
      const cosc = Math.sin(b0) * Math.sin(b) + Math.cos(b0) * cb * Math.cos(l);
      let x = cb * Math.sin(l), y = Math.cos(b0) * Math.sin(b) - Math.sin(b0) * cb * Math.cos(l), k;
      if (cosc >= -0.9) k = 2 / (1 + cosc);
      else { const n = Math.hypot(x, y); if (n < 1e-9) return null; k = 8.7178 / n; }
      x *= k; y *= k;
      if (this.spiegeln) x = -x;
      if (this._dt) { const d = this._dt, X = d.c * x - d.s * y; y = d.s * x + d.c * y; x = d.m ? -X : X; }
      return [this.W / 2 + this.tx + this.s * x, this.H / 2 + this.ty - this.s * y];
    }
    _milchstrasse() {
      let deckkraft = 1;
      if (this.rahmen === "hor" && this.sonne) {      // in der Daemmerung ausblenden, am Tag gar nicht zeichnen
        const a = azalt(this.sonne.ra, this.sonne.dec, this.lst, this.ort.lat)[1];
        deckkraft = Math.max(0, Math.min(1, (-a - 6) / 8));
      }
      if (!deckkraft) return;
      this.g.milch.setAttribute("opacity", deckkraft.toFixed(2));
      let gra, gdec;                                   // Gegenpunkt der Bildmitte (RA/Dec des Datums)
      if (this.rahmen === "aeq") { gra = (this.lon0 + 180) % 360; gdec = -this.lat0; }
      else {
        let a = -this.lat0;
        for (let i = 0; i < 4; i++) a = -this.lat0 - refraktion(a);
        [gra, gdec] = aequatorial((this.lon0 + 180) % 360, a, this.lst, this.ort.lat);
      }
      const [gl, gb] = galaktisch(gra, gdec), f = n => n.toFixed(1);
      const R = 9.5 * this.s + Math.abs(this.tx) + Math.abs(this.ty) + this.W + this.H;
      this.d.milch.forEach((stufe, i) => {
        let d = "";
        for (const r of stufe) {
          let s = "", n = 0;
          for (const q of r.p) {
            const [lo, la] = this._inRahmen(q[0], q[1]), p = this._pK(lo, la);
            if (!p) continue;
            s += (n++ ? "L" : "M") + f(p[0]) + " " + f(p[1]);
          }
          if (n > 2) d += s + "Z";
        }
        if (innenMilch(stufe, gl, gb)) d += `M${f(this.W / 2 - R)} ${f(this.H / 2 - R)}H${f(this.W / 2 + R)}V${f(this.H / 2 + R)}H${f(this.W / 2 - R)}Z`;
        if (d) el("path", { d: d, class: "h-milch h-milch" + i, "fill-rule": "evenodd" }, this.g.milch);
      });
    }

    // --- Radianten der gerade aktiven Meteorstroeme (IMO), mit Drift ueber die Aktivitaetszeit
    _radianten() {
      const w = wandzeit(this.zeit, "UTC"), z = n => String(n).padStart(2, "0");
      const tag = mt => (Date.UTC(2027, +mt.slice(0, 2) - 1, +mt.slice(3)) - Date.UTC(2027, 0, 0)) / 864e5;
      const heute = tag(`${z(w.m)}-${z(w.t)}`) + (w.std + w.min / 60) / 24, sp = this.sprache, ans = this;
      for (const m of this.d.meteore) {
        if (m.jahr && m.jahr !== w.j) continue;
        const v = tag(m.von), b = tag(m.bis) + (tag(m.bis) < v ? 365 : 0), d = heute + (heute < v ? 365 : 0);
        if (d > b + 1) continue;
        const pk = m.p.map(x => [x[0] ? tag(x[0]) + (tag(x[0]) < v - 15 ? 365 : 0) : (v + b) / 2, x[1], x[2]]).sort((a, c) => a[0] - c[0]);
        let ra = pk[0][1], dec = pk[0][2];
        if (pk.length > 1) {
          let i = 0;
          while (i < pk.length - 2 && d > pk[i + 1][0]) i++;
          const [t0, r0, d0] = pk[i], [t1, r1, d1] = pk[i + 1], fr = (d - t0) / (t1 - t0);
          ra = (r0 + fr * (((r1 - r0 + 540) % 360) - 180) + 360) % 360; dec = d0 + fr * (d1 - d0);
        }
        const q = this._radec(ra, dec);
        if (!this._sichtbar(q)) continue;
        const [x, y] = q.p, f = n => n.toFixed(1);
        let s = `M${f(x + 3)} ${f(y)}A3 3 0 1 0 ${f(x - 3)} ${f(y)}A3 3 0 1 0 ${f(x + 3)} ${f(y)}`;
        for (let k = 0; k < 8; k++) {
          const a = k * Math.PI / 4 + Math.PI / 8, c = Math.cos(a), si = Math.sin(a);
          s += `M${f(x + 5.5 * c)} ${f(y + 5.5 * si)}L${f(x + 9 * c)} ${f(y + 9 * si)}`;
        }
        el("path", { d: s, class: "h-radiant" }, this.g.radiant);
        this.boxen.push([x - 9, y - 9, x + 9, y + 9]);
        this.treffer.push({ x: x, y: y, r: 6, info() { return ans._radiantInfo(m, ra, dec, q); } });
        const nm = eigen(sp, "R:" + m.k) || m[sp] || m.en, t = this._marke(x, y, 10, nm, "h-radianttext", true);
        if (t) {   // Name weit weggerueckt (Rand, dichte Gegend): feine Linie vom Radianten zum Namen
          const tx = +t.getAttribute("x"), ty = +t.getAttribute("y") - 3.7, an = t.getAttribute("text-anchor");
          const wt = this._messe(nm, "h-radianttext", 10.5, false)[0];
          const x0 = an === "start" ? tx : an === "end" ? tx - wt : tx - wt / 2;
          const cx = Math.max(x0, Math.min(x, x0 + wt)), cy = Math.max(ty - 5, Math.min(y, ty + 5));
          const dx = cx - x, dy = cy - y, L = Math.hypot(dx, dy);
          if (L > 24) el("path", { d: `M${f(x + dx / L * 10)} ${f(y + dy / L * 10)}L${f(cx - dx / L * 3)} ${f(cy - dy / L * 3)}`,
            class: "h-radiant h-radiantlinie" }, this.g.radiant);
        }
      }
    }
    _radiantInfo(m, ra, dec, q) {
      const sp = this.sprache, t = TXT[sp];
      const dat = mt => { const mm = +mt.slice(0, 2), tt = +mt.slice(3);
        return sp === "de" ? `${tt}.${mm}.` : new Date(Date.UTC(2027, mm - 1, tt)).toLocaleDateString(PAKET[sp] ? PAKET[sp].locale : "en-GB", { month: "short", day: "numeric", timeZone: "UTC" }); };
      return `<b>${t.radiant.replace("{n}", eigen(sp, "R:" + m.k) || m[sp] || m.en)}</b>${this._infoLage(q)}<br>${t.aktiv} ${dat(m.von)}–${dat(m.bis)} · ` +
        (m.zhr ? t.zhr.replace("{z}", Math.round(m.zhr)) : t.ausbruch) + `<br><small>${t.radiantL}</small>${this._infoKoord(ra, dec)}`;
    }

    // --- Horizontsilhouette (nur Horizontansicht): Huegel, Baeume und Haeuser angedeutet, ueber dem Boden, unter Mond,
    // Planeten, Radianten und Spuren (eigene Ebene vor "koerper"), Sterne dahinter verschwinden wie draussen
    _huegel() {
      if (this.zoomf > 6) return;
      // auf schmalen Bildschirmen (wenige Pixel je Grad) etwas ueberhoehen, sonst ist die Silhouette nur ein Strich
      const P = profil(), g = this.g.huegel, f = n => n.toFixed(1), schritt = this.zoomf > 2 ? 1 : 2;
      const ueber = Math.max(1, Math.min(2.2, 7 / (this.s * D2R)));
      const laeufe = []; let lauf = null;
      for (let i = 0; i <= 3600; i += schritt) {
        const az = this.lon0 + 180 + i / 10, hh = ueber * P[(((Math.round(az * 10)) % 3600) + 3600) % 3600];
        const p = this._p(az, hh), p0 = this._p(az, 0);
        if (p && p0 && p[0] > -60 && p[0] < this.W + 60 && p0[1] > -60) {
          if (!lauf) laeufe.push(lauf = []);
          lauf.push([p, p0]);
        } else lauf = null;
      }
      for (const l of laeufe) {
        if (l.length < 2) continue;
        let d = `M${f(l[0][0][0])} ${f(l[0][0][1])}`;
        for (const [p] of l.slice(1)) d += `L${f(p[0])} ${f(p[1])}`;
        for (let i = l.length - 1; i >= 0; i--) d += `L${f(l[i][1][0])} ${f(l[i][1][1] + 1)}`;
        el("path", { d: d + "Z", class: "h-silhouette" }, g);
      }
    }
    _grenzen() {
      for (const z of this.d.grenzen) this._pfad(z.map(q => this._inRahmen(q[0], q[1])), this.g.grenzen, { class: "h-grenze" });
    }
    _linien() {
      let d = "";
      const S = this.d.sterne;
      for (const [a, b] of this.d.linien) {
        const i = this.hipIndex.get(a), j = this.hipIndex.get(b);
        if (i === undefined || j === undefined) continue;
        const p = this._radec(S[i][0], S[i][1]), q = this._radec(S[j][0], S[j][1]);
        if (!p.p || !q.p) continue;
        if (this.rahmen === "hor" && (p.alt < -1 && q.alt < -1)) continue;
        if (!this._drin(p.p, 200) && !this._drin(q.p, 200)) continue;
        if (Math.hypot(p.p[0] - q.p[0], p.p[1] - q.p[1]) > Math.max(this.W, this.H)) continue;
        d += `M${p.p[0].toFixed(1)} ${p.p[1].toFixed(1)}L${q.p[0].toFixed(1)} ${q.p[1].toFixed(1)}`;
      }
      if (d) el("path", { d: d, class: "h-linie" }, this.g.linien);
    }

    _vgrenze() { return Math.min(this.ansicht === "karte" ? 11 : 8, this.optionen.vmax + 1.6 * Math.log2(this.zoomf)); }
    _sternradius(v, vg) { return Math.max(0.45, 0.6 + 2.6 * Math.pow(Math.max(0, (vg + 0.8 - v) / (vg + 2.2)), 1.5) * (1 + 0.15 * Math.log2(this.zoomf))); }

    _sterne() {
      const vg = this._vgrenze(), pf = {};
      // am hellen Himmel blasser zeichnen, was man mit blossem Auge nicht mehr saehe (bleibt zum Orientieren da)
      const vblass = this.rahmen === "hor" && this.hell > 0.05 ? 6 - 7.5 * this.hell : 99;
      this.sichtSterne = [];
      const zeichne = (ra, dec, v, bv, id, hip) => {
        if (v > vg) return;
        const q = this._radec(ra, dec);
        if (!this._sichtbar(q)) return;
        const r = this._sternradius(v, vg), k = bv == null ? 1 : bv < 0.0 ? 0 : bv < 0.6 ? 1 : bv < 1.2 ? 2 : 3;
        const [x, y] = q.p;
        const kk = k + (v > vblass ? "b" : "");
        pf[kk] = (pf[kk] || "") + `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`;
        const ans = this;
        this.treffer.push({ x: x, y: y, r: r, n: hip ? "S:" + hip : null, info() { return ans._sternInfo(ra, dec, v, id, hip, q); } });
        if (hip && v < 4.5) this.sichtSterne.push({ x: x, y: y, r: r, v: v, hip: hip });
        if (v < 3.5) this.boxen.push([x - r - 1, y - r - 1, x + r + 1, y + r + 1]);
      };
      for (const s of this.d.sterne) zeichne(s[0], s[1], s[2], s[3], s[4] ? "HIP " + s[4] : "", s[4]);
      if (this.ansicht === "karte" && vg > this.d.vmax && this.objekt) {
        const o = this.d.objekte[this.objekt];
        for (const s of (o && o.feld) || []) if (!s[3].startsWith("HIP") || s[2] > this.d.vmax) zeichne(s[0], s[1], s[2], null, s[3], 0);
      }
      for (const k in pf) if (pf[k]) el("path", { d: pf[k], class: "h-stern h-bv" + k[0] + (k[1] ? " h-blass" : "") }, this.g.sterne);
    }
    // Infokasten in Worten: Richtung und Hoehe, Helligkeit mit Erklaerung, Koordinaten klein darunter
    _infoLage(q) {
      if (q.alt === undefined) return "";
      const sp = this.sprache, t = TXT[sp];
      return `<br>${t.richtung} ${zahl(q.az, 0, sp)}° ${richtung16(q.az, sp)} · ${t.hoehe} ${zahl(q.alt, 0, sp)}° ${q.alt < 0 ? t.unter : t.ueber}`;
    }
    _infoHell(v) { const sp = this.sprache, t = TXT[sp]; return `${t.hell} ${zahl(v, 1, sp)} ${t.mag} (${t.heller})`; }
    _infoKoord(ra, dec) { const t = TXT[this.sprache]; return `<br><small>${t.koord}: α ${hms(ra, this.sprache)}  δ ${gms(dec)}</small>`; }
    _sternInfo(ra, dec, v, id, hip, q) {
      const sp = this.sprache, n = hip && this.d.namen[hip], t = TXT[sp];
      const e = this._eigenname(n, hip);
      let kopf = n ? (e ? `${e}${n[1] ? " · " + n[1] : ""}` : n[1]) : (id || t.stern);
      return `<b>${kopf}</b>${this._infoLage(q)}<br>${this._infoHell(v)}${this._infoKoord(ra, dec)}<br><small>${id}</small>`;
    }

    // --- Deep-Sky (Messier, daten.deepsky: [m, typ, ra, dec, mag, maj, min, pa, name, id], OpenNGC)
    _deepsky() {
      const pf = { "": "", "-oc": "", "-as": "" }, f = n => n.toFixed(1), ans = this;
      for (const o of this.d.deepsky) {
        const [m, typ, ra, dec, mag, maj, mi, pa] = o;
        const q = this._radec(ra, dec);
        if (!this._sichtbar(q) || (this.rahmen === "hor" && q.alt < 0)) continue;
        const [x, y] = q.p, h = 0.1, vz = dec > 89 ? -1 : 1;
        // Nord- und Ostrichtung am Bildschirm und Massstab (px je Grad) am Ort des Objekts
        const qn = this._radec(ra, dec + vz * h), qe = this._radec(ra + h / Math.max(0.02, Math.cos(dec * D2R)), dec);
        let nx = 0, ny = -1, ex = this.spiegeln ? -1 : 1, ey = 0, jeGrad = this.s * D2R;
        if (qn.p && qe.p) {
          nx = (qn.p[0] - x) * vz; ny = (qn.p[1] - y) * vz; ex = qe.p[0] - x; ey = qe.p[1] - y;
          const ln = Math.hypot(nx, ny) || 1, le = Math.hypot(ex, ey) || 1;
          jeGrad = ln / h; nx /= ln; ny /= ln; ex /= le; ey /= le;
        }
        let a = Math.max(3, (maj || 0) / 120 * jeGrad), r = a, d = "";
        const kreis = (rr) => `M${f(x + rr)} ${f(y)}A${f(rr)} ${f(rr)} 0 1 0 ${f(x - rr)} ${f(y)}A${f(rr)} ${f(rr)} 0 1 0 ${f(x + rr)} ${f(y)}`;
        const linie = (r1, r2, ux, uy) => `M${f(x + r1 * ux)} ${f(y + r1 * uy)}L${f(x + r2 * ux)} ${f(y + r2 * uy)}`;
        let k = "";
        if (typ === "G") {
          const w = (pa || 0) * D2R, ux = Math.cos(w) * nx + Math.sin(w) * ex, uy = Math.cos(w) * ny + Math.sin(w) * ey;
          const b = Math.max(1.4, a * Math.max(0.25, Math.min(1, maj && mi ? mi / maj : 1)));
          const rot = (Math.atan2(uy, ux) * R2D).toFixed(1);
          d = `M${f(x + a * ux)} ${f(y + a * uy)}A${f(a)} ${f(b)} ${rot} 1 0 ${f(x - a * ux)} ${f(y - a * uy)}` +
            `A${f(a)} ${f(b)} ${rot} 1 0 ${f(x + a * ux)} ${f(y + a * uy)}`;
        } else if (typ === "NB" || typ === "CN") {
          const c = a * 0.9, ecke = (s, z) => `${f(x + c * (s * ex + z * nx))} ${f(y + c * (s * ey + z * ny))}`;
          d = `M${ecke(-1, -1)}L${ecke(1, -1)}L${ecke(1, 1)}L${ecke(-1, 1)}Z`;
          if (typ === "CN") d += kreis(0.6 * c);
          r = c * 1.2;
        } else {
          d = kreis(a);
          k = typ === "OC" ? "-oc" : typ === "AS" ? "-as" : "";
          if (typ === "GC") d += linie(-a, a, nx, ny) + linie(-a, a, ex, ey);
          if (typ === "PN") { for (const [ux, uy] of [[nx, ny], [-nx, -ny], [ex, ey], [-ex, -ey]]) d += linie(a, a + 2.5, ux, uy); r = a + 2.5; }
        }
        pf[k] += d;
        const nm = this.zoomf >= 2 || this.ansicht === "karte" ? messierName(o, this.sprache, false) : "";
        const name = "M " + m + (nm ? " " + nm : "");
        this._dsoSicht.push({ x: x, y: y, r: r, name: name });
        this.treffer.push({ x: x, y: y, r: Math.min(r, 8), n: "M:" + m, info() { return ans._dsoInfo(o, q); } });
      }
      for (const k in pf) if (pf[k]) el("path", { d: pf[k], class: "h-dso" + k }, this.g.deepsky);
      // Symbole gleich belegen, damit Planeten- und Sternnamen sie nicht ueberdecken ("Mars" auf einem M-Symbol)
      for (const s of this._dsoSicht) if (s.r <= 15) this.boxen.push([s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r]);
    }
    _deepskyNamen() {
      const liste = this._dsoSicht || [];
      for (const s of liste) this._marke(s.x, s.y, Math.min(s.r, 15) + 3, s.name, "h-dsotext", false);
    }
    _dsoInfo(o, q) {
      const sp = this.sprache, t = TXT[sp], [m, typ, ra, dec, mag, maj, mi, , name, id] = o;
      const nm = messierName(o, sp, false) || name || "";
      let s = `<b>M ${m}${nm ? " · " + nm : ""}</b><br>${DSO_TXT[sp][typ] || typ}`;
      if (maj) s += ` · ${zahl(maj, maj < 10 ? 1 : 0, sp)}′${mi && mi !== maj ? " × " + zahl(mi, mi < 10 ? 1 : 0, sp) + "′" : ""}`;
      s += this._infoLage(q);
      if (mag !== null && mag !== undefined) s += `<br>${this._infoHell(mag)}`;
      s += this._infoKoord(ra, dec);
      if (id && id !== "M " + m) s += `<br><small>${id}</small>`;
      if (BASIS && !(DSS_INFO && !DSS_INFO.objekte[m])) {
        const e = DSS_INFO && DSS_INFO.objekte[m], qu = e && e.quelle ? e.quelle : "DSS STScI/NASA, CDS";
        const br = e && e.fov ? ` · ${t.bildbreite} ${e.fov >= 1 ? zahl(e.fov, 1, sp) + "°" : zahl(e.fov * 60, 0, sp) + "′"}` : "";
        s += `<span class="h-dss"><br><img src="${BASIS}dss/M${String(m).padStart(3, "0")}.jpg" width="240" height="180" loading="lazy" alt="" ` +
          `onerror="this.parentNode.remove()"><br><small>${String(qu).replace(/[&<>]/g, "")}${br}</small></span>`;
      }
      return s;
    }

    _koerper() {
      const sp = this.sprache, sicht = [];
      this._mondScheibe = null;
      // Reihenfolge: Sonne, Planeten, zuletzt der Mond. Er ist am naechsten und deckt, was hinter seiner Scheibe steht
      // (Planetenbedeckungen, Sonnenfinsternis); Sterne und Messier liegen in tieferen Ebenen ohnehin darunter.
      const namen = Object.keys(this.d.koerper).sort((a, b) => (a === "MOND") - (b === "MOND"));
      const mond = this.d.koerper.MOND ? this._koerperStelle("MOND") : null;
      for (const n of namen) {
        const e = this.d.koerper[n], p = n === "SONNE" ? this.sonne : n === "MOND" ? mond : this._koerperStelle(n);
        if (!p) continue;
        const q = this._radec(p.ra, p.dec);
        if (!this._sichtbar(q)) continue;
        const [x, y] = q.p, rw = Math.asin(Math.min(1, e.r / p.d)) * R2D;
        const rpx = Math.max(n === "MOND" || n === "SONNE" ? 6 : 2.5 + Math.max(0, -(p.mag || 3)) * 0.9, rw * D2R * this.s);
        // vom Mond bedeckt? (wirkliche Scheiben, topozentrisch; nur fuer den Infokasten, gezeichnet wird ohnehin darunter)
        let bedeckt = false;
        if (mond && n !== "MOND" && n !== "SONNE") {
          const rm = Math.asin(Math.min(1, this.d.koerper.MOND.r / mond.d)) * R2D;
          bedeckt = winkel(p.ra, p.dec, mond.ra, mond.dec) < rm - rw;
        }
        if (n === "MOND") { this._mond(x, y, rpx, p); this._mondScheibe = [x, y, rpx]; }
        else el("circle", { cx: x, cy: y, r: rpx, class: "h-" + (n === "SONNE" ? "sonne" : "planet") }, this.g.koerper);
        // alle Scheiben belegen, bevor beschriftet wird ("Sun" lag auf der Mond- bzw. Venusscheibe)
        const b = [x - rpx - 1, y - rpx - 1, x + rpx + 1, y + rpx + 1];
        this.boxen.push(b); this.kboxen.push(b);
        sicht.push([n, e, p, q, x, y, rw, rpx, bedeckt]);
      }
      for (const [n, e, p, q, x, y, rw, rpx, bedeckt] of sicht) {
        // hinter dem Mond: kein Name auf der Mondscheibe (der Infokasten sagt es beim Antippen)
        if (!(bedeckt || (n !== "MOND" && n !== "SONNE" && this._hinterMond(x, y)))) this._marke(x, y, rpx + 3, eigen(sp, "K:" + n) || e[sp] || e.en || e.de, n === "URANUS" || n === "NEPTUN" ? "h-koerpertext h-fern" : "h-koerpertext", true);
        const ans = this;
        this.treffer.push({ x: x, y: y, r: rpx, n: "K:" + n, info() { return ans._koerperInfo(eigen(sp, "K:" + n) || e[sp] || e.en || e.de, p, q, rw, n, bedeckt); } });
      }
    }
    _hinterMond(x, y) {                  // Bildpunkt hinter der (gezeichneten) Mondscheibe? Monde, Kometen, Ringe
      const m = this._mondScheibe;
      return !!m && Math.hypot(x - m[0], y - m[1]) < m[2] - 0.5;
    }
    // Erdschatten am Ort des Mondes (geozentrisch): Abstand der Mondmitte von der Schattenachse und die Radien von
    // Kern- und Halbschatten, alles in Grad. Schattenradien nach Chauvenet mit Danjons Erweiterung um 2 % (Atmosphaere).
    _erdschatten() {
      const K = this.d.koerper;
      if (!K.MOND || !K.SONNE) return null;
      const m = stelle(K.MOND, this.jd), s = stelle(K.SONNE, this.jd);
      if (!m || !s) return null;
      const ra = (s.ra + 180) % 360, dec = -s.dec, as = x => Math.asin(Math.min(1, x)) * R2D;
      const pm = as(6378.14 / m.d), ps = as(6378.14 / s.d), ss = as(K.SONNE.r / s.d), sm = as(K.MOND.r / m.d);
      return { ra: ra, dec: dec, gm: m, abst: winkel(m.ra, m.dec, ra, dec), kern: 1.02 * (pm - ss + ps),
        halb: 1.02 * (pm + ss + ps), rm: sm };
    }
    _finsternisZeile() {                 // Kopfkasten: laufende, hier sichtbare Finsternis in Worten
      const t = TXT[this.sprache];
      if (this.sonne && this.d.koerper.MOND) {
        this._tageslicht();
        const a = azalt(this.sonne.ra, this.sonne.dec, this.lst, this.ort.lat)[1];
        if (this.bedeckung > 0 && a > -1) return this.bedeckung >= 1 ? t.sTotal :
          t.sTeil.replace("{p}", Math.max(1, Math.round(this.bedeckung * 100)) + " %");
      }
      const f = this._finsternisText(), m = f && this._koerperStelle("MOND");
      if (m && azalt(m.ra, m.dec, this.lst, this.ort.lat)[1] > -1) return f.split(/[:：]/)[0].trim();
      return "";
    }
    _finsternisText() {                  // Mondfinsternis zur eingestellten Zeit in Worten, sonst ""
      const e = this._erdschatten();
      if (!e || e.abst > e.halb + e.rm) return "";
      const t = TXT[this.sprache];
      if (e.abst <= e.kern - e.rm) return t.mTotal;
      if (e.abst < e.kern + e.rm) {
        const g = (e.kern + e.rm - e.abst) / (2 * e.rm);
        return t.mTeil
          .replace("{p}", Math.round(g * 100) + " %");
      }
      return t.mHalb;
    }
    // Planetenmonde (monde_<J>.json aus tools/monde): beim Heranzoomen um Jupiter und Saturn, massstabsgerecht;
    // Monde hinter der Scheibe oder im Planetenschatten fehlen, Mondschatten auf der Scheibe als schwarzer Punkt
    _monde() {
      const d = this.d;
      if (!d.koerper || !(d.koerper.JUPITER || d.koerper.SATURN)) return;
      const M = d.monde && d.monde.jahr === d.jahr ? d.monde : null;
      const sp = this.sprache, ans = this;
      for (const n of ["JUPITER", "SATURN"]) {
        if (!d.koerper[n]) continue;
        const p = this._koerperStelle(n);
        if (!p) continue;
        const q = this._radec(p.ra, p.dec);
        if (!this._sichtbar(q) || this._hinterMond(q.p[0], q.p[1])) continue;
        const rw = Math.asin(Math.min(1, d.koerper[n].r / p.d)) * R2D;        // Aequatorradius in Grad
        // Pixel je Planetenradius ueber einen Punkt 10 Radien noerdlich (Projektion, Ansicht und Zoom eingerechnet)
        const qn = this._radec(p.ra, p.dec + 10 * rw);
        if (!qn.p) continue;
        const pxr = Math.hypot(qn.p[0] - q.p[0], qn.p[1] - q.p[1]) / 10;
        if (pxr * 8 < 12) continue;                    // noch zu eng: Monde wuerden im Planetenpunkt verschwinden
        if (!M) { this._mondeLaden(); continue; }
        const P = M.planeten[n];
        if (!P) continue;
        const min = (this.zeit - Date.UTC(M.jahr, 0, 1)) / 60000, x = (min - M.t0) / M.dt;
        if (!(x >= 1 && x <= M.n - 3)) continue;
        const i = Math.floor(x), f = x - i;
        const tx = (min - M.tag_t0) / 1440, ti = Math.max(0, Math.min(P.tag.r.length - 2, Math.floor(tx))), tf = tx - ti;
        const tag = k => P.tag[k][ti] + tf * (P.tag[k][ti + 1] - P.tag[k][ti]);
        const pa = tag("pa") * D2R, B = tag("b") * D2R, s = [0, 1, 2].map(j => P.tag.s[3 * ti + j] + tf * (P.tag.s[3 * ti + 3 + j] - P.tag.s[3 * ti + j]));
        const flach = n === "JUPITER" ? 0.0649 : 0.098, bp = Math.sqrt((1 - flach) ** 2 * Math.cos(B) ** 2 + Math.sin(B) ** 2);
        const rg = rw, cd = Math.cos(p.dec * D2R);
        // Himmelsrahmen (x Ost, y Nord, Planetenradien) -> Bildschirm
        const bild = (bx, by) => this._radec(p.ra + bx * rg / cd, p.dec + by * rg);
        const [X0, Y0] = q.p;
        // Saturnring (Aequatorebene): grosse Achse quer zum Pol, kleine Achse |sin B|
        if (n === "SATURN" && pxr >= 2) {
          const pol = bild(Math.sin(pa), Math.cos(pa));
          if (pol.p) {
            const w = Math.atan2(pol.p[1] - Y0, pol.p[0] - X0) * R2D + 90;
            el("ellipse", { cx: X0, cy: Y0, rx: 2.27 * pxr, ry: Math.max(0.5, 2.27 * pxr * Math.abs(Math.sin(B))),
              transform: `rotate(${w.toFixed(1)} ${X0.toFixed(1)} ${Y0.toFixed(1)})`, class: "h-ring" }, this.g.koerper);
          }
        }
        const beschriften = [];
        P.monde.forEach((name, k) => {
          const a = P.xyz[k], w = j => lagrange4(a[3 * (i - 1) + j], a[3 * i + j], a[3 * (i + 1) + j], a[3 * (i + 2) + j], f);
          const mx = w(0) / 100, my = w(1) / 100, mz = w(2) / 10;
          const u = mx * Math.cos(pa) - my * Math.sin(pa), v = mx * Math.sin(pa) + my * Math.cos(pa);
          const auf = u * u + (v / bp) ** 2 < 1;
          const ms = mx * s[0] + my * s[1] + mz * s[2], r2 = mx * mx + my * my + mz * mz;
          const zust = auf && mz > 0 ? "vor" : auf ? "hinter" : ms < 0 && Math.sqrt(Math.max(0, r2 - ms * ms)) < 1 ? "finster" : "";
          // Schatten des Mondes auf der Scheibe
          const disk = ms * ms - r2 + 1;
          if (ms > 0 && disk >= 0 && pxr >= 3) {
            const tt = ms - Math.sqrt(disk);
            if (tt > 0 && mz - tt * s[2] > 0) {
              const sq = bild(mx - tt * s[0], my - tt * s[1]);
              if (sq.p) el("circle", { cx: sq.p[0], cy: sq.p[1], r: Math.max(1.2, 0.08 * pxr), class: "h-mondschatten" }, this.g.koerper);
            }
          }
          if (zust === "hinter" || zust === "finster") return;
          const mq = bild(mx, my);
          if (!mq.p || !this._drin(mq.p, 2) || this._hinterMond(mq.p[0], mq.p[1])) return;
          const nm = eigen(sp, "T:" + name) || (MONDNAMEN[sp] || MONDNAMEN.en)[name] || name;
          el("circle", { cx: mq.p[0], cy: mq.p[1], r: 2, class: "h-trabant" + (zust === "vor" ? " h-vor" : "") }, this.g.koerper);
          // erst alle Mondpunkte belegen, dann beschriften (Kallisto/Ganymed bzw. Europa/Io lagen aneinander)
          this.boxen.push([mq.p[0] - 2.5, mq.p[1] - 2.5, mq.p[0] + 2.5, mq.p[1] + 2.5]);
          if (pxr >= 1.5 && zust !== "vor") beschriften.push([mq.p[0], mq.p[1], nm]);
          const T = TXT[sp];
          this.treffer.push({ x: mq.p[0], y: mq.p[1], r: 3, info() {
            return `<b>${nm}</b><br>${T.mondVon[n]}${zust === "vor" ? `<br>${T.vorScheibe}` : ""}`; } });
        });
        // mit 3 px Luft zu anderen Beschriftungen; am Planeten Uebriges weglassen statt ueberlappen
        for (const [mx, my, nm] of beschriften) this._marke(mx, my, 4, nm, "h-trabanttext", false);
      }
    }
    _mondeLaden() {                      // monde_<J>.json neben bahnen_<J>.json, einmal je Jahr
      const d = this.d, j = d.jahr;
      if (!d._bahnenUrl || this._mondeLaedt === j || (this._mondeFehlt && this._mondeFehlt.has(j))) return;
      this._mondeLaedt = j;
      fetch(d._bahnenUrl.replace(/bahnen_\d{4}\.json/, `monde_${j}.json`))
        .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(m => { this._mondeLaedt = null; if (m.jahr === this.d.jahr) { this.d.monde = m; this.zeichne(); } })
        .catch(() => { this._mondeLaedt = null; (this._mondeFehlt = this._mondeFehlt || new Set()).add(j); });
    }
    _koerperInfo(name, p, q, rw, n, bedeckt) {
      const sp = this.sprache, t = TXT[sp];
      let s = `<b>${name}</b>${this._infoLage(q)}`;
      if (bedeckt) s += `<br>${t.bedeckt}`;
      if (n === "MOND") { const f = this._finsternisText(); if (f) s += `<br>${f}`; }
      if (n === "SONNE" && this.bedeckung > 0) {          // Sonnenfinsternis: bedeckter Flaechenanteil (aus _tageslicht)
        const b = this.bedeckung;
        s += "<br>" + (b >= 1 ? t.sTotal :
          t.sTeilL.replace("{p}", Math.max(1, Math.round(b * 100)) + " %"));
      }
      if (p.mag !== undefined && p.mag !== null) s += `<br>${this._infoHell(p.mag)}`;
      s += `<br>${t.abstand} ${p.d > 3e6 ? zahl(p.d / 149597870.7, 3, sp) + ` ${t.ae} <small>(${t.aeL})</small>` : Math.round(p.d).toLocaleString(PAKET[sp] ? PAKET[sp].locale : sp) + ` ${t.km}`}`;
      s += this._infoKoord(p.ra, p.dec);
      if (rw > 0.05) s += ` · Ø ${zahl(2 * rw * 60, 1, sp)}′`;
      return s;
    }
    _mond(x, y, r, p) {                  // Mond mit Lichtgestalt; helle Seite zur Sonne
      el("circle", { cx: x, cy: y, r: r, class: "h-mond-dunkel" }, this.g.koerper);
      if (!this.sonne) return;
      const e = winkel(p.ra, p.dec, this.sonne.ra, this.sonne.dec) * D2R, k = (1 - Math.cos(e)) / 2;
      const qs = this._radec(this.sonne.ra, this.sonne.dec);
      let ang = 0;
      if (qs.p) ang = Math.atan2(qs.p[1] - y, qs.p[0] - x);
      else {                             // Sonne ausserhalb: Richtung ueber einen Punkt kurz Richtung Sonne
        const f = 0.5 / Math.max(e * R2D, 0.5), q2 = this._radec(p.ra + f * (((this.sonne.ra - p.ra + 540) % 360) - 180), p.dec + f * (this.sonne.dec - p.dec));
        if (q2.p) ang = Math.atan2(q2.p[1] - y, q2.p[0] - x);
      }
      const c = Math.cos(ang + Math.PI / 2), s = Math.sin(ang + Math.PI / 2);
      const ax = x + r * c, ay = y + r * s, bx = x - r * c, by = y - r * s;
      const rx = r * Math.abs(1 - 2 * k), rot = (ang * R2D).toFixed(1);
      // Halbkreis auf der Sonnenseite, zurueck ueber die Terminator-Ellipse
      const d = `M${ax.toFixed(2)} ${ay.toFixed(2)}A${r} ${r} 0 0 0 ${bx.toFixed(2)} ${by.toFixed(2)}` +
        `A${rx.toFixed(2)} ${r} ${rot} 0 ${k > 0.5 ? 0 : 1} ${ax.toFixed(2)} ${ay.toFixed(2)}Z`;
      el("path", { d: d, class: "h-mond-hell" }, this.g.koerper);
      this._mondfinsternis(x, y, r, p);
    }
    // Mondfinsternis: Halb- und Kernschatten auf der Mondscheibe, im Massstab der gezeichneten Scheibe (die bei kleinem
    // Zoom vergroessert ist), Lage vom Mond zur Schattenachse wie am Himmel. Kernschatten dunkel kupferrot.
    _mondfinsternis(x, y, r, p) {
      const e = this._erdschatten();
      if (!e || e.abst > e.halb + e.rm) return;
      const k = r / e.rm;                                 // Pixel je Grad im Massstab der Mondscheibe
      // Richtung zur Schattenachse am Bildschirm: Punkt vom (topozentrischen) Mond ein Stueck Richtung Achse
      const dra = ((e.ra - e.gm.ra + 540) % 360) - 180, ddec = e.dec - e.gm.dec, L = Math.hypot(dra * Math.cos(p.dec * D2R), ddec) || 1;
      const st = Math.min(0.5, e.abst) / L, q2 = this._radec(p.ra + dra * st, p.dec + ddec * st);
      let ux = 1, uy = 0;
      if (q2.p) { const l = Math.hypot(q2.p[0] - x, q2.p[1] - y); if (l > 1e-6) { ux = (q2.p[0] - x) / l; uy = (q2.p[1] - y) / l; } }
      const sx = x + ux * e.abst * k, sy = y + uy * e.abst * k;
      const id = "h-mondclip" + (this._clipNr = (this._clipNr || 0) + 1);
      const cp = el("clipPath", { id: id }, this.g.koerper);
      el("circle", { cx: x, cy: y, r: r }, cp);
      const g = el("g", { "clip-path": `url(#${id})` }, this.g.koerper);
      // Halbschatten: nach innen dunkler (drei Ringe), Kernschatten dunkel kupferrot, Rand weich
      for (const [f, o] of [[1, 0.16], [0.82, 0.14], [0.64, 0.14]]) {
        const rr = e.kern + (e.halb - e.kern) * f;
        el("circle", { cx: sx, cy: sy, r: rr * k, class: "h-halbschatten", "fill-opacity": o }, g);
      }
      if (e.abst < e.kern + e.rm) {
        el("circle", { cx: sx, cy: sy, r: e.kern * k * 1.015, class: "h-kernschatten h-kernrand" }, g);
        el("circle", { cx: sx, cy: sy, r: e.kern * k, class: "h-kernschatten" }, g);
      }
    }

    _objekte() {
      const sp = this.sprache;
      for (const n in (this.d.objekte || {})) {
        const e = this.d.objekte[n], g = stelle(e, this.jd);
        if (!g) continue;
        const akt = n === this.objekt;
        if (this.ansicht === "karte" && akt) this._spur(e);
        const p = topo(g, this.ort, this.lst), q = this._radec(p.ra, p.dec);
        if (!this._sichtbar(q) || this._hinterMond(q.p[0], q.p[1])) continue;
        const [x, y] = q.p;
        el("circle", { cx: x, cy: y, r: akt ? 4 : 3, class: "h-objekt" }, this.g.koerper);
        this.boxen.push([x - 5, y - 5, x + 5, y + 5]);
        this._marke(x, y, 6, e[sp] || e.en || n, "h-objekttext", true);
        const ans = this;
        this.treffer.push({ x: x, y: y, r: 4, n: n, info() { return ans._koerperInfo(e[sp] || e.en || n, p, q, 0); } });
      }
    }
    _spur(e) {
      const p = [];
      for (let i = 0; i < e.ra.length; i++) p.push([e.ra[i], e.dec[i]]);
      this._pfad(p, this.g.spur, { class: "h-spur" });
      const sp = this.sprache, schr = this.zoomf > 4 ? 2 : this.zoomf > 1.5 ? 5 : 10;
      for (let i = 0; i < e.ra.length; i++) {
        const jd = e.t0 + i * e.dt, w = wandzeit((jd - 2440587.5) * 86400000, "UTC");
        if (w.t !== 1 && (w.t - 1) % schr !== 0 || w.t > 29) continue;
        const q = this._p(e.ra[i], e.dec[i]);
        if (!this._drin(q)) continue;
        el("circle", { cx: q[0], cy: q[1], r: 2.2, class: "h-spurmarke" }, this.g.spur);
        const m = e.mag ? e.mag[Math.min(e.mag.length - 1, Math.round(i * e.dt))] : null;
        this._marke(q[0], q[1], 4, `${w.t}.${w.m}.` + (m != null ? ` ${zahl(m, 1, sp)}` : ""), "h-spurtext", false);
      }
    }

    _horizont() {
      const g = this.g.boden;
      if (this.ansicht === "ganzhimmel") {
        const cx = this.W / 2 + this.tx, cy = this.H / 2 + this.ty, R = this.s * 2;
        el("path", { d: `M0 0H${this.W}V${this.H}H0Z M${cx + R} ${cy}A${R} ${R} 0 1 0 ${cx - R} ${cy}A${R} ${R} 0 1 0 ${cx + R} ${cy}Z`,
          class: "h-boden", "fill-rule": "evenodd" }, g);
        el("circle", { cx: cx, cy: cy, r: R, class: "h-rand" }, g);
        for (const [x, y, n] of this._ri) this._text(x, y, n, "h-richtung", "middle", false);
        return;
      }
      if (this._durchJetzt) {               // Blick durchs Geraet (gedreht, kleines Feld): Boden als Halbebene unter der Horizontlinie
        const a = this._p(this.lon0 - 2, 0), b = this._p(this.lon0 + 2, 0), z0 = this._p(this.lon0, 0), z1 = this._p(this.lon0, 1);
        if (!(a && b && z0 && z1)) return;
        let ux = b[0] - a[0], uy = b[1] - a[1], gx = z0[0] - z1[0], gy = z0[1] - z1[1];
        const lu = Math.hypot(ux, uy), lg = Math.hypot(gx, gy);
        if (!(lu > 0 && lg > 0)) return;
        ux /= lu; uy /= lu; gx /= lg; gy /= lg;
        const B = 1e5, P = (i, j) => `${(z0[0] + i * ux * B + j * gx * B).toFixed(1)} ${(z0[1] + i * uy * B + j * gy * B).toFixed(1)}`;
        el("path", { d: `M${P(-1, 0)}L${P(1, 0)}L${P(1, 1)}L${P(-1, 1)}Z`, class: "h-boden" }, g);
        return;
      }
      this._huegel();
      // Horizontpunkte in Azimut-Reihenfolge, beginnend gegenueber der Blickrichtung: der unsichtbare Teil (hinter dem
      // Betrachter) liegt dann an beiden Enden, der sichtbare ist zusammenhaengend. Nach x sortieren ging nicht: bei
      // steilem Blick (lat0 > ~30 Grad) ist der ganze Horizontkreis sichtbar und die Sortierung springt zwischen den Aesten.
      const pk = []; let fehlt = false;
      for (let i = 1; i < 360; i++) {
        const p = this._p(this.lon0 + 180 + i, 0);
        if (p) pk.push(p); else fehlt = true;
      }
      const f = n => n.toFixed(1);
      if (!fehlt && pk.length > 2) {          // ganzer Horizont sichtbar: Boden = ausserhalb des Kreises
        let d = `M0 0H${this.W}V${this.H}H0Z M${f(pk[0][0])} ${f(pk[0][1])}`;
        for (const p of pk.slice(1)) d += `L${f(p[0])} ${f(p[1])}`;
        el("path", { d: d + "Z", class: "h-boden", "fill-rule": "evenodd" }, g);
      } else if (pk.length > 1 && pk[0][1] < 0 && pk[pk.length - 1][1] < 0) {
        // steiler Blick: beide Enden ueber dem Bild, der Bogen laeuft aussen herum durch das Bild. Mit der Sehne oben
        // schliessen (liegt ganz ueber dem Bild) und Rahmen minus Bogen fuellen; senkrechte Schliesslinien nach unten
        // schnitten sonst durch den Himmel
        let d = `M0 0H${this.W}V${this.H}H0Z M${f(pk[0][0])} ${f(pk[0][1])}`;
        for (const p of pk.slice(1)) d += `L${f(p[0])} ${f(p[1])}`;
        el("path", { d: d + "Z", class: "h-boden", "fill-rule": "evenodd" }, g);
      } else if (pk.length > 1) {
        let d = `M${f(pk[0][0])} ${this.H + 10}`;
        for (const p of pk) d += `L${f(p[0])} ${f(p[1])}`;
        el("path", { d: d + `L${f(pk[pk.length - 1][0])} ${this.H + 10}Z`, class: "h-boden" }, g);
      }
      for (const [x, y, n] of this._ri) this._text(x, y, n, "h-richtung", "middle", false);
    }

    // --- Beschriftung ohne Ueberlappung (Kaesten wie in karten.py)
    _frei(b) { return b[0] >= 0 && b[2] <= this.W && b[1] >= 0 && b[3] <= this.H && !this.boxen.some(c => c[0] < b[2] && c[2] > b[0] && c[1] < b[3] && c[3] > b[1]) && !this._aufHorizont(b) && this._imKreis(b); }
    // ganzer Himmel: Beschriftung ganz innerhalb des Horizontkreises (Namen lagen auf dem Kreisrand: Mars, Füllen, Crater)
    _imKreis(b) {
      if (this.ansicht !== "ganzhimmel") return true;
      const cx = this.W / 2 + this.tx, cy = this.H / 2 + this.ty, R = this.s * 2 - 3;
      return [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].every(([x, y]) => Math.hypot(x - cx, y - cy) <= R);
    }
    _messe(text, cls, fs, fett) {        // Breite/Hoehe einer Beschriftung, gemessen (mit Zwischenspeicher), sonst geschaetzt
      const k = cls + "|" + text;
      this._mass = this._mass || new Map();
      if (this._mass.has(k)) return this._mass.get(k);
      let m = [text.length * fs * (fett ? 0.64 : 0.56), fs * 1.05];
      try {
        const t = this._text(-1000, -1000, text, cls, "start", false), b = t.getBBox();
        t.remove();
        if (b && b.width) m = [b.width + 1, Math.max(b.height, fs)];
      } catch (e) { /* ohne Layout (Node-Test): Schaetzung */ }
      this._mass.set(k, m);
      return m;
    }
    _marke(x, y, ab, text, cls, pflicht) {
      const fern = cls.indexOf("h-fern") >= 0, fett = !fern && (cls === "h-koerpertext" || cls === "h-objekttext");
      const fs = fern ? 11 : fett ? 12.5 : cls === "h-bildtext" ? 11 : 10.5;
      // Trabanten- und Messier-Namen mit etwas Luft (dicht stehende Monde, M 81/82, M 42/43)
      const luft = cls === "h-trabanttext" || cls === "h-dsotext" ? 3 : 0;
      const [w0, h0] = this._messe(text, cls, fs, fett), w = w0 + 2 * luft, h = h0 + luft;
      const st = [[ab, 0, "start"], [-ab, 0, "end"], [0, -ab - h / 2, "middle"], [0, ab + h / 2, "middle"],
        [ab * 0.7, -ab * 0.7 - h / 3, "start"], [-ab * 0.7, -ab * 0.7 - h / 3, "end"], [ab * 0.7, ab * 0.7 + h / 3, "start"], [-ab * 0.7, ab * 0.7 + h / 3, "end"]];
      const kasten = ([dx, dy, an]) => {
        const x0 = an === "start" ? x + dx : an === "end" ? x + dx - w : x + dx - w / 2;
        return [x0, y + dy - h / 2, x0 + w, y + dy + h / 2];
      };
      for (const s of (cls === "h-bildtext" ? [[0, 0, "middle"], [0, -14, "middle"], [0, 14, "middle"]] : st)) {
        const b = kasten(s);
        if (this._frei(b)) { this.boxen.push(b); if (pflicht) this.kboxen.push(b); return this._text(x + s[0], y + s[1] + fs * 0.35, text, cls, s[2], false); }
      }
      if (pflicht) {   // weiter weg versuchen (dicht stehende Planeten, z. B. Saturn und Neptun)
        for (const f of [2, 3.2]) for (const s of st) {
          const b = kasten([s[0] * f, s[1] * f, s[2]]);
          if (this._frei(b)) { this.boxen.push(b); this.kboxen.push(b); return this._text(x + s[0] * f, y + s[1] * f + fs * 0.35, text, cls, s[2], false); }
        }
      }
      if (pflicht) {   // alles belegt: Ueberlappung mit Sternnamen hinnehmen, aber nie ueber den Rand, die Kopfzeile oder Himmelsrichtungen
        const imRahmen = b => b[0] >= 0 && b[2] <= this.W && b[1] >= 0 && b[3] <= this.H;
        const hart = b => (this.sperr || []).some(c => c[0] < b[2] && c[2] > b[0] && c[1] < b[3] && c[3] > b[1]);
        const unter = s => {             // Stelle unter die sperrende Flaeche (Kopfzeile) bzw. darueber (Richtungen) schieben
          const b = kasten(s), c = (this.sperr || []).find(c => c[0] < b[2] && c[2] > b[0] && c[1] < b[3] && c[3] > b[1]);
          if (!c) return s;
          const dy = c[1] < this.H / 2 ? c[3] - b[1] + 1 : c[1] - b[3] - 1;
          return [s[0], s[1] + dy, s[2]];
        };
        // Planeten-/Objektnamen untereinander nie ueberdecken (Sonne/Mond/Venus bei Konjunktionen); Sternnamen notfalls ja
        const koerper = b => (this.kboxen || []).some(c => c[0] < b[2] && c[2] > b[0] && c[1] < b[3] && c[3] > b[1]);
        const weit = [1, 2, 3.2, 4.5, 6].flatMap(f => st.map(s => [s[0] * f, s[1] * f, s[2]]));
        const gut = s => { const b = kasten(s); return imRahmen(b) && !hart(b); };
        const rein = weit.find(s => gut(s) && !koerper(kasten(s)))
          || weit.map(unter).find(s => gut(s) && !koerper(kasten(s)))
          || st.find(gut) || st.map(unter).find(gut)
          || st.find(s => imRahmen(kasten(s))) || (x + ab + w > this.W ? [-ab, 0, "end"] : st[0]);
        this.boxen.push(kasten(rein)); this.kboxen.push(kasten(rein));
        return this._text(x + rein[0], y + rein[1] + fs * 0.35, text, cls, rein[2], false);
      }
      return null;
    }
    _text(x, y, s, cls, an, box) {
      const t = el("text", { x: x.toFixed(1), y: y.toFixed(1), class: cls, "text-anchor": an || "start" }, this.g.text);
      t.textContent = s;
      return t;
    }
    _bildnamen() {
      if (this.zoomf < 0.8) return;
      for (const [abk, de, en, orte] of this.d.bilder) {
        for (const o of orte) {
          const q = this._radec(o[0], o[1]);
          if (!this._sichtbar(q)) continue;
          if (this._marke(q.p[0], q.p[1], 0, eigen(this.sprache, "B:" + abk) || (this.sprache === "de" ? de : en), "h-bildtext", false)) break;
        }
      }
    }
    _sternnamen() {
      const klein = this.W < 600, grenze = (klein ? 1.0 : 1.6) + 1.5 * Math.log2(Math.max(1, this.zoomf));
      for (const s of this.sichtSterne.sort((a, b) => a.v - b.v)) {
        if (s.v > grenze) break;
        const n = this.d.namen[s.hip];
        if (!n) continue;
        const e = this._eigenname(n, s.hip), t = e || (s.v < grenze - 1 && !(klein && this.zoomf < 2) ? (n[1] || "").split(" ")[0] : "");
        if (t) this._marke(s.x, s.y, s.r + 3, t, e ? "h-sterntext" : "h-bayertext", false);
      }
    }
    _kopf() {          // Ort, Koordinaten, Zeit; bei wenig Platz auf mehrere Zeilen, Ganzhimmel unten links (oben steht N)
      const w = wandzeit(this.zeit, this.ort.tz), sp = this.sprache;
      const uhr = `${String(w.std).padStart(2, "0")}:${String(w.min).padStart(2, "0")}`;
      const tag = PAKET[sp] ? new Date(Date.UTC(w.j, w.m - 1, w.t)).toLocaleDateString(PAKET[sp].locale, { dateStyle: "medium", timeZone: "UTC" }) : sp === "de" ? `${w.t}.${w.m}.${w.j}` : `${w.j}-${String(w.m).padStart(2, "0")}-${String(w.t).padStart(2, "0")}`;
      const teile = [this.ort.name || "", `${zahl(this.ort.lat, 2, sp)}° ${zahl(this.ort.lon, 2, sp)}°`,
        `${tag} ${uhr} ${zonenKuerzel(this.zeit, this.ort.tz, sp)}`].filter(Boolean);
      const fin = this._finsternisZeile();
      const ganz = this.ansicht === "ganzhimmel";
      const klein = this.W < 600, kc = klein ? "h-kopf h-klein" : "h-kopf";   // Handy: kleinere Kopfzeile
      const breite = s => this._messe(s, kc, klein ? 10.5 : 12, false)[0];
      const lh = klein ? 13 : 16;
      const umbruch = (tt, maxw) => {
        const zeilen = [];
        for (const t of tt) {
          const z = zeilen.length ? zeilen[zeilen.length - 1] + (zeilen.length === 1 && zeilen[0] === tt[0] ? " " : " · ") + t : null;
          if (z && breite(z) <= maxw) zeilen[zeilen.length - 1] = z; else zeilen.push(t);
        }
        return zeilen;
      };
      let zeilen = umbruch(teile, ganz ? this.W / 2 - 30 : this.W - 24);
      if (ganz) {      // Kasten unten links so schmal umbrechen, dass er neben dem Himmelskreis bleibt (Handy)
        const cx = this.W / 2 + this.tx, cy = this.H / 2 + this.ty, R = this.s * 2;
        const frei = z => {
          const bw = Math.max(...z.map(breite)) + 16, y = this.H - z.length * lh - 12;
          const dx = Math.max(0, cx - bw), dy = Math.max(0, y - cy);
          return Math.hypot(dx, dy) > R + 2;
        };
        const ohneKoord = [teile[0], teile[teile.length - 1]];
        const wahl = [zeilen, umbruch(teile, 0), umbruch(ohneKoord, 0)].find(frei);
        if (wahl) zeilen = wahl;
      }
      if (fin) zeilen = zeilen.concat([fin]);
      const bw = Math.max(...zeilen.map(breite)), hh = zeilen.length * lh + 6;
      const y0 = ganz ? this.H - hh - 4 : 6;
      el("rect", { x: 4, y: y0, width: (bw + 12).toFixed(1), height: hh, rx: 4, class: "h-kopfgrund" }, this.g.text);
      zeilen.forEach((z, i) => this._text(10, y0 + (klein ? 12 : 14) + i * lh, z, kc, "start", false));
      const b = [0, y0 - 2, bw + 16, y0 + hh + 2];
      this.boxen.push(b); this.sperr.push(b);
    }
  }

  // ------------------------------------------------------------ Steuerung (Ort, Datum, Zeit)
  HimmelAnsicht.steuerung = function (box, h) {
    const sp = () => h.sprache;
    const T = { de: { ort: "Ort suchen", eigen: "eigener Ort", br: "Breite", la: "Länge", hoehe: "Höhe m", zone: "Zeitzone",
      datum: "Datum", zeit: "Ortszeit", jetzt: "jetzt", ansicht: "Ansicht", ganz: "ganzer Himmel", hor: "Horizont",
      karte: "Aufsuchkarte", objekt: "Objekt", linien: "Sternbilder", grenzen: "Grenzen", namen: "Namen", spiel: "▶", polar: "Polarlicht (Schätzung)",
      deepsky: "Messier", fotohg: "Foto-Hintergrund", kalL: "Kalender öffnen", tagR: "Tag im Jahr", minR: "Uhrzeit", spielL: "Zeit laufen lassen", jetztL: "Zeit auf jetzt setzen",
      fBr: "Breite: Zahl von −90 bis 90 (Nord positiv), z. B. 54,33", fLa: "Länge: Zahl von −180 bis 180 (Ost positiv), z. B. 10,18",
      fTz: "Zeitzone unbekannt: IANA-Name wie Europe/Berlin oder America/New_York", fH: "Höhe: Zahl in Metern",
      letzt: ". Die Karte zeigt weiter den letzten gültigen Ort mit dessen Zeitzone.",
      suche: "Stadt, Land oder Sternwarte", sucheL: "Ort suchen", keine: "Kein Ort gefunden. Oder Breite und Länge eingeben, die Zeitzone ergibt sich dann von selbst.",
      zoneAb: "Zeitzone automatisch ermittelt (nächste größere Stadt)", zoneSee: "Weit von jeder Stadt: Zeitzone nach der Länge",
      zoneAend: "Bei Bedarf im Feld Zeitzone ändern.",
      g_de: "Deutschland", g_stw: "Sternwarten und Dark-Sky-Orte", g_eu: "Europa", g_as: "Asien", g_af: "Afrika",
      g_na: "Nord- und Mittelamerika", g_sa: "Südamerika", g_oc: "Ozeanien", g_an: "Antarktis", g_: "weitere Orte",
      osuche: "Objekt", osucheP: "z. B. Jupiter, Mond, Wega, M 31", osucheL: "Objekt suchen und auswählen", zentr: "Zentrieren",
      zentrL: "Ausgewähltes Objekt in die Bildmitte", folgen: "mitführen", folgenL: "Objekt bleibt in der Bildmitte, auch wenn sich die Zeit ändert",
      weg: "×", wegL: "Auswahl aufheben", okeine: "Nicht gefunden. Vorschlag aus der Liste wählen.",
      geraet: "Teleskop und Kamera", fovZ: "Gesichtsfeld zeigen", gwahl: "Gerät", gart: "Art", okular: "Okular", kamera: "Kamera",
      gft: "Brennweite Teleskop/Objektiv (mm)", gfo: "Brennweite Okular (mm)", gaf: "Eigengesichtsfeld Okular (°)",
      gsb: "Sensorbreite (mm)", gsh: "Sensorhöhe (mm)", gdr: "Kamera gedreht (°)", gmo: "Montierung",
      par: "parallaktisch (Polachse)", azi: "azimutal (Dobson, Stativ)", gzoom: "Auf Gesichtsfeld zoomen", gname: "Name",
      durchZ: "Blick durchs Gerät", dssZ: "Foto (DSS)", gbi: "Bild", bi_s: "seitenrichtig (Kamera, Fernglas)", bi_g: "gespiegelt (Zenitspiegel)",
      bi_d: "um 180° gedreht (Newton, gerader Einblick)",
      gsave: "Gerät speichern", gdel: "Löschen", eigenG: "eigene Einstellung", ohneAuswahl: "Erst ein Objekt anklicken oder suchen.",
      v_stw_vf: "Sternwarte: RC 406/3250 + Vollformat", v_stw_apsc: "Sternwarte: RC 406/3250 + APS-C (Sony, Nikon)",
      v_stw_canon: "Sternwarte: RC 406/3250 + APS-C (Canon)", v_stw_ok40: "Sternwarte: RC 406/3250, Okular 40 mm / 70°",
      v_bino: "Fernglas 10×50", v_dob: "Dobson 200/1200, Okular 25 mm", v_dob2: "Dobson 200/1200, Okular 10 mm",
      v_refr: "Refraktor 80/480 + APS-C-Kamera", v_tele: "Teleobjektiv 300 mm, Vollformat", v_sct: "SC-Teleskop 203/2032 + Planetenkamera" },
      en: { ort: "Find place", eigen: "custom place", br: "Latitude", la: "Longitude", hoehe: "Height m", zone: "Time zone",
      datum: "Date", zeit: "Local time", jetzt: "now", ansicht: "View", ganz: "whole sky", hor: "horizon",
      karte: "finder chart", objekt: "Object", linien: "Constellations", grenzen: "Boundaries", namen: "Names", spiel: "▶", polar: "Aurora (estimate)",
      deepsky: "Messier", fotohg: "Photo background", kalL: "Open calendar", tagR: "Day of the year", minR: "Time of day", spielL: "Run time", jetztL: "Set time to now",
      fBr: "Latitude: number from −90 to 90 (north positive), e.g. 54.33", fLa: "Longitude: number from −180 to 180 (east positive), e.g. 10.18",
      fTz: "Unknown time zone: IANA name such as Europe/Berlin or America/New_York", fH: "Height: number in metres",
      letzt: ". The map still shows the last valid place and its time zone.",
      suche: "City, country or observatory", sucheL: "Search place", keine: "No place found. Or enter latitude and longitude; the time zone is then set automatically.",
      zoneAb: "Time zone set automatically (nearest larger town)", zoneSee: "Far from any city: time zone from the longitude",
      zoneAend: "Change it in the time zone field if needed.",
      g_de: "Germany", g_stw: "Observatories and dark-sky sites", g_eu: "Europe", g_as: "Asia", g_af: "Africa",
      g_na: "North and Central America", g_sa: "South America", g_oc: "Oceania", g_an: "Antarctica", g_: "other places",
      osuche: "Object", osucheP: "e.g. Jupiter, Moon, Vega, M 31", osucheL: "Search and select an object", zentr: "Centre",
      zentrL: "Move the selected object to the centre", folgen: "track", folgenL: "Keep the object centred when the time changes",
      weg: "×", wegL: "Clear selection", okeine: "Not found. Pick a suggestion from the list.",
      geraet: "Telescope and camera", fovZ: "Show field of view", gwahl: "Device", gart: "Type", okular: "Eyepiece", kamera: "Camera",
      gft: "Focal length telescope/lens (mm)", gfo: "Focal length eyepiece (mm)", gaf: "Apparent field of eyepiece (°)",
      gsb: "Sensor width (mm)", gsh: "Sensor height (mm)", gdr: "Camera rotated (°)", gmo: "Mount",
      par: "equatorial (polar axis)", azi: "alt-azimuth (Dobsonian, tripod)", gzoom: "Zoom to field of view", gname: "Name",
      durchZ: "View through the device", dssZ: "Photo (DSS)", gbi: "Image", bi_s: "correct (camera, binoculars)", bi_g: "mirrored (star diagonal)",
      bi_d: "rotated 180° (Newtonian, straight through)",
      gsave: "Save device", gdel: "Delete", eigenG: "custom setting", ohneAuswahl: "First click or search an object.",
      v_stw_vf: "Observatory: RC 406/3250 + full frame", v_stw_apsc: "Observatory: RC 406/3250 + APS-C (Sony, Nikon)",
      v_stw_canon: "Observatory: RC 406/3250 + APS-C (Canon)", v_stw_ok40: "Observatory: RC 406/3250, 40 mm / 70° eyepiece",
      v_bino: "Binoculars 10×50", v_dob: "Dobsonian 200/1200, 25 mm eyepiece", v_dob2: "Dobsonian 200/1200, 10 mm eyepiece",
      v_refr: "Refractor 80/480 + APS-C camera", v_tele: "Telephoto lens 300 mm, full frame", v_sct: "SCT 203/2032 + planetary camera" } };
    const GRUPPEN = ["de", "stw", "eu", "as", "af", "na", "sa", "oc", "an", ""];
    const landNamen = {};                                  // ISO-Code -> Laendername der Sprache (Intl.DisplayNames)
    const landName = cc => {
      if (!cc) return "";
      const k = sp() + cc;
      if (!(k in landNamen)) {
        try { landNamen[k] = new Intl.DisplayNames([PAKET[sp()] ? PAKET[sp()].locale : sp() === "de" ? "de-DE" : "en-GB"], { type: "region" }).of(cc) || cc; }
        catch (e) { landNamen[k] = cc; }
      }
      return landNamen[k];
    };
    const t = k => (PAKET[sp()] ? (PAKET[sp()].steuer || {})[k] || T.en[k] : T[sp()][k]);
    const ortName = o => o.name[sp()] || (PAKET[sp()] && ((PAKET[sp()].orte || {})[o.id] || o.name.en)) || o.name.de;
    box.classList.add("himmel-steuerung");
    const orte = h.orte || [];
    box.innerHTML = `
      <div class="zeile">
        <div class="h-ortwahl"><label for="himmel-ortsuche" data-t="ort"></label>
          <input id="himmel-ortsuche" name="ort" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false"
            aria-controls="himmel-ortliste" autocomplete="off" autocapitalize="off" spellcheck="false" size="22" data-a="sucheL">
          <ul id="himmel-ortliste" class="h-ortliste" role="listbox" hidden></ul></div>
        <label><span data-t="br"></span> <input name="lat" type="text" inputmode="decimal" size="8"></label>
        <label><span data-t="la"></span> <input name="lon" type="text" inputmode="decimal" size="8"></label>
        <label><span data-t="hoehe"></span> <input name="h" type="text" inputmode="numeric" size="5"></label>
        <label><span data-t="zone"></span> <input name="tz" list="himmel-zonen" size="18" autocomplete="off"></label>
        <datalist id="himmel-zonen">${zonenListe().map(z => `<option value="${z}">`).join("")}</datalist>
        <p class="himmel-fehler" role="alert" hidden></p>
        <p class="himmel-suchhinweis" aria-live="polite" hidden></p>
        <p class="himmel-zonhinweis" aria-live="polite" hidden></p>
      </div>
      <div class="zeile">
        <span class="h-datumwahl"><label><span data-t="datum"></span> <input name="datum" type="text" inputmode="numeric" size="10" autocomplete="off" spellcheck="false"></label><button
          name="kal" type="button" data-a="kalL">📅</button><input name="datumw" type="date" class="h-versteckt" tabindex="-1" aria-hidden="true"></span>
        <input name="tag" type="range" min="0" max="364" step="1" class="regler" data-a="tagR">
        <label><span data-t="zeit"></span> <input name="uhr" type="time" step="300"></label>
        <input name="minute" type="range" min="0" max="1435" step="5" class="regler" data-a="minR">
        <button name="jetzt" type="button" data-t="jetzt" data-a="jetztL"></button>
        <button name="spiel" type="button" data-a="spielL">▶</button>
      </div>
      <div class="zeile">
        <label><span data-t="ansicht"></span> <select name="ansicht"><option value="ganzhimmel" data-t="ganz"></option><option value="horizont" data-t="hor"></option><option value="karte" data-t="karte"></option></select></label>
        <label><input name="linien" type="checkbox" checked> <span data-t="linien"></span></label>
        <label${h.d.grenzen && h.d.grenzen.length ? "" : ' style="display:none"'}><input name="grenzen" type="checkbox"> <span data-t="grenzen"></span></label>
        <label><input name="namen" type="checkbox" checked> <span data-t="namen"></span></label>
        <label${h.d.deepsky ? "" : ' style="display:none"'}><input name="deepsky" type="checkbox"${h.optionen.deepsky ? " checked" : ""}> <span data-t="deepsky"></span></label>
        <label><input name="fotohg" type="checkbox"${h.fotoHg ? " checked" : ""}> <span data-t="fotohg"></span></label>
        <label class="h-polarwahl" style="display:none"><input name="polarlicht" type="checkbox"${h.optionen.polarlicht ? " checked" : ""}> <span data-t="polar"></span></label>
      </div>
      <div class="zeile h-objektzeile">
        <label class="h-objektwahl"><span data-t="osuche"></span> <input name="osuche" type="search" list="himmel-objekte" autocomplete="off"
          spellcheck="false" data-a="osucheL"></label>
        <datalist id="himmel-objekte"></datalist>
        <button name="zentr" type="button" data-t="zentr" data-a="zentrL"></button>
        <label data-a="folgenL"><input name="folgen" type="checkbox"> <span data-t="folgen"></span></label>
        <button name="oweg" type="button" data-t="weg" data-a="wegL"></button>
        <p class="himmel-objhinweis" aria-live="polite" hidden></p>
      </div>
      <details class="h-geraet"><summary data-t="geraet"></summary>
        <div class="zeile">
          <label><input name="fov" type="checkbox"> <span data-t="fovZ"></span></label>
          <label><input name="durch" type="checkbox"> <span data-t="durchZ"></span></label>
          <label><input name="dss" type="checkbox" checked> <span data-t="dssZ"></span></label>
          <label><span data-t="gwahl"></span> <select name="gwahl"></select></label>
          <label><span data-t="gart"></span> <select name="gart"><option value="okular" data-t="okular"></option><option value="kamera" data-t="kamera"></option></select></label>
          <label><span data-t="gmo"></span> <select name="gmo"><option value="azimutal" data-t="azi"></option><option value="parallaktisch" data-t="par"></option></select></label>
          <label><span data-t="gbi"></span> <select name="gbi"><option value="seitenrichtig" data-t="bi_s"></option><option value="gespiegelt" data-t="bi_g"></option><option value="gedreht" data-t="bi_d"></option></select></label>
        </div>
        <div class="zeile h-gwerte">
          <label><span data-t="gft"></span> <input name="gft" type="text" inputmode="decimal" size="6"></label>
          <label class="g-ok"><span data-t="gfo"></span> <input name="gfo" type="text" inputmode="decimal" size="5"></label>
          <label class="g-ok"><span data-t="gaf"></span> <input name="gaf" type="text" inputmode="decimal" size="4"></label>
          <label class="g-kam"><span data-t="gsb"></span> <input name="gsb" type="text" inputmode="decimal" size="5"></label>
          <label class="g-kam"><span data-t="gsh"></span> <input name="gsh" type="text" inputmode="decimal" size="5"></label>
          <label class="g-kam"><span data-t="gdr"></span> <input name="gdr" type="text" inputmode="decimal" size="4"></label>
        </div>
        <div class="zeile">
          <button name="gzoom" type="button" data-t="gzoom"></button>
          <label><span data-t="gname"></span> <input name="gname" type="text" size="16" autocomplete="off"></label>
          <button name="gsave" type="button" data-t="gsave"></button>
          <button name="gdel" type="button" data-t="gdel"></button>
        </div>
        <p class="himmel-feldinfo" aria-live="polite"></p>
      </details>`;
    const q = n => box.querySelector(`[name="${n}"]`);
    const jahr = () => wandzeit(h.zeit, h.ort.tz).j;      // Jahr der eingestellten Zeit (Regler folgt dem Jahreswechsel)
    // ---- Objektsuche (datalist): Anzeigename -> Schluessel; die Auswahl gilt auch fuer die Aufsuchkarte
    let objNamen = new Map();
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const ziele = () => {
      const l = h.objektListe();
      objNamen = new Map(l.map(([w, n]) => [suchNorm(n), w]));
      box.querySelector("#himmel-objekte").innerHTML = l.map(([, n]) => `<option value="${esc(n)}">`).join("");
      zeigeAuswahl();
    };
    const zeigeAuswahl = () => {
      const w = h.auswahl;
      if (document.activeElement !== q("osuche")) q("osuche").value = w ? h.name(w) : "";
      q("folgen").checked = !!h.folgen; q("folgen").disabled = !w; q("zentr").disabled = !w; q("oweg").hidden = !w;
      feldInfo();
    };
    const objHinweis = k => { const p = box.querySelector(".himmel-objhinweis"); p.textContent = k ? t(k) : ""; p.hidden = !k; };
    const findeObjekt = v => {
      const n = suchNorm(v);
      if (!n) return null;
      if (objNamen.has(n)) return objNamen.get(n);
      for (const [k, w] of objNamen) if (k.startsWith(n)) return w;              // Anfang reicht ("jup", "m 31")
      const m = /^m ?(\d{1,3})$/.exec(n);
      return m && objNamen.size ? [...objNamen.values()].find(w => w === "M:" + m[1]) || null : null;
    };
    q("osuche").addEventListener("change", () => {
      const v = q("osuche").value.trim();
      if (!v) return;
      const w = findeObjekt(v);
      objHinweis(w ? null : "okeine");
      if (w) { h.waehle(w, true); q("osuche").value = h.name(w); }
    });
    q("osuche").addEventListener("keydown", e => { if (e.key === "Enter") { q("osuche").dispatchEvent(new Event("change")); q("osuche").blur(); } });
    q("zentr").addEventListener("click", () => h.zentriere());
    q("folgen").addEventListener("change", () => h.setzeFolgen(q("folgen").checked));
    q("oweg").addEventListener("click", () => { h.waehle(null); objHinweis(null); });
    h.beiAuswahl = () => { zeigeAuswahl(); q("ansicht").value = h.ansicht; q("durch").checked = !!h.durch; };
    // ---- Geraet: Vorlagen und eigene (localStorage "himmel-geraete"), aktuelle Einstellung "himmel-geraet"
    const VORLAGEN = GERAET_VORLAGEN;
    const speicher = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } };
    let eigene = speicher("himmel-geraete") || {};
    const gFelder = ["ft", "fo", "af", "sb", "sh", "dr"];
    const gWahl = () => {
      const sel = q("gwahl"), alt = sel.value;
      sel.innerHTML = `<option value="">${esc(t("eigenG"))}</option>` + Object.keys(VORLAGEN).map(k => `<option value="${k}">${esc(t(k))}</option>`).join("") +
        Object.keys(eigene).sort().map(k => `<option value="e:${esc(k)}">${esc(k)}</option>`).join("");
      sel.value = [...sel.options].some(o => o.value === alt) ? alt : "";
      q("gdel").hidden = !sel.value.startsWith("e:");
    };
    const zeigeGeraet = () => {
      const g = h.geraet;
      q("gart").value = g.art; q("gmo").value = g.mo; q("fov").checked = !!h.fov; q("gbi").value = g.bi || "seitenrichtig";
      q("durch").checked = !!h.durch;
      for (const k of gFelder) q("g" + k).value = g[k] == null ? "" : String(g[k]).replace(".", sp() === "de" || (PAKET[sp()] && PAKET[sp()].komma) ? "," : ".");
      box.querySelectorAll(".g-ok").forEach(e => { e.hidden = g.art !== "okular"; });
      box.querySelectorAll(".g-kam").forEach(e => { e.hidden = g.art !== "kamera"; });
      feldInfo();
    };
    const feldInfo = () => {
      const p = box.querySelector(".himmel-feldinfo");
      if (p) p.textContent = h.auswahl ? h.feldInfo() : (h.fov ? t("ohneAuswahl") + " " : "") + h.feldInfo();
    };
    const liesGeraet = () => {
      const g = { art: q("gart").value, mo: q("gmo").value, bi: q("gbi").value };
      for (const k of gFelder) { const v = liesZahl(q("g" + k).value); g[k] = isFinite(v) ? v : (k === "dr" ? 0 : h.geraet[k]); }
      return g;
    };
    const nimmGeraet = (g, merken) => {
      h.setzeGeraet(g);
      if (merken !== false) speicher("himmel-geraet", h.geraet);
      zeigeGeraet();
    };
    q("gwahl").addEventListener("change", () => {
      const v = q("gwahl").value;
      const g = VORLAGEN[v] || (v.startsWith("e:") ? eigene[v.slice(2)] : null);
      q("gdel").hidden = !v.startsWith("e:"); q("gname").value = v.startsWith("e:") ? v.slice(2) : "";
      if (g) nimmGeraet(Object.assign({}, h.geraet, g));
    });
    ["gart", "gmo", "gbi"].concat(gFelder.map(k => "g" + k)).forEach(n => q(n).addEventListener("change", () => {
      q("gwahl").value = ""; q("gdel").hidden = true; nimmGeraet(liesGeraet());
    }));
    q("fov").addEventListener("change", () => { h.setzeFeld(q("fov").checked); feldInfo(); });
    q("dss").addEventListener("change", () => { h.dssFoto = q("dss").checked; h.zeichne(); });
    q("durch").addEventListener("change", () => {
      if (!h.auswahl) { q("durch").checked = false; box.querySelector(".himmel-feldinfo").textContent = t("ohneAuswahl"); return; }
      h.setzeDurch(q("durch").checked); q("ansicht").value = h.ansicht; feldInfo();
    });
    q("gzoom").addEventListener("click", () => {
      if (!h.auswahl) { feldInfo(); box.querySelector(".himmel-feldinfo").textContent = t("ohneAuswahl"); return; }
      h.zoomAufFeld(); q("fov").checked = true; q("ansicht").value = h.ansicht; feldInfo();
    });
    q("gsave").addEventListener("click", () => {
      const n = q("gname").value.trim().slice(0, 40) || t("gwahl") + " " + (Object.keys(eigene).length + 1);
      eigene[n] = liesGeraet(); speicher("himmel-geraete", eigene); gWahl(); q("gwahl").value = "e:" + n; q("gname").value = n; q("gdel").hidden = false;
    });
    q("gdel").addEventListener("click", () => {
      const v = q("gwahl").value;
      if (!v.startsWith("e:")) return;
      delete eigene[v.slice(2)]; speicher("himmel-geraete", eigene); q("gname").value = ""; gWahl();
    });
    const gMerk = speicher("himmel-geraet");
    if (gMerk && typeof gMerk === "object") h.geraet = Object.assign({}, h.geraet, gMerk);
    // &geraet=<Vorlage> (z. B. v_stw_vf) aus der Adresse geht vor; wird nicht gespeichert
    const gUrl = (() => { try { return new URLSearchParams(location.search).get("geraet"); } catch (e) { return null; } })();
    if (gUrl && VORLAGEN[gUrl]) h.geraet = Object.assign({}, h.geraet, VORLAGEN[gUrl]);
    if (h.feld) h.geraet = Object.assign({}, h.geraet, feldGeraet(h.feld));     // &feld= geht vor (nicht gespeichert)
    const texte = () => {
      box.querySelectorAll("[data-t]").forEach(e => { e.textContent = t(e.dataset.t); });
      box.querySelectorAll("[data-a]").forEach(e => { e.setAttribute("aria-label", t(e.dataset.a)); e.title = t(e.dataset.a); });
      q("ort").placeholder = t("suche");
      ziele();
      q("osuche").placeholder = t("osucheP");
    };
    const fehler = (n, k) => {                             // Eingabe am Feld als falsch markieren und erklaeren
      for (const m of ["lat", "lon", "h", "tz"]) { q(m).classList.toggle("falsch", m === n); q(m).setAttribute("aria-invalid", m === n ? "true" : "false"); }
      const p = box.querySelector(".himmel-fehler");
      p.textContent = k ? t(k) + t("letzt") : ""; p.hidden = !k;
    };
    // Breite/Laenge als Text in der Schreibweise der Sprache (type=number zeigte "54,3333" auch auf EN);
    // gelesen wird Komma und Punkt
    const zahlFeld = v => zahl(v, 4, sp());
    const liesZahl = v => parseFloat(String(v).trim().replace(/\s/g, "").replace(",", ".").replace("−", "-"));
    const zeigeOrt = () => {
      if (h.beiPolarlicht) h.beiPolarlicht();
      q("lat").value = zahlFeld(h.ort.lat); q("lon").value = zahlFeld(h.ort.lon); q("h").value = Math.round(h.ort.h || 0);
      q("tz").value = h.ort.tz;
      const o = orte.find(o => o.lat === h.ort.lat && o.lon === h.ort.lon && o.tz === h.ort.tz);
      q("ort").value = o ? ortName(o) : h.ort.name || t("eigen");
    };
    // ---- Ortssuche (Combobox): Treffer nach Gruppe (Deutschland, Sternwarten, Kontinente), je Zeile Ort · Land
    const liste = box.querySelector(".h-ortliste");
    const schluessel = o => o._s || (o._s = [o.name.de, o.name.en, ortName(o), o.id, o.kuerzel].map(suchNorm).join(" | "));
    let treffer = [], aktiv = -1;
    const suchen = text => {
      const s = suchNorm(text), ae = s.replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");
      const r = [];
      for (const o of orte) {
        const k = schluessel(o), l = suchNorm(landName(o.land) + " " + o.land);
        let p = 9;
        if (!s) p = 0;
        else for (const x of [s, ae]) {
          if (k.startsWith(x) || k.includes("| " + x)) p = Math.min(p, 0);              // Namensanfang
          else if (k.includes(" " + x)) p = Math.min(p, 1);                           // Wortanfang
          else if (x.length > 2 && k.includes(x)) p = Math.min(p, 2);
          else if (l.startsWith(x) || l.includes(" " + x)) p = Math.min(p, 3);        // Land
        }
        if (p < 9) r.push([p, o]);
      }
      const gi = o => { const i = GRUPPEN.indexOf(o.gruppe || ""); return i < 0 ? GRUPPEN.length : i; };
      const nm = ortName;
      // ohne Suchtext in Europa, Asien ... nach Land, mit Suchtext nach Treffergüte und Name (wie angezeigt)
      r.sort((a, b) => gi(a[1]) - gi(b[1]) || (s ? a[0] - b[0] : 0) ||
        (s || a[1].gruppe === "de" || a[1].gruppe === "stw" ? 0 : landName(a[1].land).localeCompare(landName(b[1].land), sp())) ||
        nm(a[1]).localeCompare(nm(b[1]), sp()));
      return r.map(x => x[1]);
    };
    const zeigeListe = text => {
      treffer = suchen(text); aktiv = -1;
      const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      let html = "", g = null;
      treffer.forEach((o, i) => {
        if (o.gruppe !== g) {
          g = o.gruppe;
          html += `<li class="h-gruppe" role="presentation">${esc(t("g_" + (GRUPPEN.includes(g) ? g : "")))}</li>`;
        }
        const land = o.gruppe === "de" ? "" : landName(o.land);
        html += `<li id="himmel-ort-${i}" role="option" aria-selected="false" data-i="${i}"><span>${esc(ortName(o))}</span>` +
          (land ? ` <span class="h-land">${esc(land)}</span>` : "") + "</li>";
      });
      // keine Treffer: Liste zu, Hinweis unter den Feldern (die Liste verdeckte sonst gerade die Koordinatenfelder)
      sucheLeer(!treffer.length);
      if (!treffer.length) { schliesse(); return; }
      liste.innerHTML = html; liste.hidden = false; liste.scrollTop = 0;
      q("ort").setAttribute("aria-expanded", "true"); q("ort").removeAttribute("aria-activedescendant");
    };
    const sucheLeer = an => { const p = box.querySelector(".himmel-suchhinweis"); p.textContent = an ? t("keine") : ""; p.hidden = !an; };
    const schliesse = () => { liste.hidden = true; q("ort").setAttribute("aria-expanded", "false"); q("ort").removeAttribute("aria-activedescendant"); };
    const markiere = i => {
      const alt = liste.querySelector('[aria-selected="true"]');
      if (alt) alt.setAttribute("aria-selected", "false");
      aktiv = Math.max(-1, Math.min(treffer.length - 1, i));
      const e = aktiv >= 0 && liste.querySelector(`#himmel-ort-${aktiv}`);
      if (e) { e.setAttribute("aria-selected", "true"); q("ort").setAttribute("aria-activedescendant", e.id); e.scrollIntoView({ block: "nearest" }); }
      else q("ort").removeAttribute("aria-activedescendant");
    };
    const nimm = o => {
      schliesse();
      h.waehleOrt(o.id);                   // gleiche Wandzeit am neuen Ort, Zone des Orts
      fehler(null, null); zonHinweis(null); zeigeOrt(); zeigeZeit();
    };
    q("ort").addEventListener("focus", () => { q("ort").select(); zeigeListe(""); });
    q("ort").addEventListener("input", () => zeigeListe(q("ort").value));
    q("ort").addEventListener("keydown", e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (liste.hidden) zeigeListe(q("ort").value);
        markiere(aktiv + (e.key === "ArrowDown" ? 1 : -1)); e.preventDefault();
      } else if (e.key === "Enter") {
        const o = treffer[aktiv >= 0 ? aktiv : 0];
        if (!liste.hidden && o && (aktiv >= 0 || q("ort").value.trim())) { nimm(o); e.preventDefault(); }
      } else if (e.key === "Escape") { schliesse(); sucheLeer(false); zeigeOrt(); }
    });
    q("ort").addEventListener("blur", () => setTimeout(() => {
      if (box.contains(document.activeElement) && document.activeElement === q("ort")) return;
      schliesse(); sucheLeer(false); zeigeOrt();
    }, 150));
    liste.addEventListener("pointerdown", e => e.preventDefault());   // Fokus bleibt im Feld
    liste.addEventListener("click", e => {
      const li = e.target.closest("[data-i]");
      if (li) nimm(treffer[+li.dataset.i]);
    });
    const zonHinweis = z => {                              // abgeleitete Zeitzone erklaeren
      const p = box.querySelector(".himmel-zonhinweis");
      p.textContent = z ? `${z.see ? t("zoneSee") : t("zoneAb")}: ${z.tz}, ${utcText(versatzMin(h.zeit, z.tz))}. ${t("zoneAend")}` : "";
      p.hidden = !z;
    };
    const zeigeZeit = () => {
      const w = wandzeit(h.zeit, h.ort.tz);
      // Datum in der Schreibweise der Seite (type=date folgte der Browsersprache: 10.03.2027 auf der EN-Seite)
      const z2 = n => String(n).padStart(2, "0");
      q("datum").value = sp() === "de" ? `${z2(w.t)}.${z2(w.m)}.${w.j}` : `${w.j}-${z2(w.m)}-${z2(w.t)}`;
      q("datumw").value = `${w.j}-${z2(w.m)}-${z2(w.t)}`;
      q("uhr").value = `${String(w.std).padStart(2, "0")}:${String(w.min).padStart(2, "0")}`;
      q("tag").max = (Date.UTC(w.j + 1, 0, 1) - Date.UTC(w.j, 0, 1)) / 86400000 - 1;
      q("tag").value = Math.round((Date.UTC(w.j, w.m - 1, w.t) - Date.UTC(w.j, 0, 1)) / 86400000);
      q("minute").value = w.std * 60 + w.min;
    };
    const setzeLokal = (j, m, d, std, min) => { h.setzeZeit(lokalNachUtc(j, m, d, std, min, h.ort.tz)); zeigeZeit(); };
    q("tag").min = 0;
    q("tag").addEventListener("input", () => {
      const d = new Date(Date.UTC(jahr(), 0, 1) + (+q("tag").value) * 86400000), mi = +q("minute").value;
      setzeLokal(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), Math.floor(mi / 60), mi % 60);
    });
    q("minute").addEventListener("input", () => {
      const w = wandzeit(h.zeit, h.ort.tz), mi = +q("minute").value;
      setzeLokal(w.j, w.m, w.t, Math.floor(mi / 60), mi % 60);
    });
    const liesDatum = v => {                               // 7.12.2026, 07.12.2026 oder 2026-12-07
      let m = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s*$/.exec(v);
      if (m) return [+m[3], +m[2], +m[1]];
      m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(v);
      return m ? [+m[1], +m[2], +m[3]] : null;
    };
    q("datum").addEventListener("change", () => {
      const d = liesDatum(q("datum").value), w = wandzeit(h.zeit, h.ort.tz);
      if (d && d[1] >= 1 && d[1] <= 12 && d[2] >= 1 && d[2] <= 31) setzeLokal(d[0], d[1], d[2], w.std, w.min); else zeigeZeit();
    });
    q("datumw").addEventListener("change", () => {
      const [j, m, d] = q("datumw").value.split("-").map(Number), w = wandzeit(h.zeit, h.ort.tz);
      if (j) setzeLokal(j, m, d, w.std, w.min);
    });
    q("kal").addEventListener("click", () => { try { q("datumw").showPicker(); } catch (e) { q("datumw").focus(); q("datumw").click(); } });
    q("uhr").addEventListener("change", () => {
      const [std, min] = q("uhr").value.split(":").map(Number), w = wandzeit(h.zeit, h.ort.tz);
      setzeLokal(w.j, w.m, w.t, std, min);
    });
    q("jetzt").addEventListener("click", () => { h.setzeZeit(Date.now()); zeigeZeit(); });
    let lauf = null;
    q("spiel").addEventListener("click", () => {
      if (lauf) { clearInterval(lauf); lauf = null; q("spiel").textContent = "▶"; return; }
      q("spiel").textContent = "❚❚";
      lauf = setInterval(() => { h.setzeZeit(h.zeit + 5 * 60000); zeigeZeit(); }, 80);
    });
    // freie Koordinaten: falsche Eingaben melden, nicht stumm aendern. Nach Breite/Laenge wird die Zeitzone aus der
    // naechsten Stadt abgeleitet (zonenpunkte.json); wer die Zone selbst eintraegt, behaelt sie.
    let eigenLauf = 0;
    const eigen = async e => {
      const feld = e && e.target ? e.target.name : "";
      let tz = q("tz").value.trim();
      const la = liesZahl(q("lat").value), lo = liesZahl(q("lon").value);
      const hs = q("h").value.trim(), hh = hs === "" ? 0 : liesZahl(hs);
      if (!isFinite(la) || la < -90 || la > 90) return fehler("lat", "fBr");
      if (!isFinite(lo) || lo < -180 || lo > 180) return fehler("lon", "fLa");
      if (!isFinite(hh)) return fehler("h", "fH");
      let z = null;
      if (feld === "lat" || feld === "lon") {
        const n = ++eigenLauf;
        z = await zoneFuer(la, lo);
        if (n !== eigenLauf) return;                       // inzwischen neue Eingabe
        if (z) { tz = z.tz; q("tz").value = tz; }
      }
      if (!zoneGueltig(tz)) return fehler("tz", "fTz");
      fehler(null, null); zonHinweis(z);
      const w = wandzeit(h.zeit, h.ort.tz), neueZone = tz !== h.ort.tz;     // wie waehleOrt: gleiche Wandzeit
      h.setzeOrt({ id: "", name: "", lat: la, lon: lo, h: hh, tz: tz });
      if (neueZone) h.setzeZeit(lokalNachUtc(w.j, w.m, w.t, w.std, w.min, tz));
      q("ort").value = t("eigen");
      zeigeZeit();
    };
    ["lat", "lon", "h", "tz"].forEach(n => q(n).addEventListener("change", eigen));
    const karteZeigen = () => {};
    q("ansicht").addEventListener("change", () => { h.durch = false; q("durch").checked = false; h.setzeAnsicht(q("ansicht").value); karteZeigen(); });
    ["linien", "grenzen", "namen", "deepsky", "polarlicht"].forEach(n => q(n).addEventListener("change", () => { h.optionen[n] = q(n).checked; h.zeichne(); if (h.beiAenderung) h.beiAenderung(); }));
    // Polarlicht-Schalter nur, wenn fuer den Ort eine Vorhersage vorliegt (h.setzePolarlicht)
    const polarWahl = () => { box.querySelector(".h-polarwahl").style.display = h.polarlichtHier() ? "" : "none"; };
    h.beiPolarlicht = polarWahl;
    q("ansicht").value = h.ansicht;
    q("deepsky").checked = !!h.optionen.deepsky;
    q("fotohg").addEventListener("change", () => h.setzeFotoHg(q("fotohg").checked));
    texte(); zeigeOrt(); zeigeZeit(); karteZeigen(); gWahl(); if (gUrl && VORLAGEN[gUrl]) q("gwahl").value = gUrl; zeigeGeraet();
    if (h.fov || h.auswahl) h.zeichne();
    // Gesichtsfeld und Drehung aendern sich mit der Zeit: Info nachfuehren
    h._feldInfo = feldInfo;
    // von aussen (Sprache der Seite) umschalten: h.setzeSprache(sp) und danach steuerung.texte()
    return { texte: () => { texte(); zeigeOrt(); zeigeZeit(); gWahl(); zeigeGeraet(); }, zeigeZeit: zeigeZeit };
  };
  // ------------------------------------------------------------ Adresse und Laden
  // ?t=2027-02-16T21:20 (Wandzeit am Ort; mit Z oder +01:00 als absolute Zeit; nur Datum: 21:00)
  //  &ort=kiel (id oder Kuerzel aus orte.json) oder &lat=&lon=[&tz=][&h=][&name=]  &az=[&alt=] (Horizontansicht)
  //  &ansicht=ganzhimmel|horizont|karte  -> Optionen fuer new HimmelAnsicht(svg, daten, opt)
  function zeitAus(t, tz) {              // "2027-02-16T21:20" Wandzeit in tz (nur Datum: 21 Uhr), sonst Date.parse
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?$/.exec(t);
    return m ? lokalNachUtc(+m[1], +m[2], +m[3], m[4] != null ? +m[4] : 21, m[5] != null ? +m[5] : 0, tz) : Date.parse(t);
  }
  HimmelAnsicht.ausAdresse = function (suche, orte) {
    const q = new URLSearchParams(suche || ""), opt = {}, ol = orteNorm(orte);
    if (orte) opt.orte = orte;
    let o = findeOrt(ol.liste, q.get("ort"));
    const lat = parseFloat(q.get("lat")), lon = parseFloat(q.get("lon"));
    if (isFinite(lat) && isFinite(lon)) {
      const tzOk = !!q.get("tz") && zoneGueltig(q.get("tz")), tz = tzOk ? q.get("tz") : (o || ol.standard).tz;
      opt.ort = { id: "", name: q.get("name") || (o ? o.name.de : q.get("ort")) || "", lat: Math.max(-90, Math.min(90, lat)),
        lon: lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon, h: parseFloat(q.get("h")) || 0, tz: tz };
      if (!tzOk) opt.zoneOffen = true;                    // HimmelAnsicht.zoneErgaenzen(opt) leitet sie ab
      o = null;
    } else if (o) opt.ort = o.id;
    const tz = opt.ort && typeof opt.ort === "object" ? opt.ort.tz : (o || ol.standard).tz;
    const t = (q.get("t") || "").trim();
    if (t) {
      const ms = zeitAus(t, tz);
      if (isFinite(ms)) { opt.zeit = ms; opt.zeitText = t; }
    }
    const az = parseFloat(q.get("az")), alt = parseFloat(q.get("alt"));
    if (isFinite(az)) opt.az = az;
    if (isFinite(alt)) opt.alt = alt;
    const a = q.get("ansicht");
    if (a === "ganzhimmel" || a === "horizont" || a === "karte") opt.ansicht = a;
    if (q.get("polarlicht") === "1") opt.optionen = Object.assign(opt.optionen || {}, { polarlicht: true });
    const obj = q.get("obj");                             // Auswahl: K:JUPITER, M:31, S:<HIP> oder Objekt der Jahresdaten
    if (obj && /^[\w:. +\/-]{1,40}$/.test(obj)) { opt.auswahl = obj; opt.objekt = obj; }
    if (q.get("folgen") === "1") opt.folgen = true;
    if (q.get("fov") === "1") opt.fov = true;
    if (q.get("durch") === "1") opt.durch = true;
    if (q.get("foto") === "1") opt.fotoHg = true;
    if (q.get("foto") === "0") opt.dssFoto = false;       // kein DSS-Foto im Blick durchs Geraet (Planeten, Mond)
    const feld = parseFloat(q.get("feld"));
    if (isFinite(feld) && feld >= 0.005 && feld <= 30) opt.feld = feld;
    const hw = q.get("hinweis");
    if (hw) opt.hinweis = hw.slice(0, 300);
    return opt;
  };
  // ?lat=&lon= ohne tz: Zone aus der naechsten Stadt (zonenpunkte.json unter HimmelAnsicht.zonenUrl), Zeit neu lesen
  HimmelAnsicht.zoneErgaenzen = async function (opt) {
    if (!opt.zoneOffen || !opt.ort || typeof opt.ort !== "object") return opt;
    const z = await zoneFuer(opt.ort.lat, opt.ort.lon);
    if (z) {
      opt.ort.tz = z.tz; opt.zone = z;
      if (opt.zeitText) { const ms = zeitAus(opt.zeitText, z.tz); if (isFinite(ms)) opt.zeit = ms; }
    }
    delete opt.zoneOffen;
    return opt;
  };
  // Kompaktdaten holen: HimmelAnsicht.laden({katalog: "/sternkatalog.json", bahnen: "/himmel/bahnen_2027.json",
  //   orte: "/himmel/orte.json"}) -> Promise der Daten fuer new HimmelAnsicht (fetch, also ueber http)
  //   oder HimmelAnsicht.laden(W, jahr) mit W = Pfad zur Wurzel der Seite: W+"sternkatalog.json",
  //   W+"himmel/bahnen_<jahr>.json", W+"himmel/orte.json" (Ortsliste optional)
  //   welt: "/himmel/weltorte.json" (optional, weltorte_bauen.py) wird hinter orte.json angehaengt
  HimmelAnsicht.laden = async function (u, jahr) {
    if (typeof u === "string") u = { katalog: u + "sternkatalog.json", bahnen: `${u}himmel/bahnen_${jahr}.json`, orte: u + "himmel/orte.json" };
    const hol = async p => { if (!p) return null; const r = await fetch(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
    const [k, b, o, w] = await Promise.all([hol(u.katalog), hol(u.bahnen), u.orte ? hol(u.orte).catch(() => null) : null,
      u.welt ? hol(u.welt).catch(() => null) : null]);
    const d = datenAus(k, b, w ? orteZusammen(o, w) : o);
    d._bahnenUrl = u.bahnen;            // Vorlage fuer andere Jahre (bahnen_<J>.json), siehe _jahr()
    return d;
  };
  // Zustand der Planetenmonde zur Zeit ms (monde_<J>.json): {b: Ringneigung Grad, monde: [{name, zust, schatten}]}
  // zust: "vor" (vor der Scheibe), "hinter", "finster" (im Planetenschatten), "" (frei); schatten: Mondschatten auf der Scheibe
  function mondZustand(M, n, ms) {
    const P = M && M.planeten[n];
    if (!P) return null;
    const min = (ms - Date.UTC(M.jahr, 0, 1)) / 60000, x = (min - M.t0) / M.dt;
    if (!(x >= 1 && x <= M.n - 3)) return null;
    const i = Math.floor(x), f = x - i;
    const tx = (min - M.tag_t0) / 1440, ti = Math.max(0, Math.min(P.tag.r.length - 2, Math.floor(tx))), tf = tx - ti;
    const tag = k => P.tag[k][ti] + tf * (P.tag[k][ti + 1] - P.tag[k][ti]);
    const pa = tag("pa") * D2R, B = tag("b") * D2R, s = [0, 1, 2].map(j => P.tag.s[3 * ti + j] + tf * (P.tag.s[3 * ti + 3 + j] - P.tag.s[3 * ti + j]));
    const flach = n === "JUPITER" ? 0.0649 : 0.098, bp = Math.sqrt((1 - flach) ** 2 * Math.cos(B) ** 2 + Math.sin(B) ** 2);
    const monde = P.monde.map((name, k) => {
      const a = P.xyz[k], w = j => lagrange4(a[3 * (i - 1) + j], a[3 * i + j], a[3 * (i + 1) + j], a[3 * (i + 2) + j], f);
      const mx = w(0) / 100, my = w(1) / 100, mz = w(2) / 10;
      const u = mx * Math.cos(pa) - my * Math.sin(pa), v = mx * Math.sin(pa) + my * Math.cos(pa);
      const auf = u * u + (v / bp) ** 2 < 1;
      const sk = mx * s[0] + my * s[1] + mz * s[2], r2 = mx * mx + my * my + mz * mz, disk = sk * sk - r2 + 1;
      const zust = auf && mz > 0 ? "vor" : auf ? "hinter" : sk < 0 && Math.sqrt(Math.max(0, r2 - sk * sk)) < 1 ? "finster" : "";
      let schatten = false;
      if (sk > 0 && disk >= 0) { const tt = sk - Math.sqrt(disk); schatten = tt > 0 && mz - tt * s[2] > 0; }
      return { name: name, de: MONDNAMEN.de[name] || name, en: MONDNAMEN.en[name] || name, zust: zust, schatten: schatten };
    });
    return { b: B * R2D, monde: monde };
  }
  HimmelAnsicht.mondZustand = mondZustand;
  HimmelAnsicht.datenAus = datenAus;
  HimmelAnsicht.VORLAGEN = GERAET_VORLAGEN;
  HimmelAnsicht.GERAET0 = GERAET0;
  HimmelAnsicht.messierName = messierName;
  HimmelAnsicht.sprachpaket = function (sp, p) {
    PAKET[sp] = Object.assign({ locale: sp, namen: {} }, p);
    TXT[sp] = Object.assign({}, TXT.en, p.txt); HTXT[sp] = Object.assign({}, HTXT.en, p.htxt); DSO_TXT[sp] = Object.assign({}, DSO_TXT.en, p.dso);
    HTXT[sp].dso = DSO_TXT[sp];
  };
  HimmelAnsicht.winkel = winkel;
  HimmelAnsicht.DSO_TXT = DSO_TXT;
  HimmelAnsicht.orteNorm = orteNorm;
  HimmelAnsicht.orteZusammen = orteZusammen;
  HimmelAnsicht.zoneFuer = zoneFuer;
  HimmelAnsicht.zoneAus = zoneAus;
  HimmelAnsicht.zonenKuerzel = zonenKuerzel;
  HimmelAnsicht.zonenUrl = null;        // z. B. "/himmel/zonenpunkte.json"
  HimmelAnsicht.lokalNachUtc = lokalNachUtc;
  HimmelAnsicht.wandzeit = wandzeit;
  HimmelAnsicht.rechne = { gast: gast, azalt: azalt, refraktion: refraktion, stelle: stelle, topo: topo, jdAusMs: jdAusMs,
    j2000NachDatum: j2000NachDatum };
  global.HimmelAnsicht = HimmelAnsicht;
})(typeof window !== "undefined" ? window : globalThis);
