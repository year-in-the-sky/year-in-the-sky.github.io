// Nachrichten-Seite /news/ und /en/news/: Meldungen von NASA, ESA/Hubble und ESA/Webb, direkt im Browser geholt
// (alle drei Feeds senden Access-Control-Allow-Origin: *). Feed-Inhalte sind fremd: nur per textContent einsetzen.
(function () {
  'use strict';
  // #news: Seite /news/; #news-start: Startseite, nur die neueste Meldung
  const start = document.getElementById('news-start');
  const box = document.getElementById('news') || start;
  if (!box || !window.fetch || !window.DOMParser) return;
  const de = (document.documentElement.lang || 'de') === 'de';
  const TX = de ? {laden: 'Meldungen werden geladen …', mehr: 'Weitere Meldungen', bild: 'Bild', aus: 'Nicht erreichbar: ',
                   leer: 'Gerade lassen sich keine Meldungen laden. Die Neuigkeiten gibt es direkt bei den Quellen:'}
                : {laden: 'Loading news …', mehr: 'More news', bild: 'Image', aus: 'Not reachable: ',
                   leer: 'The news cannot be loaded right now. You can read it directly at the sources:'};
  const CC = 'https://creativecommons.org/licenses/by/4.0/';
  const QUELLEN = [
    {id: 'nasa', name: 'NASA', feed: 'https://www.nasa.gov/news-release/feed/', seite: 'https://www.nasa.gov/news/'},
    {id: 'hubble', name: 'ESA/Hubble', feed: 'https://esahubble.org/news/feed/', seite: 'https://esahubble.org/news/', cc: true},
    {id: 'webb', name: 'ESA/Webb', feed: 'https://esawebb.org/news/feed/', seite: 'https://esawebb.org/news/', cc: true},
  ];
  // Spaeter: vom Wyse erzeugte JSON-Dateien (z. B. ESA TopNews, deren Feed kein CORS sendet) im selben Format wie
  // die Meldungen unten: {meldungen: [{titel, link, datum (ISO), quelle, anriss, bild, rechte, cc}]}
  const ZUSATZ = [];
  const CACHE = 'yits-news-1', DAUER = 30 * 60e3, ERSTE = 6, JE_QUELLE = 2, HOECHSTENS = 30;

  const status = document.createElement('p');
  status.className = 'news-status';
  status.textContent = TX.laden;
  box.appendChild(status);

  function text(html) {          // HTML-Schnipsel -> reiner Text (inertes Dokument, laedt keine Bilder)
    const d = new DOMParser().parseFromString('<body>' + (html || ''), 'text/html');
    return (d.body.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function kuerzen(s, n) {
    if (s.length <= n) return s;
    const k = s.slice(0, n), i = k.lastIndexOf(' ');
    return (i > n * 0.6 ? k.slice(0, i) : k).replace(/[\s,;:.–-]+$/, '') + ' …';
  }
  function sicher(u, basis) {    // nur http(s)-Adressen, http auf https heben
    try {
      const x = new URL(u, basis);
      if (x.protocol === 'http:') x.protocol = 'https:';
      return x.protocol === 'https:' ? x.href : '';
    } catch (e) { return ''; }
  }
  function nasaBild(u) {         // NASA liefert Bilder ueber ?w=/&h= in beliebiger Groesse; 640 px reichen fuer die Karte
    try {
      const x = new URL(u), w = +x.searchParams.get('w');
      if (!w || !/nasa\.gov$/.test(x.hostname)) return u;
      const h = +x.searchParams.get('h');
      x.searchParams.set('w', 640);
      if (h) x.searchParams.set('h', Math.round(h * 640 / w));
      return x.href;
    } catch (e) { return u; }
  }
  function kind(el, name) {
    for (const c of el.children) if (c.localName === name) return c;
    return null;
  }
  function wert(el, name) { const c = kind(el, name); return c ? c.textContent.trim() : ''; }

  function lies(q, xml) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('XML');
    const aus = [];
    for (const it of doc.getElementsByTagName('item')) {
      const link = sicher(wert(it, 'link'));
      const datum = Date.parse(wert(it, 'pubDate'));
      let titel = text(wert(it, 'title'));
      if (!link || !titel || isNaN(datum)) continue;
      titel = titel.replace(/^(Science|Photo|Organisation|Organization|Picture of the Month) Release:\s*/i, '')
                   .replace(/^APOD:\s*\d{4} \w+ \d{1,2}\s*[–—-]?\s*/, 'APOD: ');
      const inhalt = it.getElementsByTagNameNS('http://purl.org/rss/1.0/modules/content/', 'encoded')[0];
      const html = inhalt ? inhalt.textContent : '';
      let anriss = text(wert(it, 'description'));
      if (q.id === 'nasa') {
        const t = text(html), i = t.indexOf('Explanation:');      // APOD: Beschreibung beginnt mit Menuetext
        if (i >= 0) anriss = t.slice(i + 12).trim();
        anriss = anriss.replace(/\s*\[(…|&#8230;|\.\.\.)\]\s*$/, ' …');
      }
      let bild = '';
      const enc = kind(it, 'enclosure');
      if (enc && /^image\//.test(enc.getAttribute('type') || 'image/')) {
        bild = sicher(enc.getAttribute('url'));
        bild = bild.replace('/archives/images/screen/', '/archives/images/thumb700x/');   // ESA: 700 px statt 1280
      }
      if (!bild && html) {
        const d = new DOMParser().parseFromString(html, 'text/html');
        const imgs = [...d.querySelectorAll('img[src]')];
        const g = imgs.find(i => +(i.getAttribute('width') || 0) >= 300) || imgs[0];
        if (g) bild = nasaBild(sicher(g.getAttribute('src'), link));
      }
      aus.push({titel, link, datum: new Date(datum).toISOString(), quelle: q.name, seite: q.seite,
                anriss: kuerzen(anriss, 260), bild, rechte: q.name, cc: !!q.cc});
    }
    return aus;
  }

  function hol(url, ms) {
    const ab = window.AbortController ? new AbortController() : null;
    const t = setTimeout(() => ab && ab.abort(), ms);
    return fetch(url, {signal: ab ? ab.signal : undefined, credentials: 'omit', referrerPolicy: 'no-referrer'})
      .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
      .finally(() => clearTimeout(t));
  }

  function laden() {
    try {
      const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
      if (c && Date.now() - c.t < DAUER && c.meldungen && c.meldungen.length) return Promise.resolve(c);
    } catch (e) { /* kein sessionStorage */ }
    const auftraege = QUELLEN.map(q => hol(q.feed, 15000).then(x => lies(q, x)))
      .concat(ZUSATZ.map(u => hol(u, 15000).then(x => JSON.parse(x).meldungen || [])));
    return Promise.allSettled(auftraege).then(rs => {
      const meldungen = [], aus = [];
      rs.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value.length) meldungen.push(...r.value);
        else if (i < QUELLEN.length) aus.push(QUELLEN[i].name);
      });
      const c = {t: Date.now(), meldungen, aus};
      if (meldungen.length) try { sessionStorage.setItem(CACHE, JSON.stringify(c)); } catch (e) { /* voll */ }
      return c;
    });
  }

  function auswahl(ms) {         // nach Datum; unter den ersten sechs hoechstens zwei je Quelle
    const gesehen = new Set(), schluessel = m => m.titel.toLowerCase().replace(/[^a-z0-9]+/g, '');
    ms = ms.filter(m => {         // gemeinsame Meldungen (Hubble und Webb) nur einmal
      if (gesehen.has(m.link) || gesehen.has(schluessel(m))) return false;
      gesehen.add(m.link); gesehen.add(schluessel(m)); return true;
    }).sort((a, b) => Date.parse(b.datum) - Date.parse(a.datum));
    const oben = [], rest = [], n = {};
    for (const m of ms) {
      if (oben.length < ERSTE && (n[m.quelle] || 0) < JE_QUELLE) { oben.push(m); n[m.quelle] = (n[m.quelle] || 0) + 1; }
      else rest.push(m);
    }
    while (oben.length < ERSTE && rest.length) oben.push(rest.shift());
    oben.sort((a, b) => Date.parse(b.datum) - Date.parse(a.datum));
    return [oben, rest.slice(0, HOECHSTENS - oben.length)];
  }

  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  function neuerTab(a, href) { a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }

  function karte(m) {
    const k = el('article', 'news-karte');
    const fig = el('figure', 'news-bild');
    const rahmen = neuerTab(el('a', 'news-rahmen'), m.link);
    rahmen.tabIndex = -1;
    rahmen.setAttribute('aria-hidden', 'true');
    const ersatz = () => { rahmen.textContent = ''; rahmen.appendChild(el('span', 'news-ohne', m.quelle)); };
    if (m.bild) {
      const img = el('img');
      img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.width = 640; img.height = 360;
      img.referrerPolicy = 'no-referrer';
      img.onerror = ersatz;
      img.src = m.bild;
      rahmen.appendChild(img);
    } else ersatz();
    fig.appendChild(rahmen);
    const cap = el('figcaption', null, TX.bild + ': ' + m.rechte);
    if (m.cc) {
      cap.appendChild(document.createTextNode(', '));
      cap.appendChild(neuerTab(el('a', null, 'CC BY 4.0'), CC));
    }
    fig.appendChild(cap);
    k.appendChild(fig);
    const meta = el('p', 'news-meta');
    meta.appendChild(el('span', 'news-quelle', m.quelle));
    meta.appendChild(document.createTextNode(' · '));
    const t = el('time', null, new Date(m.datum).toLocaleDateString(de ? 'de-DE' : 'en-GB',
      {day: 'numeric', month: 'long', year: 'numeric'}));
    t.dateTime = m.datum.slice(0, 10);
    meta.appendChild(t);
    k.appendChild(meta);
    const h = el('h3');
    const a = neuerTab(el('a', null, m.titel), m.link);
    a.lang = 'en';
    h.appendChild(a);
    k.appendChild(h);
    if (m.anriss) { const p = el('p', 'news-anriss', m.anriss); p.lang = 'en'; k.appendChild(p); }
    return k;
  }
  function liste(ms) {
    const l = el('div', 'news-liste');
    ms.forEach(m => l.appendChild(karte(m)));
    return l;
  }

  laden().then(c => {
    status.remove();
    if (start) {                 // Startseite: neueste Meldung; ohne Meldungen bleibt nur der Link auf /news/
      if (c.meldungen.length) box.appendChild(karte(auswahl(c.meldungen)[0][0]));
      return;
    }
    if (!c.meldungen.length) {
      const p = el('p', 'news-leer', TX.leer + ' ');
      QUELLEN.forEach((q, i) => {
        if (i) p.appendChild(document.createTextNode(', '));
        p.appendChild(neuerTab(el('a', null, q.name), q.seite));
      });
      p.appendChild(document.createTextNode('.'));
      box.appendChild(p);
      return;
    }
    const [oben, rest] = auswahl(c.meldungen);
    box.appendChild(liste(oben));
    if (rest.length) {
      const b = el('button', 'news-mehr', TX.mehr + ' (' + rest.length + ')');
      b.type = 'button';
      b.onclick = () => { const l = liste(rest); b.replaceWith(l); const x = l.querySelector('h3 a'); if (x) x.focus(); };
      box.appendChild(b);
    }
    if (c.aus && c.aus.length) box.appendChild(el('p', 'news-status', TX.aus + c.aus.join(', ')));
  });
})();
