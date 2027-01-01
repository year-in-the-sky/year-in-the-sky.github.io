/*
 * heute.js - "Was lohnt sich heute?" fuer Year in the Sky (/heute/, /en/heute/)
 *
 * Sortiert Beobachtungsziele (Mond, Planeten, Messier-Objekte, helle Doppelsterne) fuer die kommende Nacht nach
 * nutzbarem Zeitfenster (Dunkelheit, Mindesthoehe), Mond (Abstand, Beleuchtung), Eignung fuers Geraet
 * (Gesichtsfeld, Vergroesserung, Grenzgroesse) und, fuer Kiel, der Wolkenvorhersage (/sat/wetter.json).
 * Rechnet mit HimmelAnsicht.rechne aus himmel/himmelansicht.js (dieselben Routinen wie die Himmelskarte).
 *
 *   Heute.seite(box, {wurzel: "../", sprache: "de"})   ganze Seite (Steuerung, Zeitstrahl, Liste)
 *   Heute.kachel(box, {wurzel: "", sprache: "de", ziel: "heute/"})   Startseite: die besten drei fuer Kiel, Dobson
 * Adresse: ?ort=kiel | lat=&lon=&tz=&name=, datum=YYYY-MM-DD, geraet=v_dob|auge|..., hmin=25, art=alle|pl|ds|dp
 */
(function (global) {
  "use strict";
  const D2R = Math.PI / 180, R2D = 180 / Math.PI, SCHRITT = 10;   // Minuten zwischen zwei Rechenpunkten
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const klemm = (x, a, b) => Math.max(a, Math.min(b, x));

  // Geraete: Vorlagen der Himmelskarte (HimmelAnsicht.VORLAGEN) plus Oeffnung D in mm (fuer die Grenzgroesse;
  // die Vorlagen haben nur Brennweiten) und dem Namen wie in der Steuerung; "auge" nur hier
  const GERAETE = {
    auge: { D: 7, de: "Bloßes Auge", en: "Naked eye" },
    v_bino: { D: 50, de: "Fernglas 10×50", en: "Binoculars 10×50" },
    v_dob: { D: 200, de: "Dobson 200/1200, Okular 25 mm", en: "Dobsonian 200/1200, 25 mm eyepiece" },
    v_dob2: { D: 200, de: "Dobson 200/1200, Okular 10 mm", en: "Dobsonian 200/1200, 10 mm eyepiece" },
    v_refr: { D: 80, de: "Refraktor 80/480 + APS-C-Kamera", en: "Refractor 80/480 + APS-C camera" },
    v_tele: { D: 75, de: "Teleobjektiv 300 mm, Vollformat", en: "300 mm telephoto, full frame" },
    v_sct: { D: 203, de: "SC-Teleskop 203/2032 + Planetenkamera", en: "SCT 203/2032 + planetary camera" },
    v_stw_ok40: { D: 406, de: "Sternwarte: RC 406/3250, Okular 40 mm", en: "Observatory: RC 406/3250, 40 mm eyepiece" },
    v_stw_vf: { D: 406, de: "Sternwarte: RC 406/3250 + Vollformat", en: "Observatory: RC 406/3250 + full frame" },
    v_stw_apsc: { D: 406, de: "Sternwarte: RC 406/3250 + APS-C", en: "Observatory: RC 406/3250 + APS-C" }
  };
  // helle Doppelsterne: HIP, Abstaende in Bogensekunden (weites und enges Paar), Name
  const DOPPEL = [
    [65378, [708, 14.4], "Mizar und Alkor", "Mizar and Alcor"], [95947, [34.6], "Albireo", "Albireo"],
    [91919, [208, 2.3], "ε Lyrae (Doppel-Doppelstern)", "Epsilon Lyrae (double double)"],
    [9640, [9.7], "Almach (γ And)", "Almach (γ And)"], [36850, [5.5], "Kastor", "Castor"],
    [102532, [8.9], "γ Delphini", "Gamma Delphini"], [3821, [13.4], "η Cassiopeiae", "Eta Cassiopeiae"],
    [8832, [7.4], "Mesarthim (γ Ari)", "Mesarthim (γ Ari)"], [84345, [4.6], "Ras Algethi (α Her)", "Rasalgethi (α Her)"],
    [110991, [41], "δ Cephei", "Delta Cephei"], [43103, [30.5], "ι Cancri", "Iota Cancri"],
    [26549, [42, 13], "σ Orionis", "Sigma Orionis"], [26727, [2.3], "Alnitak (ζ Ori)", "Alnitak (ζ Ori)"],
    [78820, [13.6], "Acrab (β Sco)", "Acrab (β Sco)"], [88601, [6.5], "70 Ophiuchi", "70 Ophiuchi"]
  ];
  const PLANETEN = ["MERKUR", "VENUS", "MARS", "JUPITER", "SATURN", "URANUS", "NEPTUN"];
  const PL_REIZ = { MERKUR: .8, VENUS: .85, MARS: .85, JUPITER: 1, SATURN: 1, URANUS: .55, NEPTUN: .45 };
  const PL_FARBE = { MERKUR: "#b9a58f", VENUS: "#f3e6bf", MARS: "#d9774a", JUPITER: "#e2c9a0", SATURN: "#e8d39a",
    URANUS: "#9fd8dc", NEPTUN: "#6f8fe0" };

  const TX = {
    de: {
      ort: "Ort", datum: "Nacht vom", geraet: "Gerät", hmin: "Mindesthöhe", art: "Zeigen", hier: "Mein Standort",
      alle: "alles", pl: "Mond und Planeten", ds: "Deep-Sky (Messier)", dp: "Doppelsterne", suche: "Ort suchen",
      laedt: "Rechne …", fehler: "Die Daten ließen sich nicht laden.", keinJahr: "Für {j} liegen keine Bahndaten vor.",
      kopf: "Nacht vom {d} in {o}", dunkel: "astronomisch dunkel {a}–{b}", nautisch: "nautisch dunkel {a}–{b}",
      keinDunkel: "Keine astronomische Dunkelheit: Der Himmel bleibt die ganze Nacht etwas hell, lichtschwache Galaxien und Nebel leiden.",
      garNicht: "Es wird nicht einmal nautisch dunkel; nur Mond, helle Planeten und Doppelsterne lohnen.",
      mond: "Mond {p} % beleuchtet (Mitternacht)", mondAuf: "nachts am Himmel {a}–{b}", mondNie: "nachts nicht am Himmel", mondGanz: "die ganze Nacht am Himmel",
      wolken: "Wolken (Kiel, DWD ICON)", keinWetter: "Wolkenvorhersage gibt es nur für Kiel und die nächsten Nächte.",
      beste: "beste Zeit {z}", hoch: "{h}° hoch im {r}", fenster: "lohnt {a}–{b}", stunden: "{n} h",
      mondAbst: "Mond {w}° entfernt", mondStoert: "Mondlicht stört", mondUnten: "Mond unter dem Horizont",
      passt: "passt gut ins Gesichtsfeld", zuGross: "größer als das Gesichtsfeld", zuKlein: "klein im Gesichtsfeld",
      gf: "Objekt {o}, Gesichtsfeld {f}", schwach: "für dieses Gerät lichtschwach", hell: "hell genug",
      scheibe: "Scheibchen {s}″", vgr: "{v}-fach", trennt: "trennbar ({s}″)", trenntNicht: "zu eng für dieses Gerät ({s}″)",
      auge: "mit bloßem Auge", karte: "In der Himmelskarte", mehr: "Weitere zeigen", weniger: "Weniger zeigen",
      leer: "Mit diesen Einstellungen lohnt sich heute Nacht nichts über {h}°. Mindesthöhe senken oder anderes Gerät wählen?",
      zeitstrahl: "Zeitstrahl der Nacht", achse: "Ortszeit", legende: "Balken: wann das Ziel über der Mindesthöhe steht und es dunkel genug ist; je kräftiger, desto besser. Strich: beste Zeit. Oben: Dämmerung (hell bis dunkel), Mond am Himmel, Wolken.",
      typPl: "Planet", typMo: "Mond", typDp: "Doppelstern", wertung: "Wertung",
      erkl: "Sortiert nach: Zeitfenster über der Mindesthöhe in der Dunkelheit, Mondabstand und Mondhelligkeit, Eignung fürs Gerät (Gesichtsfeld, Vergrößerung, Grenzgröße) und, für Kiel, der Wolkenvorhersage. Positionen wie in der Himmelskarte (gegen JPL SPICE geprüft).",
      kachelLeer: "Heute Nacht lohnt sich wenig.", kachelMehr: "Alle Ziele für heute Nacht →", jetzt: "jetzt",
      bewoelkt: "Wolken {b} %", daemmerung: "schon in der Dämmerung", stativ: "Stativ empfohlen",
      engNicht: "enges Paar {s}″ zu eng", keineVorh: "keine Vorhersage", min: "{n} min",
      wolkenHinweis: "Die Wertung berücksichtigt die Wolkenvorhersage: oben stehen die Ziele, die in den besten Wolkenlücken liegen. Bei dichter Bewölkung lohnt sich womöglich gar nichts.",
      legHimmel: "Tag", legDaem: "Dämmerung", legDunkel: "dunkel", legMond: "Mond über dem Horizont", legBalken: "Ziel beobachtbar (kräftiger = besser)", legBest: "beste Zeit"
    },
    en: {
      ort: "Location", datum: "Night of", geraet: "Device", hmin: "Minimum altitude", art: "Show", hier: "My location",
      alle: "everything", pl: "Moon and planets", ds: "Deep sky (Messier)", dp: "Double stars", suche: "Search a place",
      laedt: "Computing …", fehler: "The data could not be loaded.", keinJahr: "No orbit data for {j}.",
      kopf: "Night of {d} in {o}", dunkel: "astronomically dark {a}–{b}", nautisch: "nautically dark {a}–{b}",
      keinDunkel: "No astronomical darkness: the sky stays slightly bright all night, faint galaxies and nebulae suffer.",
      garNicht: "It does not even get nautically dark; only the Moon, bright planets and double stars are worth it.",
      mond: "Moon {p} % illuminated (midnight)", mondAuf: "up at night {a}–{b}", mondNie: "not up during the night", mondGanz: "up all night",
      wolken: "Clouds (Kiel, DWD ICON)", keinWetter: "Cloud forecasts are only available for Kiel and the next nights.",
      beste: "best at {z}", hoch: "{h}° high in the {r}", fenster: "worth it {a}–{b}", stunden: "{n} h",
      mondAbst: "Moon {w}° away", mondStoert: "moonlight interferes", mondUnten: "Moon below the horizon",
      passt: "fits the field of view well", zuGross: "larger than the field of view", zuKlein: "small in the field of view",
      gf: "object {o}, field of view {f}", schwach: "faint for this device", hell: "bright enough",
      scheibe: "disk {s}″", vgr: "{v}×", trennt: "split ({s}″)", trenntNicht: "too close for this device ({s}″)",
      auge: "naked eye", karte: "Open in the sky map", mehr: "Show more", weniger: "Show fewer",
      leer: "With these settings nothing is worth it above {h}° tonight. Lower the minimum altitude or choose another device?",
      zeitstrahl: "Timeline of the night", achse: "local time", legende: "Bars: when the target is above the minimum altitude and the sky is dark enough; the stronger, the better. Tick: best time. Top: twilight (light to dark), Moon in the sky, clouds.",
      typPl: "planet", typMo: "Moon", typDp: "double star", wertung: "Score",
      erkl: "Sorted by: time window above the minimum altitude in darkness, distance and brightness of the Moon, suitability for the device (field of view, magnification, limiting magnitude) and, for Kiel, the cloud forecast. Positions as in the sky map (checked against JPL SPICE).",
      kachelLeer: "Not much worth observing tonight.", kachelMehr: "All targets for tonight →", jetzt: "now",
      bewoelkt: "clouds {b} %", daemmerung: "already in twilight", stativ: "tripod recommended",
      engNicht: "close pair {s}″ too close", keineVorh: "no forecast", min: "{n} min",
      wolkenHinweis: "The score includes the cloud forecast: targets in the best gaps come first. With thick cloud, nothing may be worth it.",
      legHimmel: "day", legDaem: "twilight", legDunkel: "dark", legMond: "Moon above the horizon", legBalken: "target observable (stronger = better)", legBest: "best time"
    }
  };
  // Weitere Sprachen (/es/heute/ usw.): window.YISTX = {lang, locale, komma, rtl, t: {englischer Text: Uebersetzung}, orte}; was fehlt, erscheint englisch.
  const X = global.YISTX || null, tx = s => (X && X.t[s]) || s, LT = (sp, de, en) => sp === "de" ? de : sp === "en" ? en : tx(en);
  const LOC = sp => sp === "de" ? "de-DE" : sp === "en" ? "en-GB" : X.locale;
  const komma = sp => sp === "de" || !!(X && sp === X.lang && X.komma);
  if (X) TX[X.lang] = Object.fromEntries(Object.entries(TX.en).map(([k, v]) => [k, tx(v)]));
  const RICHTUNG = { de: ["Norden", "Nordosten", "Osten", "Südosten", "Süden", "Südwesten", "Westen", "Nordwesten"],
    en: ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"] };
  if (X) RICHTUNG[X.lang] = RICHTUNG.en.map(tx);
  const richtung = (az, sp) => RICHTUNG[sp][Math.round(az / 45) % 8];

  // ------------------------------------------------------------ Daten
  const _cache = {};
  const hol = u => (_cache[u] = _cache[u] || fetch(u).then(r => { if (!r.ok) throw new Error(u + ": " + r.status); return r.json(); }));
  const holLeise = u => hol(u).catch(() => null);

  // Geraet -> {fovB, fovH (Grad), V (Vergroesserung, nur Okular), D, lim (Grenzgroesse Punkt), kamera, auge}
  function geraetInfo(k) {
    const g = GERAETE[k] || GERAETE.v_dob;
    if (k === "auge") return { k: k, D: 7, fovB: 60, fovH: 60, V: 1, lim: 6.0, kamera: false, auge: true };
    const v = HimmelAnsicht.VORLAGEN[k];
    const lim = 2.1 + 5 * Math.log10(g.D);
    if (v.art === "kamera") {
      const f = s => 2 * Math.atan(s / 2 / v.ft) * R2D;
      return { k: k, D: g.D, fovB: f(v.sb), fovH: f(v.sh), V: 0, lim: lim + 3, kamera: true, auge: false };
    }
    const fov = v.af * v.fo / v.ft;
    return { k: k, D: g.D, fovB: fov, fovH: fov, V: v.ft / v.fo, lim: lim, kamera: false, auge: false };
  }

  // Gesichtsfeld-Passung: Groesse s und Gesichtsfeld f in Bogenminuten -> [Faktor, Textschluessel]
  function passung(s, f) {
    const r = s / f;
    if (r > 1.5) return [0.45, "zuGross"];
    if (r > 1) return [0.75, "zuGross"];
    if (r >= 0.12) return [1, "passt"];
    if (r >= 0.04) return [0.8, "zuKlein"];
    return [0.55, "zuKlein"];
  }

  // ------------------------------------------------------------ Rechnung
  // nacht: {ort, datum "YYYY-MM-DD", geraet, hmin}; daten: {katalog, bahnen: {jahr: json}, wetter, dss}
  function rechne(nacht, daten) {
    const H = HimmelAnsicht, R = H.rechne, ort = nacht.ort, sp = nacht.sprache;
    const [J, M, T] = nacht.datum.split("-").map(Number);
    const t0 = H.lokalNachUtc(J, M, T, 15, 0, ort.tz), t1 = H.lokalNachUtc(J, M, T + 1, 9, 0, ort.tz);
    const jahre = Object.keys(daten.bahnen).map(Number);
    const basis = H.datenAus(daten.katalog, daten.bahnen[jahre[0]]);      // Sterne und Deep-Sky zur Jahresmitte
    const kp = (name, jd) => {                                             // Koerper aus dem passenden Jahr
      for (const j of jahre) { const e = daten.bahnen[j].koerper[name]; const p = e && R.stelle(e, jd); if (p) return p; }
      return null;
    };
    const g = geraetInfo(nacht.geraet), hmin = nacht.hmin;
    // Rechenpunkte
    const pkt = [];
    for (let t = t0; t <= t1; t += SCHRITT * 60000) {
      const jd = R.jdAusMs(t), lst = (R.gast(jd) + ort.lon + 360) % 360;
      const s = kp("SONNE", jd), m = kp("MOND", jd);
      if (!s || !m) return { fehlt: new Date(t).getUTCFullYear() };
      const mt = R.topo(m, ort, lst);
      const [, sAlt] = R.azalt(s.ra, s.dec, lst, ort.lat);
      const [mAz, mAlt0] = R.azalt(mt.ra, mt.dec, lst, ort.lat);
      const el = H.winkel(s.ra, s.dec, m.ra, m.dec);
      pkt.push({ t: t, jd: jd, lst: lst, sAlt: sAlt, mond: mt, sg: s, mg: m, mAlt: mAlt0 + R.refraktion(mAlt0), mAz: mAz,
        k: (1 - Math.cos(el * D2R)) / 2 });
    }
    // Dunkelheit: astronomisch (Sonne < -18), nautisch (< -12), buergerlich (< -6)
    // w < 0 heisst erfuellt; Beginn und Ende zwischen zwei Rechenpunkten linear bestimmt (sonst bis 10 min daneben)
    const spanne = w => {
      const v = pkt.map(w), a = v.findIndex(x => x < 0); if (a < 0) return null;
      let b = v.length - 1; while (v[b] >= 0) b--;
      const null_ = (i, j) => pkt[i].t + (pkt[j].t - pkt[i].t) * v[i] / (v[i] - v[j]);
      return [a ? null_(a - 1, a) : pkt[a].t, b < v.length - 1 ? null_(b, b + 1) : pkt[b].t];
    };
    const astro = spanne(p => p.sAlt + 18), naut = spanne(p => p.sAlt + 12);
    const mondAuf = spanne(p => Math.max(-p.mAlt, p.sAlt + 6)), nachtSp = spanne(p => p.sAlt + 6);
    const kMitte = pkt[Math.floor(pkt.length / 2)].k;
    // Wolken (nur Kiel-Datei): Bedeckung je Stunde
    let wolken = null, wetterNacht = null;
    if (daten.wetter && daten.wetter.ort && H.winkel(0, ort.lat, ort.lon - daten.wetter.ort.lon, daten.wetter.ort.lat) < 0.5) {
      wetterNacht = (daten.wetter.naechte || []).find(n => n.datum === nacht.datum) || null;
      if (wetterNacht && wetterNacht.stunden) {
        wolken = new Map(wetterNacht.stunden.map(s => [Math.floor(Date.parse(s.t) / 3600000), s.b]));
      }
    }
    const bedeckung = t => wolken ? wolken.get(Math.floor(t / 3600000)) : undefined;
    const wetterF = t => { const b = bedeckung(t); return b == null ? 1 : 1 - 0.9 * b / 100; };

    // Dunkelheitsfaktor je Zielart
    const ohneAstro = !astro;
    // Nutzbares Fenster: Deep-Sky nur astronomisch dunkel (Sonne < -18°), Doppelsterne und aeussere
    // Planeten hoechstens nautische Daemmerung (< -12°). Gibt es das Fenster in dieser Nacht nicht
    // (Sommer im Norden), gilt die naechstdunklere Stufe. Merkur/Venus leben von der Daemmerung, der Mond bis -6°.
    const dunkelF = (p, art) => {
      if (art === "ds") {
        if (p.sAlt < -18) return 1;
        if (!ohneAstro) return 0;
        if (p.sAlt < -12) return 0.6;
        if (p.sAlt < -9 && !naut) return 0.25;       // Hochsommer weit im Norden: nicht einmal nautisch
        return 0;
      }
      if (art === "oc") {                             // helle offene Haufen
        if (p.sAlt < -18) return 1;
        if (!ohneAstro) return 0;
        return p.sAlt < -12 ? 0.85 : p.sAlt < -8 && !naut ? 0.4 : 0;
      }
      if (art === "dm") return p.sAlt < -12 ? 1 : p.sAlt < -6 ? 0.85 : p.sAlt < -3 ? 0.4 : 0;   // Merkur, Venus
      if (art === "mo") return p.sAlt < -12 ? 1 : p.sAlt < -6 ? 0.85 : 0;
      if (p.sAlt < -12) return 1;                     // Doppelsterne, aeussere Planeten
      return !naut && p.sAlt < -6 ? 0.85 : 0;
    };

    const ziele = [];
    // Mond
    if (kMitte > 0.03) {
      const r = 1737.4;
      ziele.push({ key: "K:MOND", art: "mo", name: LT(sp, "Mond", "Moon"), typ: TX[sp].typMo,
        reiz: kMitte < 0.85 ? 0.95 : 0.8, pos: p => p.mond, groesse: p => 2 * Math.atan(r / p.mond.d) * R2D * 60,
        mag: -10, istMond: true });
    }
    for (const n of PLANETEN) {
      const e0 = daten.bahnen[jahre[0]].koerper[n];
      ziele.push({ key: "K:" + n, art: "pl", name: e0[sp] || tx(e0.en || n), typ: TX[sp].typPl, reiz: PL_REIZ[n], planet: n,
        pos: p => { const q = kp(n, p.jd); return q ? R.topo(q, ort, p.lst) : null; },
        groesse: (p, q) => 2 * Math.atan(e0.r / q.d) * R2D * 3600 });   // Bogensekunden
    }
    for (const o of basis.deepsky || []) {
      const nm = H.messierName(o, sp, true), bek = !!H.messierName(o, "de", false);
      ziele.push({ key: "M:" + o[0], art: "ds", m: o[0], name: nm, typ: (H.DSO_TXT[sp][o[1]] || ""), dso: o[1],
        reiz: (0.3 + 0.55 * klemm((10 - (o[4] ?? 9)) / 6, 0, 1)) * (o[1] === "OC" && !bek ? 0.85 : 1) + (bek ? 0.15 : 0), ra: o[2], dec: o[3],
        mag: o[4] ?? 9, groesse: () => o[5] || 3, klein: o[6] || o[5] || 3 });
    }
    for (const [hip, seps, de, en] of DOPPEL) {
      const i = basis.sterne.findIndex(s => s[4] === hip);
      if (i < 0) continue;
      const s = basis.sterne[i];
      ziele.push({ key: "S:" + hip, art: "dp", name: LT(sp, de, en), typ: TX[sp].typDp, ra: s[0], dec: s[1],
        mag: s[2], seps: seps, reiz: 0.5 + (seps[0] > 20 ? 0.1 : 0) + (hip === 95947 || hip === 91919 || hip === 65378 ? 0.15 : 0) });
    }

    const erg = [];
    for (const z of ziele) {
      let best = null, n = 0, von = null, bis = null, mondBest = null;
      const werte = [];
      for (const p of pkt) {
        const q = z.pos ? z.pos(p) : { ra: z.ra, dec: z.dec };
        if (!q) { werte.push(0); continue; }
        const [az, a0] = R.azalt(q.ra, q.dec, p.lst, ort.lat), alt = a0 + R.refraktion(a0);
        let s = 0, mondW = null;
        if (alt >= hmin) {
          const df = dunkelF(p, z.art === "ds" ? (z.mag < 5.5 && (z.dso === "OC" || z.dso === "AS") ? "oc" : "ds") :
            z.istMond ? "mo" : z.planet === "MERKUR" || z.planet === "VENUS" ? "dm" : "hell");
          if (df > 0) {
            const hf = 0.6 + 0.4 * Math.min(1, (alt - hmin) / 30);
            let mf = 1;
            if (!z.istMond && p.mAlt > 0) {
              mondW = H.winkel(q.ra, q.dec, p.mond.ra, p.mond.dec);
              const m = p.k * Math.min(1, p.mAlt / 15 + 0.3) * (mondW < 10 ? 1 : 0.55 + 0.45 * klemm((60 - mondW) / 50, 0, 1));
              const empf = z.art === "ds" ? (z.dso === "OC" ? (z.mag < 6 ? 0.35 : 0.5) : z.dso === "GC" ? 0.7 : 0.9) :
                (mondW < 5 ? 0.6 : 0.1);
              mf = 1 - empf * m;
            }
            s = hf * df * mf * wetterF(p.t);
            if (s > 0) { n++; if (von == null) von = p.t; bis = p.t; }
            if (!best || s > best.s || (s === best.s && alt > best.alt)) { best = { s: s, alt: alt, az: az, t: p.t, q: q, p: p }; mondBest = mondW; }
          }
        }
        werte.push(s);
      }
      if (!best || !(best.s > 0)) continue;
      // Geraet: Passung, Helligkeit, Trennung
      const notiz = [];
      let gf = 1;
      const T = TX[sp], zahl = (x, k) => x.toFixed(k).replace(".", komma(sp) ? "," : ".");
      const fovMin = Math.min(g.fovB, g.fovH) * 60;
      const fovText = g.fovB >= 2 ? zahl(g.fovB, 0) + "°" : g.fovB >= 0.5 ? zahl(g.fovB, 1) + "°" : zahl(g.fovB * 60, 0) + "′";
      const grText = a => a >= 60 ? zahl(a / 60, 1) + "°" : zahl(a, 0) + "′";
      if (z.art === "ds") {
        const sz = z.groesse(), lim = g.lim - (z.dso === "G" || z.dso === "NB" || z.dso === "PN" ? 1.5 : 0.5);
        let hf = klemm(0.35 + 0.65 * (lim - z.mag) / 3, 0, 1);
        if (z.dso !== "OC" && z.dso !== "AS") {   // Flaechenhelligkeit (mag/Quadratbogensekunde): flaue Galaxien leiden
          const sb = z.mag + 2.5 * Math.log10(Math.PI / 4 * sz * z.klein * 3600);
          hf *= g.kamera ? klemm(1 - (sb - 23) / 3, 0.6, 1) : klemm(1 - (sb - 21.5) / 3, 0.45, 1);
        }
        if (g.auge) gf = z.mag <= 4.5 ? 0.9 : z.mag <= 5.5 ? 0.4 : 0;
        else {
          const [pf, pt] = passung(sz, fovMin);
          gf = pf * hf;
          notiz.push(T[pt] + " (" + T.gf.replace("{o}", grText(sz)).replace("{f}", fovText) + ")");
          if (hf < 0.6) notiz.push(T.schwach);
        }
        if (g.auge && gf > 0) notiz.push(T.auge);
      } else if (z.art === "pl") {
        const sz = z.groesse(best.p, best.q), mag = best.q.mag ?? 0;
        const hf = klemm(0.4 + 0.6 * (g.lim - mag) / 3, 0, 1);
        if (g.auge) gf = mag < 2 ? 0.75 : mag < 5.5 ? 0.35 : 0;
        else if (g.kamera) gf = hf * klemm(sz / (fovMin * 60) / 0.08, 0.3, 1);
        else gf = hf * klemm(sz * g.V / 1500, 0.3, 1);
        notiz.push(T.scheibe.replace("{s}", zahl(sz, sz < 10 ? 1 : 0)) + (g.V > 1 ? ", " + T.vgr.replace("{v}", Math.round(g.V)) : ""));
      } else if (z.istMond) {
        const sz = z.groesse(best.p);
        if (g.auge) gf = 0.8;
        else { const [pf, pt] = passung(sz, fovMin); gf = pf; notiz.push(T[pt] + " (" + T.gf.replace("{o}", grText(sz)).replace("{f}", fovText) + ")"); }
      } else if (z.art === "dp") {
        const dawes = 116 / g.D, aufl = g.auge ? 120 : g.kamera ? Math.max(dawes * 1.5, fovMin * 60 / 1500) : Math.max(dawes * 1.2, 240 / g.V);
        const ok = z.seps.filter(s => s >= aufl);
        gf = ok.length ? (ok.length === z.seps.length ? 1 : 0.85) : 0.15;
        const s0 = ok.length ? ok[ok.length - 1] : z.seps[z.seps.length - 1];
        notiz.push((ok.length ? T.trennt : T.trenntNicht).replace("{s}", zahl(s0, s0 < 10 ? 1 : 0)));
        if (ok.length && ok.length < z.seps.length) { const e = z.seps[z.seps.length - 1]; notiz.push(T.engNicht.replace("{s}", zahl(e, e < 10 ? 1 : 0))); }
        if (ok.length && g.k === "v_bino") notiz.push(T.stativ);
      }
      if (gf <= 0) continue;
      if (!z.istMond) {
        if (mondBest != null) notiz.push((mondBest < 30 && z.art === "ds" && best.p.k > 0.3 ? T.mondStoert + ", " : "") +
          T.mondAbst.replace("{w}", Math.round(mondBest)));
        else if (z.art === "ds" && kMitte > 0.2) notiz.push(T.mondUnten);
      }
      if (best.p.sAlt > -12) notiz.unshift(T.daemmerung);
      const b = bedeckung(best.t);
      if (b != null) notiz.push(T.bewoelkt.replace("{b}", Math.round(b)));
      const [eig, feld, eigZeit] = eigenschaft(z, best, g, sp, daten, spannenRoh(werte), kp, nacht);
      const stunden = n * SCHRITT / 60;
      const wert = best.s * (0.65 + 0.35 * Math.min(1, stunden / 3)) * gf * z.reiz;
      const spannen = [];                   // zusammenhaengende Zeitfenster (Luecken bis 20 min ueberbrueckt)
      werte.forEach((v, i) => {
        if (!(v > 0)) return;
        const l = spannen[spannen.length - 1];
        if (l && i - l[2] <= 2) { l[1] = pkt[i].t; l[2] = i; } else spannen.push([pkt[i].t, pkt[i].t, i]);
      });
      erg.push({ z: z, eig: eig, feld: feld, eigZeit: eigZeit, best: best, wert: wert, von: von, bis: bis, spannen: spannen, stunden: stunden, werte: werte, notiz: notiz });
    }
    erg.sort((a, b) => b.wert - a.wert);
    function spannenRoh(werte) { return werte.map((v, i) => v > 0 ? pkt[i] : null).filter(Boolean); }
    return { pkt: pkt, erg: erg, astro: astro, naut: naut, nachtSp: nachtSp, mondAuf: mondAuf, k: kMitte, t0: t0, t1: t1,
      wolken: wolken ? pkt.map(p => bedeckung(p.t)) : null, wetterNacht: wetterNacht, geraet: g };
  }

  // ------------------------------------------------------------ Eigenschaft (Steckbrief) und Bildfeld fuer die Himmelskarte
  // Was das Objekt heute interessant macht; Feld in Grad fuer &feld= (Objekt etwa 1,5- bis 2-mal, Planeten und Mond eng)
  const BESONDERS = {
    1: ["Überrest der Supernova von 1054", "remnant of the supernova of 1054"],
    13: ["einer der schönsten Kugelsternhaufen des Nordhimmels", "one of the finest globular clusters in the northern sky"],
    27: ["Hantelform, schon im kleinen Teleskop", "dumbbell shape, even in a small telescope"],
    31: ["mit den Begleitern M 32 und M 110", "with its companions M 32 and M 110"],
    42: ["Trapez-Sterne im hellen Kern", "Trapezium stars in the bright core"],
    44: ["größer als die meisten Teleskopfelder, ideal fürs Fernglas", "larger than most telescope fields, ideal for binoculars"],
    45: ["größer als die meisten Teleskopfelder, ideal fürs Fernglas", "larger than most telescope fields, ideal for binoculars"],
    51: ["Spiralarme und Begleiter NGC 5195", "spiral arms and companion NGC 5195"],
    57: ["Rauchring mit dunklem Zentrum", "smoke ring with a dark centre"],
    81: ["mit M 82 im selben Feld (38′ entfernt)", "with M 82 in the same field (38′ away)"],
    82: ["mit M 81 im selben Feld (38′ entfernt)", "with M 81 in the same field (38′ away)"],
    92: ["kompakter, oft übersehener Kugelsternhaufen", "compact, often overlooked globular cluster"],
    101: ["große, flächige Spirale: dunkler Himmel nötig", "large, faint spiral: needs a dark sky"],
    104: ["Sombrero: dunkles Staubband", "Sombrero: dark dust lane"]
  };
  const DOPPEL_FARBE = { 95947: ["gold und blau", "gold and blue"], 9640: ["orange und blau", "orange and blue"],
    91919: ["zwei Paare, je 2,3″ eng", "two pairs, each 2.3″ apart"], 65378: ["Alkor mit bloßem Auge, Mizar B im Teleskop", "Alcor with the naked eye, Mizar B in a telescope"],
    3821: ["gelb und rötlich", "yellow and reddish"], 102532: ["gelb und grünlich", "yellow and greenish"], 84345: ["orange und grünlich", "orange and greenish"] };
  // Krater am Terminator (selenografische Laenge, Ost positiv), Libration (±7°) nicht beruecksichtigt
  const KRATER = [[61, "Langrenus"], [59, "Mare Crisium"], [30, "Posidonius"], [26, "Theophilus"], [3, "Alpental", "Alpine Valley"],
    [-2, "Ptolemaeus"], [-4, "Archimedes"], [-9, "Plato"], [-11, "Tycho"], [-14, "Clavius"], [-20, "Kopernikus", "Copernicus"],
    [-32, "Sinus Iridum"], [-40, "Gassendi"], [-47, "Aristarchus"], [-55, "Schickard"], [-68, "Grimaldi"]];
  function eigenschaft(z, best, g, sp, daten, punkte, kp, nacht) {
    const t = (de, en, w) => { let s = LT(sp, de, en); for (const k in w || {}) s = s.replace("{" + k + "}", () => w[k]); return s; }, zahl = (x, k) => x.toFixed(k).replace(".", komma(sp) ? "," : "."), H = HimmelAnsicht, R = H.rechne;
    const fz = zeitFmt(nacht.ort.tz, sp), teile = [];
    if (z.art === "ds") {
      const a = z.groesse(), b = z.klein;
      teile.push(`${z.typ}, ${a >= 60 ? zahl(a / 60, 1) + "°" : Math.round(a) + "′"}${b && b < a * 0.9 ? " × " + (b >= 60 ? zahl(b / 60, 1) + "°" : Math.round(b) + "′") : ""}, ${zahl(z.mag, 1)} ${t("mag", "mag")}`);
      if (BESONDERS[z.m]) teile.push(t(...BESONDERS[z.m]));
      else if (z.dso === "GC" && !g.auge && g.D >= 150 && z.mag < 8) teile.push(t("in {d} mm in Einzelsterne aufgelöst", "resolved into stars at {d} mm", { d: g.D }));
      else if (z.dso === "PN") teile.push(t("kleines Scheibchen: hohe Vergrößerung hilft", "small disk: use high magnification"));
      return [teile.join(" · "), z.m === 81 || z.m === 82 ? 1.5 : klemm(a / 60 * 1.8, 0.12, 8)];
    }
    if (z.art === "dp") {
      const sep = z.seps;
      teile.push(t("Abstand {s}", "separation {s}", { s: sep.map(x => zahl(x, x < 10 ? 1 : 0) + "″").reduce((a, b) => t("{a} und {b}", "{a} and {b}", { a: a, b: b })) }));
      const hip = +z.key.slice(2);
      if (DOPPEL_FARBE[hip]) teile.push(t(...DOPPEL_FARBE[hip]));
      return [teile.join(" · "), klemm(Math.max(...sep) * 5 / 3600, 0.02, 2)];
    }
    if (z.istMond) {
      const p = best.p, k = p.k, zun = ((p.mg.ra - p.sg.ra + 360) % 360) < 180;
      const el = Math.acos(1 - 2 * k) * R2D, lam = zun ? 90 - el : el - 90;   // Terminator: zunehmend Morgen-, abnehmend Abendgrenze
      teile.push(zun ? t("{p} % beleuchtet, zunehmend", "{p} % illuminated, waxing", { p: Math.round(k * 100) }) : t("{p} % beleuchtet, abnehmend", "{p} % illuminated, waning", { p: Math.round(k * 100) }));
      const kr = KRATER.filter(x => Math.abs(x[0] - lam) <= 6).sort((a, b) => Math.abs(a[0] - lam) - Math.abs(b[0] - lam))[0];
      if (kr && k < 0.97) teile.push(t("Terminator bei {k} (im Okular, die Karte zeigt keine Krater)", "terminator near {k} (see it in the eyepiece; the map shows no craters)", { k: sp !== "de" && kr[2] ? kr[2] : kr[1] }));
      else if (k >= 0.97) teile.push(t("Vollmond: kaum Relief, helle Strahlen von Tycho", "full Moon: little relief, bright rays of Tycho"));
      return [teile.join(" · "), 0.8];
    }
    // Planeten
    const q = best.q, n = z.planet, sz = z.groesse(best.p, best.q);
    teile.push(t("Scheibchen {s}″, {m} mag", "disk {s}″, {m} mag", { s: zahl(sz, sz < 10 ? 1 : 0), m: (X && X.rtl ? "\u200e" : "") + zahl(q.mag ?? 0, 1) }));   // Minus bleibt auch von rechts nach links vor der Zahl
    if (n === "MERKUR" || n === "VENUS" || n === "MARS") {
      const pg = kp(n, best.p.jd), sg = best.p.sg, v = (a) => { const c = Math.cos(a.dec * D2R); return [a.d * c * Math.cos(a.ra * D2R), a.d * c * Math.sin(a.ra * D2R), a.d * Math.sin(a.dec * D2R)]; };
      if (pg) {
        const P = v(pg), S = v(sg), rr = Math.hypot(P[0] - S[0], P[1] - S[1], P[2] - S[2]), d = pg.d;
        const ci = (rr * rr + d * d - sg.d * sg.d) / (2 * rr * d), k = (1 + ci) / 2;
        teile.push(t("{p} % beleuchtet", "{p} % illuminated", { p: Math.round(k * 100) }));
      }
    }
    let feld = klemm(sz * 8 / 3600, 0.02, 0.1), zeit = null;
    if (n === "JUPITER" || n === "SATURN") {
      feld = n === "JUPITER" ? 0.06 : 0.04;
      const M = daten.monde && daten.monde[new Date(best.t).getUTCFullYear()];
      const zs = M ? H.mondZustand(M, n, best.t) : null;
      if (zs && n === "SATURN") teile.push(Math.abs(zs.b) < 4 ? t("Ringöffnung {w}° (Ringe fast von der Kante)", "ring opening {w}° (rings nearly edge-on)", { w: zahl(Math.abs(zs.b), 1) })
        : t("Ringöffnung {w}°", "ring opening {w}°", { w: zahl(Math.abs(zs.b), 1) }));
      if (M && n === "JUPITER") {                  // Schattendurchgaenge der Monde in den nutzbaren Stunden
        const sch = {};
        for (const p of punkte) {
          const zz = H.mondZustand(M, n, p.t);
          if (!zz) continue;
          for (const m of zz.monde) if (m.schatten) { const a = sch[m.name] || (sch[m.name] = { n: m[sp] || tx(m.en || m.name), a: p.t, b: p.t }); a.b = p.t; }
        }
        const l = Object.values(sch);
        if (l.length) zeit = (l[0].a + l[0].b) / 2;
        if (l.length) teile.push(l.map(x => t("Schatten von {n} auf der Scheibe {z}", "shadow of {n} on the disk {z}", { n: x.n, z: fz(x.a) + "–" + fz(x.b) })).join(", "));
        else if (zs) { const v = zs.monde.filter(m => m.zust === "").length; teile.push(t("{n} Monde sichtbar", "{n} moons visible", { n: v })); }
      }
    }
    return [teile.join(" · "), feld, zeit];
  }

  // ------------------------------------------------------------ Ausgabe
  function zeitFmt(tz, sp, raster = 600000) {
    const f = new Intl.DateTimeFormat(LOC(sp), { timeZone: tz, hour: "2-digit", minute: "2-digit" });
    return t => f.format(new Date(Math.round(t / raster) * raster));
  }
  function himmelLink(w, sp, nacht, e) {
    const H = HimmelAnsicht, wz = H.wandzeit(Math.round((e.eigZeit || e.best.t) / 600000) * 600000, nacht.ort.tz), z = n => String(n).padStart(2, "0");
    const q = new URLSearchParams();
    if (nacht.ort.id) q.set("ort", nacht.ort.id);
    else { q.set("lat", nacht.ort.lat.toFixed(4)); q.set("lon", nacht.ort.lon.toFixed(4)); q.set("tz", nacht.ort.tz); if (nacht.ort.name) q.set("name", nacht.ort.name); }
    q.set("t", `${wz.j}-${z(wz.m)}-${z(wz.t)}T${z(wz.std)}:${z(wz.min)}`);
    q.set("obj", e.z.key);
    q.set("durch", "1");                          // Blick durchs Geraet: Objekt mittig, Feld passend zur Groesse, DSS-Foto
    q.set("feld", String(+e.feld.toPrecision(2)));
    if (e.z.art === "pl" || e.z.istMond) q.set("foto", "0");   // Planeten und Mond zeichnet die Karte selbst
    q.set("hinweis", (e.z.name + ": " + e.eig).slice(0, 300));
    return w + (sp === "de" ? "" : sp + "/") + "himmel/?" + q.toString();
  }
  function bild(w, e, dss) {
    const z = e.z;
    if (z.art === "ds" && dss && dss.objekte[z.m]) return `<img src="${w}himmel/dss/M${String(z.m).padStart(3, "0")}.jpg" alt="" loading="lazy" width="120" height="90">`;
    if (z.istMond) {
      const k = e.best.p.k, zun = true, rx = Math.abs(1 - 2 * k) * 20;   // Lichtgestalt grob (Seite egal)
      return `<svg viewBox="-27 -21 54 42" width="120" height="90" aria-hidden="true"><rect x="-27" y="-21" width="54" height="42" fill="#0a1022"/>` +
        `<circle r="18" fill="#2a3040"/><path d="M0 -18A18 18 0 0 ${zun ? 1 : 0} 0 18A${rx} 18 0 0 ${k > 0.5 ? 1 : 0} 0 -18Z" fill="#e8e4d4"/></svg>`;
    }
    if (z.art === "pl") {
      const r = z.planet === "JUPITER" || z.planet === "SATURN" ? 9 : z.planet === "VENUS" ? 7 : 5;
      const ring = z.planet === "SATURN" ? `<ellipse rx="17" ry="5" fill="none" stroke="#e8d39a" stroke-width="1.6" transform="rotate(-18)"/>` : "";
      return `<svg viewBox="-27 -21 54 42" width="120" height="90" aria-hidden="true"><rect x="-27" y="-21" width="54" height="42" fill="#0a1022"/>` +
        `<circle r="${r}" fill="${PL_FARBE[z.planet]}"/>${ring}</svg>`;
    }
    return `<svg viewBox="-27 -21 54 42" width="120" height="90" aria-hidden="true"><rect x="-27" y="-21" width="54" height="42" fill="#0a1022"/>` +
      `<circle cx="-5" cy="2" r="4" fill="#ffd9a0"/><circle cx="7" cy="-3" r="2.6" fill="#a8c4ff"/></svg>`;
  }

  function zeitstrahl(r, nacht, sp, liste, fz) {
    const T = TX[sp], n = r.pkt.length, B = 1000, L = 170, Bx = B - L - 8, x = i => L + i / (n - 1) * Bx;
    const xt = t => L + (t - r.t0) / (r.t1 - r.t0) * Bx;
    const zeile = 18, oben = 52, hoehe = oben + liste.length * zeile + 26;
    let s = `<svg class="heute-zs" viewBox="0 0 ${B} ${hoehe}" role="img" aria-label="${esc(T.zeitstrahl)}">`;
    // Daemmerung
    for (let i = 0; i < n - 1; i++) {
      const a = r.pkt[i].sAlt, f = a > -0.8 ? "#f2d36b" : a > -6 ? "#8fb3e8" : a > -12 ? "#4c6fb0" : a > -18 ? "#26386a" : "#0b1430";
      s += `<rect x="${x(i).toFixed(1)}" y="4" width="${(Bx / (n - 1) + 0.6).toFixed(1)}" height="12" fill="${f}"/>`;
    }
    s += `<text x="${L - 6}" y="14" class="zs-l">${LT(sp, "Himmel", "Sky")}</text>`;
    // Mond
    s += `<text x="${L - 6}" y="30" class="zs-l">${LT(sp, "Mond", "Moon")}</text>`;
    for (let i = 0; i < n - 1; i++) if (r.pkt[i].mAlt > 0)
      s += `<rect x="${x(i).toFixed(1)}" y="21" width="${(Bx / (n - 1) + 0.6).toFixed(1)}" height="10" fill="#e8e4d4" opacity="${(0.25 + 0.75 * r.k).toFixed(2)}"/>`;
    // Wolken
    s += `<text x="${L - 6}" y="45" class="zs-l">${LT(sp, "Wolken", "Clouds")}</text>`;
    if (r.wolken) {
      for (let i = 0; i < n - 1; i++) { const b = r.wolken[i]; if (b != null) s += `<rect x="${x(i).toFixed(1)}" y="36" width="${(Bx / (n - 1) + 0.6).toFixed(1)}" height="10" fill="#9aa3b5" opacity="${(b / 100).toFixed(2)}"/>`; }
    } else s += `<text x="${L + 4}" y="45" class="zs-k">${esc(T.keineVorh)}</text>`;
    // Stundenstriche
    const H = HimmelAnsicht;
    for (let t = Math.ceil(r.t0 / 3600000) * 3600000; t <= r.t1; t += 3600000) {
      const wz = H.wandzeit(t, nacht.ort.tz);
      if (wz.std % 2) continue;
      const xx = xt(t).toFixed(1);
      s += `<line x1="${xx}" x2="${xx}" y1="${oben - 4}" y2="${hoehe - 20}" class="zs-g"/><text x="${xx}" y="${hoehe - 6}" class="zs-a">${wz.std}</text>`;
    }
    // jetzt
    const jetzt = Date.now();
    if (jetzt > r.t0 && jetzt < r.t1) s += `<line x1="${xt(jetzt).toFixed(1)}" x2="${xt(jetzt).toFixed(1)}" y1="2" y2="${hoehe - 20}" class="zs-j"/>`;
    liste.forEach((e, k) => {
      const y = oben + k * zeile;
      s += `<a href="#ziel-${k}"><text x="${L - 6}" y="${y + 12}" class="zs-l zs-n">${esc(kurzName(e.z, sp))}</text></a>`;
      for (let i = 0; i < n - 1; i++) {
        const v = e.werte[i];
        if (v > 0) s += `<rect x="${x(i).toFixed(1)}" y="${y + 3}" width="${(Bx / (n - 1) + 0.6).toFixed(1)}" height="11" class="zs-b" opacity="${(0.2 + 0.8 * v).toFixed(2)}"/>`;
      }
      const xb = xt(e.best.t).toFixed(1);
      s += `<line x1="${xb}" x2="${xb}" y1="${y + 1}" y2="${y + 16}" class="zs-best"/>`;
    });
    return s + `</svg>`;
  }
  function legende(T) {
    const k = (f, t, x) => `<span class="heute-sw" style="background:${f}${x || ""}"></span>${esc(t)}`;
    return [k("#f2d36b", T.legHimmel), k("linear-gradient(90deg,#8fb3e8,#26386a)", T.legDaem), k("#0b1430", T.legDunkel),
      k("#e8e4d4", T.legMond), k("var(--link)", T.legBalken), k("var(--marke)", T.legBest, ";width:3px")].join(" ");
  }
  const kurzName = (z, sp) => z.art === "ds" ? (HimmelAnsicht.messierName([z.m], sp, false) ? "M " + z.m + " " + HimmelAnsicht.messierName([z.m], sp, false) : "M " + z.m) : z.name;

  function zeile(e, k, w, sp, nacht, fz, dss, maxWert) {
    const T = TX[sp], b = e.best;
    const hoch = T.hoch.replace("{h}", Math.round(b.alt)).replace("{r}", richtung(b.az, sp));
    const sterne = Math.max(1, Math.round(5 * e.wert / maxWert));
    return `<li id="ziel-${k}" class="heute-ziel"><a class="heute-bild" href="${esc(himmelLink(w, sp, nacht, e))}" tabindex="-1" aria-hidden="true">${bild(w, e, dss)}</a>` +
      `<div class="heute-txt"><h3><a href="${esc(himmelLink(w, sp, nacht, e))}">${esc(e.z.name)}</a> <small class="leise">${esc(e.z.typ)}</small>` +
      `<span class="heute-wert" title="${esc(T.wertung)}" aria-label="${esc(T.wertung)} ${sterne}/5">${"★".repeat(sterne)}<span class="leise">${"★".repeat(5 - sterne)}</span></span></h3>` +
      `<p class="heute-eig">${esc(e.eig)}</p>` +
      `<p><b>${esc(T.beste.replace("{z}", fz(b.t)))}</b>, ${esc(hoch)} · ${esc(T.fenster.replace("{a}–{b}", e.spannen.map(x => fz(x[0]) + "–" + fz(x[1] > x[0] ? x[1] : x[0] + SCHRITT * 60000)).join(", ")))} (${esc(e.stunden < 1.5 ? T.min.replace("{n}", Math.round(e.stunden * 60)) : T.stunden.replace("{n}", (Math.round(e.stunden * 2) / 2).toString().replace(".", komma(sp) ? "," : ".")))})</p>` +
      (e.notiz.length ? `<p class="leise">${esc(e.notiz.join(" · "))}</p>` : "") +
      `<p class="heute-link"><a href="${esc(himmelLink(w, sp, nacht, e))}">${esc(T.karte)} ${X && X.rtl ? "←" : "→"}</a></p></div></li>`;
  }

  function kopfText(r, nacht, sp, fz) {
    const T = TX[sp], teile = [];
    fz = zeitFmt(nacht.ort.tz, sp, 60000);              // Dunkelheit und Mond auf die Minute, wie auf der Seite Weltweit
    if (r.astro) teile.push(T.dunkel.replace("{a}", fz(r.astro[0])).replace("{b}", fz(r.astro[1])));
    else if (r.naut) teile.push(T.nautisch.replace("{a}", fz(r.naut[0])).replace("{b}", fz(r.naut[1])));
    let m = T.mond.replace("{p}", Math.round(r.k * 100)) + ", ";
    if (!r.mondAuf) m += T.mondNie;
    else if (r.nachtSp && r.mondAuf[0] <= r.nachtSp[0] && r.mondAuf[1] >= r.nachtSp[1]) m += T.mondGanz;
    else m += T.mondAuf.replace("{a}", fz(r.mondAuf[0])).replace("{b}", fz(r.mondAuf[1]));
    teile.push(m);
    let s = `<p>${esc(teile.join(" · "))}</p>`;
    if (!r.astro) s += `<p class="heute-hinweis">${esc(r.naut ? T.keinDunkel : T.garNicht)}</p>`;
    if (r.wetterNacht) {
      const n = r.wetterNacht, z = { gruen: "●", gelb: "◐", rot: "○" };
      s += `<p><span class="ampel ${esc(n.ampel)}"><span class="punkt" aria-hidden="true">${z[n.ampel] || "●"}</span> ${esc(n[sp === "de" ? "satz_de" : "satz_en"] || "")}</span> <small class="leise">(${esc(T.wolken)})</small></p>` +
        (n.ampel !== "gruen" ? `<p class="leise" style="font-size:.88rem">${esc(T.wolkenHinweis)}</p>` : "");
    }
    return s;
  }

  // ------------------------------------------------------------ Laden
  async function ladeDaten(w, jahre, mitMonden) {
    const [katalog, wetter, dss, ...bs] = await Promise.all([hol(w + "sternkatalog.json"), holLeise(w + "sat/wetter.json"),
      holLeise(w + "himmel/dss/dss.json"), ...jahre.map(j => holLeise(w + "himmel/bahnen_" + j + ".json"))]);
    const bahnen = {};
    jahre.forEach((j, i) => { if (bs[i]) bahnen[j] = bs[i]; });
    const monde = {};
    if (mitMonden) (await Promise.all(jahre.map(j => holLeise(w + "himmel/monde_" + j + ".json")))).forEach((m, i) => { if (m) monde[jahre[i]] = m; });
    return { katalog: katalog, wetter: wetter, dss: dss, bahnen: bahnen, monde: monde };
  }
  function nachtDatum(tz) {                // "kommende Nacht": vor 7 Uhr Ortszeit zaehlt noch die Nacht von gestern
    const wz = HimmelAnsicht.wandzeit(Date.now() - 7 * 3600000, tz), z = n => String(n).padStart(2, "0");
    return `${wz.j}-${z(wz.m)}-${z(wz.t)}`;
  }
  const ortName = (o, sp) => o["name_" + sp] || (X && sp === X.lang && ((X.orte && X.orte[o.id]) || o.name_en)) || o.name_de || o.id;
  function ortAus(o, sp) {
    return { id: o.id, name: ortName(o, sp), lat: o.lat, lon: o.lon, h: o.hoehe || 0, tz: o.tz };
  }

  // ------------------------------------------------------------ Seite
  async function seite(box, cfg) {
    const sp = TX[cfg.sprache] ? cfg.sprache : "de", T = TX[sp], w = cfg.wurzel || "../";
    HimmelAnsicht.zonenUrl = w + "himmel/zonenpunkte.json";
    box.innerHTML = `<p class="leise">${esc(T.laedt)}</p>`;
    if (X && X.lang === sp) { const p = await holLeise(w + "welt/himmel_" + sp + ".json?v=" + X.paket); if (p) { HimmelAnsicht.sprachpaket(sp, p); X.orte = p.orte; } }
    const [orte0, welt] = await Promise.all([holLeise(w + "himmel/orte.json"), holLeise(w + "himmel/weltorte.json")]);
    const liste = [].concat(orte0 ? orte0.orte : [], welt ? welt.orte.filter(o => !(orte0 && orte0.orte.some(x => x.id === o.id))) : []);
    const std = (orte0 && orte0.orte.find(o => o.id === orte0.standard)) || liste[0];
    const q = new URLSearchParams(location.search);
    let ort = ortAus(liste.find(o => o.id === q.get("ort")) || std, sp);
    const lat = parseFloat(q.get("lat")), lon = parseFloat(q.get("lon"));
    if (isFinite(lat) && isFinite(lon)) {
      ort = { id: "", name: q.get("name") || "", lat: klemm(lat, -89.9, 89.9), lon: lon, h: 0, tz: q.get("tz") || "" };
      if (!ort.tz) { const z = await HimmelAnsicht.zoneFuer(lat, lon); ort.tz = z ? z.tz : "UTC"; }
    }
    const zust = {
      ort: ort, datum: /^\d{4}-\d{2}-\d{2}$/.test(q.get("datum") || "") ? q.get("datum") : nachtDatum(ort.tz),
      geraet: GERAETE[q.get("geraet")] ? q.get("geraet") : "v_dob", hmin: klemm(parseInt(q.get("hmin"), 10) || 25, 5, 60),
      art: ["alle", "pl", "ds", "dp"].includes(q.get("art")) ? q.get("art") : "alle", sprache: sp, alleZeigen: false
    };
    const opts = (o, v) => o.map(([k, n]) => `<option value="${esc(k)}"${k == v ? " selected" : ""}>${esc(n)}</option>`).join("");
    box.innerHTML = `<form class="heute-form flaeche" onsubmit="return false">` +
      `<label>${esc(T.ort)} <input name="ort" list="heute-orte" autocomplete="off" placeholder="${esc(T.suche)}" value="${esc(ort.name)}"></label>` +
      `<datalist id="heute-orte">${liste.map(o => `<option value="${esc(ortName(o, sp))}">`).join("")}</datalist>` +
      `<button type="button" name="hier">${esc(T.hier)}</button>` +
      `<label>${esc(T.datum)} <input type="date" name="datum" value="${esc(zust.datum)}"></label>` +
      `<label>${esc(T.geraet)} <select name="geraet">${opts(Object.keys(GERAETE).map(k => [k, LT(sp, GERAETE[k].de, GERAETE[k].en)]), zust.geraet)}</select></label>` +
      `<label>${esc(T.hmin)} <select name="hmin">${opts([10, 15, 20, 25, 30, 40].map(h => [h, h + "°"]), zust.hmin)}</select></label>` +
      `<label>${esc(T.art)} <select name="art">${opts(["alle", "pl", "ds", "dp"].map(k => [k, T[k]]), zust.art)}</select></label>` +
      `</form><div class="heute-kopf" aria-live="polite"></div><h2>${esc(T.zeitstrahl)}</h2><div class="heute-zsbox"></div>` +
      `<p class="leise heute-leg">${legende(T)}</p><ol class="heute-liste"></ol><p class="heute-mehrbox"></p>` +
      `<p class="leise">${esc(T.erkl)}</p>`;
    const f = box.querySelector("form"), kopf = box.querySelector(".heute-kopf");
    let daten = null, datenJahre = "";
    async function neu() {
      const [J] = zust.datum.split("-").map(Number), jahre = [J, J + 1];
      try {
        if (datenJahre !== jahre.join()) { daten = await ladeDaten(w, jahre, true); datenJahre = jahre.join(); }
        if (!daten.bahnen[J]) { kopf.innerHTML = `<p class="heute-hinweis">${esc(T.keinJahr.replace("{j}", J))}</p>`; box.querySelector(".heute-liste").innerHTML = ""; box.querySelector(".heute-zsbox").innerHTML = ""; return; }
      } catch (e) { kopf.innerHTML = `<p class="heute-hinweis">${esc(T.fehler)}</p>`; return; }
      const r = rechne(zust, daten);
      if (r.fehlt) { kopf.innerHTML = `<p class="heute-hinweis">${esc(T.keinJahr.replace("{j}", r.fehlt))}</p>`; return; }
      const fz = zeitFmt(zust.ort.tz, sp);
      const datTxt = new Intl.DateTimeFormat(LOC(sp), { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
        .format(new Date(zust.datum + "T12:00:00Z"));
      kopf.innerHTML = `<h2>${esc(T.kopf.replace("{d}", datTxt).replace("{o}", () => zust.ort.name || (zust.ort.lat.toFixed(2) + ", " + zust.ort.lon.toFixed(2))))}</h2>` + kopfText(r, zust, sp, fz) +
        (r.wetterNacht || zust.ort.id !== "kiel" ? "" : `<p class="leise">${esc(T.keinWetter)}</p>`);
      const gew = r.erg.filter(e => zust.art === "alle" || e.z.art === zust.art || (zust.art === "pl" && e.z.art === "mo"));
      const n = zust.alleZeigen ? 40 : 12, gezeigt = gew.slice(0, n), maxWert = gew.length ? gew[0].wert : 1;
      box.querySelector(".heute-zsbox").innerHTML = gezeigt.length ? zeitstrahl(r, zust, sp, gezeigt.slice(0, 15), fz) : "";
      box.querySelector(".heute-liste").innerHTML = gezeigt.length ? gezeigt.map((e, k) => zeile(e, k, w, sp, zust, fz, daten.dss, maxWert)).join("") :
        `<li class="heute-hinweis">${esc(T.leer.replace("{h}", zust.hmin))}</li>`;
      box.querySelector(".heute-mehrbox").innerHTML = gew.length > 12 ? `<button type="button">${esc(zust.alleZeigen ? T.weniger : T.mehr)}</button>` : "";
      const mb = box.querySelector(".heute-mehrbox button");
      if (mb) mb.onclick = () => { zust.alleZeigen = !zust.alleZeigen; neu(); };
      // Adresse
      const a = new URLSearchParams();
      if (zust.ort.id) { if (zust.ort.id !== (std && std.id)) a.set("ort", zust.ort.id); }
      else { a.set("lat", zust.ort.lat.toFixed(4)); a.set("lon", zust.ort.lon.toFixed(4)); a.set("tz", zust.ort.tz); if (zust.ort.name) a.set("name", zust.ort.name); }
      if (q.has("datum") || zust.datum !== nachtDatum(zust.ort.tz)) a.set("datum", zust.datum);
      if (zust.geraet !== "v_dob") a.set("geraet", zust.geraet);
      if (zust.hmin !== 25) a.set("hmin", zust.hmin);
      if (zust.art !== "alle") a.set("art", zust.art);
      history.replaceState(null, "", location.pathname + (a.toString() ? "?" + a : ""));
    }
    f.addEventListener("change", ev => {
      const el = ev.target;
      if (el.name === "ort") {
        const v = el.value.trim().toLowerCase(), o = liste.find(o => ortName(o, sp).toLowerCase() === v) ||
          liste.find(o => ortName(o, sp).toLowerCase().startsWith(v));
        if (!o) return;
        zust.ort = ortAus(o, sp); el.value = zust.ort.name;
      } else if (el.name === "datum") { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) { zust.datum = el.value; q.set("datum", el.value); } }
      else if (el.name === "geraet") zust.geraet = el.value;
      else if (el.name === "hmin") zust.hmin = +el.value;
      else if (el.name === "art") zust.art = el.value;
      neu();
    });
    f.querySelector("[name=hier]").addEventListener("click", () => {
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(async p => {
        const la = +p.coords.latitude.toFixed(3), lo = +p.coords.longitude.toFixed(3), z = await HimmelAnsicht.zoneFuer(la, lo);
        zust.ort = { id: "", name: T.hier, lat: la, lon: lo, h: 0, tz: z ? z.tz : Intl.DateTimeFormat().resolvedOptions().timeZone };
        f.querySelector("[name=ort]").value = T.hier;
        neu();
      }, () => {}, { timeout: 15000, maximumAge: 600000 });
    });
    await neu();
  }

  // ------------------------------------------------------------ Kachel fuer die Startseite
  async function kachel(box, cfg) {
    const sp = TX[cfg.sprache] ? cfg.sprache : "de", T = TX[sp], w = cfg.wurzel || "";
    try {
      const orte0 = await hol(w + "himmel/orte.json"), o = orte0.orte.find(x => x.id === (cfg.ort || orte0.standard));
      if (!o) return;
      const ort = ortAus(o, sp), datum = nachtDatum(ort.tz), J = +datum.slice(0, 4);
      const daten = await ladeDaten(w, [J, J + 1]);
      if (!daten.bahnen[J]) return;
      const zust = { ort: ort, datum: datum, geraet: cfg.geraet || "v_dob", hmin: 25, sprache: sp };
      const r = rechne(zust, daten), fz = zeitFmt(ort.tz, sp), top = r.erg.slice(0, 3);
      const wn = r.wetterNacht, wz = { gruen: "●", gelb: "◐", rot: "○" };
      box.innerHTML = (wn ? `<p style="margin:.2rem 0 .4rem"><span class="ampel ${esc(wn.ampel)}"><span class="punkt" aria-hidden="true">${wz[wn.ampel] || "●"}</span> ${esc(wn[sp === "de" ? "satz_de" : "satz_en"] || "")}</span> <small class="leise">(${esc(T.wolken)})</small>` +
        (wn.ampel !== "gruen" ? `<br><small class="leise">${esc(T.wolkenHinweis)}</small>` : "") + `</p>` : "") + (top.length ? `<ol class="heute-top">` + top.map(e =>
        `<li><a href="${esc(himmelLink(w, sp, zust, e))}">${bild(w, e, daten.dss)}<span><b>${esc(e.z.name)}</b><br>` +
        `<small>${esc(TX[sp].beste.replace("{z}", fz(e.best.t)))}, ${Math.round(e.best.alt)}° ${esc(richtung(e.best.az, sp))}<br>` +
        `${esc(TX[sp].fenster.replace("{a}–{b}", e.spannen.map(x => fz(x[0]) + "–" + fz(x[1] > x[0] ? x[1] : x[0] + SCHRITT * 60000)).join(", ")))}<br><i>${esc(e.eig)}</i></small></span></a></li>`).join("") + `</ol>` :
        `<p>${esc(T.kachelLeer)}</p>`) +
        `<p style="font-size:.92rem;margin:.4rem 0 0"><a href="${esc(cfg.ziel || w + (sp === "de" ? "" : sp + "/") + "heute/")}">${esc(T.kachelMehr)}</a></p>`;
      box.closest("[hidden]") && box.closest("[hidden]").removeAttribute("hidden");
    } catch (e) { /* Kachel bleibt verborgen */ }
  }

  global.Heute = { seite: seite, kachel: kachel, rechne: rechne, GERAETE: GERAETE, geraetInfo: geraetInfo };
})(typeof window !== "undefined" ? window : globalThis);
