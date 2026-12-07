/* Year in the Sky: interaktive Diagramme (Planeten-Sichtbarkeit, Himmel zum Datum, Mondkalender).
   Eigenes SVG, keine Fremdbibliothek. Die Himmelsansicht selbst ist HimmelAnsicht (himmel.js aus tools/himmel/web).
   Daten:  WEB_<SITE>_<JAHR>.json   aus tools/web/export_web.py (Sichtbarkeit, Mond, Daemmerung, Auf-/Untergaenge)
           HIMMEL_<JAHR>.json       aus tools/himmel/export.py (Sterne, Sternbilder, Bahnen von Sonne, Mond, Planeten)
   Einbau: <main id="hb" data-json="WEB_….json" data-himmel="HIMMEL_….json"> mit den Containern #hb-sicht,
           #hb-himmel-box, #hb-mond; jeder Teil wird nur gebaut, wenn sein Container da ist. Eingebettet statt
           geladen: <script type="application/json" id="hb-daten"> bzw. id="hb-himmel-daten".
           Der Himmel allein (#hb-himmel-box, nur HIMMEL-Daten) laeuft ohne WEB-Daten (dann ohne Auf-/Untergaenge).
   Adresse: ?t=2027-02-16T21:20 (Ortszeit Europe/Berlin) oder mit Zone (…Z, …+01:00) waehlt Nacht und Uhrzeit.
   Zeiten in der WEB-JSON: Minuten seit <JAHR>-01-01 00:00 UTC. Diagrammachse wie im PDF in Normalzeit der Ortszone
   (Kiel: MEZ), rechte Achse Sommerzeit; Texte in gesetzlicher Zeit (Zone aus ort.tz der JSON). "Nacht n" = Abend des Tages n (0 = 1. Januar).
   Farben der Seite ueber CSS-Variablen (--grund, --text, --leise, --flaeche, --rand, --link), siehe diagramme.css. */
(function () {
  'use strict';
  const DE = document.documentElement.lang !== 'en';
  const L = (de, en) => (DE ? de : en);
  const NS = 'http://www.w3.org/2000/svg';
  const RAD = Math.PI / 180;
  const PL = ['MERCURY', 'VENUS', 'MARS', 'JUPITER', 'SATURN', 'URANUS', 'NEPTUNE', 'PLUTO'];
  const NAME = {MERCURY: L('Merkur', 'Mercury'), VENUS: 'Venus', MARS: 'Mars', JUPITER: 'Jupiter', SATURN: 'Saturn',
    URANUS: 'Uranus', NEPTUNE: L('Neptun', 'Neptune'), PLUTO: 'Pluto', MOON: L('Mond', 'Moon'), SUN: L('Sonne', 'Sun')};
  const FARBE = {MERCURY: '#b48cff', VENUS: '#ffd23c', MARS: '#ff5a3c', JUPITER: '#ff9f43', SATURN: '#d2c08a',
    URANUS: '#3fd8cf', NEPTUNE: '#5b8cff', PLUTO: '#b8b8b8', MOON: '#e8e8e8'};
  const MON = DE ? ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']
    : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WT = DE ? ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const RICHT = DE ? ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
    : ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const PHASE = {NM: [L('Neumond', 'New Moon'), '●'], EV: [L('Erstes Viertel', 'First Quarter'), '◐'],
    VM: [L('Vollmond', 'Full Moon'), '○'], LV: [L('Letztes Viertel', 'Last Quarter'), '◑']};
  // Art des Beobachtungsfensters (wie im PDF): beginnt mit der Abenddaemmerung, endet mit der Morgendaemmerung,
  // beides, oder liegt ganz in der Nacht (Planet geht erst nach der Daemmerung auf bzw. vorher unter)
  const ART = {a: L('abends', 'evening'), m: L('morgens', 'morning'), n: L('die ganze Nacht', 'all night'),
    x: L('mitten in der Nacht', 'middle of the night')};
  const R_MOND = 1737.4;

  let D, HD, Y, T0, NTAGE, ORT;

  /* ---------- Hilfen ---------- */
  function el(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function h(tag, attrs, parent, html) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (html !== undefined) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  const pad = v => (v < 10 ? '0' : '') + v;
  const zahl = (v, n) => { const s = v.toFixed(n).replace('-', '−'); return DE ? s.replace('.', ',') : s; };
  function lb(a, v) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }
  function zwischen(a, t0, t1) { const r = []; for (let i = lb(a, t0); i < a.length && a[i] < t1; i++) r.push(a[i]); return r; }
  function svgPunkt(svg, ev) {
    const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  }

  /* ---------- Zeit ---------- */
  /* Zeitzone des Orts (IANA, aus der Ortsliste ueber die JSON): Versatz je Zeitpunkt ueber Intl, einmal je Jahr
     als Abschnitte [Beginn in Minuten, Versatz] berechnet. STD = Normalzeit (kleinster Versatz im Jahr); die
     Diagrammachsen laufen wie im PDF in Normalzeit, die zweite Achse in Sommerzeit (wenn es eine gibt). */
  const MEZ_ZONEN = ['Europe/Berlin', 'Europe/Vienna', 'Europe/Zurich', 'Europe/Copenhagen', 'Europe/Amsterdam',
    'Europe/Brussels', 'Europe/Paris', 'Europe/Prague', 'Europe/Warsaw', 'Europe/Rome', 'Europe/Madrid', 'Europe/Oslo',
    'Europe/Stockholm', 'Europe/Luxembourg', 'Europe/Budapest', 'CET'];
  let TZ = 'Europe/Berlin', STD = 60, SOM = null, ABSCHNITTE = [[-Infinity, 60]], SOMMER = [];
  function intlVersatz(ms) {             // Ortszeit minus UTC in Minuten
    const f = intlVersatz.f || (intlVersatz.f = new Intl.DateTimeFormat('en-US', {timeZone: TZ, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'}));
    const p = {};
    for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(ms / 60000) * 60000) / 60000);
  }
  function setzeZone(tz) {
    TZ = tz || 'Europe/Berlin';
    intlVersatz.f = null;
    const v = m => intlVersatz(T0 + m * 60000);
    ABSCHNITTE = [];
    let m = -3 * 1440, a = v(m);
    ABSCHNITTE.push([-Infinity, a]);
    for (let t = m + 1440; t <= (NTAGE + 3) * 1440; t += 1440) {
      const b = v(t);
      if (b !== a) {                     // Wechsel zwischen t-1 Tag und t: auf die Minute einschachteln
        let lo = t - 1440, hi = t;
        while (hi - lo > 1) { const mi = (lo + hi) >> 1; if (v(mi) === a) lo = mi; else hi = mi; }
        ABSCHNITTE.push([hi, b]);
        a = b;
      }
    }
    STD = Math.min(...ABSCHNITTE.map(x => x[1]));
    const hoch = Math.max(...ABSCHNITTE.map(x => x[1]));
    SOM = hoch > STD ? hoch : null;
    SOMMER = [];                         // Sommerzeit-Abschnitte [von, bis] in Minuten
    for (let i = 0; i < ABSCHNITTE.length; i++) {
      if (ABSCHNITTE[i][1] === STD) continue;
      SOMMER.push([ABSCHNITTE[i][0], i + 1 < ABSCHNITTE.length ? ABSCHNITTE[i + 1][0] : Infinity]);
    }
  }
  function versatz(m) {
    let i = ABSCHNITTE.length - 1;
    while (i > 0 && m < ABSCHNITTE[i][0]) i--;
    return ABSCHNITTE[i][1];
  }
  function zonenName(sommer) {           // MEZ/MESZ bzw. CET/CEST in Mitteleuropa, sonst Kuerzel aus Intl oder UTC+h
    if (MEZ_ZONEN.includes(TZ)) return sommer ? L('MESZ', 'CEST') : L('MEZ', 'CET');
    if (sommer && SOM === null) sommer = false;
    const ab = ABSCHNITTE.find(x => x[1] === (sommer ? SOM : STD));
    const ms = T0 + (Math.max(ab[0], -1440) + 1440) * 60000;    // ein Zeitpunkt in diesem Abschnitt
    try {
      const k = new Intl.DateTimeFormat('en-US', {timeZone: TZ, timeZoneName: 'short'}).formatToParts(new Date(ms))   // EST/EDT wie die PDFs
        .find(x => x.type === 'timeZoneName');
      if (k && !/^(GMT|UTC)[+−-]/.test(k.value)) return k.value;
    } catch (e) { /* alte Browser */ }
    return utcText(sommer ? SOM : STD);
  }
  const utcText = v => (v === 0 ? 'UTC' : `UTC${v > 0 ? '+' : '−'}${zahl(Math.abs(v) / 60, v % 60 ? 1 : 0)}`);
  const zone = m => zonenName(versatz(m) !== STD);
  function achsName(sommer) {            // "MEZ (UTC+1)"; ohne Kuerzel nur "UTC−5"
    const n = zonenName(sommer), u = utcText(sommer ? SOM : STD);
    return n === u ? u : `${n} (${u})`;
  }
  const MITTAG = () => 720 - STD;        // 12:00 Normalzeit in Minuten UTC (trennt die Naechte)
  const ABEND = () => 1320 - STD;        // 22:00 Normalzeit (Mondphase des Abends, wie moon.c)
  function lokal(m) { return new Date(T0 + (Math.round(m) + versatz(m)) * 60000); }   // UTC-Getter = Ortszeit
  function uhr(m) { const d = lokal(m); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); }
  function datumTxt(d, jahr) {           // d: Date mit UTC-Feldern = Kalenderdatum
    return DE ? `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.` + (jahr ? d.getUTCFullYear() : '')
      : `${d.getUTCDate()} ${MON[d.getUTCMonth()]}` + (jahr ? ' ' + d.getUTCFullYear() : '');
  }
  const tagDatum = n => new Date(T0 + n * 86400000);
  const nachtVon = m => Math.floor((m - MITTAG()) / 1440);     // 12:00 Normalzeit trennt die Naechte
  const yVon = m => (m + STD - nachtVon(m) * 1440) / 60;       // Stunden Normalzeit ab Mitternacht des Abends (12..36)
  const nachtFenster = n => [n * 1440 + MITTAG(), (n + 1) * 1440 + MITTAG()];
  function nachtTxt(n) {
    const a = tagDatum(n), b = tagDatum(n + 1);
    return DE ? `${WT[a.getUTCDay()]} ${pad(a.getUTCDate())}.${pad(a.getUTCMonth() + 1)}. / ${WT[b.getUTCDay()]} ${datumTxt(b, true)}`
      : `${WT[a.getUTCDay()]} ${datumTxt(a)} / ${WT[b.getUTCDay()]} ${datumTxt(b, true)}`;
  }

  /* ---------- Reihen und Positionen ---------- */
  function wert(s, m, stride, k) {
    const x = Math.max(0, Math.min((m - s.t0) / s.dt, s.d.length / stride - 1.000001));
    const i = Math.floor(x), f = x - i;
    return s.d[i * stride + k] * (1 - f) + s.d[(i + 1) * stride + k] * f;
  }
  function magWert(p, m) {
    const s = D.planeten[p].mag, x = Math.max(0, Math.min((m - s.t0) / s.dt, s.v.length - 1.000001));
    const i = Math.floor(x), f = x - i;
    return [s.v[i] * (1 - f) + s.v[i + 1] * f, s.el[i] * (1 - f) + s.el[i + 1] * f];
  }
  const KNAME = {SUN: 'SONNE', MOON: 'MOND', MERCURY: 'MERKUR', VENUS: 'VENUS', MARS: 'MARS', JUPITER: 'JUPITER',
    SATURN: 'SATURN', URANUS: 'URANUS', NEPTUNE: 'NEPTUN'};
  function stelleVon(k, m) {             // topozentrisch {ra, dec, d, mag} aus den HIMMEL-Daten (HimmelAnsicht.rechne)
    const R = window.HimmelAnsicht.rechne, e = HD && HD.koerper[KNAME[k]];
    if (!e) return null;
    const jd = R.jdAusMs(T0 + m * 60000), p = R.stelle(e, jd);
    if (!p) return null;
    const lst = R.gast(jd) + ORT.lon;
    return Object.assign(R.topo(p, ORT, lst), {lst});
  }
  function hoeheAzimut(k, m) {           // [Hoehe, Azimut] des Mittelpunkts ohne Refraktion, wie die PDFs
    const q = stelleVon(k, m);
    if (!q) return [NaN, NaN];
    const [az, alt] = window.HimmelAnsicht.rechne.azalt(q.ra, q.dec, q.lst, ORT.lat);
    return [alt, az];
  }
  const richtung = az => RICHT[Math.round(az / 22.5) % 16];
  function vec(alt, az) { return [Math.cos(alt * RAD) * Math.cos(az * RAD), Math.cos(alt * RAD) * Math.sin(az * RAD), Math.sin(alt * RAD)]; }

  /* Mondphase zur Abendstunde (22:00 Normalzeit) der Nacht n, aus moon.c */
  function mondAbend(n) {
    const a = D.mond.abend, i = Math.round((n * 1440 + ABEND() - a.t0) / a.dt);
    return i >= 0 && i < a.f.length ? {f: a.f[i], pa: a.pa[i], zu: a.zu[i]} : null;
  }
  function phaseTxt(n) {
    const [t0, t1] = nachtFenster(n);
    const ev = D.mond.phasen.filter(p => p[1] >= t0 - 720 && p[1] < t1 + 720);
    const ma = mondAbend(n);
    let s = ma ? `${zahl(ma.f * 100, 0)} % ${L('beleuchtet', 'illuminated')}, ${ma.zu ? L('zunehmend', 'waxing') : L('abnehmend', 'waning')}` : '';
    if (ev.length) s = ev.map(p => `${PHASE[p[0]][1]} ${PHASE[p[0]][0]} ${datumTxt(lokal(p[1]))} ${uhr(p[1])}`).join(', ') + (s ? ' · ' + s : '');
    return s;
  }

  /* Moend-/Phasenscheibe: helle Seite zeigt in Richtung winkel (Grad, Bildschirm, 0 = rechts) */
  function phasePfad(cx, cy, r, pa, winkel, n) {
    n = n || 24;
    const c = Math.cos(pa * RAD), w = winkel * RAD, cw = Math.cos(w), sw = Math.sin(w), pts = [];
    const add = (x, y) => pts.push((cx + x * cw - y * sw).toFixed(2) + ',' + (cy + x * sw + y * cw).toFixed(2));
    for (let i = 0; i <= n; i++) { const p = -Math.PI / 2 + Math.PI * i / n; add(r * Math.cos(p), r * Math.sin(p)); }
    for (let i = 0; i <= n; i++) { const p = Math.PI / 2 - Math.PI * i / n; add(-r * c * Math.cos(p), r * Math.sin(p)); }
    return 'M' + pts.join('L') + 'Z';
  }

  /* ================= 1. Planeten-Sichtbarkeit ================= */
  const V = {x0: 0, x1: 365, an: {}, mond: false, hover: null, wahl: null, fokus: null};
  const VW = 1000, VH = 540, ML = 50, MR = 50, MT = 30, MB = 30, PW = VW - ML - MR, PH = VH - MT - MB, YMIN = 15.75, YMAX = 33;
  const vx = d => ML + (d - V.x0) / (V.x1 - V.x0) * PW;
  const vy = y => MT + PH - (y - YMIN) / (YMAX - YMIN) * PH;
  const STUFEN = [['h0', '#b9c6de'], ['hm6', '#7d8fb5'], ['hm12', '#44557f'], ['hm18', '#1c2645']];
  let vSvg, vEbene, vTip, vWrap;

  function sonnePaar(st, n) {            // Abend: Sonne sinkt unter die Stufe, Morgen: steigt wieder darueber
    const [t0, t1] = nachtFenster(n), s = D.sonne[st];
    const ab = zwischen(s.ab, t0, t1)[0];
    if (ab === undefined) return null;
    const auf = zwischen(s.auf, ab, t1)[0];
    return auf === undefined ? null : [ab, auf];
  }
  function band(werte, n0, n1) {          // werte(n) -> [y0, y1] oder null; Flaeche durch die Nachtmitten
    let d = '', seg = [];
    const flush = () => {
      if (!seg.length) return;
      const f = seg[0], l = seg[seg.length - 1];
      const oben = [[f[0], f[1]], ...seg.map(s => [s[0] + 0.5, s[1]]), [l[0] + 1, l[1]]];
      const unten = [[l[0] + 1, l[2]], ...seg.slice().reverse().map(s => [s[0] + 0.5, s[2]]), [f[0], f[2]]];
      d += 'M' + oben.concat(unten).map(p => vx(p[0]).toFixed(1) + ',' + vy(p[1]).toFixed(1)).join('L') + 'Z';
      seg = [];
    };
    for (let n = n0; n <= n1; n++) {
      const v = werte(n), l = seg[seg.length - 1];
      if (v && l && (Math.abs(v[0] - l[1]) > 2 || Math.abs(v[1] - l[2]) > 2)) flush();
      if (v) seg.push([n, v[0], v[1]]); else flush();
    }
    flush();
    return d;
  }
  function linie(zeiten, n0, n1) {        // Ereignisse als Kurve (x = Nacht, y = Uhrzeit Normalzeit), Spruenge trennen
    let d = '', last = null;
    for (const m of zeiten) {
      const n = nachtVon(m), y = yVon(m);
      if (n < n0 - 2 || n > n1 + 2) { last = null; continue; }
      const p = vx(n + 0.5).toFixed(1) + ',' + vy(y).toFixed(1);
      d += (last && Math.abs(y - last[1]) < 3 && n - last[0] <= 3 ? 'L' : 'M') + p;
      last = [n, y];
    }
    return d;
  }

  function zeichneSicht() {
    vEbene.innerHTML = '';
    const g = el('g', {'clip-path': 'url(#vclip)'}, vEbene);
    const n0 = Math.max(-1, Math.floor(V.x0) - 1), n1 = Math.min(NTAGE, Math.ceil(V.x1) + 1);
    el('rect', {x: ML, y: MT, width: PW, height: PH, fill: '#e9edf5'}, g);
    for (const [st, farbe] of STUFEN) {
      el('path', {d: band(n => { const p = sonnePaar(st, n); return p && [yVon(p[0]), yVon(p[1])]; }, n0, n1), fill: farbe}, g);
    }
    // Beobachtungsfenster (Planet hoch genug, Sonne unter -6 Grad): bis zu zwei Fenster je Nacht als eigene Flaechen.
    // Lesbarkeit: nur der hervorgehobene Planet (V.fokus) als Flaeche, die anderen eingeschalteten als gestrichelter
    // Umriss mit dunkler Unterlage, damit sich ueberlappende Fenster trennen lassen; der hervorgehobene zuletzt
    const an = PL.filter(p => V.an[p]);
    const fok = V.fokus && V.an[V.fokus] ? V.fokus : an.length === 1 ? an[0] : null;
    for (const p of an.filter(q => q !== fok).concat(fok ? [fok] : [])) {
      const nacht = {};
      for (const [art, a, b] of D.planeten[p].fenster) (nacht[nachtVon(a)] = nacht[nachtVon(a)] || []).push([yVon(a), yVon(a) + (b - a) / 60]);
      for (let k = 0; k < 2; k++) {
        const d = band(n => (nacht[n] && nacht[n][k]) || null, n0, n1);
        if (p === fok) el('path', {d, fill: FARBE[p], 'fill-opacity': 0.3, stroke: FARBE[p], 'stroke-width': 1.4, 'stroke-opacity': 0.95}, g);
        else {
          el('path', {d, fill: 'none', stroke: FARBE[p], 'stroke-width': 1.6, 'stroke-dasharray': '2 2.5', 'stroke-opacity': 0.95}, g);
        }
      }
    }
    // Sonne Auf-/Untergang
    for (const k of ['ab', 'auf']) {
      el('path', {d: linie(D.sonne.h0[k], n0, n1), fill: 'none', stroke: '#e0a800', 'stroke-width': 1.2, 'stroke-dasharray': '6 3 1.5 3'}, g);
    }
    if (V.mond) {
      for (const k of ['auf', 'unter']) {
        el('path', {d: linie(D.mond[k], n0, n1), fill: 'none', stroke: '#f2f2f2', 'stroke-width': 1, 'stroke-dasharray': k === 'auf' ? null : '3 2', opacity: 0.8}, g);
      }
    }
    // Auf-/Untergaenge: der hervorgehobene Planet kraeftig und zuletzt, die anderen duenner und blasser
    for (const p of PL.filter(q => q !== fok).concat(fok ? [fok] : [])) {
      if (!V.an[p]) continue;
      const leise = fok && p !== fok;
      for (const k of ['auf', 'ab']) {
        const d = linie(D.planeten[p][k], n0, n1);
        if (!leise) el('path', {d, fill: 'none', stroke: '#000', 'stroke-opacity': 0.35, 'stroke-width': 3}, g);
        el('path', {d, fill: 'none', stroke: FARBE[p], 'stroke-width': leise ? 1.1 : 1.8, 'stroke-opacity': leise ? 0.55 : 1, 'stroke-dasharray': k === 'ab' ? '5 3' : null}, g);
      }
      for (const [n, y0, y1, min] of D.planeten[p].beste) {
        const x = vx(n + 0.5), ym = (Math.max(y0, YMIN) + Math.min(y1, YMAX)) / 2;
        el('line', {x1: x, x2: x, y1: vy(y0), y2: vy(y1), stroke: FARBE[p], 'stroke-width': 3}, g);
        el('circle', {cx: x, cy: vy(ym), r: 4.5, fill: FARBE[p], stroke: '#000', 'stroke-width': 1}, g);
      }
    }
    // Voll- und Neumond am oberen Rand
    for (const [art, m] of D.mond.phasen) {
      if (art !== 'VM' && art !== 'NM') continue;
      const x = vx(nachtVon(m) + 0.5);
      if (x < ML || x > ML + PW) continue;
      el('circle', {cx: x, cy: MT - 7, r: 4, fill: art === 'VM' ? '#ffd75e' : '#222', stroke: '#222', 'stroke-width': 0.8, class: art === 'VM' ? 'hb-vollmond' : 'hb-neumond'}, vEbene);
    }
    // Sommerzeit
    for (const [a, b] of SOMMER) {
      const s0 = Math.max(vx(a / 1440), ML), s1 = Math.min(vx(b / 1440), ML + PW);
      if (!(s1 > s0)) continue;
      el('rect', {x: s0, y: MT + PH - 4, width: s1 - s0, height: 4, fill: '#9aa3b5'}, vEbene);
      if (s1 - s0 > 200) el('text', {x: (s0 + s1) / 2, y: MT + PH - 8, 'text-anchor': 'middle', class: 'hb-klein', fill: '#4a5568'}, vEbene,
        L(`Sommerzeit (${zonenName(true)}, rechte Achse)`, `summer time (${zonenName(true)}, right axis)`));
    }
    // Achsen: links Normalzeit, rechts Sommerzeit (nur wenn die Zone eine hat)
    el('rect', {x: ML, y: MT, width: PW, height: PH, fill: 'none', class: 'hb-strich', 'stroke-width': 1}, vEbene);
    const hhmm = min => { min = ((Math.round(min) % 1440) + 1440) % 1440; return pad(Math.floor(min / 60)) + ':' + pad(min % 60); };
    for (let hh = Math.ceil(YMIN); hh <= YMAX; hh++) {
      const y = vy(hh);
      el('line', {x1: ML, x2: ML + PW, y1: y, y2: y, stroke: '#fff', 'stroke-opacity': 0.12}, vEbene);
      el('text', {x: ML - 5, y: y + 4, 'text-anchor': 'end', class: 'hb-achse'}, vEbene, hhmm(hh * 60));
      if (SOM !== null) el('text', {x: ML + PW + 5, y: y + 4, class: 'hb-achse'}, vEbene, hhmm(hh * 60 + SOM - STD));
    }
    el('text', {x: 12, y: MT + PH / 2, transform: `rotate(-90 12 ${MT + PH / 2})`, 'text-anchor': 'middle', class: 'hb-achse'}, vEbene, achsName(false));
    if (SOM !== null) el('text', {x: VW - 8, y: MT + PH / 2, transform: `rotate(90 ${VW - 8} ${MT + PH / 2})`, 'text-anchor': 'middle', class: 'hb-achse'}, vEbene, achsName(true));
    const spanne = V.x1 - V.x0;
    if (spanne > 70) {
      for (let mo = 0; mo <= 12; mo++) {
        const d = (Date.UTC(Y, mo, 1) - T0) / 864e5, x = vx(d);
        if (x < ML - 1 || x > ML + PW + 1) continue;
        el('line', {x1: x, x2: x, y1: MT + PH, y2: MT + PH + 5, class: 'hb-strich'}, vEbene);
        const dm = (Date.UTC(Y, mo + 1, 1) - T0) / 864e5, xm = vx((d + dm) / 2);
        if (mo < 12 && xm > ML && xm < ML + PW) el('text', {x: xm, y: MT + PH + 18, 'text-anchor': 'middle', class: 'hb-achse hb-monat', 'data-mo': mo}, vEbene, MON[mo]);
      }
    } else {
      const schritt = spanne > 35 ? 5 : spanne > 15 ? 2 : 1;
      for (let n = Math.ceil(V.x0); n < V.x1; n++) {
        const d = tagDatum(n), x = vx(n + 0.5);
        if (d.getUTCDate() === 1) el('line', {x1: vx(n), x2: vx(n), y1: MT, y2: MT + PH + 22, class: 'hb-strich', 'stroke-dasharray': '2 2'}, vEbene);
        if ((d.getUTCDate() - 1) % schritt === 0) el('text', {x, y: MT + PH + 15, 'text-anchor': 'middle', class: 'hb-achse'}, vEbene, d.getUTCDate());
        if (d.getUTCDate() === 1 || n === Math.ceil(V.x0)) el('text', {x: vx(n) + 3, y: MT + PH + 27, class: 'hb-achse hb-monat'}, vEbene, MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear());
      }
    }
    // Markierung gewaehlte/aktuelle Nacht
    V.markWahl = el('rect', {y: MT, height: PH, fill: 'none', stroke: '#22c55e', 'stroke-width': 1.5, visibility: 'hidden'}, vEbene);
    V.markHover = el('rect', {y: MT, height: PH, fill: '#fff', 'fill-opacity': 0.18, stroke: '#fff', 'stroke-width': 0.8, visibility: 'hidden', 'pointer-events': 'none'}, vEbene);
    V.zug = el('rect', {y: MT, height: PH, fill: '#ffffff', 'fill-opacity': 0.25, visibility: 'hidden'}, vEbene);
    markiere();
  }
  function markiere() {
    for (const [r, n] of [[V.markWahl, V.wahl], [V.markHover, V.hover]]) {
      if (n === null) { r.setAttribute('visibility', 'hidden'); continue; }
      const x = vx(n), w = Math.max(vx(n + 1) - x, 1.5);
      r.setAttribute('x', x); r.setAttribute('width', w);
      r.setAttribute('visibility', x + w < ML || x > ML + PW ? 'hidden' : 'visible');
    }
  }

  function planetZeile(p, n) {
    const [t0, t1] = nachtFenster(n), pd = D.planeten[p];
    const auf = zwischen(pd.auf, t0, t1), ab = zwischen(pd.ab, t0, t1);
    const [mag, elg] = magWert(p, n * 1440 + 1440);
    const fe = pd.fenster.filter(f => f[2] > t0 && f[1] < t1);
    const beste = pd.beste.find(b => b[0] === n);
    const fen = fe.length ? fe.map(f => `${uhr(f[1])}–${uhr(f[2])} (${ART[f[0]]})`).join(', ') : L('nicht sichtbar', 'not visible');
    return `<tr><td><span class="hb-punkt" style="background:${FARBE[p]}"></span>${NAME[p]}</td>` +
      `<td>${zahl(mag, 1)} mag</td><td>${ab.map(uhr).join(', ') || '–'}</td><td>${auf.map(uhr).join(', ') || '–'}</td>` +
      `<td>${zahl(elg, 0)}°</td><td>${fen}${beste ? ' <b>★ ' + L('beste Nacht', 'best night') + '</b>' : ''}</td></tr>`;
  }
  function nachtInfo(n, nurAn) {
    const [t0, t1] = nachtFenster(n);
    const so = D.sonne;
    const st = [['hm6', 'bürgerl.', 'civil'], ['hm12', 'naut.', 'nautical'], ['hm18', 'astron.', 'astron.']];
    const ab = st.map(([k]) => zwischen(so[k].ab, t0, t1)[0]), auf = st.map(([k]) => zwischen(so[k].auf, t0, t1).pop());
    const sab = zwischen(so.h0.ab, t0, t1)[0], sauf = zwischen(so.h0.auf, t0, t1).pop();
    const z = v => (v === undefined ? '–' : uhr(v));
    // eine Zeitangabe fuer die ganze Nacht: die gesetzliche Zeit; in der Umstellungsnacht beide
    const zt = zone(t0) === zone(t1) ? zone(t0) : `${zone(t0)}, ${L('nach der Umstellung', 'after the change')} ${zone(t1)}`;
    let s = `<button type="button" class="hb-tip-zu" aria-label="${L('Schließen', 'Close')}">×</button>` +
      `<div class="hb-kopf">${L('Nacht', 'Night')} ${nachtTxt(n)} <span class="hb-zone">(${L('Zeiten in', 'times in')} ${zt})</span></div>`;
    s += `<div>☀ ${L('Untergang', 'sunset')} <b>${z(sab)}</b> · ${L('Aufgang', 'sunrise')} <b>${z(sauf)}</b></div>`;
    s += `<div>${L('Dämmerung endet', 'Twilight ends')}: ` + st.map(([, de, en], i) => `${L(de, en)} ${z(ab[i])}`).join(' · ') + '</div>';
    s += `<div>${L('Dämmerung beginnt', 'Twilight begins')}: ` + st.slice().reverse().map(([, de, en], i) => `${L(de, en)} ${z(auf[2 - i])}`).join(' · ') + '</div>';
    if (ab[2] === undefined) s += `<div class="hb-hinweis">${L('Keine astronomische Nacht: die Sonne sinkt nicht unter −18°.', 'No astronomical night: the Sun stays above −18°.')}</div>`;
    // Mond: Auf- und Untergaenge in zeitlicher Reihenfolge
    const me = zwischen(D.mond.auf, t0, t1).map(t => [t, L('Aufgang', 'rise')]).concat(zwischen(D.mond.unter, t0, t1).map(t => [t, L('Untergang', 'set')]))
      .sort((a, b) => a[0] - b[0]).map(([t, w]) => `${w} ${uhr(t)}`);
    s += `<div>☾ ${L('Mond', 'Moon')}: ${me.join(' · ') || L('kein Auf- oder Untergang', 'no rise or set')} · ${phaseTxt(n)}</div>`;
    const pl = PL.filter(p => !nurAn || V.an[p]);
    if (pl.length) {
      s += `<table class="hb-tab"><tr><th></th><th>${L('Hell.', 'Mag.')}</th><th>${L('Untergang', 'Set')}</th><th>${L('Aufgang', 'Rise')}</th><th>${L('Elong.', 'Elong.')}</th><th>${L('Beobachtungsfenster', 'Observing window')}</th></tr>`;
      s += pl.map(p => planetZeile(p, n)).join('') + '</table>';
      s += `<div class="hb-klein">${L('Zeiten von 12 Uhr bis 12 Uhr am Folgetag; –: in dieser Zeit kein Untergang bzw. Aufgang. Hell.: Helligkeit in mag, je kleiner (negativer), desto heller. Elong.: Winkelabstand von der Sonne am Himmel (nicht die Höhe). Fenster: Planet mindestens 5° hoch (Merkur, Venus 3°), Sonne unter −6°.',
        'Times from noon to noon the next day; –: no set or rise in that time. Mag.: brightness in magnitudes, the smaller (more negative), the brighter. Elong.: angular distance from the Sun in the sky (not the altitude). Window: planet at least 5° high (Mercury, Venus 3°), Sun below −6°.')}</div>`;
    }
    return s;
  }

  function baueSicht(box) {
    const leiste = h('div', {class: 'hb-leiste'}, box);
    // Hervorgehoben (mit Flaeche) ist anfangs der helle Planet mit den laengsten Fenstern im Jahr
    const summe = p => D.planeten[p] ? D.planeten[p].fenster.reduce((s, f) => s + f[2] - f[1], 0) : 0;
    V.fokus = ['MERCURY', 'VENUS', 'MARS', 'JUPITER', 'SATURN'].reduce((a, p) => (summe(p) > summe(a) ? p : a), 'JUPITER');
    const chips = {};
    const fokus = p => { V.fokus = p; for (const k in chips) chips[k].classList.toggle('hb-fokus', k === p); zeichneSicht(); };
    for (const p of PL) {
      V.an[p] = !['URANUS', 'NEPTUNE', 'PLUTO'].includes(p);      // Standard: die hellen Planeten
      const b = chips[p] = h('label', {class: 'hb-chip' + (p === V.fokus ? ' hb-fokus' : ''), title: L('Maus darüber: Fläche dieses Planeten zeigen', 'Hover: show this planet’s windows')}, leiste);
      const c = h('input', V.an[p] ? {type: 'checkbox', checked: ''} : {type: 'checkbox'}, b);
      h('span', {class: 'hb-punkt', style: `background:${FARBE[p]}`}, b);
      b.appendChild(document.createTextNode(NAME[p]));
      c.addEventListener('change', () => { V.an[p] = c.checked; if (c.checked) fokus(p); else zeichneSicht(); });
      b.addEventListener('pointerenter', ev => { if (ev.pointerType === 'mouse' && V.an[p] && V.fokus !== p) fokus(p); });
    }
    const mb = h('label', {class: 'hb-chip'}, leiste);
    const mc = h('input', {type: 'checkbox'}, mb);
    h('span', {class: 'hb-punkt', style: 'background:#e8e8e8'}, mb);
    mb.appendChild(document.createTextNode(L('Mond auf/unter', 'Moon rise/set')));
    mc.addEventListener('change', () => { V.mond = mc.checked; zeichneSicht(); });
    const alle = h('button', {type: 'button', class: 'hb-knopf'}, leiste, L('alle', 'all'));
    const keine = h('button', {type: 'button', class: 'hb-knopf'}, leiste, L('keine', 'none'));
    const setze = an => { leiste.querySelectorAll('input').forEach((c, i) => { if (i < PL.length) c.checked = an; }); PL.forEach(p => V.an[p] = an); zeichneSicht(); };
    alle.onclick = () => setze(true); keine.onclick = () => setze(false);

    const zoom = h('div', {class: 'hb-leiste'}, box);
    const zk = (txt, f) => { const b = h('button', {type: 'button', class: 'hb-knopf'}, zoom, txt); b.onclick = f; return b; };
    zk(L('ganzes Jahr', 'whole year'), () => zoomeSicht(0, NTAGE));
    zk('‹', () => { const w = V.x1 - V.x0; const a = Math.max(-1, V.x0 - w / 2); zoomeSicht(a, a + w); });
    MON.forEach((mn, mo) => zk(mn, () => zoomeMonat(mo)));
    zk('›', () => { const w = V.x1 - V.x0; const a = Math.min(NTAGE + 1 - w, V.x0 + w / 2); zoomeSicht(a, a + w); });
    h('span', {class: 'hb-tipp'}, zoom, L('Ziehen im Diagramm vergrößert einen Zeitraum; Klick auf einen Tag öffnet den Himmel. Am Handy: Tippen zeigt die Nacht.', 'Drag across the chart to zoom; click a day to open the sky view. On a phone: tap to show the night.'));

    vWrap = h('div', {class: 'hb-wrap'}, h('div', {class: 'hb-breit'}, box));   // am Handy waagrecht scrollbar
    vSvg = el('svg', {viewBox: `0 0 ${VW} ${VH}`, class: 'hb-svg', role: 'img', 'aria-label': L('Sichtbarkeit der Planeten', 'Visibility of the planets')}, vWrap);
    const cp = el('clipPath', {id: 'vclip'}, el('defs', {}, vSvg));
    el('rect', {x: ML, y: MT, width: PW, height: PH}, cp);
    vEbene = el('g', {}, vSvg);
    vTip = h('div', {class: 'hb-tip', hidden: ''}, vWrap);
    const legende = h('div', {class: 'hb-legende'}, box);
    legende.innerHTML = L(
      'Waagrecht die Nächte des Jahres, senkrecht die Uhrzeit: unten der Abend, oben der Morgen. ' +
      'Linien in Planetenfarbe: Aufgang (durchgezogen) und Untergang (gestrichelt). Gelb strichpunktiert: Sonnenuntergang und -aufgang. ' +
      'Weiß (nach Einschalten von „Mond auf/unter“): Mondaufgang (durchgezogen) und -untergang (gestrichelt). ' +
      'Fläche in Planetenfarbe: Beobachtungsfenster, der Planet steht mindestens 5° hoch (Merkur, Venus 3°) und die Sonne unter −6°. ' +
      'Als Fläche nur der hervorgehobene Planet (umrandet; Maus über den Namen oder neu einschalten), die anderen eingeschalteten als gepunkteter Umriss, ihre Auf- und Untergangslinien blasser. ' +
      'Hintergrund: Tag, Dämmerung bis −6°, −12°, −18°, Nacht. Balken mit Punkt: beste Nacht der Sichtbarkeitsperiode (längstes Fenster). ' +
      'Punkte über dem Diagramm: Vollmond (gelb), Neumond (schwarz). Grüner Rahmen: gewählte Nacht (im Himmel unten gezeigt). ' +
      'Auf- und Untergänge mit Refraktion, Sonne und Mond für den oberen Rand, wie in den PDFs.',
      'Across: the nights of the year; up: the time of night, evening at the bottom, morning at the top. ' +
      'Lines in planet colour: rise (solid) and set (dashed). Yellow dash-dot: sunset and sunrise. ' +
      'White (after ticking “Moon rise/set”): moonrise (solid) and moonset (dashed). ' +
      'Shaded in planet colour: observing window, the planet at least 5° high (Mercury, Venus 3°) and the Sun below −6°. ' +
      'Shaded only for the highlighted planet (outlined; hover over its name or switch it on again), the other planets switched on as a dotted outline with paler rise and set lines. ' +
      'Background: day, twilight to −6°, −12°, −18°, night. Bar with dot: best night of the visibility period (longest window). ' +
      'Dots above the chart: Full Moon (yellow), New Moon (black). Green frame: selected night (shown in the sky view below). ' +
      'Rise and set with refraction, Sun and Moon for the upper limb, as in the PDFs.');

    let zug = null;
    const nachtBei = ev => { const p = svgPunkt(vSvg, ev); return [p, V.x0 + (p.x - ML) / PW * (V.x1 - V.x0)]; };
    const zeige = ev => {                 // Angaben zur Nacht unter dem Zeiger; false ausserhalb der Flaeche
      const [p, d] = nachtBei(ev);
      if (p.x < ML || p.x > ML + PW || p.y < MT || p.y > MT + PH) { V.hover = null; markiere(); vTip.hidden = true; return false; }
      const n = Math.floor(d);
      if (n < -1 || n > NTAGE) return false;
      if (n !== V.hover) { V.hover = n; markiere(); vTip.innerHTML = nachtInfo(n, true); }
      vTip.hidden = false;
      const r = vWrap.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      const w = vTip.offsetWidth, hh = vTip.offsetHeight;
      vTip.style.left = (x + 16 + w > r.width ? Math.max(0, x - w - 16) : x + 16) + 'px';
      vTip.style.top = Math.max(0, Math.min(y - hh / 2, r.height - hh)) + 'px';
      return true;
    };
    const verberge = () => { V.hover = null; markiere(); vTip.hidden = true; };
    vTip.addEventListener('click', ev => { if (ev.target.classList.contains('hb-tip-zu')) verberge(); });   // Schliessen am Handy
    // Maus: Ueberfahren zeigt, Ziehen vergroessert, Klick oeffnet den Himmel. Touch/Stift: Tippen zeigt die Nacht
    // und waehlt sie im Himmel, ohne zu scrollen; Wischen bleibt Scrollen der Seite.
    vSvg.addEventListener('pointermove', ev => {
      if (ev.pointerType !== 'mouse') return;
      const d = nachtBei(ev)[1];
      if (zug !== null) {
        const a = Math.min(zug, d), b = Math.max(zug, d);
        V.zug.setAttribute('x', vx(a)); V.zug.setAttribute('width', Math.max(0, vx(b) - vx(a))); V.zug.setAttribute('visibility', 'visible');
      }
      zeige(ev);
    });
    vSvg.addEventListener('pointerleave', ev => { if (ev.pointerType !== 'mouse') return; verberge(); zug = null; V.zug.setAttribute('visibility', 'hidden'); });
    vSvg.addEventListener('pointerdown', ev => { if (ev.pointerType === 'mouse' && ev.button === 0) { zug = nachtBei(ev)[1]; ev.preventDefault(); } });
    vSvg.addEventListener('pointerup', ev => {
      const d = nachtBei(ev)[1];
      if (ev.pointerType !== 'mouse') { if (zeige(ev)) waehleNacht(Math.floor(d), false); return; }
      if (zug === null) return;
      if (Math.abs(d - zug) >= 3) zoomeSicht(Math.min(zug, d), Math.max(zug, d));
      else waehleNacht(Math.floor(d), true);
      zug = null; V.zug.setAttribute('visibility', 'hidden');
    });
    document.addEventListener('pointerdown', ev => { if (ev.pointerType !== 'mouse' && !vWrap.contains(ev.target)) verberge(); });
    vSvg.addEventListener('click', ev => {
      const t = ev.target;
      if (t.dataset && t.dataset.mo !== undefined) zoomeMonat(+t.dataset.mo);
    });
    zeichneSicht();
  }
  function zoomeSicht(a, b) { V.x0 = Math.max(-1, a); V.x1 = Math.min(NTAGE + 1, b); if (V.x1 - V.x0 < 5) V.x1 = V.x0 + 5; zeichneSicht(); }
  function zoomeMonat(mo) { zoomeSicht((Date.UTC(Y, mo, 1) - T0) / 864e5, (Date.UTC(Y, mo + 1, 1) - T0) / 864e5); }

  /* ================= 2. Himmel zum Datum (HimmelAnsicht aus tools/himmel/web/himmel.js) ================= */
  const H = {n: 0, v: 600, ansicht: 'horizont'};
  const HW = 1000;
  let HA, hRahmen, hTab, hDatum, hRegler, hZeit, hStreifen, hNacht, hAdresse;

  function himmelFarbe(alt) {             // Himmelsfarbe nach Sonnenhoehe (Farbband ueber dem Regler)
    const st = [[-18, [10, 14, 30]], [-12, [22, 32, 66]], [-6, [48, 66, 118]], [0, [104, 126, 176]], [6, [150, 182, 224]], [20, [120, 170, 230]]];
    if (alt <= st[0][0]) return `rgb(${st[0][1]})`;
    for (let i = 1; i < st.length; i++) {
      if (alt <= st[i][0]) {
        const f = (alt - st[i - 1][0]) / (st[i][0] - st[i - 1][0]);
        return 'rgb(' + st[i][1].map((v, k) => Math.round(st[i - 1][1][k] + f * (v - st[i - 1][1][k]))).join(',') + ')';
      }
    }
    return `rgb(${st[st.length - 1][1]})`;
  }
  const himmelM = () => H.n * 1440 + MITTAG() + H.v;
  const isoLokal = m => { const d = lokal(m); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };

  function zeichneHimmel() {
    if (!HA) return;
    const m = himmelM();
    HA.setzeZeit(T0 + m * 60000);
    const lm = lokal(m);
    hZeit.textContent = `${WT[lm.getUTCDay()]} ${datumTxt(lm, true)}, ${uhr(m)} ${zone(m)}`;
    hDatum.value = `${lm.getUTCFullYear()}-${pad(lm.getUTCMonth() + 1)}-${pad(lm.getUTCDate())}`;   // Kalenderdatum der gezeigten Zeit
    hRegler.value = H.v;
    hStreifen.querySelector('.hb-jetzt').setAttribute('x', H.v / 1440 * HW - 1);
    zeichneTabelle(m);
    clearTimeout(hAdresse);                // Adresse mitfuehren (?t=), damit sich der Zeitpunkt teilen laesst
    hAdresse = setTimeout(() => {
      try { const u = new URL(location.href); u.searchParams.set('t', isoLokal(m)); history.replaceState(null, '', u); } catch (e) { /* file:// */ }
      const sp = document.querySelector('a.hb-sprache');    // Sprachlink behaelt den Zeitpunkt
      if (sp) { try { const v = new URL(sp.getAttribute('href'), location.href); v.searchParams.set('t', isoLokal(m)); sp.href = v.href; } catch (e) { /* alt */ } }
    }, 400);
  }
  function zeichneTabelle(m) {
    const [salt, saz] = hoeheAzimut('SUN', m), [malt, maz] = hoeheAzimut('MOON', m);
    const vs = vec(salt, saz), vm = vec(malt, maz);
    const elong = Math.acos(Math.max(-1, Math.min(1, vs[0] * vm[0] + vs[1] * vm[1] + vs[2] * vm[2]))) / RAD;
    const [t0, t1] = nachtFenster(H.n);
    // Zeiten am folgenden Kalendertag mit Datum, damit klar ist, zu welchem Tag sie gehoeren
    const tag0 = lokal(t0).getUTCDate();
    const uhrTag = t => { const l = lokal(t); return uhr(t) + (l.getUTCDate() !== tag0 ? ` <span class="hb-klein">(${datumTxt(l)})</span>` : ''); };
    const zeiten = a => (D ? `<td>${(a ? zwischen(a, t0, t1) : []).map(uhrTag).join(', ') || '–'}</td>` : '');
    const zeile = (k, alt, az, extra, auf, ab) => `<tr class="${alt > 0 ? '' : 'hb-unten'}"><td><span class="hb-punkt" style="background:${k === 'SUN' ? '#ffd23c' : FARBE[k]}"></span>${NAME[k]}</td>` +
      `<td>${zahl(alt, 1)}°</td><td>${zahl(az, 0)}° ${richtung(az)}</td><td>${extra}</td>${zeiten(ab)}${zeiten(auf)}</tr>`;
    let s = `<table class="hb-tab"><tr><th></th><th>${L('Höhe', 'Alt<span class="hb-lang">itude</span>')}</th><th>${L('Az<span class="hb-lang">imut</span>', 'Az<span class="hb-lang">imuth</span>')}</th><th>${L('Hell.', 'Mag.')}</th>` +
      (D ? `<th>${L('Unt<span class="hb-lang">ergang</span>', 'Set')}</th><th>${L('Auf<span class="hb-lang">gang</span>', 'Rise')}</th>` : '') + '</tr>';
    s += zeile('SUN', salt, saz, '', D && D.sonne.h0.auf, D && D.sonne.h0.ab);
    s += zeile('MOON', malt, maz, `${zahl((1 - Math.cos(elong * RAD)) / 2 * 100, 0)} %<span class="hb-lang"> ${L('beleuchtet', 'lit')}</span>`, D && D.mond.auf, D && D.mond.unter);
    for (const p of PL) {
      if (!KNAME[p]) continue;             // Pluto steht nicht in den HIMMEL-Daten
      const [alt, az] = hoeheAzimut(p, m);
      if (isNaN(alt)) continue;
      const mag = D && D.planeten[p] ? magWert(p, m)[0] : stelleVon(p, m).mag;
      s += zeile(p, alt, az, mag !== undefined && mag !== null ? `${zahl(mag, 1)}<span class="hb-lang"> mag</span>` : '', D && D.planeten[p] && D.planeten[p].auf, D && D.planeten[p] && D.planeten[p].ab);
    }
    hTab.innerHTML = s + `</table><p class="hb-klein">${L('Grau und kursiv: unter dem Horizont. Höhe und Azimut für den Mittelpunkt ohne Refraktion, wie in den PDFs', 'Grey italics: below the horizon. Altitude and azimuth of the centre without refraction, as in the PDFs')}` +
      L('; Az.: Himmelsrichtung (0° Nord, 90° Ost); Hell.: Helligkeit in mag (je kleiner, desto heller), beim Mond der beleuchtete Anteil', '; Az.: compass direction (0° north, 90° east); Mag.: brightness in magnitudes (smaller is brighter), for the Moon the illuminated fraction') +
      (D ? L('; Zeiten am Folgetag mit Datum', '; times on the next day with their date') : '') +
      (D ? L('; Unter- und Aufgang zwischen 12 Uhr mittags und 12 Uhr am Folgetag, mit Refraktion (Sonne, Mond: oberer Rand); –: keiner in dieser Zeit', '; set and rise between noon and noon the next day, with refraction (Sun, Moon: upper limb); –: none in that time') + ` (${zone(t0) === zone(t1) ? zone(t0) : zone(t0) + '/' + zone(t1)})` : '') + '.</p>';
  }
  function zeichneStreifen() {           // Sonnenhoehe ueber die Nacht als Farbband, Mond oben als Linie
    const g = hStreifen.querySelector('.hb-band');
    g.innerHTML = '';
    for (let v = 0; v < 1440; v += 10) {
      const m = H.n * 1440 + MITTAG() + v, [salt] = hoeheAzimut('SUN', m), [malt] = hoeheAzimut('MOON', m);
      el('rect', {x: v / 1440 * HW, y: 0, width: HW / 144 + 0.5, height: 22, fill: himmelFarbe(salt)}, g);
      if (malt > 0) el('rect', {x: v / 1440 * HW, y: 0, width: HW / 144 + 0.5, height: 3, fill: '#f4e7a6'}, g);
    }
    // Uhrzeiten in echter Pixelgroesse (11 px): das Band ist 1000 Einheiten breit, am Handy nur ~340 px
    const s = Math.min(1, (hStreifen.getBoundingClientRect().width || HW) / HW), fs = (s < 0.5 ? 12 : 11) / s;
    const schritt = s < 0.5 ? 240 : s < 0.8 ? 180 : 120;
    hStreifen.setAttribute('viewBox', `0 0 ${HW} ${Math.ceil(26 + fs)}`);
    for (let v = 0; v <= 1440; v += schritt) {
      const m = H.n * 1440 + MITTAG() + v;
      el('text', {x: v / 1440 * HW + (v === 0 ? 2 : v === 1440 ? -2 : 0), y: 24 + fs * 0.85, 'text-anchor': v === 0 ? 'start' : v === 1440 ? 'end' : 'middle',
        class: 'hb-achse', style: `font-size:${fs.toFixed(1)}px`}, g, uhr(m));
    }
    hStreifen._breite = s;
    hNacht.textContent = `${L('Nacht', 'Night')} ${nachtTxt(H.n)}`;
  }
  function waehleNacht(n, scrollen, v) {   // v: Minuten ab 12:00 Normalzeit; ohne v 22:00 gesetzliche Zeit
    n = Math.max(-1, Math.min(NTAGE - 1, n));
    H.n = n; V.wahl = n;
    if (V.markWahl) markiere();
    H.v = v !== undefined ? v : (22 - 12) * 60 - (versatz(n * 1440 + ABEND()) - STD);
    if (HA) { zeichneStreifen(); zeichneHimmel(); }
    markiereMond();
    const ziel = document.getElementById('hb-himmel') || hRahmen;
    if (scrollen && HA && ziel) ziel.scrollIntoView({behavior: 'smooth', block: 'start'});
  }
  function tippen(svg, ha) {               // Touch/Stift: Tippen zeigt die Angaben, die die Maus beim Ueberfahren zeigt
    let p0 = null;
    svg.addEventListener('pointerdown', e => { p0 = e.pointerType === 'mouse' ? null : [e.clientX, e.clientY]; });
    svg.addEventListener('pointerup', e => {
      if (p0 && Math.hypot(e.clientX - p0[0], e.clientY - p0[1]) < 8) {
        const p = {clientX: e.clientX, clientY: e.clientY};
        setTimeout(() => ha._hover(p), 0);  // nach pointerleave, das den Tipp sonst gleich wieder schliesst
      }
      p0 = null;
    });
  }
  function baueHimmel(box) {
    const kopf = h('div', {class: 'hb-leiste'}, box);
    const zur = h('button', {type: 'button', class: 'hb-knopf'}, kopf, '◀ ' + L('Tag', 'day'));
    hDatum = h('input', {type: 'date', min: `${Y}-01-01`, max: `${Y}-12-31`, class: 'hb-datum', 'aria-label': L('Datum', 'date')}, kopf);
    const vor = h('button', {type: 'button', class: 'hb-knopf'}, kopf, L('Tag', 'day') + ' ▶');
    hZeit = h('span', {class: 'hb-zeitanzeige'}, kopf);
    zur.onclick = () => waehleNacht(H.n - 1, false, H.v);
    vor.onclick = () => waehleNacht(H.n + 1, false, H.v);
    hDatum.addEventListener('change', () => {         // gewaehltes Datum, gleiche Uhrzeit (nach Mitternacht: Nacht davor)
      if (!hDatum.value) return;
      const [yy, mm, dd] = hDatum.value.split('-').map(Number), n = (Date.UTC(yy, mm - 1, dd) - T0) / 864e5;
      waehleNacht(H.v >= 720 ? n - 1 : n, false, H.v);
    });
    const ansichten = h('span', {class: 'hb-schalter', role: 'group', 'aria-label': L('Ansicht', 'view')}, kopf);
    const knoepfe = H.knoepfe = {};
    for (const [a, de, en] of [['horizont', 'Horizont', 'Horizon'], ['ganzhimmel', 'Ganzer Himmel', 'Whole sky']]) {
      knoepfe[a] = h('button', {type: 'button', class: 'hb-knopf', 'aria-pressed': String(a === H.ansicht)}, ansichten, L(de, en));
      knoepfe[a].onclick = () => {
        H.ansicht = a;
        for (const k in knoepfe) knoepfe[k].setAttribute('aria-pressed', String(k === a));
        hRahmen.classList.toggle('hb-rund', a === 'ganzhimmel');
        HA.setzeAnsicht(a);
      };
    }
    hNacht = h('div', {class: 'hb-klein hb-nachttitel'}, box);
    hStreifen = el('svg', {viewBox: `0 0 ${HW} 40`, class: 'hb-streifen'}, box);
    el('g', {class: 'hb-band'}, hStreifen);
    el('rect', {class: 'hb-jetzt', y: 0, width: 2, height: 22, fill: '#22c55e'}, hStreifen);
    hRegler = h('input', {type: 'range', min: 0, max: 1440, step: 5, class: 'hb-regler', 'aria-label': L('Uhrzeit', 'time')}, box);
    hRegler.addEventListener('input', () => { H.v = +hRegler.value; zeichneHimmel(); });
    window.addEventListener('resize', () => {     // Uhrzeiten des Bands an die neue Breite anpassen
      const s = Math.min(1, (hStreifen.getBoundingClientRect().width || HW) / HW);
      if (HA && hStreifen._breite && Math.abs(s - hStreifen._breite) > 0.02) zeichneStreifen();
    });
    hStreifen.addEventListener('click', ev => { H.v = Math.round(svgPunkt(hStreifen, ev).x / HW * 1440 / 5) * 5; zeichneHimmel(); });
    hRahmen = h('div', {class: 'hb-himmelrahmen'}, box);
    const svg = el('svg', {role: 'img', 'aria-label': L(`Himmel über ${ORT.name}`, `Sky above ${ORT.name}`)}, hRahmen);
    HA = new window.HimmelAnsicht(svg, HD, {ansicht: H.ansicht, sprache: DE ? 'de' : 'en', ort: ORT, zeit: T0 + himmelM() * 60000});
    tippen(svg, HA);
    { const lg = hRahmen.nextElementSibling; if (lg && lg.classList.contains('himmel-legende')) lg.open = true; }   // Zeichenschluessel sichtbar
    hTab = h('div', {}, box);
    h('div', {class: 'hb-legende'}, box, L(
      `Himmel vom Standort ${ORT.name} (${zahl(ORT.lat, 2)}° N, ${zahl(ORT.lon, 2)}° O). Ziehen dreht die Ansicht, Strg + Mausrad oder + und − zoomen, Doppelklick setzt zurück; ` +
      'Maus über einem Stern oder Planeten (am Handy: Tippen) zeigt Angaben. Farbband über dem Regler: Himmelshelligkeit nach Sonnenhöhe, gelber Strich oben: Mond über dem Horizont. ' +
      'Sterne aus Hipparcos (ESA), Sternbildfiguren und -namen der IAU; Sonne, Mond und Planeten aus NAIF SPICE (DE442). Die Ansicht zeigt die Örter mit Refraktion, die Tabelle ohne.',
      `Sky from ${ORT.name} (${zahl(ORT.lat, 2)}° N, ${zahl(ORT.lon, 2)}° E). Drag to turn the view, Ctrl + mouse wheel or + and − to zoom, double-click to reset; ` +
      'hover over a star or planet (on a phone: tap) for details. Colour strip above the slider: sky brightness from the Sun’s altitude, yellow line at the top: Moon above the horizon. ' +
      'Stars from Hipparcos (ESA), constellation figures and names from the IAU; Sun, Moon and planets from NAIF SPICE (DE442). The view shows positions with refraction, the table without.'));
  }

  /* ================= 3. Mondkalender ================= */
  const MK = {W: 1000, LI: 40, OB: 22, ch: 42, hover: null, x0: 0, x1: 365};
  MK.cw = (MK.W - MK.LI - 4) / 31;
  const CW = 1000, CH = 276, CL = 50, CR = 16, CT = 30, CB = 28, CPW = CW - CL - CR, CPH = CH - CT - CB;
  let mSvg, mMarke, cSvg, cEbene, cCursor, mInfo, cGrenzen;
  const cx_ = d => CL + (d - MK.x0) / (MK.x1 - MK.x0) * CPW;
  const cy_ = v => CT + CPH - (v - cGrenzen[0]) / (cGrenzen[1] - cGrenzen[0]) * CPH;
  const zelle = n => { const d = tagDatum(n); return [MK.LI + (d.getUTCDate() - 1) * MK.cw, MK.OB + d.getUTCMonth() * MK.ch]; };

  function baueMondkalender(box) {
    {  // Zone der Uhrzeiten direkt am Kalender nennen
      const zn = zonenName(false), zsom = SOM !== null ? zonenName(true) : null;
      h('div', {class: 'hb-tipp'}, box, zsom
        ? L(`Uhrzeiten in ${zn}, während der Sommerzeit in ${zsom}. Mauszeiger auf einen Tag: Einzelheiten; Klick: Himmel mit Blick zum Mond.`,
            `Times in ${zn}, during summer time in ${zsom}. Hover over a day for details; click to see the sky towards the Moon.`)
        : L(`Uhrzeiten in ${zn}. Mauszeiger auf einen Tag: Einzelheiten; Klick: Himmel mit Blick zum Mond.`,
            `Times in ${zn}. Hover over a day for details; click to see the sky towards the Moon.`));
    }
    mSvg =el('svg', {viewBox: `0 0 ${MK.W} ${MK.OB + 12 * MK.ch + 4}`, class: 'hb-svg', role: 'img', 'aria-label': L('Mondkalender', 'Moon calendar')}, h('div', {class: 'hb-breit'}, box));
    const g = el('g', {}, mSvg);
    for (let t = 1; t <= 31; t++) el('text', {x: MK.LI + (t - 0.5) * MK.cw, y: 15, 'text-anchor': 'middle', class: 'hb-achse'}, g, t);
    for (let mo = 0; mo < 12; mo++) el('text', {x: MK.LI - 6, y: MK.OB + mo * MK.ch + MK.ch / 2 + 4, 'text-anchor': 'end', class: 'hb-achse hb-monat', 'data-mo': mo}, g, MON[mo]);
    const dmax = Math.max(...D.mond.d.d.filter((v, i) => i % 2 === 0));
    for (let n = 0; n < NTAGE; n++) {
      const [x, y] = zelle(n), ma = mondAbend(n);
      el('rect', {x: x + 0.5, y: y + 0.5, width: MK.cw - 1, height: MK.ch - 1, fill: '#0f1626', 'data-n': n}, g);
      if (!ma) continue;
      const dd = wert(D.mond.d, n * 1440 + ABEND(), 2, 0), r = 0.34 * MK.cw * dd / dmax;
      const cx = x + MK.cw / 2, cy = y + MK.ch / 2 - 5;
      el('circle', {cx, cy, r, fill: '#353c4c', 'pointer-events': 'none'}, g);
      el('path', {d: phasePfad(cx, cy, r, ma.pa, ma.zu ? 0 : 180), fill: '#f4e7a6', 'pointer-events': 'none'}, g);
    }
    const auf = el('g', {'pointer-events': 'none'}, mSvg);
    for (const [art, m] of D.mond.phasen) {
      const l = lokal(m);
      if (l.getUTCFullYear() !== Y) continue;
      const n = (Date.UTC(Y, l.getUTCMonth(), l.getUTCDate()) - T0) / 864e5, [x, y] = zelle(n);
      el('text', {x: x + MK.cw / 2, y: y + MK.ch - 4, 'text-anchor': 'middle', class: 'hb-mini', fill: art === 'VM' ? '#ffd75e' : '#cfd6e6'}, auf, PHASE[art][1] + uhr(m));
    }
    for (const [art, m] of D.mond.apsiden) {
      const l = lokal(m);
      if (l.getUTCFullYear() !== Y) continue;
      const n = (Date.UTC(Y, l.getUTCMonth(), l.getUTCDate()) - T0) / 864e5, [x, y] = zelle(n);
      el('text', {x: x + MK.cw - 2, y: y + 10, 'text-anchor': 'end', class: 'hb-mini hb-fett', fill: '#cfd6e6'}, auf, art === 'P' ? L('P', 'P') : 'A');
    }
    for (const [m, farbe] of [[D.mond.super, '#ff4d4d'], [D.mond.mini, '#4da6ff']]) {
      if (m === null) continue;
      const l = lokal(m), n = (Date.UTC(Y, l.getUTCMonth(), l.getUTCDate()) - T0) / 864e5, [x, y] = zelle(n);
      el('rect', {x: x + 1.5, y: y + 1.5, width: MK.cw - 3, height: MK.ch - 3, rx: 4, fill: 'none', stroke: farbe, 'stroke-width': 2}, auf);
    }
    mMarke = el('rect', {width: MK.cw, height: MK.ch, fill: 'none', stroke: '#fff', 'stroke-width': 1.5, visibility: 'hidden', 'pointer-events': 'none'}, mSvg);
    MK.wahl = el('rect', {width: MK.cw, height: MK.ch, fill: 'none', stroke: '#22c55e', 'stroke-width': 1.5, visibility: 'hidden', 'pointer-events': 'none'}, mSvg);
    // Maus: Ueberfahren zeigt, Klick oeffnet den Himmel. Touch/Stift: Tippen zeigt den Tag und waehlt ihn, ohne zu scrollen.
    let mZeiger = 'mouse';
    mSvg.addEventListener('pointerdown', ev => { mZeiger = ev.pointerType; });
    mSvg.addEventListener('pointermove', ev => { if (ev.pointerType !== 'mouse') return; const t = ev.target; if (t.dataset && t.dataset.n !== undefined) mondHover(+t.dataset.n); });
    mSvg.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') mondHover(null); });
    mSvg.addEventListener('click', ev => {
      const t = ev.target, maus = mZeiger === 'mouse';
      if (t.dataset && t.dataset.n !== undefined) { if (!maus) mondHover(+t.dataset.n); zeigeMond(+t.dataset.n, maus); }
      else if (t.dataset && t.dataset.mo !== undefined) zoomeKurve(+t.dataset.mo);
    });

    mInfo = h('div', {class: 'hb-mondinfo'}, box);
    const zoom = h('div', {class: 'hb-leiste'}, box);
    const zk = (txt, f) => { const b = h('button', {type: 'button', class: 'hb-knopf'}, zoom, txt); b.onclick = f; };
    zk(L('ganzes Jahr', 'whole year'), () => { MK.x0 = 0; MK.x1 = NTAGE; zeichneKurve(); });
    MON.forEach((mn, mo) => zk(mn, () => zoomeKurve(mo)));
    const w = h('div', {class: 'hb-wrap'}, h('div', {class: 'hb-breit'}, box));
    cSvg = el('svg', {viewBox: `0 0 ${CW} ${CH}`, class: 'hb-svg', role: 'img', 'aria-label': L('Winkeldurchmesser des Mondes', 'Apparent diameter of the Moon')}, w);
    const cp = el('clipPath', {id: 'cclip'}, el('defs', {}, cSvg));
    el('rect', {x: CL, y: CT - 8, width: CPW, height: CPH + 8}, cp);
    cEbene = el('g', {}, cSvg);
    const vals = D.mond.d.d;
    cGrenzen = [Math.min(...vals) - 0.55, Math.max(...vals) + 0.55];   // Platz fuer die Zahlen an Perigaeum/Apogaeum
    const kurveBei = ev => {
      const p = svgPunkt(cSvg, ev);
      if (p.x < CL || p.x > CL + CPW) { mondHover(null); return null; }
      const d = MK.x0 + (p.x - CL) / CPW * (MK.x1 - MK.x0);
      mondHover(Math.floor(d), d * 1440 - STD);
      return Math.floor(d);
    };
    let cZeiger = 'mouse';
    cSvg.addEventListener('pointerdown', ev => { cZeiger = ev.pointerType; });
    cSvg.addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse') kurveBei(ev); });
    cSvg.addEventListener('pointerleave', ev => { if (ev.pointerType === 'mouse') mondHover(null); });
    cSvg.addEventListener('click', ev => { const n = kurveBei(ev); if (n !== null) zeigeMond(n, cZeiger === 'mouse'); });
    const zn = zonenName(false), zsom = SOM !== null ? zonenName(true) : null;
    const abendTxt = zsom ? `22:00 ${zn} (${uhr(ABEND() + 180 * 1440)} ${zsom})` : `22:00 ${zn}`;
    h('div', {class: 'hb-legende'}, box, L(
      `Kalender: Scheibe mit der Phase um ${abendTxt}, Größe proportional zum Winkeldurchmesser (geozentrisch; in Bogenminuten ′, 60′ = 1°, der Vollmond misst etwa 30′). ` +
      `Unten im Tag die Hauptphasen (● Neumond, ◐ Erstes Viertel, ○ Vollmond, ◑ Letztes Viertel) mit Uhrzeit in der dann gültigen Zeit (${zsom ? zn + ' bzw. ' + zsom : zn}); oben rechts P Perigäum, A Apogäum. ` +
      'Roter Rahmen: Supermond (größter Vollmond des Jahres), blauer Rahmen: Minimond (kleinster); grüner Rahmen: gewählter Tag. ' +
      `Kurve: Winkeldurchmesser vom Erdmittelpunkt (dick) und vom Standort (dünn), Zeitachse in ${zn}; gelbe Punkte Vollmond, schwarze Neumond, ` +
      'Zahlen über bzw. unter der Kurve: Durchmesser im Perigäum bzw. Apogäum. ' +
      'Kalender und Kurve sind gekoppelt. Klick auf einen Tag zeigt unten den Himmel zu einer Zeit, in der der Mond über dem Horizont steht, mit Blick zum Mond; Klick auf einen Monatsnamen vergrößert die Kurve.',
      `Calendar: disc with the phase at ${abendTxt}, size proportional to the apparent diameter (geocentric; in arcminutes ′, 60′ = 1°, the Full Moon is about 30′ across). ` +
      `At the bottom of a day the principal phases (● New Moon, ◐ First Quarter, ○ Full Moon, ◑ Last Quarter) with the time in the zone then in force (${zsom ? zn + ' or ' + zsom : zn}); top right P perigee, A apogee. ` +
      'Red frame: supermoon (largest Full Moon of the year), blue frame: micromoon (smallest); green frame: selected day. ' +
      `Curve: apparent diameter from the Earth’s centre (thick) and from the site (thin), time axis in ${zn}; yellow dots Full Moon, black New Moon, ` +
      'numbers above or below the curve: diameter at perigee or apogee. ' +
      'Calendar and curve are linked. Clicking a day shows the sky below at a time when the Moon is above the horizon, looking towards it; clicking a month name zooms the curve.'));
    zeichneKurve();
    mondHover(null);
  }
  function zoomeKurve(mo) { MK.x0 = (Date.UTC(Y, mo, 1) - T0) / 864e5; MK.x1 = (Date.UTC(Y, mo + 1, 1) - T0) / 864e5; zeichneKurve(); }
  function zeichneKurve() {
    cEbene.innerHTML = '';
    el('rect', {x: CL, y: CT, width: CPW, height: CPH, style: 'fill:var(--flaeche,#fff);stroke:var(--rand,#c9cfdb)'}, cEbene);
    const s = D.mond.d, g = el('g', {'clip-path': 'url(#cclip)'}, cEbene);
    for (let v = Math.ceil(cGrenzen[0]); v <= cGrenzen[1]; v += 0.5) {
      el('line', {x1: CL, x2: CL + CPW, y1: cy_(v), y2: cy_(v), style: 'stroke:var(--rand,#e3e7ef)'}, cEbene);
      el('text', {x: CL - 5, y: cy_(v) + 4, 'text-anchor': 'end', class: 'hb-achse'}, cEbene, zahl(v, 1) + '′');
    }
    for (const [k, farbe, br] of [[1, 'var(--leise,#9aa6c0)', 0.8], [0, 'var(--link,#1f2f8f)', 1.8]]) {
      let d = '';
      for (let i = 0; i < s.d.length / 2; i++) {
        const tag = (s.t0 + i * s.dt + STD) / 1440;
        if (tag < MK.x0 - 1 || tag > MK.x1 + 1) continue;
        d += (d ? 'L' : 'M') + cx_(tag).toFixed(1) + ',' + cy_(s.d[2 * i + k]).toFixed(1);
      }
      el('path', {d, fill: 'none', style: 'stroke:' + farbe, 'stroke-width': br}, g);
    }
    for (const [art, m, dd] of D.mond.phasen) {
      if (art !== 'VM' && art !== 'NM') continue;
      const x = cx_((m + STD) / 1440);
      const c = el('circle', {cx: x, cy: cy_(dd), r: art === 'VM' ? 5 : 3.5, fill: art === 'VM' ? '#ffd75e' : '#111', stroke: '#000', 'stroke-width': 0.7,
        class: art === 'VM' ? 'hb-vollmond' : 'hb-neumond'}, g);
      if ((m === D.mond.super || m === D.mond.mini) && x >= CL && x <= CL + CPW) {
        const sup = m === D.mond.super, rechts = x + 90 < CL + CPW;    // Beschriftung nie ueber den Rand
        c.setAttribute('class', sup ? 'hb-ring-super' : 'hb-ring-mini'); c.setAttribute('stroke-width', 2.2);
        el('text', {x: rechts ? x + 9 : x - 9, y: cy_(dd) + 4, 'text-anchor': rechts ? 'start' : 'end', class: 'hb-klein hb-fett hb-halo ' + (sup ? 'hb-super' : 'hb-minim')}, cEbene,
          sup ? L('Supermond', 'Supermoon') : L('Minimond', 'Micromoon'));
      }
    }
    // Durchmesser im Perigaeum (ueber der Kurve) und Apogaeum (darunter); ausserhalb der Kappung, mit hellem Rand
    // Hoehe: ueber dem hoechsten bzw. unter dem tiefsten Punkt beider Kurven unter der Textbreite (die duenne
    // topozentrische Kurve schwankt taeglich um bis zu 0,3′); am Rand buendig statt mittig, damit nichts abbricht
    for (const [art, m, km, dd] of D.mond.apsiden) {
      const x = cx_((m + STD) / 1440), per = art === 'P';
      if (x < CL || x > CL + CPW) continue;
      const halb = 24 / CPW * (MK.x1 - MK.x0), tag = (m + STD) / 1440;
      let ext = dd;
      for (let i = 0; i < s.d.length / 2; i++) {
        const t = (s.t0 + i * s.dt + STD) / 1440;
        if (t < tag - halb || t > tag + halb) continue;
        for (const k of [0, 1]) ext = per ? Math.max(ext, s.d[2 * i + k]) : Math.min(ext, s.d[2 * i + k]);
      }
      const y = Math.max(CT + 9, Math.min(CT + CPH - 3, per ? cy_(ext) - 6 : cy_(ext) + 14));
      const anker = x < CL + 22 ? 'start' : x > CL + CPW - 22 ? 'end' : 'middle';
      el('text', {x: anker === 'start' ? CL + 3 : anker === 'end' ? CL + CPW - 3 : x, y, 'text-anchor': anker, class: 'hb-klein hb-halo hb-apsis'}, cEbene, zahl(dd, 2) + '′');
    }
    const spanne = MK.x1 - MK.x0;
    if (spanne > 70) {
      for (let mo = 0; mo < 12; mo++) {
        const a = (Date.UTC(Y, mo, 1) - T0) / 864e5, b = (Date.UTC(Y, mo + 1, 1) - T0) / 864e5;
        el('line', {x1: cx_(a), x2: cx_(a), y1: CT + CPH, y2: CT + CPH + 5, class: 'hb-strich'}, cEbene);
        el('text', {x: cx_((a + b) / 2), y: CT + CPH + 18, 'text-anchor': 'middle', class: 'hb-achse'}, cEbene, MON[mo]);
      }
    } else {
      for (let n = Math.ceil(MK.x0); n < MK.x1; n++) {
        const d = tagDatum(n);
        el('line', {x1: cx_(n), x2: cx_(n), y1: CT, y2: CT + CPH, style: 'stroke:var(--rand,#eef1f6)'}, cEbene);
        if ((d.getUTCDate() - 1) % 2 === 0) el('text', {x: cx_(n + 0.5), y: CT + CPH + 15, 'text-anchor': 'middle', class: 'hb-achse'}, cEbene, d.getUTCDate());
      }
      el('text', {x: CL, y: CT + CPH + 27, class: 'hb-achse'}, cEbene, MON[tagDatum(Math.ceil(MK.x0)).getUTCMonth()] + ' ' + Y);
    }
    el('text', {x: 12, y: CT + CPH / 2, transform: `rotate(-90 12 ${CT + CPH / 2})`, 'text-anchor': 'middle', class: 'hb-achse'}, cEbene, L('Winkeldurchmesser', 'apparent diameter'));
    cCursor = el('line', {y1: CT, y2: CT + CPH, stroke: '#22c55e', 'stroke-width': 1.2, visibility: 'hidden'}, cEbene);
    markiereMond();
  }
  function markiereMond() {
    if (!mMarke) return;
    for (const [r, n] of [[mMarke, MK.hover], [MK.wahl, V.wahl]]) {
      if (n === null || n === undefined || n < 0 || n >= NTAGE) { r.setAttribute('visibility', 'hidden'); continue; }
      const [x, y] = zelle(n);
      r.setAttribute('x', x); r.setAttribute('y', y); r.setAttribute('visibility', 'visible');
    }
    const n = MK.hover !== null ? MK.hover : V.wahl;
    if (cCursor && n !== null && n !== undefined) {
      const x = cx_(MK.cursor !== undefined && MK.hover !== null ? MK.cursor : n + 21 / 24 + 1 / 24);
      cCursor.setAttribute('x1', x); cCursor.setAttribute('x2', x);
      cCursor.setAttribute('visibility', x >= CL && x <= CL + CPW ? 'visible' : 'hidden');
    }
  }
  /* Klick auf einen Tag im Mondkalender: Zeitpunkt der Nacht (12 bis 12 Uhr), zu dem der Mond moeglichst hoch steht,
     bevorzugt bei dunklem Himmel (Sonne unter -6 Grad); Himmel mit Blick zum Mond, Seite scrollt hin */
  function mondZeit(n) {
    const t0 = nachtFenster(n)[0];
    let best = null, bs = -Infinity;
    for (let v = 0; v < 1440; v += 10) {
      const [ma, maz] = hoeheAzimut('MOON', t0 + v);
      if (!(ma > 2)) continue;
      const [sa] = hoeheAzimut('SUN', t0 + v), s = ma + (sa < -6 ? 200 : sa < -0.8 ? 100 : 0);
      if (s > bs) { bs = s; best = {v, az: maz, alt: ma}; }
    }
    return best;
  }
  function zeigeMond(n, scrollen) {
    const z = HA ? mondZeit(n) : null;
    waehleNacht(n, scrollen, z ? z.v : undefined);
    if (z && HA) {
      HA.setzeBlick(z.az, Math.max(15, Math.min(z.alt, 45)));
      H.ansicht = 'horizont';
      if (H.knoepfe) for (const k in H.knoepfe) H.knoepfe[k].setAttribute('aria-pressed', String(k === 'horizont'));
      if (hRahmen) hRahmen.classList.remove('hb-rund');
    }
  }
  function mondHover(n, m) {
    if (n !== null && (n < 0 || n >= NTAGE)) n = null;
    MK.hover = n;
    MK.cursor = m !== undefined ? (m + STD) / 1440 : undefined;
    markiereMond();
    const k = n !== null ? n : (V.wahl !== null ? V.wahl : null);
    if (k === null) {
      const sm = D.mond.super, mm = D.mond.mini;
      mInfo.innerHTML = `<div>${L('Fahren Sie über einen Tag im Kalender oder über die Kurve (am Handy: tippen).', 'Hover over a day in the calendar or over the curve (on a phone: tap).')}</div>` +
        (sm !== null ? `<div><b class="hb-super">${L('Supermond', 'Supermoon')}</b>: ${datumTxt(lokal(sm), true)} ${uhr(sm)} ${zone(sm)}, ${zahl(D.mond.phasen.find(p => p[1] === sm)[2], 2)}′ · ` +
          `<b class="hb-minim">${L('Minimond', 'Micromoon')}</b>: ${datumTxt(lokal(mm), true)} ${uhr(mm)} ${zone(mm)}, ${zahl(D.mond.phasen.find(p => p[1] === mm)[2], 2)}′</div>` : '');
      return;
    }
    const t0 = k * 1440 - STD, t1 = t0 + 1440;            // Kalendertag in Normalzeit
    const mm = m !== undefined ? m : k * 1440 + ABEND();
    const dg = wert(D.mond.d, mm, 2, 0), dt = wert(D.mond.d, mm, 2, 1);
    const km = R_MOND / Math.sin(dg / 120 * RAD);
    const ma = mondAbend(k);
    const d = tagDatum(k);
    const ereig = [];
    for (const [art, t] of D.mond.phasen) if (t >= t0 && t < t1) ereig.push(`${PHASE[art][1]} ${PHASE[art][0]} ${uhr(t)} ${zone(t)}`);
    for (const [art, t, a] of D.mond.apsiden) if (t >= t0 && t < t1) ereig.push(`${art === 'P' ? L('Perigäum', 'Perigee') : L('Apogäum', 'Apogee')} ${uhr(t)} ${zone(t)}, ${a.toLocaleString(DE ? 'de-DE' : 'en-GB')} km`);
    if (D.mond.super >= t0 && D.mond.super < t1) ereig.push(`<b class="hb-super">${L('Supermond: größter Vollmond des Jahres', 'Supermoon: largest Full Moon of the year')}</b>`);
    if (D.mond.mini >= t0 && D.mond.mini < t1) ereig.push(`<b class="hb-minim">${L('Minimond: kleinster Vollmond des Jahres', 'Micromoon: smallest Full Moon of the year')}</b>`);
    const au = zwischen(D.mond.auf, t0, t1), un = zwischen(D.mond.unter, t0, t1);
    mInfo.innerHTML = `<div class="hb-kopf">${WT[d.getUTCDay()]} ${datumTxt(d, true)}${m !== undefined ? ', ' + uhr(m) + ' ' + zone(m) : ''}</div>` +
      `<div>${ma ? `${L('Um ', 'At ') + uhr(k * 1440 + ABEND()) + ' ' + zone(k * 1440 + ABEND())}: ${zahl(ma.f * 100, 0)} % ${L('beleuchtet', 'illuminated')}, ${ma.zu ? L('zunehmend', 'waxing') : L('abnehmend', 'waning')} · ` : ''}` +
      `${L('Durchmesser', 'Diameter')} ${zahl(dg, 2)}′ (${L('vom Standort', 'from site')} ${zahl(dt, 2)}′), ${L('Abstand', 'distance')} ${(Math.round(km / 100) * 100).toLocaleString(DE ? 'de-DE' : 'en-GB')} km</div>` +
      `<div>${L('Mondaufgang', 'Moonrise')} ${au.map(t => uhr(t) + ' ' + zone(t)).join(', ') || '–'} · ${L('Monduntergang', 'Moonset')} ${un.map(t => uhr(t) + ' ' + zone(t)).join(', ') || '–'}</div>` +
      (ereig.length ? `<div>${ereig.join(' · ')}</div>` : '');
  }

  /* ================= Start ================= */
  /* ?t=2027-02-16T21:20 (Ortszeit Europe/Berlin, ohne Zone) oder ?t=2027-02-16T20:20Z / …+01:00 -> Minuten UTC */
  function zeitAusAdresse() {
    let t = new URLSearchParams(location.search).get('t');
    if (!t) return null;
    t = t.trim().replace(/ (\d\d:?\d\d)$/, '+$1');            // '+' der Zone kommt aus der Adresse als Leerzeichen
    const z = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?)?(Z|[+-]\d\d:?\d\d)?$/i.exec(t);
    if (!z) return null;
    if (z[6] && z[4]) { const ms = Date.parse(t); return isNaN(ms) ? null : (ms - T0) / 60000; }
    const ml = (Date.UTC(+z[1], +z[2] - 1, +z[3], z[4] ? +z[4] : 22, z[5] ? +z[5] : 0) - T0) / 60000;
    const u = ml - versatz(ml - STD);                          // gesetzliche Zeit -> UTC
    return ml - versatz(u);
  }

  function start(daten, himmel) {
    D = daten; HD = himmel;
    Y = D ? D.jahr : HD.jahr; T0 = Date.UTC(Y, 0, 1);
    NTAGE = (Date.UTC(Y + 1, 0, 1) - T0) / 864e5;
    const o = HD && HD.orte && HD.orte[0];
    setzeZone((D && D.ort.tz) || (o && o[4]) || 'Europe/Berlin');
    ORT = {name: D ? D.ort.name : o ? o[0] : 'Kiel', lat: D ? D.ort.lat : o[1], lon: D ? D.ort.lon : o[2],
      h: D && D.ort.h !== undefined ? D.ort.h : o ? o[3] : 20, tz: TZ};
    V.x1 = NTAGE;
    MK.x1 = NTAGE;
    const box = id => document.getElementById(id);
    if (D && box('hb-sicht')) baueSicht(box('hb-sicht'));
    if (HD && window.HimmelAnsicht && box('hb-himmel-box')) baueHimmel(box('hb-himmel-box'));
    if (D && box('hb-mond')) baueMondkalender(box('hb-mond'));
    const m = zeitAusAdresse();
    const tRoh = new URLSearchParams(location.search).get('t');
    if (tRoh && !(m !== null && m >= -1440 && m < NTAGE * 1440) && box('hb-himmel-box')) {
      box('hb-himmel-box').insertAdjacentHTML('afterbegin', `<p class="hinweis">${L(`Der Zeitpunkt „${tRoh.replace(/[<>&"]/g, '')}“ in der Adresse ist ungültig oder liegt nicht in ${Y}; gezeigt wird heute bzw. der 1. Januar.`,
        `The time “${tRoh.replace(/[<>&"]/g, '')}” in the address is invalid or not in ${Y}; showing today or 1 January instead.`)}</p>`);
    }
    if (m !== null && m >= -1440 && m < NTAGE * 1440) {
      const n = nachtVon(m);
      waehleNacht(n, true, m - (n * 1440 + MITTAG()));
    } else {
      const heute = new Date(), n = heute.getUTCFullYear() === Y ? nachtVon((heute.getTime() - T0) / 60000) : 0;
      waehleNacht(n);
    }
    window.YITS = {D, HD, HA, hoeheAzimut, uhr, nachtVon, yVon};     // fuer Tests in der Konsole
  }
  const wurzel = document.getElementById('hb') || document.body;
  const lade = (id, url) => {
    const e = document.getElementById(id);
    if (e) return Promise.resolve(JSON.parse(e.textContent));
    return url ? fetch(url).then(r => { if (!r.ok) throw new Error(url + ': ' + r.status); return r.json(); }) : Promise.resolve(null);
  };
  Promise.all([lade('hb-daten', wurzel.dataset.json), lade('hb-himmel-daten', wurzel.dataset.himmel)])
    .then(([d, hd]) => { if (!d && !hd) throw new Error(L('keine Daten angegeben', 'no data given')); start(d, hd); })
    .catch(e => { wurzel.insertAdjacentHTML('afterbegin', `<p class="hinweis">${L('Daten konnten nicht geladen werden', 'Could not load data')}: ${e}</p>`); });
})();
