/* Himmelswache: Ereignisse aus /sat/wache.json (tools/sat/wache.py). #wache = ganze Seite, #wache-kurz = Hinweis auf der Startseite.
   ?bild=<Kennung> zeigt nur das Bild fuer Posts. */
(async () => {
  const box = document.getElementById('wache') || document.getElementById('wache-kurz'); if (!box) return;
  const kurz = box.id === 'wache-kurz', L = box.dataset.lang === 'de' ? 'de' : 'en', de = L === 'de', S = (a, b) => de ? a : b;
  const loc = de ? 'de-DE' : 'en-GB', zone = de ? 'Europe/Berlin' : 'UTC';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const zeit = t => new Date(t).toLocaleString(loc, { timeZone: zone, day: 'numeric', month: 'long', year: 'numeric', hour: de ? 'numeric' : '2-digit', minute: '2-digit' }) + S(' Uhr', ' UTC');
  const STATUS = { unbestaetigt: S('Noch nicht bestätigt', 'Not yet confirmed'), vorlaeufig: S('Vorläufig', 'Preliminary'), vorhersage: S('Vorhersage', 'Forecast'), bestaetigt: S('Gemeldet von', 'Reported by'), entwarnung: S('Entwarnung', 'All clear') };
  const karte = e => {
    const [b0, l0] = e.mitte, p = e.punkte || [], eng = p.length < 2, rund = x => Math.round(x * 10) / 10;
    const B = eng ? 110 : 150, H = B * .56, oben = Math.max(-90 + H, Math.min(90, b0 + H / 2)), links = l0 - B / 2, f = 900 / B;
    const X = l => { let d = ((l - l0 + 540) % 360) - 180; return rund((d + B / 2) * f); }, Y = b => rund((oben - b) * f);
    const erde = [-360, 0, 360].map(o => `<image href="${esc(box.dataset.erde)}" x="${rund((-180 + o - links) * f)}" y="${rund((oben - 90) * f)}" width="${360 * f}" height="${180 * f}" preserveAspectRatio="none"/>`).join('');
    let netz = ''; for (let b = -75; b < 90; b += 15) if (b < oben - 3 && b > oben - H + 3) netz += `<path d="M0 ${Y(b)}H900"/><text x="10" y="${Y(b) - 6}">${Math.abs(b)}° ${b < 0 ? 'S' : b > 0 ? 'N' : ''}</text>`;
    const pkt = eng ? '' : p.map(q => `<circle cx="${X(q[1])}" cy="${Y(q[0])}" r="3.6"/>`).join('');
    return `<svg viewBox="0 0 900 504" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(eng ? S('Karte mit dem Ort des Ereignisses', 'Map showing the location of the event') : S('Karte mit den möglichen Eintrittsorten', 'Map showing the possible entry points'))}"><g style="filter:brightness(1.25)">${erde}</g>
      <g class="w-netz">${netz}</g><g class="w-pkt">${pkt}</g>${eng ? `<circle cx="${X(l0)}" cy="${Y(b0)}" r="26" class="w-ring"/><circle cx="${X(l0)}" cy="${Y(b0)}" r="8" fill="#ffc35a"/>` : ''}</svg>
      <p>${eng ? S('Ort laut Meldung', 'Location as reported') : S('Orange: mögliche Eintrittsorte aus der Bahnrechnung', 'Orange: possible entry points from the orbit computation')}</p>`;
  };
  const skala = e => {
    const { art, wert } = e.skala;
    if (art === 'g' || art === 'torino') {
      const n = art === 'g' ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], w = 840 / n.length, farbe = art === 'g' ? ['#4f9d5b', '#c9b13a', '#e08a2c', '#d8492e', '#b3205c'] : ['#9aa6bf', '#4f9d5b', '#c9b13a', '#c9b13a', '#c9b13a', '#e08a2c', '#e08a2c', '#e08a2c', '#d8492e', '#d8492e', '#d8492e'];
      return `<svg viewBox="0 0 900 400" role="img" aria-label="${S('Skala, Stufe ', 'Scale, level ')}${art === 'g' ? 'G' : ''}${wert}">` + n.map((k, i) => { const an = k === wert, h = an ? 190 : 110; return `<rect x="${30 + i * w + 4}" y="${300 - h}" width="${w - 8}" height="${h}" rx="8" fill="${farbe[i]}" opacity="${an ? 1 : .32}"/><text x="${30 + (i + .5) * w}" y="${an ? 225 : 262}" text-anchor="middle" style="font-size:${an ? 62 : 32}px;font-weight:700;fill:#fff;opacity:${an ? 1 : .7}">${art === 'g' ? 'G' : ''}${k}</text>`; }).join('')
        + `<text x="34" y="345">${art === 'g' ? S('schwach', 'minor') : S('kein Risiko', 'no hazard')}</text><text x="866" y="345" text-anchor="end">${art === 'g' ? S('extrem', 'extreme') : S('sicherer Einschlag, weltweite Folgen', 'certain impact, global effects')}</text></svg><p>${art === 'g' ? S('NOAA-Skala für Magnetstürme', 'NOAA scale for geomagnetic storms') : S('Torino-Skala für das Einschlagsrisiko', 'Torino Scale for impact hazard')}</p>`;
    }
    if (art === 'mag') {
      const X = m => 860 - (Math.max(-2, Math.min(12, m)) + 2) / 14 * 820, z = (m, t, y) => `<path d="M${X(m)} 210V${y + 8}" stroke="#a9b6d3" stroke-dasharray="4 5"/><text x="${X(m)}" y="${y}" text-anchor="middle">${t}</text>`;
      return `<svg viewBox="0 0 900 400" role="img" aria-label="${S('Helligkeitsskala, Größe ', 'Brightness scale, magnitude ')}${wert}"><defs><linearGradient id="w-h"><stop offset="0" stop-color="#1b2747"/><stop offset="1" stop-color="#fff3cf"/></linearGradient></defs>
        <rect x="40" y="210" width="820" height="34" rx="17" fill="url(#w-h)"/>${z(6, S('mit bloßem Auge', 'naked eye'), 170)}${z(9.5, S('Fernglas', 'binoculars'), 130)}${z(2, S('Polarstern', 'Polaris'), 130)}${z(-1.5, 'Sirius', 170)}
        <circle cx="${X(wert)}" cy="227" r="22" fill="#ffc35a" stroke="#0a1124" stroke-width="5"/><text x="${X(wert)}" y="315" text-anchor="middle" style="font-size:48px;font-weight:700;fill:#ffcb7d">${wert.toLocaleString(loc, { minimumFractionDigits: 1 })}</text><text x="40" y="375">${S('schwach', 'faint')}</text><text x="860" y="375" text-anchor="end">${S('hell', 'bright')}</text></svg><p>${S('Helligkeit in Größenklassen', 'Brightness in magnitudes')}</p>`;
    }
    return `<svg viewBox="0 0 900 400" role="img" aria-label="${S('Schema: offene Bahn an der Sonne vorbei', 'Diagram: open orbit past the Sun')}"><ellipse cx="520" cy="200" rx="190" ry="120" fill="none" stroke="#6f83b5" stroke-width="3" stroke-dasharray="8 8"/><path d="M60 30C420 130 420 270 60 370" fill="none" stroke="#ffb547" stroke-width="6"/><circle cx="390" cy="200" r="20" fill="#ffe08a"/>
      <text x="390" y="250" text-anchor="middle">${S('Sonne', 'Sun')}</text><text x="720" y="205">${S('geschlossen', 'closed')}</text><text x="86" y="205" style="fill:#ffcb7d">${S('offen', 'open')}</text></svg><p>${S('Schema, nicht maßstäblich', 'Diagram, not to scale')}</p>`;
  };
  const bild = e => e.mitte && e.punkte && e.punkte.length ? karte(e) : e.skala ? skala(e) : '';
  const status = e => STATUS[e.status] ? STATUS[e.status] + (e.status === 'bestaetigt' ? ' ' + e.quelle.name : '') : '';
  let d;
  try {
    const r = await fetch(box.dataset.quelle + '?t=' + Math.floor(Date.now() / 3e5)); if (!r.ok) throw new Error(r.status);
    d = await r.json(); if (d.v !== 1 || !Array.isArray(d.ereignisse)) throw new Error('Format');
  } catch (f) {
    if (!kurz) box.innerHTML = `<p>${S('Die Meldungen lassen sich gerade nicht laden.', 'The reports cannot be loaded right now.')}</p>`;
    return;
  }
  const alle = d.ereignisse.filter(e => e.titel && e.kurz && /^https:\/\//.test(e.quelle.url));
  if (kurz) {
    const e = alle.find(x => Date.now() - Date.parse(x.meldung) < 72 * 36e5); if (!e) return;
    box.innerHTML = `<p class="w-s">${S('Aktuelle Meldung', 'Latest report')} · ${esc(status(e))}</p><h2><a href="${esc(box.dataset.seite)}#${encodeURIComponent(e.id)}">${esc(e.titel[L])}</a></h2><p>${esc(e.kurz[L])}</p>`;
    box.hidden = false; return;
  }
  const nur = new URLSearchParams(location.search).get('bild');
  if (nur) {
    const e = alle.find(x => x.id === nur); if (!e) return;
    document.body.className = 'w-bild';
    document.body.innerHTML = `<div class="w-kopf"><p class="w-s">${esc(status(e))}</p><h1>${esc(e.titel[L])}</h1></div><div class="w-graf">${bild(e)}</div><p class="w-fuss"><b>year-in-the-sky.github.io</b><span>${S('Daten: ', 'Data: ')}${esc(e.quelle.name)}</span></p>`;
    const q = document.querySelector('image')?.getAttribute('href');
    if (q) await new Promise(f => { const p = new Image(); p.onload = p.onerror = f; p.src = q; });
    document.documentElement.dataset.fertig = '1'; return;
  }
  box.innerHTML = alle.length ? alle.map(e => `<article id="${esc(e.id)}" class="w-e"><p class="w-s w-${esc(e.status)}">${esc(status(e))}</p><h2>${esc(e.titel[L])}</h2><p class="w-k">${esc(e.kurz[L])}</p>${bild(e) ? `<div class="w-graf">${bild(e)}</div>` : ''}${(e.absatz || []).map(a => `<p>${esc(a[L])}</p>`).join('')}
    <p class="leise">${S('Stand: ', 'As of ')}${zeit(e.stand)}. ${S('Quelle: ', 'Source: ')}<a href="${esc(e.quelle.url)}">${esc(e.quelle.name)}</a></p></article>`).join('')
    : `<p class="flaeche">${S('Zurzeit gibt es keine außergewöhnliche Meldung.', 'There is no exceptional report at the moment.')}</p>`;
  if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
})();
