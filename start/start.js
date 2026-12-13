// Year in the Sky – Startseite: naechstes grosses Ereignis waehlen (erstes, das noch nicht vorbei ist), Countdown in
// Tagen, „Danach“-Zeile; Heute-Nacht-Block ordnen (Wetter vor der Leiste, Satelliten knapp). Ohne JS bleibt der
// beim Bau aktuelle Held stehen.
'use strict';
(() => {
  const de = document.documentElement.lang !== 'en';
  const T = de
    ? {jetzt: 'Jetzt', heuteN: 'Heute Nacht', heute: 'Heute', morgenN: 'Morgen Nacht', morgen: 'Morgen',
       in: n => `In ${n} Tagen`, danach: 'Danach'}
    : {jetzt: 'Now', heuteN: 'Tonight', heute: 'Today', morgenN: 'Tomorrow night', morgen: 'Tomorrow',
       in: n => `In ${n} days`, danach: 'Next'};
  const held = document.getElementById('held');
  if (held) {
    const tz = held.dataset.tz || 'Europe/Berlin';
    const tagAmOrt = d => new Intl.DateTimeFormat('sv-SE', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit'}).format(d);
    const tage = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5);
    const jetzt = Date.now(), heute = tagAmOrt(new Date());
    const ks = [...held.querySelectorAll('.held-k')];
    const offen = ks.filter(k => Date.parse(k.dataset.bis) > jetzt);
    const zaehler = k => {
      const d = tage(k.dataset.tag, heute), n = 'nacht' in k.dataset;
      if (d < 0) return T.jetzt;
      if (d === 0) return n ? T.heuteN : T.heute;
      if (d === 1) return n ? T.morgenN : T.morgen;
      return d <= 99 ? T.in(d) : null;
    };
    if (!offen.length) held.hidden = true;
    else {
      const k = offen[0];
      ks.forEach(x => { x.hidden = x !== k; });
      const c = zaehler(k);
      if (c) k.querySelector('.held-count').textContent = c;
      const n = offen[1], p = held.querySelector('.held-danach');
      if (n && p) {
        const a = n.querySelector('h2 a');
        const c2 = zaehler(n);
        p.innerHTML = `${T.danach}: <a href="${a.getAttribute('href')}"></a> · ${n.dataset.wann.replace(/[<>&]/g, '')}` +
          (c2 ? ` (${c2.charAt(0).toLowerCase() + c2.slice(1)})` : '');
        p.querySelector('a').textContent = n.dataset.name;
        p.hidden = false;
      }
      // Geminiden-Hinweis weiter unten doppelt sich mit dem Held: dann ausblenden
      const gem = document.getElementById('gem-start');
      if (gem && k.querySelector('a[href*="#geminiden"]')) gem.hidden = true;
    }
  }
  // Heute-Nacht-Block: Kaesten aus seite.js (Wetter, Satelliten) per Klasse kennzeichnen, die Reihenfolge macht start.css
  const h = document.getElementById('heute');
  if (h) {
    const ordne = () => {
      for (const d of h.querySelectorAll(':scope > div:not([class])')) {
        if (d.querySelector('.wetter-row')) d.className = 'w-box';
        else if (d.querySelector('.sat-row')) d.className = 's-box';
      }
      // Wolken-Ampel der heutigen Nacht auch im Held, wenn der Held heute Nacht gilt
      const a = h.querySelector('.w-box .wetter-row .ampel');
      const k = held && [...held.querySelectorAll('.held-k')].find(x => !x.hidden);
      const c = k && k.querySelector('.held-count');
      if (a && k && !k.querySelector('.c-wetter') && c && [T.jetzt, T.heuteN, T.heute].includes(c.textContent)) {
        const li = document.createElement('li');
        li.className = 'c-wetter ' + [...a.classList].filter(x => x !== 'ampel').join(' ');
        li.textContent = (de ? 'Wetter: ' : 'Weather: ') + a.textContent.replace(/^[✓~✕]\s*/, '').replace(/^\S+: /, '').trim();
        li.title = de ? 'Beobachtungswetter für Kiel (DWD ICON)' : 'Observing weather for Kiel (DWD ICON)';
        k.querySelector('.held-chips').prepend(li);
      }
    };
    ordne();
    new MutationObserver(ordne).observe(h, {childList: true, subtree: true});
  }
})();
