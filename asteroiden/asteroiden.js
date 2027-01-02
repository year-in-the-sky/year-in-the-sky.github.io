/* /asteroiden/: nahe Vorbeifluege aus /sat/asteroiden.json (tools/sat/asteroiden.py). ?bild=<Name> zeigt nur das Bild (Posts). */
(async () => {
  const box = document.getElementById('ast'); if (!box) return;
  const de = box.dataset.lang === 'de', S = (a, b) => de ? a : b, zone = de ? 'Europe/Berlin' : 'UTC', loc = de ? 'de-DE' : 'en-GB';
  const el = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const zahl = (x, n = 0) => x.toLocaleString(loc, { minimumFractionDigits: n, maximumFractionDigits: n });
  const tagvon = t => new Date(t).toLocaleDateString('en-CA', { timeZone: zone });
  const datum = (t, jahr) => new Date(t).toLocaleDateString(loc, { timeZone: zone, day: 'numeric', month: 'long', ...(jahr ? { year: 'numeric' } : {}) });
  const uhr = t => new Date(t).toLocaleTimeString(loc, { timeZone: zone, hour: de ? 'numeric' : '2-digit', minute: '2-digit' });
  const zoneKurz = t => de ? (/\+2/.test(new Date(t).toLocaleTimeString('en-GB', { timeZone: zone, timeZoneName: 'shortOffset' })) ? 'MESZ' : 'MEZ') : 'UTC';
  const wann = (x, jahr) => x.pm > 720 ? S('um den ', 'around ') + datum(x.t, jahr)
    : datum(x.t, jahr) + ', ' + (x.pm == null || x.pm > 10 ? S('etwa ', 'about ') : '') + uhr(x.t) + S(' Uhr', '');
  const rund = d => d >= 100 ? Math.round(d / 10) * 10 : d >= 10 ? Math.round(d) : Math.round(d * 10) / 10;
  const meter = x => { if (!x.d) return S('unbekannt', 'unknown'); const [a, b] = x.d.map(rund); return zahl(a, a < 10 && a % 1 ? 1 : 0) + '–' + zahl(b, b < 10 && b % 1 ? 1 : 0) + ' m'; };
  const km = x => zahl(Math.round(x.km / 1000) * 1000) + ' km';
  const mond = x => x.ld < 1 ? Math.round(x.ld * 100) + S(' % der Mondentfernung', '% of the Moon’s distance') : zahl(x.ld, 1) + S(' Mondentfernungen', ' lunar distances');
  const erst = x => {
    if (!x.erst) return '';
    const n = Math.round((Date.parse(x.t.slice(0, 10)) - Date.parse(x.erst)) / 864e5);
    return n < 0 ? S('erst danach', 'only afterwards') : n === 0 ? S('am selben Tag', 'on the same day') : n === 1 ? S('am Tag davor', 'the day before')
      : n < 60 ? S(n + ' Tage davor', n + ' days before') : S('seit ', 'since ') + x.erst.slice(0, 4);
  };
  const karte = x => {
    const R = 190, cx = 300, cy = 240, y = cy - Math.min(x.ld, 1.1) * R, eng = x.ld < .2;
    const svg = `<svg viewBox="0 0 600 480" role="img" aria-label="${esc(S(`Schema: ${x.name} passiert die Erde in ${Math.round(x.ld * 100)} Prozent der Mondentfernung`, `Diagram: ${x.name} passes the Earth at ${Math.round(x.ld * 100)} percent of the Moon's distance`))}">
      <defs><radialGradient id="ast-g"><stop offset="0" stop-color="#8fd0ff"/><stop offset=".55" stop-color="#2f7fe0"/><stop offset="1" stop-color="#2f7fe0" stop-opacity="0"/></radialGradient></defs>
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="#14203c" fill-opacity=".55" stroke="#8796b8" stroke-width="1.6" stroke-dasharray="7 7"/>
      <circle cx="${cx + R * Math.cos(.7)}" cy="${cy + R * Math.sin(.7)}" r="9" fill="#d5d9e2"/><text x="${cx + R * Math.cos(.7) + 16}" y="${cy + R * Math.sin(.7) + 22}" class="l">${S('Mond', 'Moon')}</text>
      <circle cx="${cx}" cy="${cy}" r="20" fill="url(#ast-g)"/><circle cx="${cx}" cy="${cy}" r="5" fill="#bfe4ff"/><text x="${cx}" y="${cy + 40}" text-anchor="middle" class="l">${S('Erde', 'Earth')}</text>
      <path d="M20 ${y}H572" stroke="#ffb547" stroke-width="3"/><path d="M584 ${y}l-16 -8v16z" fill="#ffb547"/>
      ${eng ? '' : `<path d="M${cx} ${y}V${cy - 8}" stroke="#dfe7f7" stroke-width="1.6" stroke-dasharray="3 5"/>`}
      <circle cx="${cx}" cy="${y}" r="7" fill="#fff"/><text x="${cx}" y="${y - 18}" text-anchor="middle" class="k">${km(x)}</text></svg>`;
    return `<div class="ast-karte"><div class="ast-info"><p class="ast-o">${S('Asteroid', 'Asteroid')}</p><p class="ast-n">${esc(x.name)}</p><p class="ast-w">${wann(x, 1)}${x.pm > 720 ? '' : ' ' + zoneKurz(x.t)}</p>
      <dl><div><dt>${S('Abstand', 'Distance')}</dt><dd>${km(x)}<small>${mond(x)}</small></dd></div><div><dt>${S('Größe, geschätzt', 'Estimated size')}</dt><dd>${meter(x)}</dd></div>
      <div><dt>${S('Tempo', 'Speed')}</dt><dd>${zahl(x.v, 1)} km/s</dd></div>${erst(x) ? `<div><dt>${S('Zuerst beobachtet', 'First observed')}</dt><dd>${erst(x)}</dd></div>` : ''}</dl></div>
      <div class="ast-schema">${svg}<p>${S('Abstand maßstäblich, Richtung schematisch', 'Distance to scale, direction schematic')}</p></div></div>`;
  };
  const tabelle = (l, mitErst) => `<table class="ast-t"><thead><tr><th>${S('Name', 'Name')}</th><th>${S('Größte Nähe', 'Closest')} (${de ? 'MEZ/MESZ' : 'UTC'})</th><th>${S('Abstand', 'Distance')}</th><th>${S('Größe', 'Size')}</th><th>${S('Tempo', 'Speed')}</th>${mitErst ? `<th>${S('Zuerst beobachtet', 'First observed')}</th>` : ''}</tr></thead><tbody>`
    + l.map(x => `<tr><th scope="row"><a href="https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?des=${encodeURIComponent(x.des)}">${esc(x.name)}</a></th><td>${wann(x)}</td><td data-l="${S('Abstand', 'Distance')}">${km(x)}<small>${mond(x)}</small></td>`
      + `<td data-l="${S('Größe', 'Size')}">${meter(x)}</td><td data-l="${S('Tempo', 'Speed')}">${zahl(x.v, 1)} km/s</td>${mitErst ? `<td data-l="${S('Zuerst beobachtet', 'First observed')}">${erst(x) || '–'}</td>` : ''}</tr>`).join('') + '</tbody></table>';
  let d;
  try {
    const r = await fetch(box.dataset.quelle + '?t=' + Math.floor(Date.now() / 6e5)); if (!r.ok) throw new Error(r.status);
    d = await r.json(); if (d.v !== 1 || !Array.isArray(d.vorbei) || !Array.isArray(d.kommt)) throw new Error('Format');
  } catch (e) {
    box.innerHTML = '<p>' + S('Die Liste lässt sich gerade nicht laden. Die Originaldaten stehen bei der <a href="https://cneos.jpl.nasa.gov/ca/">NASA</a>.', 'The list cannot be loaded right now. The original data are at <a href="https://cneos.jpl.nasa.gov/ca/">NASA</a>.') + '</p>';
    return;
  }
  const jetzt = Date.now(), alle = [...d.vorbei, ...d.kommt], nah = alle.filter(x => x.ld < 1);
  const nurBild = new URLSearchParams(location.search).get('bild');
  if (nurBild) {
    const x = alle.find(y => y.des === nurBild); if (!x) return;
    document.body.className = 'ast-bild'; document.body.innerHTML = karte(x) + '<p class="ast-marke">year-in-the-sky.github.io</p>'; document.documentElement.dataset.fertig = '1';
    return;
  }
  const heute = nah.filter(x => tagvon(x.t) === tagvon(jetzt) && !(x.pm > 720)).sort((a, b) => a.ld - b.ld);
  const offen = nah.filter(x => x.pm > 720 && Math.abs(Date.parse(x.t) - jetzt) < x.pm * 6e4 + 864e5);
  const vorbei = nah.filter(x => Date.parse(x.t) <= jetzt).sort((a, b) => b.t.localeCompare(a.t));
  const kommt = alle.filter(x => Date.parse(x.t) > jetzt).sort((a, b) => a.t.localeCompare(b.t));
  const haupt = heute[0] || vorbei[0];
  const alt = jetzt - Date.parse(d.erzeugt) > 36 * 36e5;
  el('ast-heute').innerHTML = `<b>${S('Heute', 'Today')}, ${datum(jetzt)}:</b> ` + (alt ? S('Die Daten sind gerade nicht aktuell.', 'The data are currently out of date.')
    : heute.length ? (heute.length === 1 ? S('Ein bekannter Asteroid kommt', 'One known asteroid comes') : heute.length + S(' bekannte Asteroiden kommen', ' known asteroids come')) + S(' näher als der Mond: ', ' closer than the Moon: ') + heute.map(x => `${esc(x.name)} (${uhr(x.t)}${S(' Uhr', '')}, ${km(x)})`).join(', ') + '.'
      : offen.length ? S('Der genaue Zeitpunkt ist noch unsicher bei ', 'The exact time is still uncertain for ') + offen.map(x => esc(x.name)).join(', ') + '.'
      : S('Kein bekannter Asteroid kommt näher als der Mond.', 'No known asteroid comes closer than the Moon.') + (haupt ? S(' Zuletzt war es ', ' The latest was ') + `${esc(haupt.name)}${S(' am ', ' on ')}${datum(haupt.t)}.` : ''));
  el('ast-karte').innerHTML = haupt ? karte(haupt) : '';
  el('ast-vorbei').innerHTML = vorbei.length ? tabelle(vorbei, 1) : '<p>' + S('In den letzten 30 Tagen ist keiner bekannt geworden.', 'None known in the past 30 days.') + '</p>';
  el('ast-kommt').innerHTML = kommt.length ? tabelle(kommt, 0) : '<p>' + S('Zurzeit ist keiner angekündigt.', 'None announced at present.') + '</p>';
  el('ast-stand').textContent = S('Stand: ', 'As of ') + datum(d.erzeugt, 1) + ', ' + uhr(d.erzeugt) + S(' Uhr', ' UTC');
  for (const s of box.querySelectorAll('[hidden]')) s.hidden = false;
})();
