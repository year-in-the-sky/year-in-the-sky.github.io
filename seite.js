// Year in the Sky – wenig Vanilla-JS. Alles Wesentliche steht ohne JS im HTML; hier nur Filter, Kalender,
// Karten auf Klick, Anker und die datumsabhängigen Blöcke der Startseite.
'use strict';
const YIS = (() => {
  const lang = document.documentElement.lang === 'en' ? 'en' : 'de';
  const L = {
    de: {von: 'von', ereignisse: 'Ereignissen', keine: 'Keine weiteren Ereignisse in den gerechneten Jahren.',
         dunkel: 'Astronomisch dunkel', davon: 'davon', ohneMond: 'ohne Mond', keineDunkel:
         'Keine astronomische Dunkelheit (die Sonne bleibt über −18°)', mond: 'Mond', beleuchtet: 'beleuchtet',
         auf: 'geht {} auf', unter: 'geht {} unter', planeten: 'Planeten', sat: 'Satelliten', stand: 'Stand',
         alleSat: 'Alle Überflüge →', alle: 'alle', karteLaedt: 'Karte wird geladen …',
         karteFehler: 'Die Karte konnte nicht geladen werden.', ganzeNacht: 'ganze Nacht', max: 'max.', im: 'im', schatten: 'verschwindet im Erdschatten', ausSchatten: 'taucht aus dem Erdschatten auf',
         inDaemmerung: 'wird in der Dämmerung sichtbar', verblasst: 'verblasst in der Morgendämmerung',
         ausr: {auge: 'bloßes Auge', filter: 'Sonnenfilter', fernglas: 'Fernglas', teleskop: 'Teleskop'},
         zeit: {abend: 'abends', nacht: 'nachts', morgen: 'morgens', ganz: 'die ganze Nacht'}, nacht: 'Nacht',
         satZeit: 'Uhrzeit: höchster Stand am Himmel', keinePl: 'keine hellen Planeten', ab: 'ab', bis: 'bis', spaeter: 'später',
         wetter: 'Beobachtungswetter', heuteN: 'heute', alleWetter: 'Wolken, Seeing und Mond Stunde für Stunde →', wolkenBild: 'Wolken im Satellitenbild →',
         ampel: {gruen: 'gut', gelb: 'mäßig', rot: 'schlecht'}, unsicher: 'unsicher', polarlicht: 'Polarlicht (Schätzung)', plWolken: 'Für Polarlicht zählen nur tiefe und mittlere Wolken; dünne hohe Schleier lassen es meist durch.', plErkl: 'Wie die Polarlicht-Schätzung entsteht'},
    en: {von: 'of', ereignisse: 'events', keine: 'No further events in the computed years.',
         dunkel: 'Astronomically dark', davon: 'of which', ohneMond: 'without Moon', keineDunkel:
         'No astronomical darkness (the Sun stays above −18°)', mond: 'Moon', beleuchtet: 'illuminated',
         auf: 'rises {}', unter: 'sets {}', planeten: 'Planets', sat: 'Satellites', stand: 'as of',
         alleSat: 'All passes →', alle: 'all', karteLaedt: 'Loading map …',
         karteFehler: 'The map could not be loaded.', ganzeNacht: 'all night', max: 'max.', im: 'in the', schatten: 'disappears into Earth’s shadow', ausSchatten: 'emerges from Earth’s shadow',
         inDaemmerung: 'becomes visible in twilight', verblasst: 'fades in the morning twilight',
         ausr: {auge: 'naked eye', filter: 'solar filter', fernglas: 'binoculars', teleskop: 'telescope'},
         zeit: {abend: 'in the evening', nacht: 'around midnight', morgen: 'in the morning', ganz: 'all night'},
         nacht: 'night', satZeit: 'time: highest point in the sky', keinePl: 'no bright planets', ab: 'from',
         bis: 'until', spaeter: 'later', wetter: 'Observing weather', heuteN: 'tonight',
         alleWetter: 'Clouds, seeing and Moon hour by hour →', wolkenBild: 'Clouds in the satellite image →', ampel: {gruen: 'good', gelb: 'fair', rot: 'poor'},
         unsicher: 'uncertain', polarlicht: 'Aurora (estimate)', plWolken: 'For aurora only low and mid-level clouds count; thin high veils usually let it through.', plErkl: 'How the aurora estimate works'}}[lang];
  const loc = lang === 'de' ? 'de-DE' : 'en-GB';
  let TZ = 'Europe/Berlin';
  const fmt = o => new Intl.DateTimeFormat(loc, {timeZone: TZ, ...o});
  const heuteISO = (d = new Date()) => new Intl.DateTimeFormat('sv-SE', {timeZone: TZ, year: 'numeric', month: '2-digit',
    day: '2-digit'}).format(d);                            // Datum am Ort, nicht in der Zone des Besuchers
  // Abenddatum der laufenden Beobachtungsnacht: bis 7 Uhr Ortszeit gilt noch die Nacht, die gestern Abend begann
  const nachtISO = () => {
    const d = new Date();
    const h = +new Intl.DateTimeFormat('en-GB', {timeZone: TZ, hour: '2-digit', hourCycle: 'h23'}).format(d);
    return heuteISO(h < 7 ? new Date(+d - 864e5) : d);
  };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const zahl = (x, n = 0) => x.toFixed(n).replace('.', lang === 'de' ? ',' : '.').replace('-', '−');

  // ------------------------------------------------ Jahresseite: Filter
  function filter() {
    const form = document.getElementById('filter');
    if (!form) return;
    const box = form.closest('details');                       // am Handy eingeklappt starten
    if (box && matchMedia('(max-width: 600px)').matches) box.open = false;
    const lis = [...document.querySelectorAll('.ereignisse > li')];
    const mag = form.querySelector('#mag'), magW = form.querySelector('#mag-wert');
    const MAX = +mag.max;
    const anwenden = () => {
      const ausr = new Set([...form.querySelectorAll('[name=ausr]:checked')].map(c => c.value));
      if (ausr.has('auge')) ausr.add('filter');
      const art = form.querySelector('#art').value;
      const nurOrt = form.querySelector('#nurort').checked;
      const m = +mag.value;
      magW.value = m >= MAX ? L.alle : `${zahl(m)} mag`;
      let n = 0;
      for (const li of lis) {
        const d = li.dataset;
        const an = (!d.ausr || ausr.has(d.ausr)) && (!art || d.typ === art) && (!nurOrt || d.sicht === 'ja') &&
          (m >= MAX || d.mag === undefined || +d.mag <= m);
        li.hidden = !an; n += an;
      }
      document.querySelectorAll('.monat').forEach(s => s.hidden = !s.querySelector(':scope > ul > li:not([hidden])'));
      const s = document.getElementById('filter-zahl');
      if (s) s.textContent = `${n} ${L.von} ${lis.length}`;
    };
    form.addEventListener('input', anwenden);
    form.addEventListener('change', anwenden);
    form.addEventListener('reset', () => setTimeout(anwenden));
    anwenden();
    // Anker auf einen Eintrag (auch aus dem Jahresband): Filter lösen, Eintrag aufklappen
    const alles = () => {
      form.reset();
      form.querySelectorAll('[name=ausr]').forEach(c => c.checked = true);
      mag.value = MAX; anwenden();
    };
    const ziel = () => {
      const id = decodeURIComponent(location.hash.slice(1));
      const el = id && document.getElementById(id);
      if (!el) return;
      if (id.startsWith('e-')) {
        if (el.hidden) alles();
        el.querySelector('details').open = true;
        el.scrollIntoView();
      } else if (/^m\d\d$/.test(id) && el.hidden) { alles(); el.scrollIntoView(); }
    };
    addEventListener('hashchange', ziel); ziel();
    // Klick ins Jahresband springt zum Monat
    const band = document.querySelector('.band svg');
    if (band) band.addEventListener('click', ev => {
      const r = band.getBoundingClientRect();
      const tag = Math.floor((ev.clientX - r.left) / r.width * 365);
      const d = new Date(Date.UTC(+band.dataset.jahr, 0, 1 + tag));
      location.hash = 'm' + String(d.getUTCMonth() + 1).padStart(2, '0');
    });
  }

  // ------------------------------------------------ Kalendereintrag (ohne Server)
  function kalender() {
    document.addEventListener('click', ev => {
      const b = ev.target.closest('[data-ics]');
      if (!b) return;
      const li = b.closest('li[data-utc]');
      const st = s => s.replace(/[-:]/g, '').replace(/\.\d+/, '');
      const t0 = li.dataset.beginn || li.dataset.utc;
      const t1 = li.dataset.ende || new Date(Date.parse(t0) + 30 * 60000).toISOString().replace(/\.\d+Z/, 'Z');
      const titel = li.querySelector('.titel').textContent.replace(/[,;\\]/g, m => '\\' + m);
      const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Year in the Sky//' + lang.toUpperCase(), 'BEGIN:VEVENT',
        'UID:' + li.id + '@year-in-the-sky.github.io', 'DTSTAMP:' + st(new Date().toISOString()),
        'DTSTART:' + st(t0), 'DTEND:' + st(t1), 'SUMMARY:' + titel, 'URL:' + location.href.split('#')[0] + '#' + li.id,
        'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      const a = Object.assign(document.createElement('a'),
        {href: URL.createObjectURL(new Blob([ics], {type: 'text/calendar'})), download: li.id + '.ics'});
      document.body.append(a); a.click(); a.remove();
    });
  }

  // ------------------------------------------------ Karten erst auf Klick (Leaflet + OSM-Kacheln)
  let leaflet = null;
  function ladeLeaflet(basis) {
    if (leaflet) return leaflet;
    leaflet = new Promise((ok, nein) => {
      const css = Object.assign(document.createElement('link'), {rel: 'stylesheet', href: basis.css});
      if (basis.cssi) { css.integrity = basis.cssi; css.crossOrigin = ''; }
      document.head.append(css);
      const js = Object.assign(document.createElement('script'), {src: basis.js, onload: ok, onerror: nein});
      if (basis.jsi) { js.integrity = basis.jsi; js.crossOrigin = ''; }
      document.head.append(js);
    });
    return leaflet;
  }
  function karten() {
    document.addEventListener('click', ev => {
      const b = ev.target.closest('[data-karte]');
      if (!b) return;
      const box = b.closest('.vorschau');
      const ziel = document.createElement('div');
      ziel.className = 'karte'; ziel.id = 'k-' + b.dataset.id;
      const svg = box.querySelector(':scope > svg');   // Vorschau durch die Karte ersetzen, Legende und KML-Link bleiben
      if (svg) svg.replaceWith(ziel); else box.prepend(ziel);
      b.remove();
      ziel.textContent = L.karteLaedt;
      ladeLeaflet(JSON.parse(document.getElementById('leaflet-quelle').textContent))
        .then(() => { ziel.textContent = ''; karte(ziel.id, b.dataset.karte); })
        .catch(() => { ziel.textContent = L.karteFehler; });
    });
  }

  // ------------------------------------------------ Startseite
  async function jsonOderNichts(url) {
    try { const r = await fetch(url, {cache: 'no-cache'}); return r.ok ? r.json() : null; } catch (e) { return null; }
  }
  // cfg = {wurzel (Startseite des Orts), ort, tz, jahre, sat (URL oder null)}
  async function startseite(cfg) {
    TZ = cfg.tz || TZ;
    const fTag = fmt({day: 'numeric', month: 'short'}), fWt = fmt({weekday: 'short'});
    const fZeit = fmt({hour: '2-digit', minute: '2-digit'});
    const heute = nachtISO();                               // laufende Nacht (nach Mitternacht die von gestern Abend)
    const j = +heute.slice(0, 4);
    const pre = cfg.wurzel;
    const daten = (await Promise.all([j, j + 1].filter(x => cfg.jahre.includes(x))
      .map(x => jsonOderNichts(`${pre}${x}/daten/heute_${cfg.ort}_${x}.json`)))).filter(Boolean);
    const hp = id => daten.some(d => d.hoehepunkte.includes(id));
    // Als Nächstes über <Ort>
    const ol = document.getElementById('naechste-liste');
    if (ol) {
      const jetzt = Date.now();
      const kommend = daten.flatMap(d => d.ereignisse.map(e => ({...e, jahr: d.jahr})))
        .filter(e => Date.parse(e.t) > jetzt - 3 * 3600e3 && (e.r >= 0.5 || hp(e.id))).slice(0, 3);
      ol.replaceChildren(...kommend.map(e => {
        const li = document.createElement('li');
        const t = new Date(e.t);
        const uhr = e.typ === 'pla' ? '' : ' ' + fZeit.format(t);       // Planeten: Datum genügt
        const x = e['x' + lang] || '';
        // Meteorstroeme: beste Nacht (Abenddatum n) statt der Uhrzeit des Maximums, die oft am Tag liegt
        const n1 = e.n && new Date(e.n + 'T12:00:00Z'), n2 = n1 && new Date(+n1 + 86400e3);
        // ueber den Monatswechsel beide Daten voll: „31. Juli/1. Aug.“
        const dat = n1 ? `${n1.getUTCMonth() === n2.getUTCMonth() ? n1.getUTCDate() + (lang === 'de' ? '.' : '') : fTag.format(n1)}/${fTag.format(n2)}<small>${L.nacht}</small>`
          : `${fTag.format(t)}<small>${fWt.format(t)}${uhr}</small>`;
        li.innerHTML = `<span class="dat">${dat}</span>` +
          `<span><a class="t" href="${pre}${e.jahr}/${lang === 'en' ? 'en/' : ''}#e-${e.id}">${esc(e[lang])}</a>` +
          `<span class="d">${e.a ? `<span class="chip ${esc(e.a)}">${L.ausr[e.a] || ''}</span>` : ''}${esc(x.length > 140 ?
            x.slice(0, 137).replace(/\s\S*$/, '') + ' …' : x)}</span></span>`;
        return li;
      }));
      if (!kommend.length) ol.innerHTML = `<li>${L.keine}</li>`;
      const alle = document.getElementById('naechste-alle');
      if (alle && kommend.length) {
        alle.href = `${pre}${kommend[0].jahr}/${lang === 'en' ? 'en/' : ''}#ereignisse`;
        alle.textContent = alle.textContent.replace(/\d{4}/, kommend[0].jahr);
      }
    }
    // Heute Nacht
    const h = document.getElementById('heute');
    const n = daten.length && daten[0].jahr === j && daten[0].naechte.find(x => x.d === heute);
    const kopfZeile = () => {
      const morgen = new Date(Date.parse(heute + 'T12:00:00Z') + 86400e3);
      h.querySelector('small').textContent =
        `${fTag.format(new Date(heute + 'T12:00:00Z'))}/${fTag.format(morgen)}, ${cfg.ortname}`;
    };
    if (h && n) {
      kopfZeile();
      const s = [];
      s.push(n.a ? `${L.dunkel} <b>${n.a}–${n.e}</b>` + (n.dh ? `, ${L.davon} <b>${zahl(n.dh, 1)} h ${L.ohneMond}</b>` : '')
        : L.keineDunkel);
      const m = [`${L.mond} ${Math.round(n.m * 100)} % ${L.beleuchtet}`];
      if (n.ma) m.push(L.auf.replace('{}', n.ma));
      if (n.mu) m.push(L.unter.replace('{}', n.mu));
      s.push(m.join(', '));
      if (Array.isArray(n.g)) {                // helle Planeten: wann in dieser Nacht und wo (Richtung in der Fenstermitte)
        const st = x => { const [a, b] = x.split(':').map(Number); const y = a + b / 60; return y < 12 ? y + 24 : y; };
        const dunkelAb = n.a ? st(n.a) - 1 : 21, dunkelBis = n.e ? st(n.e) + 1 : 28;
        // frueheste Fensterbeginne/spaeteste Fensterenden der Nacht = Einbruch bzw. Ende der Beobachtbarkeit
        // (auch im Sommer ohne astronomische Nacht; die Rechnung beginnt um 17 UTC, daher 18/19 Uhr)
        const vs = n.g.map(g => st(g.v)).filter(x => x < 24), bs = n.g.map(g => st(g.b)).filter(x => x > 27);
        const frueh = vs.length ? Math.min(...vs) : dunkelAb, spaet = bs.length ? Math.max(...bs) : dunkelBis;
        const text = g => {
          const v = st(g.v), b = st(g.b), wo = `${L.im} ${richt('', g.az)}`, nm = esc(g[lang]);
          const abends = v <= Math.max(dunkelAb, frueh) + 0.25 || g.v === '18:00' || g.v === '19:00';
          const morgens = b >= Math.min(dunkelBis, spaet) - 0.25;
          if (abends && morgens) return `${nm} ${L.zeit.ganz}`;
          if (abends) return `${nm} ${L.zeit.abend} ${wo} (${L.bis} ${g.b})`;
          // Richtung gilt fuer die Fenstermitte, nicht fuer den Beginn: „ab 21:58, später im SO“
          if (morgens && v < 26) return `${nm} ${L.ab} ${g.v}, ${L.spaeter} ${wo}`;
          if (morgens) return `${nm} ${L.zeit.morgen} ${wo} (${L.ab} ${g.v})`;
          return `${nm} ${g.v}–${g.b} ${wo}`;
        };
        s.push(`${L.planeten}: ` + (n.g.length ? n.g.map(text).join(', ') : L.keinePl));
      } else {
        const pl = lang === 'en' ? n.pe : n.p;
        if (pl && pl.length) s.push(`${L.planeten}: ${pl.map(esc).join(', ')}`);
      }
      h.querySelector('.text').innerHTML = s.join('. ') + '.';
      leiste(h.querySelector('.leiste'), n);
      h.hidden = false;
      if (cfg.wetter) wetter(cfg, h, fZeit, fWt);
      if (cfg.sat) satelliten(cfg, h, fZeit);
    } else if (h && (cfg.sat || cfg.wetter)) {  // ohne Nachtdaten: nur Wetter und Satelliten, solange die Dateien gelten
      const [w, s] = await Promise.all([cfg.wetter ? wetter(cfg, h, fZeit, fWt) : false,
                                        cfg.sat ? satelliten(cfg, h, fZeit) : false]);
      if (w || s) {
        kopfZeile();
        for (const x of h.querySelectorAll('.text, .leiste, .achse, .hilfe')) x.style.display = 'none';
        h.hidden = false;
      }
    }
    const a = document.querySelector(`.jahre a[data-jahr="${j}"]`);
    if (a) { a.classList.add('jetzt'); a.setAttribute('aria-current', 'date'); }
  }

  // Nachtleiste 16 h bis 8 h Ortszeit: Dämmerung/Dunkelheit als Verlauf, Mond als Rahmen
  function leiste(el, n) {
    const h = s => { if (!s) return null; const [a, b] = s.split(':').map(Number); let x = a + b / 60; if (x < 12) x += 24; return x; };
    const p = x => Math.max(0, Math.min(100, (x - 16) / 16 * 100));
    const a = h(n.a), e = h(n.e);
    el.style.background = a ? `linear-gradient(90deg,#f2c46d 0%,#3a4a7a ${p(a - 1.5)}%,#0d1530 ${p(a)}%,` +
      `#0d1530 ${p(e)}%,#3a4a7a ${p(e + 1.5)}%,#f2c46d 100%)` : 'linear-gradient(90deg,#f2c46d,#3a4a7a 50%,#f2c46d)';
    const ma = h(n.ma), mu = h(n.mu);
    const teile = ma != null && mu != null ? (ma < mu ? [[ma, mu]] : [[16, mu], [ma, 32]])
      : ma != null ? [[ma, 32]] : mu != null ? [[16, mu]] : n.m > 0.5 ? [[16, 32]] : [];
    el.replaceChildren(...teile.filter(([x, y]) => y > 16 && x < 32).map(([x, y]) => {
      const d = document.createElement('div'); d.className = 'mond'; d.title = L.mond;
      d.style.left = p(x) + '%'; d.style.width = (p(y) - p(x)) + '%'; return d;
    }));
  }

  // Satelliten-Überflüge (Wyse, /sat/ueberfluege.json). Fehlt die Datei oder ist sie veraltet: nichts zeigen.
  // von/bis: deutsche Richtungen aus der Datei; englisch aus von_az/bis_az (Grad, Nord ueber Ost)
  const RICHT = {de: ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'], en: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']};
  const richt = (txt, az) => typeof az === 'number' ? RICHT[lang][Math.round(((az % 360) + 360) % 360 / 45) % 8]
    : (lang === 'de' ? txt || '' : '');
  // „W → O“; liegen Anfang und Ende unter 30° auseinander: „im O“ ohne Pfeil
  const bahnText = u => {
    const a = richt(u.von, u.von_az), b = richt(u.bis, u.bis_az);
    const eng = typeof u.von_az === 'number' && typeof u.bis_az === 'number'
      ? Math.abs(((u.von_az - u.bis_az) % 360 + 540) % 360 - 180) < 30 : a === b;
    const r = eng ? `${L.im} ${b || a}` : `${a} → ${b}`;
    // Anfang/Ende des sichtbaren Teils: beginn_grund/ende_grund (horizont, schatten, daemmerung); aeltere Dateien: schatten
    const anf = {schatten: L.ausSchatten, daemmerung: L.inDaemmerung}[u.beginn_grund || (u.schatten === 'austritt' ? 'schatten' : '')];
    const end = {schatten: L.schatten, daemmerung: L.verblasst}[u.ende_grund || (u.schatten === 'eintritt' ? 'schatten' : '')];
    return r + `, ${L.max} ${Math.round(u.hoehe_max)}°` + (anf ? `, ${anf}` : '') + (end ? `, ${end}` : '');
  };
  // Beobachtungswetter (Wyse, /sat/wetter.json): Ampel und Satz für die nächsten drei Nächte, direkt unter der
  // Nachtleiste (vor den Satelliten). Fehlt die Datei oder ist sie veraltet: nichts zeigen.
  async function wetter(cfg, h, fZeit, fWt) {
    const box = document.createElement('div');
    const anker = h.querySelector('.hilfe');
    if (anker) anker.after(box); else h.append(box);    // Platz sofort reservieren: Reihenfolge fest
    const d = await jsonOderNichts(cfg.wetter);
    if (!d || !Array.isArray(d.naechte) || !d.gueltig_bis || Date.parse(d.gueltig_bis) < Date.now()) { box.remove(); return false; }
    const naechte = d.naechte.filter(n => Date.parse(n.ende) > Date.now()).slice(0, 3);
    if (!naechte.length) { box.remove(); return false; }
    const zeichen = {gruen: '✓', gelb: '~', rot: '✕'};
    box.innerHTML = `<p style="margin:.8rem 0 .2rem"><b>${L.wetter}</b>` +
      (d.erzeugt ? ` <span class="chip sat">${L.stand} ${fZeit.format(new Date(d.erzeugt))}</span>` : '') + '</p>' +
      naechte.map((n, i) => `<div class="wetter-row"><span class="dat">${i ? esc(fWt.format(new Date(n.beginn)) + '/' + fWt.format(new Date(Date.parse(n.ende) - 3600e3))) : L.heuteN}</span>` +
        `<span class="ampel ${esc(n.ampel)}"><span class="punkt" aria-hidden="true">${zeichen[n.ampel] || ''}</span>` +
        `<span class="sr">${L.ampel[n.ampel] || ''}: </span>${esc(lang === 'en' ? n.satz_en : n.satz_de)}</span>` +
        (n.unsicher ? ` <small class="leise">(${L.unsicher})</small>` : '') + '</div>' +
        // Polarlicht nur, wenn es sich lohnen koennte (gelb/gruen); Satz aus wetter.py: "möglich: Richtung N …"
        (n.polarlicht && (n.polarlicht.ampel === 'gruen' || n.polarlicht.ampel === 'gelb') ?
          `<div class="wetter-row"><span class="dat"></span><span class="ampel ${esc(n.polarlicht.ampel)}"><span class="punkt" aria-hidden="true">${zeichen[n.polarlicht.ampel]}</span>` +
          `${L.polarlicht} ${esc(lang === 'en' ? n.polarlicht.satz_en : n.polarlicht.satz_de)}</span></div>` : '')).join('') +
      // Polarlicht gezeigt: Wolkenhinweis (falls die Wetter-Ampel schlechter ist) und Link zur Erklärung auf /sat/
      (naechte.some(n => n.polarlicht && ['gruen', 'gelb'].includes(n.polarlicht.ampel)) ?
        '<p style="margin:.3rem 0 0;font-size:.85rem">' +
        (naechte.some(n => n.polarlicht && ['gruen', 'gelb'].includes(n.polarlicht.ampel) && n.ampel !== 'gruen') ? esc(L.plWolken) + ' ' : '') +
        `<a href="${esc(cfg.wetterseite.replace(/#.*$/, '#polarlicht'))}">${L.plErkl}</a></p>` : '') +
      `<p style="margin:.3rem 0 0;font-size:.9rem;line-height:2"><a href="${esc(cfg.wetterseite)}">${L.alleWetter}</a>` +
      (cfg.wolkenseite ? `<br><a href="${esc(cfg.wolkenseite)}">${L.wolkenBild}</a>` : '') + '</p>';
    return true;
  }
  async function satelliten(cfg, h, fZeit) {
    const d = await jsonOderNichts(cfg.sat);
    if (!d || !Array.isArray(d.ueberfluege) || !d.gueltig_bis || Date.parse(d.gueltig_bis) < Date.now()) return false;
    const ende = Date.now() + 18 * 3600e3;
    const hell = d.ueberfluege.filter(u => Date.parse(u.max) > Date.now() && Date.parse(u.max) < ende &&
      (u.mag ?? 9) <= 1.5).slice(0, 4);
    if (!hell.length) return false;
    const box = document.createElement('div');
    box.innerHTML = `<p style="margin:.8rem 0 .2rem"><b>${L.sat}</b> <small class="leise">${L.satZeit}</small>` +
      (d.erzeugt ? ` <span class="chip sat">${L.stand} ${fZeit.format(new Date(d.erzeugt))}</span>` : '') + '</p>' +
      hell.map(u => `<div class="sat-row"><span class="dat">${fZeit.format(new Date(u.max))}</span>` +
        `<span>${esc(u.name)}${u.art === 'kette' ? (lang === 'de' ? ' (Kette)' : ' (train)') : ''} · ` +
        `${esc(bahnText(u))}</span>` +
        `<span class="mag">${zahl(u.mag, 1)} mag</span></div>`).join('') +
      `<p style="margin:.4rem 0 0;font-size:.9rem"><a href="${cfg.satseite}">${L.alleSat}</a></p>`;
    h.append(box);
    return true;
  }

  return {filter, kalender, karten, startseite};
})();

// Sprung auf eine Karte (#karte-…, z. B. Link „Karte“ in der Ereignisliste): deren <details> aufklappen
(() => {
  const oeffne = () => {
    const id = decodeURIComponent(location.hash.slice(1));
    const z = id.startsWith('karte-') && document.getElementById(id);
    if (z && z.tagName === 'DETAILS' && !z.open) { z.open = true; z.scrollIntoView(); }
  };
  addEventListener('hashchange', oeffne);
  oeffne();
})();

// Kartenvorschau: Land (Natural Earth 1:110 Mio., land110.json) erst beim Aufklappen einzeichnen,
// gleiche Plattkarte und gleicher Ausschnitt wie die Pfade (data-box = lon0 lon1 lat0 lat1)
(() => {
  const svgs = [...document.querySelectorAll('svg[data-land]')];
  if (!svgs.length) return;
  let land = null;
  const zeichne = async svg => {
    if (svg.dataset.fertig) return;
    svg.dataset.fertig = '1';
    try {
      land = land || fetch(svg.dataset.land).then(r => r.json());
      const d = await land;
      const [x0, x1, y0, y1] = svg.dataset.box.split(' ').map(Number);
      const W = svg.viewBox.baseVal.width, H = svg.viewBox.baseVal.height;
      let pfad = '';
      for (const r of d.ringe) {
        for (const off of [-360, 0, 360]) {        // Ausschnitte ueber die Datumsgrenze
          let lo = 1e9, hi = -1e9;
          for (let i = 0; i < r.length; i += 2) { lo = Math.min(lo, r[i] + off); hi = Math.max(hi, r[i] + off); }
          if (hi < x0 || lo > x1) continue;
          for (let i = 0; i < r.length; i += 2)
            pfad += (i ? 'L' : 'M') + ((r[i] + off - x0) / (x1 - x0) * W).toFixed(1) + ',' +
                    ((y1 - r[i + 1]) / (y1 - y0) * H).toFixed(1);
          pfad += 'Z';
        }
      }
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', pfad);
      svg.querySelector('.land').appendChild(p);
    } catch (e) { svg.dataset.fertig = ''; }
  };
  // Beschriftungen nach dem Rendern pruefen: make_site setzt sie mit Desktop-Schriftgroesse frei, am Handy ist die
  // Schrift ~2,2x so gross. Vorrang: Ort, dann Werte (Dauer vor Bedeckung), dann geografische Namen; was ein schon
  // gesetztes Feld beruehrt, wird ausgeblendet.
  // Werte, deren erste Stelle kollidiert, duerfen an ihrer zweiten Stelle (Klasse zwei, am Handy sonst ausgeblendet)
  // erscheinen, wenn dort Platz ist.
  const pruefe = svg => {
    const texte = [...svg.querySelectorAll('.ort text, text.wert, text.geo')];
    for (const t of texte) { t.style.visibility = ''; if (t.classList.contains('zwei')) t.style.display = ''; }
    const rang = t => t.closest('.ort') ? 0 : t.classList.contains('dauer') ? 1 : t.classList.contains('wert') ? 2 : 3;
    texte.sort((a, b) => rang(a) - rang(b));
    const fest = [], fehlt = new Set(), da = new Set();
    const passt = t => {
      let b;
      try { b = t.getBBox(); } catch (e) { return true; }
      if (!b.width) return true;
      const rand = b.height * .12;
      const k = {x0: b.x - rand, x1: b.x + b.width + rand, y0: b.y, y1: b.y + b.height};
      if (fest.some(f => k.x0 < f.x1 && k.x1 > f.x0 && k.y0 < f.y1 && k.y1 > f.y0)) return false;
      fest.push(k);
      return true;
    };
    const reserve = [];
    for (const t of texte) {
      if (getComputedStyle(t).display === 'none') { if (t.classList.contains('wert')) reserve.push(t); continue; }
      if (passt(t)) da.add(t.textContent);
      else { t.style.visibility = 'hidden'; fehlt.add(t.textContent); }
    }
    // zuerst Ersatz fuer ausgeblendete Werte, dann die am Handy weggelassenen geraden Minuten, wo Platz ist
    for (const nur of [t => fehlt.has(t.textContent), t => t.classList.contains('dauer')]) {
      for (const t of reserve) {
        const n = t.textContent;
        if (da.has(n) || !nur(t)) continue;
        t.style.display = 'inline';
        if (passt(t)) da.add(n); else t.style.display = '';
      }
    }
  };
  const handy = matchMedia('(max-width:600px)');
  handy.addEventListener('change', () => svgs.forEach(s => { const d = s.closest('details'); if (!d || d.open) pruefe(s); }));
  for (const svg of svgs) {
    const det = svg.closest('details');
    if (!det || det.open) { zeichne(svg); pruefe(svg); }
    else det.addEventListener('toggle', () => { if (det.open) { zeichne(svg); pruefe(svg); } });
  }
})();

// Navigation "Planeten": auf die interaktive Sichtbarkeit des laufenden Jahres zeigen (gebaut ist das Baujahr)
(() => {
  const a = document.querySelector('nav.kopfnav a[data-planeten]');
  if (!a) return;
  const [von, bis] = a.dataset.planeten.split(' ').map(Number);
  const j = Math.min(bis, Math.max(von, new Date().getFullYear()));
  a.setAttribute('href', a.getAttribute('href').replace(/(^|\/)\d{4}\//, `$1${j}/`));
})();
