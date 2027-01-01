// Seite /sonne/ und /en/sonne/: aktuelles SDO/HMI-Weissbild mit Sonnenorientierung (P, B0, L0 aus sonne_ephem.js),
// NOAA-Fleckengruppen (SWPC solar_regions.json, CORS *), Relativzahl und Bilder der letzten Rotation.
// SDO-Bilder senden kein CORS: nur anzeigen (SVG <image>), nie in ein Canvas lesen. Fremde Texte nur per textContent.
(function () {
  'use strict';
  const box = document.getElementById('sonne');
  const E = window.SONNE_EPHEM;
  if (!box || !E || !window.fetch) return;
  const X = window.YISTX || null;                  // weitere Sprachen: {lang, locale, t: {englischer Text: Uebersetzung}}
  const de = !X && (document.documentElement.lang || 'de') === 'de', LOC = X ? X.locale : de ? 'de-DE' : 'en-GB';
  const ueb = o => X ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? X.t[v] || v : v])) : o;
  const T = ueb(de ? {
    laden: 'Bild und Daten werden geladen …', bildzeit: 'Bild', unbekannt: 'Zeit unbekannt (neuestes SDO-Bild)',
    keinBild: 'Das SDO-Bild lässt sich gerade nicht laden.', keineReg: 'Die NOAA-Regionen lassen sich gerade nicht laden.',
    ansicht: 'Ausrichtung', sdo: 'Sonnennord oben (wie SDO)', himmel: 'Himmelsnord oben (parallaktische Montierung)',
    zenit: 'Zenit oben (Auge, azimutale Montierung)', umk: 'um 180° gedreht (Fernrohr ohne Zenitspiegel)',
    spiegel: 'seitenverkehrt (Zenitspiegel, Prisma)', gitter: 'Gradnetz', gruppen: 'Fleckengruppen',
    ort: 'Ort', meinOrt: 'Meinen Standort nutzen', ortFehler: 'Standort nicht verfügbar',
    N: 'N', O: 'O', W: 'W', zen: 'Zenit', polN: 'Nordpol', drift: 'Drift',
    P: 'Positionswinkel P der Rotationsachse', B0: 'Heliographische Breite B₀ der Scheibenmitte',
    L0: 'Carrington-Länge L₀ der Scheibenmitte', CR: 'Carrington-Rotation', rad: 'Scheinbarer Sonnenradius',
    hoehe: 'Sonnenhöhe', az: 'Azimut', q: 'Parallaktischer Winkel q', unter: 'Sonne unter dem Horizont',
    zeitFuer: 'Werte für', rz: 'Relativzahl R (NOAA/SWPC)', rzForm: 'R = 10·g + f mit g Gruppen und f Einzelflecken',
    stand: 'Stand der NOAA-Regionen', nr: 'NOAA-Nr.', lage: 'Lage', flaeche: 'Fläche', klasse: 'Klasse',
    flecken: 'Flecken', mag: 'Magnetfeld', flare: 'Flare C/M/X', mh: 'MH', keineGr: 'Keine Fleckengruppen gemeldet.',
    archiv: 'Tag', vergr: 'Größer bei SDO', fehlt: 'kein Bild', ost: 'Ost', west: 'West',
    hinweisMH: 'Fläche in Millionstel der Sonnenhalbkugel. Die Kreise im Bild gelten für die Bildzeit, Ausrichtung und Zeiger für jetzt.'
  } : {
    laden: 'Loading image and data …', bildzeit: 'Image', unbekannt: 'time unknown (latest SDO image)',
    keinBild: 'The SDO image cannot be loaded right now.', keineReg: 'The NOAA regions cannot be loaded right now.',
    ansicht: 'Orientation', sdo: 'solar north up (as SDO)', himmel: 'celestial north up (equatorial mount)',
    zenit: 'zenith up (eye, alt-az mount)', umk: 'rotated by 180° (telescope without diagonal)',
    spiegel: 'mirrored (star diagonal, prism)', gitter: 'Grid', gruppen: 'Sunspot groups',
    ort: 'Place', meinOrt: 'Use my location', ortFehler: 'Location not available',
    N: 'N', O: 'E', W: 'W', zen: 'Zenith', polN: 'North pole', drift: 'drift',
    P: 'Position angle P of the rotation axis', B0: 'Heliographic latitude B₀ of the disc centre',
    L0: 'Carrington longitude L₀ of the disc centre', CR: 'Carrington rotation', rad: 'Apparent solar radius',
    hoehe: 'Altitude of the Sun', az: 'Azimuth', q: 'Parallactic angle q', unter: 'Sun below the horizon',
    zeitFuer: 'Values for', rz: 'Sunspot number R (NOAA/SWPC)', rzForm: 'R = 10·g + s with g groups and s individual spots',
    stand: 'NOAA regions as of', nr: 'NOAA no.', lage: 'Location', flaeche: 'Area', klasse: 'Class',
    flecken: 'Spots', mag: 'Magnetic', flare: 'Flare C/M/X', mh: 'MH', keineGr: 'No sunspot groups reported.',
    archiv: 'Day', vergr: 'Larger at SDO', fehlt: 'no image', ost: 'East', west: 'West',
    hinweisMH: 'Area in millionths of the solar hemisphere. The circles in the image refer to the image time, orientation and pointers to now.'
  });
  const SDO = 'https://sdo.gsfc.nasa.gov/assets/img/';
  const REGIONEN = 'https://services.swpc.noaa.gov/json/solar_regions.json';
  const NS = 'http://www.w3.org/2000/svg';
  const ARCHIV = box.dataset.archiv || 'archiv/';   // eigenes Tagesarchiv (Wyse), gemeinsam fuer DE und EN
  const C = 512, SKALA = 2.0164;              // Bildmitte und Bogensekunden je Pixel im 1024er HMI-Bild (0,504"/px · 4)
  const RAD = Math.PI / 180;
  const zahl = (x, n) => x.toLocaleString(LOC, {minimumFractionDigits: n, maximumFractionDigits: n});
  const grad = (x, n = 2) => (x >= 0 ? '+' : '−') + zahl(Math.abs(x), n) + '°';
  const zwei = n => String(n).padStart(2, '0');
  const utc = d => X && X.rtl ? `\u2066${utcText(d)}\u2069` : utcText(d);      // im Arabischen als Block von links nach rechts
  const utcText = d => `${d.getUTCFullYear()}-${zwei(d.getUTCMonth() + 1)}-${zwei(d.getUTCDate())} ${zwei(d.getUTCHours())}:${zwei(d.getUTCMinutes())} UTC`;
  const tagPfad = d => `${d.getUTCFullYear()}/${zwei(d.getUTCMonth() + 1)}/${zwei(d.getUTCDate())}/`;
  const tagName = d => `${d.getUTCFullYear()}${zwei(d.getUTCMonth() + 1)}${zwei(d.getUTCDate())}`;
  function el(name, attr, text) {
    const e = document.createElement(name);
    for (const k in attr || {}) e.setAttribute(k, attr[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function sv(name, attr, text) {
    const e = document.createElementNS(NS, name);
    for (const k in attr || {}) e.setAttribute(k, attr[k]);
    if (text != null) e.textContent = text;
    return e;
  }

  // ---- Zustand und Bedienung ----
  const q0 = new URLSearchParams(location.search);
  const Z = {
    ansicht: ['sdo', 'himmel', 'zenit'].includes(q0.get('ansicht')) ? q0.get('ansicht') : 'himmel',
    umk: q0.get('umk') === '1', spiegel: q0.get('spiegel') === '1', gitter: q0.get('gitter') !== '0',
    gruppen: q0.get('gruppen') !== '0',
    ort: X ? {...X.start} : {name: 'Kiel', lat: 54.3333, lon: 10.1803},
    bild: null, bildZeit: null, regionen: null, regTag: null
  };
  if (q0.has('lat') && q0.has('lon') && isFinite(+q0.get('lat')) && isFinite(+q0.get('lon')))
    Z.ort = {name: `${zahl(+q0.get('lat'), 2)}°, ${zahl(+q0.get('lon'), 2)}°`, lat: +q0.get('lat'), lon: +q0.get('lon')};

  else {                                          // gewaehlter Ort dieses Besuchs (ort.js)
    const o = window.YISOrt && window.YISOrt.lies();
    if (o) Z.ort = {name: (X ? window.YISOrt.name(o) : de ? o.name_de : o.name_en) || o.name || `${zahl(o.lat, 2)}°, ${zahl(o.lon, 2)}°`, lat: o.lat, lon: o.lon, tz: o.tz};
  }
  // Uhrzeit am gewaehlten Ort neben UTC
  const lokal = d => Z.ort.tz ? ' (' + new Intl.DateTimeFormat(LOC, {timeZone: Z.ort.tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}).format(d) + ' ' + Z.ort.name + ', ' + window.YISOrt.versatz(Z.ort.tz, d) + ')' : '';

  box.textContent = '';
  const raster = el('div', {class: 'sonne-raster'});
  const fig = el('figure', {class: 'sonne-bild'});
  const svg = sv('svg', {viewBox: '-170 -170 1364 1364', role: 'img', 'aria-labelledby': 'sonne-bildtext'});
  const cap = el('figcaption', {id: 'sonne-bildtext'}, T.laden);
  fig.append(svg, cap);
  const seite = el('div', {class: 'sonne-seite'});
  const steuer = el('form', {class: 'sonne-steuer', 'aria-label': T.ansicht});
  const daten = el('dl', {class: 'sonne-daten'});
  seite.append(steuer, daten);
  raster.append(fig, seite);
  const regBox = el('div', {class: 'sonne-regionen', 'aria-live': 'polite'});
  box.append(raster, regBox);

  // Bedienelemente
  const auswahl = el('select', {id: 'sonne-ansicht'});
  for (const k of ['himmel', 'zenit', 'sdo']) {
    const o = el('option', {value: k}, T[k]);
    if (k === Z.ansicht) o.selected = true;
    auswahl.append(o);
  }
  const lab = el('label', {for: 'sonne-ansicht'}, T.ansicht);
  steuer.append(lab, auswahl);
  function haken(k) {
    const i = el('input', {type: 'checkbox', id: 'sonne-' + k});
    i.checked = Z[k];
    i.addEventListener('change', () => { Z[k] = i.checked; zeichne(); adresse(); });
    const l = el('label', {class: 'sonne-haken'});
    l.append(i, document.createTextNode(' ' + T[k]));
    steuer.append(l);
  }
  ['umk', 'spiegel', 'gitter', 'gruppen'].forEach(haken);
  auswahl.addEventListener('change', () => { Z.ansicht = auswahl.value; zeichne(); adresse(); });
  const ortZeile = el('p', {class: 'sonne-ort'});
  const ortText = el('span');
  const ortKnopf = el('button', {type: 'button'}, T.meinOrt);
  ortZeile.append(ortText, ' ', ortKnopf);
  steuer.append(ortZeile);
  ortKnopf.addEventListener('click', () => {
    if (!navigator.geolocation) { ortKnopf.textContent = T.ortFehler; return; }
    navigator.geolocation.getCurrentPosition(p => {       // bleibt im Browser, wird nirgends hingeschickt
      Z.ort = {name: `${zahl(p.coords.latitude, 2)}°, ${zahl(p.coords.longitude, 2)}°`,
               lat: p.coords.latitude, lon: p.coords.longitude};
      zeichne();
    }, () => { ortKnopf.textContent = T.ortFehler; }, {maximumAge: 6e5, timeout: 15e3});
  });
  function adresse() {
    const u = new URLSearchParams(location.search);
    u.set('ansicht', Z.ansicht);
    for (const k of ['umk', 'spiegel']) Z[k] ? u.set(k, '1') : u.delete(k);
    for (const k of ['gitter', 'gruppen']) Z[k] ? u.delete(k) : u.set(k, '0');
    history.replaceState(null, '', '?' + u.toString() + location.hash);
  }

  // ---- Geometrie ----
  // Sonnenbild: x nach rechts (West), y nach unten, Sonnennord oben (SDO-Browsebilder sind so gedreht)
  function proj(b, l, e, r) {     // heliographische Breite b, Abstand vom Zentralmeridian l (West +) -> Pixel, sichtbar?
    const cb = Math.cos(b * RAD), sb = Math.sin(b * RAD), cl = Math.cos(l * RAD), sl = Math.sin(l * RAD);
    const cB = Math.cos(e.B0 * RAD), sB = Math.sin(e.B0 * RAD);
    return {x: C + r * cb * sl, y: C - r * (sb * cB - cb * cl * sB), z: sb * sB + cb * cl * cB};
  }
  function lage(e, o) {           // Drehung rho (Grad, gegen den Uhrzeigersinn) und Spiegelung der Ansicht
    let rho = Z.ansicht === 'himmel' ? e.P : Z.ansicht === 'zenit' ? e.P - o.q : 0;
    if (Z.umk) rho += 180;
    return {rho, m: Z.spiegel ? -1 : 1};
  }
  function abb(p, L) {            // Punkt im Sonnenbild -> Punkt der Ansicht (fuer aufrechte Beschriftungen)
    const dx = p.x - C, dy = p.y - C, c = Math.cos(L.rho * RAD), s = Math.sin(L.rho * RAD);
    return {x: C + L.m * (dx * c + dy * s), y: C - dx * s + dy * c};
  }
  function richtung(pa, L, r1) {  // Positionswinkel pa (Grad, von Sonnennord ueber Ost) -> Punkt im Abstand r1
    return abb({x: C - r1 * Math.sin(pa * RAD), y: C - r1 * Math.cos(pa * RAD)}, L);
  }

  // ---- Zeichnen ----
  function zeichne() {
    const jetzt = new Date();                     // Ausrichtung und Ort: jetzt; Gruppen: zur Bildzeit (L0 aendert sich 0,55°/h)
    const e = E.ephem(jetzt), o = E.ort(jetzt, Z.ort.lat, Z.ort.lon, e), eb = Z.bildZeit ? E.ephem(Z.bildZeit) : e;
    const r = e.radius / SKALA, L = lage(e, o);
    svg.textContent = '';
    const defs = sv('defs');
    const clip = sv('clipPath', {id: 'sonne-clip'});
    clip.append(sv('circle', {cx: C, cy: C, r: r + 6}));
    defs.append(clip);
    svg.append(defs);
    const g = sv('g', {transform: `translate(${C} ${C}) scale(${L.m} 1) rotate(${-L.rho}) translate(${-C} ${-C})`});
    svg.append(g);
    if (Z.bild) {
      const im = sv('image', {href: Z.bild, x: 0, y: 0, width: 1024, height: 1024, 'clip-path': 'url(#sonne-clip)',
                              preserveAspectRatio: 'none'});
      g.append(im);
    } else {
      g.append(sv('circle', {cx: C, cy: C, r, class: 'sonne-leer'}));
    }
    g.append(sv('circle', {cx: C, cy: C, r, class: 'sonne-rand'}));
    if (Z.gitter) {
      const linien = [];
      for (let b = -75; b <= 75; b += 15) {         // Breitenkreise
        const pts = [];
        for (let l = -90; l <= 90; l += 3) pts.push(proj(b, l, e, r));
        linien.push([pts, b === 0 ? 'sonne-aequator' : 'sonne-netz']);
      }
      for (let l = -90; l <= 90; l += 15) {         // Laengen (Abstand vom Zentralmeridian)
        const pts = [];
        for (let b = -90; b <= 90; b += 3) pts.push(proj(b, l, e, r));
        linien.push([pts, l === 0 ? 'sonne-zm' : 'sonne-netz']);
      }
      for (const [pts, k] of linien) {
        let d = '', an = false;
        for (const p of pts) {
          if (p.z < 0) { an = false; continue; }
          d += (an ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
          an = true;
        }
        if (d) g.append(sv('path', {d, class: k}));
      }
      // Rotationsachse ueber den Rand hinaus, Nordpol markiert
      g.append(sv('line', {x1: C, y1: C - r - 40, x2: C, y2: C + r + 40, class: 'sonne-achse'}));
    }
    // Zeiger: Himmelsnord (PA -P vom Sonnennord), Ost, West (Drift), Zenit (PA q - P), Sonnennordpol
    const ra = r + 80;
    const zeiger = [[-e.P, T.N, 'sonne-z-n'], [-e.P + 90, T.O, 'sonne-z-o'], [-e.P - 90, T.W, 'sonne-z-w']];
    if (o.hoehe > -1) zeiger.push([o.q - e.P, T.zen, 'sonne-z-zen']);
    for (const [pa, txt, k] of zeiger) {
      const a = richtung(pa, L, r + 10), b = richtung(pa, L, ra), t = richtung(pa, L, ra + 50);
      svg.append(sv('line', {x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'sonne-pfeil ' + k}));
      svg.append(sv('text', {x: t.x, y: t.y + 12, class: 'sonne-beschr ' + k}, txt));
    }
    if (Z.gitter) {                               // Nordpol der Sonne: Beschriftung innen am Achsenende
      const pn = richtung(0, L, r - 34);
      svg.append(sv('text', {x: pn.x, y: pn.y + 9, class: 'sonne-beschr sonne-pol'}, T.polN + ' ☉'));
    }
    // Fleckengruppen: Carrington-Laenge -> Abstand vom Zentralmeridian (West +) = L - L0
    if (Z.gruppen && Z.regionen) {
      for (const g0 of Z.regionen) {
        const l = ((g0.carrington_longitude - eb.L0 + 540) % 360) - 180;
        const p = proj(g0.latitude, l, e, r);
        if (p.z < 0.05) continue;
        const v = abb(p, L), rr = 18 + Math.min(30, Math.sqrt(g0.area || 0) * 1.2);
        svg.append(sv('circle', {cx: v.x, cy: v.y, r: rr, class: 'sonne-gruppe-grund'}));
        svg.append(sv('circle', {cx: v.x, cy: v.y, r: rr, class: 'sonne-gruppe'}));
        const innen = Math.hypot(v.x - C, v.y - C) > r * 0.8;   // am Rand: Nummer zur Mitte hin, nicht ueber die Zeiger
        const rechts = innen ? v.x < C : v.x >= C;
        const lx = v.x + (rechts ? 1 : -1) * (rr + 6);
        svg.append(sv('text', {x: lx, y: v.y - rr * 0.5, class: 'sonne-nr', 'text-anchor': rechts ? 'start' : 'end'},
                       String(nummer(g0.region))));
      }
    }
    // Daten
    daten.textContent = '';
    const zeile = (dt, dd, titel) => {
      const a = el('dt', titel ? {title: titel} : null, dt), b = el('dd', null, dd);
      daten.append(a, b);
    };
    zeile(T.zeitFuer, utc(jetzt) + lokal(jetzt));
    zeile('P', grad(e.P), T.P);
    zeile('B₀', grad(e.B0), T.B0);
    zeile('L₀', zahl(e.L0, 2) + '°', T.L0);
    zeile(T.CR, String(e.CR));
    zeile(T.rad, zahl(e.radius / 60, 2) + '′');
    zeile(T.ort, Z.ort.name);
    zeile(T.hoehe, o.hoehe > -0.8 ? grad(o.hoehe, 1) : T.unter);
    if (o.hoehe > -0.8) zeile(T.az, zahl(o.az, 1) + '°');
    zeile('q', grad(o.q, 1), T.q);
    ortText.textContent = T.ort + ': ' + Z.ort.name;
    cap.textContent = (Z.bildFehler ? T.keinBild + ' ' : '') + (Z.bildZeit ? T.bildzeit + ' ' + utc(Z.bildZeit) + lokal(Z.bildZeit) : Z.bild ? T.unbekannt : '') +
      ' · SDO/HMI · ' + T[Z.ansicht] + (Z.umk ? ', ' + T.umk : '') + (Z.spiegel ? ', ' + T.spiegel : '');
    box.dataset.p = e.P.toFixed(3); box.dataset.b0 = e.B0.toFixed(3); box.dataset.l0 = e.L0.toFixed(3);
  }
  const nummer = n => n < 10000 ? n + 10000 : n;   // SWPC zaehlt vierstellig; seit 2002 laufen die Nummern ab 10000

  // ---- Bild: neueste Viertelstunde im SDO-Browse-Verzeichnis suchen, sonst latest_1024 ----
  function probe(u) {
    return new Promise(res => {
      const i = new Image();
      const uhr = setTimeout(() => { i.src = ''; res(false); }, 15e3);
      i.onload = () => { clearTimeout(uhr); res(true); };
      i.onerror = () => { clearTimeout(uhr); res(false); };
      i.src = u;
    });
  }
  async function bildSuchen() {
    const t = Math.floor(Date.now() / 9e5) * 9e5;
    for (let k = 1; k <= 12; k++) {                 // bis 3 h zurueck, Viertelstunden
      const d = new Date(t - k * 9e5);
      const u = `${SDO}browse/${tagPfad(d)}${tagName(d)}_${zwei(d.getUTCHours())}${zwei(d.getUTCMinutes())}00_1024_HMIIF.jpg`;
      if (await probe(u)) return {u, d};
    }
    const u = SDO + 'latest/latest_1024_HMIIF.jpg?' + Math.floor(Date.now() / 9e5);
    return (await probe(u)) ? {u, d: null} : null;
  }
  async function bildLaden() {
    const b = await bildSuchen();
    Z.bildFehler = !b;                            // altes Bild bleibt stehen, mit Hinweis
    if (b) { Z.bild = b.u; Z.bildZeit = b.d; box.dataset.bild = b.u; }
    zeichne();
  }

  // ---- NOAA-Regionen und Relativzahl ----
  let regVersuch = 0;
  async function regionenLaden() {
    try {
      const ctl = new AbortController(), uhr = setTimeout(() => ctl.abort(), 20e3);
      const r = await fetch(REGIONEN, {signal: ctl.signal, cache: 'no-cache'});
      clearTimeout(uhr);
      if (!r.ok) throw new Error(r.status);
      const alle = await r.json();
      const tag = alle.reduce((m, x) => x.observed_date > m ? x.observed_date : m, '');
      Z.regTag = tag;
      Z.verlauf = spuren(alle);
      if (F.zeichnen) F.zeichnen();
      Z.regionen =alle.filter(x => x.observed_date === tag && Number.isFinite(x.latitude) &&
                                    Number.isFinite(x.carrington_longitude))
                       .sort((a, b) => a.region - b.region);
      regVersuch = 0;
      regionenZeigen();
      zeichne();
    } catch (err) {
      if (regVersuch++ < 2) { setTimeout(regionenLaden, 20e3); return; }   // kurzer Aussetzer: noch zweimal
      if (Z.regionen) return;                       // alte Daten stehen lassen
      regBox.textContent = '';
      regBox.append(el('p', {class: 'sonne-fehler'}, T.keineReg));
    }
  }
  function regionenZeigen() {
    regBox.textContent = '';
    const mitFlecken = Z.regionen.filter(x => (x.number_spots || 0) > 0);
    const f = mitFlecken.reduce((s, x) => s + x.number_spots, 0);
    const R = 10 * mitFlecken.length + f;
    const kopf = el('div', {class: 'sonne-rz'});
    kopf.append(el('span', {class: 'sonne-rz-zahl'}, String(R)),
                el('span', null, `${T.rz} · ${T.stand} ${Z.regTag}`),
                el('small', null, T.rzForm + ` (g = ${mitFlecken.length}, f = ${f})`));
    regBox.append(kopf);
    box.dataset.rz = R;
    if (!Z.regionen.length) { regBox.append(el('p', null, T.keineGr)); return; }
    const tab = el('table', {class: 'sonne-tabelle'});
    const th = el('tr');
    for (const k of ['nr', 'lage', 'flaeche', 'klasse', 'flecken', 'mag', 'flare']) th.append(el('th', {scope: 'col'}, T[k]));
    const thead = el('thead');
    thead.append(th);
    tab.append(thead);
    const tb = el('tbody');
    for (const x of Z.regionen) {
      const tr = el('tr');
      const fl = [x.c_flare_probability, x.m_flare_probability, x.x_flare_probability]
                   .map(v => v == null ? '–' : v + ' %').join(' / ');
      for (const v of [nummer(x.region), x.location || '', (x.area ?? '–') + ' ' + T.mh, x.spot_class || '–',
                       x.number_spots ?? '–', x.mag_class || '–', fl])
        tr.append(el('td', null, String(v)));
      tb.append(tr);
    }
    tab.append(tb);
    const hb = el('div', {class: 'sonne-tabhuelle'});
    hb.append(tab);
    regBox.append(hb, el('p', {class: 'leise'}, T.hinweisMH));
  }

  // ---- Archiv: ein Bild je Tag (00:00 UTC) der letzten 27 Tage; eigenes Archiv (archiv/index.json) bevorzugt ----
  async function archiv() {
    const ziel = document.getElementById('sonne-archiv');
    if (!ziel) return;
    let eigen = null;
    try {
      const r = await fetch(ARCHIV + 'index.json', {cache: 'no-cache'});
      if (r.ok) eigen = await r.json();
    } catch (e) { /* noch kein eigenes Archiv */ }
    const liste = el('ol', {class: 'sonne-archiv-liste'});
    const heute = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
    const eintr = [];
    const frisch = eigen && Array.isArray(eigen.tage) && eigen.tage.length &&   // eigenes Archiv nur, wenn es laeuft
      heute - Date.parse(eigen.tage[eigen.tage.length - 1].datum) <= 2 * 864e5;
    if (frisch) {
      for (const t of eigen.tage.slice(-27).reverse())
        if (/^\d{4}-\d\d-\d\d$/.test(t.datum) && /^[\w.-]+$/.test(t.datei))
          eintr.push({datum: t.datum, klein: ARCHIV + t.datei, gross: t.quelle && /^https:\/\/sdo\.gsfc\.nasa\.gov\//.test(t.quelle) ? t.quelle : null,
                      rz: Number.isFinite(t.rz) ? t.rz : null, eisn: Number.isFinite(t.eisn) ? t.eisn : null});
    } else {
      for (let k = 0; k < 27; k++) {
        const d = new Date(heute - k * 864e5);
        const b = `${SDO}browse/${tagPfad(d)}${tagName(d)}_000000_`;
        eintr.push({datum: d.toISOString().slice(0, 10), klein: b + '256_HMIIF.jpg', gross: b + '1024_HMIIF.jpg',
                    ersatz: b.replace('_000000_', '_001500_') + '256_HMIIF.jpg'});
      }
    }
    for (const t of eintr) {
      const li = el('li');
      const a = el('a', {href: t.gross || t.klein, title: T.vergr});
      const im = el('img', {src: t.klein, alt: `SDO/HMI ${t.datum}`, loading: 'lazy', width: 160, height: 160, decoding: 'async'});
      im.addEventListener('error', () => {
        if (t.ersatz && im.src !== t.ersatz) { im.src = t.ersatz; a.href = t.ersatz.replace('_256_', '_1024_'); return; }
        li.classList.add('sonne-fehlt');
        im.remove();
        a.prepend(el('span', {class: 'sonne-ohne'}, T.fehlt));
      });
      a.append(im);
      li.append(a, el('span', {class: 'sonne-datum'}, t.datum + (t.rz != null ? ` · R ${t.rz}` : '') +
                                                        (t.eisn != null ? ` · EISN ${t.eisn}` : '')));
      liste.append(li);
    }
    ziel.textContent = '';
    ziel.append(liste);
  }

  // ---- Zeitraffer: SDO-Browsebilder (512 px) alle 6 bzw. 12 h, als Daumenkino im Browser ----
  // NOAA-Gruppen wandern mit: je Region die letzte Meldung (Breite, Carrington-Laenge), sichtbar von einem Tag vor
  // der ersten bis zwei Tage nach der letzten Meldung; Lage je Bild aus der zeitlich naechsten Meldung und L0 der Bildzeit.
  function spuren(alle) {
    const m = new Map();
    for (const x of alle) {
      if (!Number.isFinite(x.latitude) || !Number.isFinite(x.carrington_longitude)) continue;
      const t = Date.parse(x.observed_date + 'T00:00:00Z'), a = m.get(x.region);
      const rec = {t, b: x.latitude, L: x.carrington_longitude, flaeche: x.area || 0};
      if (!a) m.set(x.region, {region: x.region, von: t, bis: t, meld: [rec]});
      else { a.meld.push(rec); a.von = Math.min(a.von, t); a.bis = Math.max(a.bis, t); }
    }
    return [...m.values()];
  }
  const F = {};
  function film() {
    const ziel = document.getElementById('sonne-film');
    if (!ziel) return;
    const TF = ueb(de ? {spiel: 'Abspielen', pause: 'Anhalten', tage: 'Zeitraum', tempo: 'Tempo', bilder: 'Bilder pro Sekunde',
                     geladen: 'Bilder geladen', netz: 'Carrington-Netz (dreht mit)', nr: 'NOAA-Gruppen',
                     regler: 'Bildzeit', laden: 'Lade Bilder …', keine: 'Keine SDO-Bilder erreichbar.',
                     t27: '27 Tage (eine Rotation, alle 12 h)', tn: '{n} Tage (alle 6 h)'}
                  : {spiel: 'Play', pause: 'Pause', tage: 'Period', tempo: 'Speed', bilder: 'frames per second',
                     geladen: 'images loaded', netz: 'Carrington grid (rotates)', nr: 'NOAA groups',
                     regler: 'Image time', laden: 'Loading images …', keine: 'No SDO images reachable.',
                     t27: '27 days (one rotation, every 12 h)', tn: '{n} days (every 6 h)'});
    const S = {tage: 14, fps: 4, netz: true, nr: true, i: 0, bilder: [], lauf: null, gen: 0, sicht: true,
               will: !matchMedia('(prefers-reduced-motion: reduce)').matches};   // will: Wunsch abzuspielen
    ziel.textContent = '';
    const fig = el('figure', {class: 'sonne-bild sonne-film-bild'});
    // Bild im Canvas (vorgeladen und dekodiert, Wechsel ohne Leerbild), Netz und Gruppen als SVG darueber
    const lw = el('canvas', {class: 'sonne-film-lw', width: 1104, height: 1104, 'aria-hidden': 'true'});
    const ctx = lw.getContext('2d');
    const fsvg = sv('svg', {viewBox: '-40 -40 1104 1104', role: 'img', 'aria-label': TF.regler});
    const dyn = sv('g'), fest = sv('g');
    fsvg.append(dyn, fest);
    fig.append(lw, fsvg);
    const leiste = el('div', {class: 'sonne-film-leiste'});
    const knopf = el('button', {type: 'button', class: 'sonne-film-knopf', 'aria-pressed': 'false'}, '▶ ' + TF.spiel);
    const regler = el('input', {type: 'range', min: 0, max: 0, value: 0, step: 1, 'aria-label': TF.regler});
    const zeit = el('output', {class: 'sonne-film-zeit'});
    leiste.append(knopf, regler, zeit);
    const opt = el('div', {class: 'sonne-film-opt'});
    const wahl = (lab, werte, akt, text, f) => {
      const s = el('select', {'aria-label': lab});
      for (const v of werte) { const o = el('option', {value: v}, text(v)); if (v === akt) o.selected = true; s.append(o); }
      s.addEventListener('change', () => f(+s.value));
      const l = el('label', null, lab + ' ');
      l.append(s);
      opt.append(l);
    };
    wahl(TF.tage, [7, 14, 27], S.tage, n => n === 27 ? TF.t27 : TF.tn.replace('{n}', n), v => { S.tage = v; laden(); });
    wahl(TF.tempo, [2, 4, 8, 12], S.fps, v => `${v} ${TF.bilder}`, v => { S.fps = v; if (S.lauf) { stop(); start(); } });
    for (const [k, txt] of [['netz', TF.netz], ['nr', TF.nr]]) {
      const i = el('input', {type: 'checkbox'});
      i.checked = S[k];
      i.addEventListener('change', () => { S[k] = i.checked; zeichnen(); });
      const l = el('label', {class: 'sonne-haken'});
      l.append(i, document.createTextNode(' ' + txt));
      opt.append(l);
    }
    const stand = el('p', {class: 'leise sonne-film-stand', 'aria-live': 'polite'}, TF.laden);
    ziel.append(fig, leiste, opt, stand);

    let festR = null;
    function leeren() { ctx.clearRect(0, 0, 1104, 1104); dyn.textContent = ''; fest.textContent = ''; festR = null; }
    function zeichnen() {
      const b = S.bilder[S.i];
      if (!b) return;
      const e = E.ephem(b.d), r = e.radius / SKALA;
      ctx.clearRect(0, 0, 1104, 1104);               // synchron aus dem dekodierten Bild: kein Flackern
      ctx.save();
      ctx.beginPath(); ctx.arc(C + 40, C + 40, r + 6, 0, 2 * Math.PI); ctx.clip();
      ctx.drawImage(b.img, 40, 40, 1024, 1024);
      ctx.restore();
      const neu = document.createDocumentFragment();
      if (S.netz) {
        const linie = (pts, k) => {
          let d = '', an = false;
          for (const p of pts) { if (p.z < 0) { an = false; continue; } d += (an ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); an = true; }
          if (d) neu.append(sv('path', {d, class: k}));
        };
        for (let bb = -60; bb <= 60; bb += 30) {
          const pts = [];
          for (let l = -90; l <= 90; l += 3) pts.push(proj(bb, l, e, r));
          linie(pts, bb === 0 ? 'sonne-aequator' : 'sonne-netz');
        }
        for (let L = 0; L < 360; L += 30) {            // Carrington-Meridiane: wandern mit der Rotation
          const l = ((L - e.L0 + 540) % 360) - 180;
          if (Math.abs(l) > 95) continue;
          const pts = [];
          for (let bb = -90; bb <= 90; bb += 3) pts.push(proj(bb, l, e, r));
          linie(pts, L === 0 ? 'sonne-zm' : 'sonne-netz');
        }
      }
      if (S.nr && Z.verlauf) {
        const t = b.d.getTime();
        for (const g of Z.verlauf) {
          if (t < g.von - 864e5 || t > g.bis + 2 * 864e5) continue;
          const q = g.meld.reduce((a, x) => Math.abs(x.t - t) < Math.abs(a.t - t) ? x : a);   // zeitlich naechste Meldung
          const l = ((q.L - e.L0 + 540) % 360) - 180, p = proj(q.b, l, e, r);
          if (p.z < 0.08) continue;
          const rr = 16 + Math.min(26, Math.sqrt(q.flaeche) * 1.1);
          neu.append(sv('circle', {cx: p.x, cy: p.y, r: rr, class: 'sonne-gruppe-grund'}),
                      sv('circle', {cx: p.x, cy: p.y, r: rr, class: 'sonne-gruppe'}));
          neu.append(sv('text', {x: p.x, y: p.y - rr - 8, class: 'sonne-nr', 'text-anchor': 'middle'},   // fest ueber dem Kreis: springt nicht
                        String(nummer(g.region))));
        }
      }
      neu.append(sv('text', {x: -20, y: -6, class: 'sonne-film-text'}, utc(b.d)));
      dyn.replaceChildren(neu);                      // Netz und Gruppen in einem Schritt tauschen
      if (festR === null || Math.abs(festR - r) > 1) {   // Beschriftung bleibt stehen
        festR = r;
        fest.replaceChildren(
          sv('text', {x: C, y: C - r - 12, class: 'sonne-film-text sonne-film-n'}, 'N ☉'),
          sv('text', {x: C - r - 14, y: C + 10, class: 'sonne-film-text', 'text-anchor': 'end'}, T.O),
          sv('text', {x: C + r + 14, y: C + 10, class: 'sonne-film-text', 'text-anchor': 'start'}, T.W));
      }
      regler.value = S.i;
      regler.setAttribute('aria-valuetext', utc(b.d));
      zeit.textContent = utc(b.d);
      ziel.dataset.bild = S.i;
    }
    F.zeichnen = zeichnen;
    function start() {
      if (S.bilder.length < 2 || S.lauf || !S.sicht) return;
      S.lauf = setInterval(() => { S.i = (S.i + 1) % S.bilder.length; zeichnen(); }, 1000 / S.fps);
      knopf.textContent = '⏸ ' + TF.pause; knopf.setAttribute('aria-pressed', 'true');
    }
    function stop() {
      clearInterval(S.lauf); S.lauf = null;
      knopf.textContent = '▶ ' + TF.spiel; knopf.setAttribute('aria-pressed', 'false');
    }
    knopf.addEventListener('click', () => {
      S.will = !(S.lauf || (S.will && S.bilder.length < 2));
      if (S.will) start(); else stop();
      if (!S.lauf) { knopf.textContent = (S.will ? '⏸ ' + TF.pause : '▶ ' + TF.spiel); knopf.setAttribute('aria-pressed', String(S.will)); }
    });
    regler.addEventListener('input', () => { S.will = false; stop(); S.i = +regler.value; zeichnen(); });

    function bildHolen(u) {                         // laden und dekodieren, Bild behalten
      return new Promise(res => {
        const i = new Image();
        const uhr = setTimeout(() => { i.src = ''; res(null); }, 15e3);
        i.onload = () => {
          clearTimeout(uhr);
          (i.decode ? i.decode() : Promise.resolve()).then(() => res(i), () => res(i));
        };
        i.onerror = () => { clearTimeout(uhr); res(null); };
        i.src = u;
      });
    }
    async function eins(d, gen) {                     // Bild zur Sollzeit, sonst 15 oder 30 min spaeter
      for (const k of [0, 1, 2]) {
        if (gen !== S.gen) return null;             // Zeitraum gewechselt: nicht weiter abrufen
        const t = new Date(d.getTime() + k * 9e5);
        const u = `${SDO}browse/${tagPfad(t)}${tagName(t)}_${zwei(t.getUTCHours())}${zwei(t.getUTCMinutes())}00_512_HMIIF.jpg`;
        const img = await bildHolen(u);
        if (img) return {u, d: t, img};
      }
      return null;
    }
    async function laden() {
      const lief = S.will;
      stop();
      S.will = lief;
      leeren(); zeit.textContent = ''; regler.max = 0;
      const gen = ++S.gen, schritt = (S.tage > 14 ? 12 : 6) * 36e5;
      const ende = Math.floor((Date.now() - 90 * 6e4) / schritt) * schritt;
      const soll = [];
      for (let t = ende - S.tage * 864e5 + schritt; t <= ende; t += schritt) soll.push(new Date(t));
      const erg = new Array(soll.length).fill(null);
      let fertig = 0, n = 0;
      S.bilder = []; S.i = 0;
      stand.textContent = TF.laden;
      const arbeit = async () => {                    // vier Abrufe gleichzeitig
        while (n < soll.length) {
          const k = n++;
          erg[k] = await eins(soll[k], gen);
          if (gen !== S.gen) return;
          fertig++;
          stand.textContent = `${fertig} / ${soll.length} ${TF.geladen}`;
        }
      };
      await Promise.all([arbeit(), arbeit(), arbeit(), arbeit()]);
      if (gen !== S.gen) return;
      S.bilder = erg.filter(Boolean);
      regler.max = Math.max(0, S.bilder.length - 1);
      ziel.dataset.bilder = S.bilder.length;
      if (!S.bilder.length) { stand.textContent = TF.keine; return; }
      stand.textContent = `${S.bilder.length} / ${soll.length} ${TF.geladen} · SDO/HMI 512 px`;
      zeichnen();
      if (S.will) start();
    }
    // erst laden, wenn der Abschnitt in Sicht kommt (bis zu 56 Bilder, ~4 MB)
    if ('IntersectionObserver' in window) {
      let erst = true;                                // ausserhalb der Sicht anhalten, beim Zurueckkommen weiter
      const io = new IntersectionObserver(es => {
        S.sicht = es[es.length - 1].isIntersecting;
        if (S.sicht && erst) { erst = false; laden(); }
        else if (!S.sicht && S.lauf) { clearInterval(S.lauf); S.lauf = null; }
        else if (S.sicht && S.will) start();
      }, {rootMargin: '300px'});
      io.observe(ziel);
    } else laden();
  }

  addEventListener('yis-ortsname', () => { const o = window.YISOrt.lies(); if (o && Z.ort.lat === o.lat) { Z.ort.name = o.name; zeichne(); } });
  zeichne();
  bildLaden();
  regionenLaden();
  archiv();
  film();
  setInterval(() => { bildLaden(); regionenLaden(); }, 15 * 60e3);
  setInterval(zeichne, 60e3);
})();
