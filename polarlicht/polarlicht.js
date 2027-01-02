// Year in the Sky – Polarlicht-Vorhersage fuer jeden Ort der Erde, im Browser gerechnet.
// Dasselbe Ovalmodell wie tools/sat/polarlicht.py (dort steht die Eichung): Kp-Vorhersage von NOAA SWPC aus /sat/weltraum.json,
// magnetische Breite (CGM) aus gitter.bin. Ohne Wolken. Texte liefert die Seite in window.YISPL (texte.json).
// Pruefung gegen das Python-Modell: node polarlicht/test.mjs
(() => {
  'use strict';
  const RAD = Math.PI / 180, STD = 3600e3, TAG = 24 * STD, R = 6371;
  const KP = [68.1, 67.6, 66.9, 66.3, 65.5, 64.7, 62.1, 56.5, 52.4, 48.0];      // KP_TABELLE: Grenze in CGM-Breite fuer Kp 0..9
  const KP_MIN = 2, BREITE = 6, POL_RAND = 70, HUB = 5, UMKREIS = 17, RASTER = .5, FRISCH = 12 * STD;
  const sin = x => Math.sin(x * RAD), cos = x => Math.cos(x * RAD), kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const punkt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], einheit = (la, lo) => [cos(la) * cos(lo), cos(la) * sin(lo), sin(la)];

  // ---- Rechnung
  function dipol(ms) {                               // Achsen des magnetischen Systems (IGRF-14, Dipol)
    const d = new Date(ms), j = d.getUTCFullYear() + (Math.floor((ms - Date.UTC(d.getUTCFullYear(), 0, 1)) / TAG) + .5) / 365.25 - 2025;
    const g = [-29350 + 12.6 * j, -1410.3 + 10 * j, 4545.5 - 21.5 * j], b = Math.hypot(...g), z = [-g[1] / b, -g[2] / b, -g[0] / b], n = Math.hypot(z[0] * z[2], z[1] * z[2], 1 - z[2] * z[2]);
    const x = [z[0] * z[2] / n, z[1] * z[2] / n, -(1 - z[2] * z[2]) / n]; return { x, y: kreuz(z, x), z };
  }
  const mlon = (v, m) => Math.atan2(punkt(v, m.y), punkt(v, m.x)) / RAD;
  function sonne(ms) {                               // Sonnenunterpunkt [Breite, Laenge]
    const n = (ms - Date.UTC(2000, 0, 1, 12)) / TAG, g = 357.528 + .9856003 * n, l = 280.46 + .9856474 * n + 1.915 * sin(g) + .02 * sin(2 * g), e = 23.439 - 4e-7 * n;
    const ra = Math.atan2(cos(e) * sin(l), cos(l)) / RAD, gmst = 280.46061837 + 360.98564736629 * n;
    return [Math.asin(sin(e) * sin(l)) / RAD, (((ra - gmst + 180) % 360) + 360) % 360 - 180];
  }
  const sonnenhoehe = (o, ms) => 90 - Math.acos(Math.max(-1, Math.min(1, punkt(einheit(o.lat, o.lon), einheit(...sonne(ms)))))) / RAD;
  function grenze(kp) { kp = Math.max(0, Math.min(9, kp)); const i = Math.min(8, Math.floor(kp)); return KP[i] + (KP[i + 1] - KP[i]) * (kp - i); }
  function cgm(G, la, lo) {
    const a = (Math.max(-90, Math.min(90, la)) + 90) / 2, b = ((((lo + 180) % 360) + 360) % 360) / 2, i = Math.min(89, Math.floor(a)), j = Math.floor(b) % 180, k = (j + 1) % 180, f = a - i, h = b - Math.floor(b);
    return ((1 - f) * ((1 - h) * G[i * 180 + j] + h * G[i * 180 + k]) + f * ((1 - h) * G[i * 180 + 180 + j] + h * G[i * 180 + 180 + k])) / 100;
  }
  /** Fusspunkte um den Ort, deren Leuchten (110 bis 250 km) ueber dem Horizont steht: Azimut, Unter- und Oberkante, CGM-Breite, magnetische Laenge */
  function umgebung(G, o, ms) {
    const m = dipol(ms), u = einheit(o.lat, o.lon), ost = [-sin(o.lon), cos(o.lon), 0], nord = [-sin(o.lat) * cos(o.lon), -sin(o.lat) * sin(o.lon), cos(o.lat)], aus = [];
    const la0 = Math.max(-90, o.lat - UMKREIS), la1 = Math.min(90, o.lat + UMKREIS), halb = Math.min(180, UMKREIS / Math.max(cos(Math.min(89, Math.max(Math.abs(la0), Math.abs(la1)))), 1e-3));
    const hoehe = (v, h) => { const d = v.map((x, i) => x * (R + h) - u[i] * R), e = punkt(d, ost), n = punkt(d, nord); return [(Math.atan2(e, n) / RAD + 360) % 360, Math.atan2(punkt(d, u), Math.hypot(e, n)) / RAD]; };
    for (let la = la0; la <= la1 + 1e-9; la += RASTER) for (let d = -halb; d <= halb + (halb < 180 ? 1e-9 : -1e-9); d += RASTER) {
      const v = einheit(la, o.lon + d); if (punkt(v, u) < cos(UMKREIS)) continue;
      const oben = hoehe(v, 250)[1]; if (oben <= .5) continue;
      const [az, unten] = hoehe(v, 110); aus.push([az, unten, oben, Math.abs(cgm(G, la, o.lon + d)), mlon(v, m)]);
    }
    aus.m = m; return aus;
  }
  /** Leuchtband bei kp zur Zeit ms: {st: 0 nichts, 1 eher auf Fotos, 2 mit blossem Auge; unten, oben, az, rund} */
  function modell(um, kp, ms) {
    const g0 = grenze(kp), sl = mlon(einheit(...sonne(ms)), um.m), fach = new Set(); let unten = -90, oben = -90, az = 0;
    for (const p of um) {
      const hub = HUB * (1 - Math.cos((180 + p[4] - sl) * RAD)), g = g0 + hub; if (p[3] < g || p[3] > Math.max(g + BREITE, hub + POL_RAND)) continue;
      fach.add(Math.round(p[0] / 5) % 72); if (p[1] > unten) unten = p[1]; if (p[2] > oben) { oben = p[2]; az = p[0]; }
    }
    if (!fach.size) return { st: 0 };
    const f = [...fach].sort((a, b) => a - b), luecke = f.length === 72 ? 0 : Math.max(...f.map((x, i) => ((f[(i + 1) % f.length] - x + 72) % 72) || 72));
    return { st: unten >= 5 ? 2 : oben >= 5 ? 1 : 0, unten, oben, az, rund: unten > 80 || (luecke ? 360 - luecke * 5 + 5 : 360) >= 300 };
  }
  const kpZu = (reihe, ms) => reihe.find(k => k.t <= ms && ms < k.t + 3 * STD);
  /** Dunkle Stunden der Nacht, die am Mittag a (Sonnenzeit) beginnt; wie wetter.py: unter -12 Grad, in hellen Naechten unter -8 Grad */
  function dunkel(o, a) { const t = Array.from({ length: 24 }, (_, i) => a + i * STD), h = t.map(x => sonnenhoehe(o, x + STD / 2)), g = Math.min(...h) < -12 ? -12 : -8; return t.filter((_, i) => h[i] < g); }
  /** Die naechsten drei Naechte und der noetige Kp; reihe: [{t, kp}] */
  function vorhersage(G, o, reihe, jetzt) {
    const um = umgebung(G, o, jetzt), mittag = Math.round((12 - o.lon / 15)) * STD; let a = Math.floor((jetzt - mittag) / TAG) * TAG + mittag;
    const d0 = dunkel(o, a); if (d0.length && d0[d0.length - 1] + STD <= jetzt) a += TAG;
    const naechte = [];
    for (let i = 0; i < 3; i++, a += TAG) {
      const alle = dunkel(o, a), st = alle.filter(t => t + STD > jetzt), w = st.map(t => ({ t, k: kpZu(reihe, t + STD / 2) })).filter(x => x.k), n = { a, hell: !alle.length, st: 0, kp: null };
      if (st.length && w.length < st.length / 2) { n.offen = true; naechte.push(n); continue; }
      if (w.length) {
        n.kp = Math.max(...w.map(x => x.k.kp)); for (const x of w) x.g = x.k.kp >= KP_MIN ? modell(um, x.k.kp, x.t + STD / 2) : { st: 0 };
        const b = w.reduce((p, x) => x.g.st > p.g.st || (x.g.st === p.g.st && x.g.st && x.g.oben > p.g.oben) ? x : p);
        if (b.g.st) {                                 // zusammenhaengende Stunden um die beste
          let i = w.indexOf(b), j = i; const ok = (x, y) => x && x.g.st >= b.g.st && Math.abs(x.t - y.t) === STD; while (ok(w[i - 1], w[i])) i--; while (ok(w[j + 1], w[j])) j++;
          Object.assign(n, { st: b.g.st, g: b.g, von: w[i].t, bis: w[j].t + STD });
        }
      }
      naechte.push(n);
    }
    // kleinster Kp (in Dritteln), bei dem hier Polarlicht moeglich ist: um die magnetische Mitternacht, im hohen Norden und Sueden zu jeder Stunde
    const ml = mlon(einheit(o.lat, o.lon), um.m), sl = mlon(einheit(...sonne(jetzt)), um.m), mm = jetzt + ((((180 - (ml - sl)) % 360) + 360) % 360) / 15 * STD;
    const zeiten = Math.abs(o.lat) > 60 ? Array.from({ length: 24 }, (_, i) => mm + i * STD) : [mm]; let braucht = null;
    for (let k = KP_MIN * 3; k <= 27 && braucht === null; k++) if (zeiten.some(t => modell(um, k / 3, t).st)) braucht = k / 3;
    return { naechte, braucht };
  }

  // ---- Anzeige
  const API = { vorhersage, umgebung, modell, dunkel, cgm };
  if (typeof document === 'undefined') { globalThis.YISPolar = API; return; }
  const T = window.YISPL, box = document.getElementById('polarlicht'), ziel = box && box.querySelector('.pl-inhalt'); window.YISPolar = API;
  if (!T || !ziel) return;
  const basis = new URL('.', document.currentScript.src), voll = box.dataset.art !== 'kurz'; let ort = null, daten = null, lauf = 0;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), setze = (t, w) => t.replace(/\{(\w+)\}/g, (_, k) => w[k]);
  const z1 = x => new Intl.NumberFormat(T.locale, { maximumFractionDigits: 1 }).format(x), f = (o, ms) => new Intl.DateTimeFormat(T.locale, { timeZone: ort.tz, ...o }).format(ms);
  const uhr = ms => f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, ms), tag = ms => f({ day: 'numeric', month: 'short' }, ms);
  const hol = (u, art) => fetch(u).then(r => r.ok ? r[art]() : Promise.reject(new Error(u)));
  function lade() {
    if (!daten || Date.now() - daten.zeit > 30 * 60e3) {
      const p = Promise.all([hol(new URL('gitter.bin?v=' + T.gitter, basis), 'arrayBuffer'), hol(new URL('../sat/weltraum.json', basis), 'json')]).then(([b, w]) => {
        const v = new DataView(b), G = new Int16Array(b.byteLength / 2); for (let i = 0; i < G.length; i++) G[i] = v.getInt16(2 * i, true);
        return { G, geholt: Date.parse(w.kp_geholt), reihe: (w.kp || []).map(k => ({ t: Date.parse(k[0]), kp: +k[1] })).filter(k => isFinite(k.t) && k.kp >= 0 && k.kp <= 9) };
      });
      daten = { p, zeit: Date.now() }; p.catch(() => { daten = null; });
    }
    return daten.p;
  }
  const marke = n => `<b class="pl-m pl-${n.hell || n.offen ? 'x' : n.st}">${esc(n.hell ? T.hell : n.offen ? T.offen : [T.s0, T.s1, T.s2][n.st])}</b>`;
  function genauer(n) {
    if (n.hell || n.offen) return '';
    const t = [];
    if (n.st) t.push(n.g.rund ? T.rund : setze(T.richtung, { r: T.richtungen[Math.round(n.g.az / 45) % 8 * 2], h: Math.max(5, 5 * Math.round(n.g.oben / 5)) }), setze(T.zeit, { a: uhr(n.von), b: uhr(n.bis) }));
    if (n.kp !== null) t.push(setze(T.kpbis, { k: z1(n.kp) })); return `<span>${t.map(esc).join(' · ')}</span>`;
  }
  function balken(reihe, braucht, jetzt) {           // Kp-Verlauf: je drei Stunden ein Balken, gestrichelt der fuer den Ort noetige Kp
    const r = reihe.filter(k => k.t + 3 * STD > jetzt).slice(0, 24); if (r.length < 2) return '';
    const B = 600, H = 120, b = B / r.length, y = k => H - k / 9 * H; let s = '', vor = '';
    for (const k of [3, 6, 9]) s += `<line class="pl-netz" x1="0" x2="${B}" y1="${y(k)}" y2="${y(k)}"/><text x="-6" y="${y(k) + 4}" text-anchor="end">${k}</text>`;
    r.forEach((k, i) => {
      const hoch = braucht !== null && k.kp >= braucht - .01, d = tag(k.t + 1.5 * STD);
      s += `<rect class="pl-b${hoch ? ' pl-hoch' : ''}" x="${(i * b + 1.5).toFixed(1)}" width="${(b - 3).toFixed(1)}" y="${y(Math.max(k.kp, .15)).toFixed(1)}" height="${(H - y(Math.max(k.kp, .15))).toFixed(1)}"><title>${esc(`${tag(k.t)}, ${uhr(k.t)}–${uhr(k.t + 3 * STD)}: Kp ${z1(k.kp)}`)}</title></rect>`;
      if (d !== vor) { if (i) s += `<line class="pl-tag" x1="${i * b}" x2="${i * b}" y1="0" y2="${H + 6}"/>`; if (r.slice(i, i + 4).length === 4 && r.slice(i, i + 4).every(x => tag(x.t + 1.5 * STD) === d)) s += `<text x="${i * b + 4}" y="${H + 20}">${esc(d)}</text>`; vor = d; }
    });
    if (braucht !== null) s += `<line class="pl-noetig" x1="0" x2="${B}" y1="${y(braucht)}" y2="${y(braucht)}"/>`;
    return `<figure class="pl-bild"><figcaption>${esc(T.verlauf)}</figcaption><svg viewBox="-26 -16 632 166" direction="ltr" role="img" aria-label="${esc(T.verlauf)}">${s}</svg></figure>`;
  }
  async function male() {
    const nr = ++lauf; if (!ort) return;
    let d; try { d = await lade(); } catch (e) { if (nr === lauf) ziel.innerHTML = `<p>${esc(T.fehlt)}</p>`; return; }
    if (nr !== lauf) return;
    const jetzt = Date.now(), name = ort.name || `${(+ort.lat).toFixed(2)}, ${(+ort.lon).toFixed(2)}`;
    if (!(jetzt - d.geholt < FRISCH) || !d.reihe.length) { ziel.innerHTML = `<p>${esc(T.fehlt)}</p>`; return; }
    const v = vorhersage(d.G, ort, d.reihe, jetzt), n = voll ? v.naechte : v.naechte.slice(0, 1), besser = !voll && v.naechte.slice(1).find(x => x.st > v.naechte[0].st); if (besser) n.push(besser);
    const zeilen = n.map(x => `<li><span class="pl-d">${x === v.naechte[0] ? `${esc(T.heute)} ` : ''}<small>${esc(tag(x.a))} – ${esc(tag(x.a + TAG))}</small></span>${marke(x)}${genauer(x)}</li>`).join('');
    ziel.innerHTML = `<p class="pl-ort"><b>${esc(name)}</b></p><ul class="pl-liste">${zeilen}</ul><p>${v.braucht === null ? esc(T.nie) : esc(setze(T.braucht, { k: z1(v.braucht) }))}</p>` +
      (voll ? balken(d.reihe, v.braucht, jetzt) : '') + `<p class="leise">${esc(setze(T.hinweis, { z: f({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, d.geholt) }))}</p>`;
  }
  API.zeige = o => { ort = o; male(); };
  const X = window.YISTX, seitenOrt = () => { const o = window.YISOrt && window.YISOrt.lies(); return o ? { ...o, name: window.YISOrt.name(o) } : X ? X.start : box.dataset.ort ? JSON.parse(box.dataset.ort) : { name: 'Kiel', lat: 54.3333, lon: 10.1803, tz: 'Europe/Berlin' }; };
  if (box.dataset.art !== 'welt') {                  // die Weltseite meldet ihren Ort selbst (welt/src/app.js)
    API.zeige(seitenOrt()); addEventListener('pageshow', e => { if (e.persisted) API.zeige(seitenOrt()); }); addEventListener('yis-ortsname', () => API.zeige(seitenOrt()));
  }
  setInterval(() => { if (!document.hidden) male(); }, 10 * 60e3);
  if (location.hash === '#polarlicht') {             // Bloecke darueber wachsen beim Laden: Sprungziel kurz festhalten, bis jemand scrollt
    let rest = 12; const halt = () => { rest = 0; }; ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(t => addEventListener(t, halt, { once: true, passive: true }));
    const i = setInterval(() => { if (rest-- > 0) box.scrollIntoView(); else clearInterval(i); }, 300);
  }
})();
