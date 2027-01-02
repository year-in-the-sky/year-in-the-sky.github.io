// Animation: Anflug und wahrscheinlicher Einschlag von C4755C1. Bahn gerechnet aus vier MPC-Messungen und dem GOES-18-Blitz.
// Raum: erdfestes System zum Zeitpunkt t=0 eingefroren, Einheit Erdradius; die Erde dreht sich darin mit w.
(async () => {
  const weg = () => { const b = document.getElementById('einschlag'); if (b) for (const e of [b.previousElementSibling, b, b.nextElementSibling]) if (e) e.hidden = true; };
  try {
  const box = document.getElementById('einschlag'); if (!box) return;
  if (!document.createElement('canvas').getContext('webgl')) return weg();
  if (window.IntersectionObserver && !box.dataset.sofort) await new Promise(ja => { const o = new IntersectionObserver(e => { if (e.some(z => z.isIntersecting)) { o.disconnect(); ja(); } }, { rootMargin: '600px' }); o.observe(box); });
  const en = box.dataset.lang === 'en', basis = box.dataset.basis || '', T = (d, e) => en ? e : d;
  const D = await (await fetch(basis + 'anim.json?v=' + (box.dataset.v || ''))).json(), RE = 6371, tb = D.tb, T0 = Date.parse(D.t0);

  box.innerHTML = `<div class="ei-buehne"><canvas class="ei-gl"></canvas><canvas class="ei-2d" role="img" aria-label="${T('Animation eines möglichen Ablaufs: Der Asteroid C4755C1 nähert sich der Erde und verglüht nördlich von Hawaii.', 'Animation of a possible course of events: asteroid C4755C1 approaches the Earth and burns up north of Hawaii.')}"></canvas><div class="ei-zeit"></div><p class="ei-text"></p></div>
<div class="ei-leiste"><button type="button" class="ei-play"></button><input type="range" min="0" max="1000" value="0" aria-label="${T('Zeitpunkt der Animation', 'Position in the animation')}"></div>`;

  const q = s => box.querySelector(s), c1 = q('.ei-gl'), c2 = q('.ei-2d'), x = c2.getContext('2d'), knopf = q('.ei-play'), regler = q('input'), zeit = q('.ei-zeit'), text = q('.ei-text');
  const V = { p: (a, b) => a.map((v, i) => v + b[i]), m: (a, b) => a.map((v, i) => v - b[i]), s: (a, k) => a.map(v => v * k), d: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    x: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], n: a => V.s(a, 1 / Math.hypot(...a)), l: (a, b, k) => a.map((v, i) => v + (b[i] - v) * k) };
  const B = D.bahn.map(z => ({ t: z[0], r: [z[1] / RE, z[2] / RE, z[3] / RE], h: z[4] }));
  const rad = Math.PI / 180, ort = (b, l, t, h = 0) => { const a = l * rad + D.w * t, c = Math.cos(b * rad) * (1 + h); return [c * Math.cos(a), c * Math.sin(a), Math.sin(b * rad) * (1 + h)]; };
  const weich = k => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
  function bei(t) { let i = 1; while (i < B.length - 1 && B[i].t < t) i++; const a = B[i - 1], b = B[i], k = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))); return { r: V.l(a.r, b.r, k), h: a.h + (b.h - a.h) * k, v: Math.hypot(...V.m(b.r, a.r)) * RE / (b.t - a.t) }; }
  // Abschnitte: [Dauer s, Zeit von, Zeit bis, Text]
  const AB = [[3, 0, 720, T('Entdeckung: vier Aufnahmen in zehn Minuten. Der Asteroid ist rund 72.000 km über der Erde.', 'Discovery: four images in ten minutes. The asteroid is about 72,000 km above the Earth.')],
    [8, 720, tb - 420, T('Von der Entdeckung bis zum Blitz vergehen nur rund eindreiviertel Stunden.', 'Only about an hour and three quarters pass between discovery and flash.')],
    [6, tb - 420, tb - 12, T('Orange: mögliche Eintrittsorte aus 977 Bahnen, Datenstand 8:35 Uhr.', 'Orange: possible entry points from 977 orbits, using data as of 07:35 UTC.')],
    [5, tb - 12, tb, T('Eintritt in die Atmosphäre mit etwa 15 km/s, rund 54.000 km/h.', 'Entry into the atmosphere at about 15 km/s, roughly 54,000 km/h.')],
    [4, tb, tb + 4, T('Der Satellit GOES-18 sieht einen Blitz von 0,6 Sekunden, hier verlangsamt.', 'The GOES-18 satellite sees a 0.6-second flash, slowed down here.')],
    [8, tb + 4, tb + 6700, T('Infraschall breitet sich aus und passt zu Signalen auf Hawaii und Midway.', 'Infrasound spreads out and matches signals on Hawaii and Midway.')],
    [3, tb + 6700, tb + 6700, T('Sehr wahrscheinlich, aber noch nicht amtlich bestätigt.', 'Very probable, but not yet officially confirmed.')]];
  const GES = AB.reduce((s, a) => s + a[0], 0);
  const wo = s => { let i = 0; while (i < AB.length - 1 && s > AB[i][0]) { s -= AB[i][0]; i++; } const k = Math.min(1, s / AB[i][0]); return { i, k, t: AB[i][1] + (AB[i][2] - AB[i][1]) * k }; };
  // Kamera
  const dir0 = V.n(B[0].r), seite = V.n(V.p(V.x(dir0, [0, 0, 1]), [0, 0, .35])), bl = D.blitz;
  function kamera(s, t) {
    const hoch = innerWidth && c2.width < c2.height * 1.15, a = bei(Math.min(t, tb));
    const fern = Math.max(hoch ? 9 : 6, Math.hypot(...a.r) * (hoch ? 2.1 : 1.25)), zielF = V.s(a.r, .5);
    const k = weich((s - 9.5) / 7), site = ort(bl[0], bl[1], t), sued = ort(hoch ? 12 : 8, hoch ? -163 : -157, t);
    const richt = V.n(V.l(seite, sued, k)), ab = Math.exp(Math.log(fern) * (1 - k) + Math.log(hoch ? 2.15 : 1.35) * k);
    const ziel = V.l(zielF, V.l(ort(25, -163, t), site, 0), k), auge = V.p(ziel, V.s(richt, ab * (1 - k) + k * (hoch ? 1.05 : .75)));
    const f = V.n(V.m(ziel, auge)), r = V.n(V.x(f, [0, 0, 1])); return { auge, f, r, u: V.x(r, f) };
  }
  const gl = c1.getContext('webgl', { antialias: false }); let prog, U = {};
  if (gl) {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 q;void main(){q=p;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `precision highp float;varying vec2 q;uniform vec3 A,F,R,O,S,B;uniform vec2 z;uniform float w,g;uniform sampler2D T,N;
void main(){vec3 d=normalize(F+R*q.x*z.x+O*q.y*z.y);float b=dot(A,d),c=dot(A,A)-1.,D=b*b-c;vec3 o=vec3(.012,.018,.045);float na=-b;vec3 P=A+d*max(na,0.);float e=length(P);
if(D>0.&&na>0.){vec3 n=A+d*(-b-sqrt(D));float s=dot(n,S);float l=atan(n.y,n.x)-w;vec2 v=vec2(fract(l/6.2831853+.5),.5-asin(clamp(n.z,-1.,1.))/3.14159265);
vec3 t=texture2D(T,v).rgb,m=texture2D(N,v).rgb;float h=smoothstep(-.12,.2,s);float y=dot(t,vec3(.3,.5,.2));vec3 nacht=vec3(.035,.06,.13)+t*vec3(.34,.42,.6)*.62+m*1.1*vec3(1.,.8,.5);
o=mix(nacht,t*(.25+1.1*max(s,0.)),h);float r=pow(1.-max(dot(n,-d),0.),3.);o+=vec3(.2,.45,.9)*r*(.25+.6*h);float f=max(dot(n,normalize(B)),0.);o+=g*vec3(1.,.93,.8)*exp(-(1.-f)*900.);}
else if(na>0.){float k=exp(-(e-1.)*38.);o+=vec3(.2,.45,.9)*k*(.25+.6*smoothstep(-.3,.4,dot(normalize(P),S)))*.8;}gl_FragColor=vec4(o,1.);}`));
    gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog); gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['A', 'F', 'R', 'O', 'S', 'B', 'z', 'w', 'g', 'T', 'N']) U[n] = gl.getUniformLocation(prog, n);
    const tex = (n, u) => new Promise((ja, nein) => { const i = new Image(); i.onload = () => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, i); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); ja(); }; i.onerror = nein; i.src = u; });
    await Promise.all([tex(0, box.dataset.tag || basis + 'erde_2k.jpg'), tex(1, box.dataset.nacht || basis + 'erde_nacht_1k.jpg')]);
  }
  let st = 7; const zz = () => (st = (st * 16807) % 2147483647) / 2147483647, sterne = Array.from({ length: 260 }, () => { const z = zz() * 2 - 1, a = zz() * 6.283, c = Math.sqrt(1 - z * z); return [c * Math.cos(a), c * Math.sin(a), z, zz()]; });
  const uhr = (t, z) => new Date(T0 + t * 1000).toLocaleTimeString(en ? 'en-GB' : 'de-DE', { timeZone: z, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const zahl = v => Math.round(v).toLocaleString(en ? 'en-GB' : 'de-DE');
  let s = 0, laeuft = false, letzt = 0, W, H, pr;
  function mal() {
    const o = wo(s), t = o.t, tA = Math.min(t, tb), K = kamera(s, t), fy = Math.tan(21 * rad), fx = fy * W / H, a = bei(tA), nach = s - AB.slice(0, 4).reduce((v, z) => v + z[0], 0);
    const blitz = nach > 0 ? Math.exp(-nach * .9) * Math.min(1, nach * 8) : 0;
    if (gl) { gl.viewport(0, 0, c1.width, c1.height); gl.uniform3fv(U.A, K.auge); gl.uniform3fv(U.F, K.f); gl.uniform3fv(U.R, K.r); gl.uniform3fv(U.O, K.u); gl.uniform3fv(U.S, D.sonne); gl.uniform3fv(U.B, ort(bl[0], bl[1], t)); gl.uniform2f(U.z, fx, fy); gl.uniform1f(U.w, D.w * t); gl.uniform1f(U.g, blitz * 1.3); gl.uniform1i(U.T, 0); gl.uniform1i(U.N, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    const pj = p => { const v = V.m(p, K.auge), d = V.d(v, K.f); return d > .001 ? [W / 2 * (1 + V.d(v, K.r) / d / fx), H / 2 * (1 - V.d(v, K.u) / d / fy)] : null; };
    const sicht = p => { const v = V.m(p, K.auge), L = Math.hypot(...v), n = V.s(v, 1 / L), b = V.d(K.auge, n), d = b * b - V.d(K.auge, K.auge) + .9985; return !(d > 0 && -b - Math.sqrt(d) < L - 1e-4 && -b > 0); };
    x.setTransform(pr, 0, 0, pr, 0, 0); x.clearRect(0, 0, W, H); x.lineCap = 'round';
    for (const z of sterne) { const p = V.p(K.auge, V.s(z, 500)); if (sicht(p)) { const m = pj(p); if (m) { x.fillStyle = `rgba(210,222,255,${.15 + z[3] * .5})`; x.fillRect(m[0], m[1], 1 + z[3] * .7, 1 + z[3] * .7); } } }
    const gr = Math.max(12, Math.min(15, W / 48)), sch = (t, p, f = '#fff', dx = 10, dy = -8, al = 'left') => { x.font = `600 ${gr}px system-ui,sans-serif`; x.textAlign = al; x.lineWidth = 3.5; x.strokeStyle = 'rgba(4,8,22,.8)'; x.strokeText(t, p[0] + dx, p[1] + dy); x.fillStyle = f; x.fillText(t, p[0] + dx, p[1] + dy); };
    const pkt = (p, r, f) => { x.fillStyle = f; x.beginPath(); x.arc(p[0], p[1], r, 0, 7); x.fill(); };
    const nah = weich((s - 11) / 4);
    if (nah > 0) { x.fillStyle = `rgba(255,170,60,${.62 * nah * (nach > 4 ? .5 : 1)})`; for (const z of D.orte) { const p = ort(z[0], z[1], t, .002); if (sicht(p)) { const m = pj(p); m && x.fillRect(m[0] - 1, m[1] - 1, 2.2, 2.2); } } }
    const linie = (von, bis, f, b, strich) => { x.strokeStyle = f; x.lineWidth = b; x.setLineDash(strich || []); x.beginPath(); let auf = false; for (const z of B) { if (z.t < von || z.t > bis) continue; const m = sicht(z.r) && pj(z.r); if (m) { auf ? x.lineTo(...m) : x.moveTo(...m); auf = true; } else auf = false; } if (bis < tb && von === 0) { const m = sicht(a.r) && pj(a.r); m && auf && x.lineTo(...m); } x.stroke(); x.setLineDash([]); };
    if (o.i < 5) { linie(tA, tb, 'rgba(150,190,255,.45)', 1.3, [4, 6]); linie(0, tA, 'rgba(255,205,120,.9)', 2); }
    if (nah > .3) { x.globalAlpha = Math.min(1, (nah - .3) * 2); for (const [n, b, l, ali] of [['Hawaii', 19.6, -155.9, 'left'], ['Midway', 28.2, -177.4, 'left']]) { const p = ort(b, l, t, .001), m = sicht(p) && pj(p); if (m) { pkt(m, 3.5, '#8fc4ff'); sch(n, m, '#cfe3ff', 8, 18, ali); } } x.globalAlpha = 1; }
    const bo = ort(bl[0], bl[1], t, .0045), bm = pj(bo);
    if (nach > 0 && bm) {
      const ra = (t - tb) * .29 / RE; if (o.i >= 5) { const z = V.n(bo), e1 = V.n(V.x(z, [0, 0, 1])), e2 = V.x(z, e1); x.strokeStyle = `rgba(140,215,255,.9)`; x.lineWidth = 2; x.beginPath(); let an = false; for (let i = 0; i <= 120; i++) { const w = i / 120 * 6.28319, p = V.p(V.s(z, Math.cos(ra)), V.p(V.s(e1, Math.sin(ra) * Math.cos(w)), V.s(e2, Math.sin(ra) * Math.sin(w)))), m = sicht(p) && pj(p); if (m) { an ? x.lineTo(...m) : x.moveTo(...m); an = true; } else an = false; } x.stroke(); }
      const r = 10 + 90 * blitz * W / 800, g = x.createRadialGradient(...bm, 0, ...bm, r); g.addColorStop(0, `rgba(255,255,255,${Math.max(blitz, .5)})`); g.addColorStop(.25, `rgba(255,225,160,${Math.max(blitz * .8, .25)})`); g.addColorStop(1, 'rgba(255,170,60,0)'); x.fillStyle = g; x.beginPath(); x.arc(...bm, r, 0, 7); x.fill();
      pkt(bm, 3, '#fff'); if (nach > 1) sch(T('Blitz, GOES-18', 'Flash, GOES-18'), bm, '#fff', 12, -12);
    } else { const m = sicht(a.r) && pj(a.r); if (m) { const g = x.createRadialGradient(...m, 0, ...m, 13); g.addColorStop(0, 'rgba(255,240,210,.95)'); g.addColorStop(.3, 'rgba(255,200,120,.5)'); g.addColorStop(1, 'rgba(255,180,80,0)'); x.fillStyle = g; x.beginPath(); x.arc(...m, 13, 0, 7); x.fill(); pkt(m, 2.6, '#fff'); const re = m[0] > W * .65; sch('C4755C1', m, '#ffe2b0', re ? -12 : 12, -12, re ? 'right' : 'left'); } }
    zeit.innerHTML = (en ? `<b>${uhr(t, 'UTC')} UTC</b>` : `<b>${uhr(t, 'Europe/Berlin')} MEZ</b><br>${uhr(t, 'UTC')} UTC`) + (t < tb ? `<br>${T('Höhe', 'Altitude')} ${zahl(a.h < 1000 ? a.h : Math.round(a.h / 100) * 100)} km<br>${a.v.toLocaleString(en ? 'en-GB' : 'de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km/s` : '');
    if (text.textContent !== AB[o.i][3]) text.textContent = AB[o.i][3];
    regler.value = Math.round(s / GES * 1000); knopf.textContent = laeuft ? T('❚❚ Pause', '❚❚ Pause') : s >= GES ? T('↻ Noch einmal', '↻ Again') : T('▶ Abspielen', '▶ Play');
  }
  function mass() { const r = c2.getBoundingClientRect(); W = r.width; H = r.height; pr = Math.min(2, devicePixelRatio || 1); for (const c of [c1, c2]) { c.width = Math.round(W * pr); c.height = Math.round(H * pr); } mal(); }
  function bild(z) { if (!laeuft) return; s = Math.min(GES, s + Math.min(.25, (z - letzt) / 1000)); letzt = z; if (s >= GES) laeuft = false; mal(); if (laeuft) requestAnimationFrame(bild); }
  const start = () => { if (s >= GES) s = 0; laeuft = true; letzt = performance.now(); requestAnimationFrame(bild); };
  knopf.onclick = () => { if (laeuft) { laeuft = false; mal(); } else start(); };
  regler.oninput = () => { laeuft = false; s = regler.value / 1000 * GES; mal(); };
  new ResizeObserver(mass).observe(c2); mass();
  box.einschlag = { setze: v => { laeuft = false; s = v; mal(); }, dauer: GES };
  } catch (e) { console.warn('Animation nicht verfuegbar', e); weg(); }   // ohne Daten bleibt die Karte darueber
})();
