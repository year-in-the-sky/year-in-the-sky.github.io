// Ein Ort fuer die ganze Website: merkt sich die bewusste Ortswahl fuer diesen Besuch (sessionStorage), zeigt sie auf jeder Seite
// in einer Zeile unter dem Kopf und gibt sie an die Links weiter. Ohne Ortswahl bleibt jede Seite, wie sie gebaut ist (Kiel).
// Reihenfolge: Ort aus dem Link, Ort dieses Besuchs, gemerkter Ort (30 Tage, localStorage), Vorgabe der Seite.
(() => {
  'use strict';
  if (window.YISOrt) return;
  const SCHL = 'yits-ort', SPR = 'yits-sprache', MERK = 'yits-welt-ort', WELT = { de: 'welt/', en: 'en/world/', es: 'es/mundo/', fr: 'fr/monde-entier/', pt: 'pt/mundo/', ru: 'ru/mir/', zh: 'zh/shijie/', ja: 'ja/sekai/', hi: 'hi/duniya/', ar: 'ar/alam/' };
  const SAT = { kiel: '', reykjavik: 'reykjavik/', calgary: 'calgary/' };
  const lang = document.documentElement.lang === 'en' ? 'en' : 'de', EN = lang === 'en', pfad = location.pathname;
  const lies = (wo, k) => { try { return JSON.parse(wo().getItem(k)); } catch (e) { return null; } }, sess = () => sessionStorage, loc = () => localStorage;
  const schreib = (k, v) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* gesperrt */ } };
  const gut = o => { if (!o || !(Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180) || typeof o.tz !== 'string') return null; try { new Intl.DateTimeFormat('en', { timeZone: o.tz }); return o; } catch (e) { return null; } };
  const ort = () => { const o = gut(lies(sess, SCHL)); if (o) return o; const g = lies(loc, MERK); return g && Date.now() < g.bis ? gut(g.ort) : null; };
  const name = o => (EN ? o.name_en : o.name_de) || o.name || `${(+o.lat).toFixed(2)}, ${(+o.lon).toFixed(2)}`;
  const versatz = (tz, t) => { const s = new Intl.DateTimeFormat('en', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(t || new Date()).find(x => x.type === 'timeZoneName').value.replace('GMT', 'UTC'); return s.replace('-', '−'); };
  function params(o, q = new URLSearchParams()) { if (o.id) q.set('ort', o.id); else { q.set('lat', +(+o.lat).toFixed(4)); q.set('lon', +(+o.lon).toFixed(4)); q.set('tz', o.tz); q.set('name', name(o)); } return q; }
  const API = window.YISOrt = { lies: ort, setze: o => schreib(SCHL, o), vergiss: () => schreib(SCHL, null), sprache: () => lies(sess, SPR) || {}, setzeSprache: s => schreib(SPR, s), params, versatz, WELT };

  const welt = Object.values(WELT).some(p => pfad.endsWith('/' + p));
  const teil = /\/(en\/)?(himmel|heute)\/(index\.html)?$/.exec(pfad), eigen = () => { const q = new URLSearchParams(location.search); return q.has('ort') || q.has('lat'); };
  // Himmelskarte und Beobachtungsplan starten mit dem Ort dieses Besuchs (vor deren Skript)
  if (teil && !eigen() && ort()) history.replaceState(null, '', pfad + '?' + params(ort(), new URLSearchParams(location.search)) + location.hash);

  /** Ziel eines internen Links mit Ort; null: Link bleibt */
  function ziel(a) {
    const o = ort(), u = new URL(a.href, location.href), s = API.sprache().akt;
    if (!o || u.origin !== location.origin) return null;
    const p = u.pathname, en = /\/en\//.test(p), w = '/' + (WELT[s && s !== 'de' && s !== 'en' && !a.dataset.sprache ? s : en ? 'en' : 'de']);
    const mit = (basis, anker = '') => basis + '?' + params(o) + anker;
    if (/^\/(en\/)?(himmel|heute)\/$/.test(p)) return u.searchParams.has('ort') || u.searchParams.has('lat') ? null : p + '?' + params(o, u.searchParams) + u.hash;
    if (Object.values(WELT).some(x => p === '/' + x)) return u.searchParams.has('ort') || u.searchParams.has('lat') ? null : mit(p, u.hash);
    if (!a.closest('nav.kopfnav')) return null;
    if (/^\/sat\/(en\/)?$/.test(p) && o.id !== 'kiel') return o.id in SAT ? '/sat/' + SAT[o.id] + (en ? 'en/' : '') : mit(w, '#sat');
    if (/^\/\d{4}\/(en\/)?interaktiv\/$/.test(p) && o.id !== 'kiel') return mit(w, '#planeten');
    return null;
  }
  const setzeLink = e => { const a = e.target.closest && e.target.closest('a[href]'); if (!a || (welt && a.dataset.sprache !== undefined)) return; const z = ziel(a); if (z) a.href = welt && /#(sat|planeten)$/.test(z) ? '#' + z.split('#')[1] : z; };
  ['pointerdown', 'focusin', 'click'].forEach(t => document.addEventListener(t, setzeLink, true));
  if (welt) return;                                 // die Weltseite zeigt den Ort selbst (welt/src/app.js)

  // Ortszeile unter dem Kopf
  const T = EN ? { aendern: 'Change location', ort: 'Your location', kiel: 'This page is about Kiel, Germany.', heute: 'Tonight in {o}', fuer: 'This page shows {o}.', gleich: 'This page is the same everywhere.', weg: 'Reset', zeit: 'local time', zurueck: 'Back to {s}' }
    : { aendern: 'Ort ändern', ort: 'Dein Ort', kiel: 'Diese Seite gilt für Kiel.', heute: 'Heute Nacht: {o}', fuer: 'Diese Seite zeigt {o}.', gleich: 'Diese Seite gilt überall gleich.', weg: 'Zurücksetzen', zeit: 'Ortszeit', zurueck: 'Zurück zu {s}' };
  const NAMEN = { es: 'Español', fr: 'Français', pt: 'Português', ru: 'Русский', zh: '简体中文', ja: '日本語', hi: 'हिन्दी', ar: 'العربية' };
  const kopf = document.querySelector('body > header, header');
  if (!kopf || /\/impressum\//.test(pfad)) return;
  const st = document.createElement('style');
  st.textContent = '.ortzeile{background:var(--flaeche,#fff);color:var(--text,#1a2340);border-bottom:1px solid var(--rand,#ccd3e4);padding:.3rem 1.2rem;font-size:.95rem}.ortzeile>div{max-width:1100px;margin:0 auto;display:flex;flex-wrap:wrap;gap:.1rem .9rem;align-items:center;min-height:44px}.ortzeile a,.ortzeile button{display:inline-flex;align-items:center;min-height:44px;color:var(--link,#1a47a0);font:inherit;background:none;border:0;padding:0;text-decoration:underline;cursor:pointer}.ortzeile a.haupt{font-weight:600}.ortzeile .leise{color:var(--leise,#5b6580)}.ortzeile .z{margin-left:auto}@media(max-width:600px){.ortzeile .z{margin-left:0}}';
  document.head.append(st);
  const z = document.createElement('div'); z.className = 'ortzeile'; z.setAttribute('role', 'region'); z.setAttribute('aria-label', T.ort); kopf.after(z);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const uhr = tz => new Intl.DateTimeFormat(EN ? 'en-GB' : 'de-DE', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date());
  const satOrt = /^\/sat\/(?:(reykjavik|calgary)\/)?/.exec(pfad), gleich = /^\/(en\/)?(sonne|sonnensystem|news)\//.test(pfad);
  function male() {
    const o = ort(), s = API.sprache().akt, w = '/' + WELT[s in NAMEN ? s : lang], fremd = s in NAMEN ? `<a href="${w}${o ? '?' + esc(params(o)) : ''}" lang="${s}">${T.zurueck.replace('{s}', NAMEN[s])}</a>` : '';
    if (!o) { z.innerHTML = `<div><span><b>${satOrt && satOrt[1] ? (satOrt[1] === 'calgary' ? 'Calgary' : 'Reykjavík') : 'Kiel'}</b></span><a class="haupt" href="${w}">${T.aendern}</a>${fremd}</div>`; return; }
    const hier = teil || (satOrt && (o.id === (satOrt[1] || 'kiel'))) || o.id === 'kiel';
    const info = gleich ? `<span class="leise">${T.gleich}</span>` : hier ? '' : `<span class="leise">${satOrt && satOrt[1] ? '' : T.kiel}</span><a class="haupt" href="${w}?${esc(params(o))}#nacht">${esc(T.heute.replace('{o}', name(o)))}</a>`;
    z.innerHTML = `<div><span><b>${esc(name(o))}</b> · ${uhr(o.tz)} <span class="leise">${T.zeit}, ${versatz(o.tz)}</span></span>${info}<a class="z" href="${w}?${esc(params(o))}">${T.aendern}</a><button type="button">${T.weg}</button>${fremd}</div>`;
    z.querySelector('button').onclick = () => { API.vergiss(); try { localStorage.removeItem(MERK); } catch (e) { /* gesperrt */ } if (teil) location.href = pfad; else male(); };
  }
  male(); setInterval(() => { if (!document.hidden) male(); }, 30000);
  addEventListener('pageshow', e => { if (e.persisted) male(); });
  // Himmelskarte und Beobachtungsplan: dort gewaehlter Ort gilt auch weiter (beide schreiben ihn in die Adresse)
  if (teil) {
    let liste = null, letzte = '';
    const nimm = async () => {
      const q = new URLSearchParams(location.search), id = q.get('ort'), k = id || q.get('lat') + '|' + q.get('lon'); if (k === letzte || k === 'null|null') return; letzte = k;
      const a = ort(); let n = null;
      if (id) { if (a && a.id === id) return; if (id === 'kiel' && !a) return; liste ||= Promise.all(['orte', 'weltorte'].map(x => fetch(`/himmel/${x}.json`).then(r => r.json()))).then(l => l.flatMap(x => x.orte)).catch(() => { liste = null; return []; }); const o = (await liste).find(x => x.id === id); if (o) n = { id, name: name(o), name_de: o.name_de, name_en: o.name_en, lat: o.lat, lon: o.lon, h: o.hoehe || 0, tz: o.tz, land: o.land }; }
      else if (!a || Math.abs(a.lat - q.get('lat')) > .01 || Math.abs(a.lon - q.get('lon')) > .01) n = { id: '', name: q.get('name') || '', lat: +q.get('lat'), lon: +q.get('lon'), h: 0, tz: q.get('tz') || 'UTC' };
      if (gut(n)) { API.setze(n); male(); }
    };
    const alt = history.replaceState; history.replaceState = function () { const r = alt.apply(this, arguments); nimm(); return r; };
    nimm();
  }
})();
