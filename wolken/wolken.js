/* Seite /wolken/: Meteosat-Wolkenbild über Norddeutschland, im Browser direkt aus dem WMS von EUMETView.
   Lizenz (EUMETSAT Data Policy, Leitfaden „Data registration and licensing“ V2.2): Meteosat-Level-1-Daten mit weniger
   als 1 h Verzug dürfen nicht frei öffentlich gezeigt werden (Broadcasting = Service-Provider-Lizenz). Darum ist jedes
   Bild hier mindestens VERZUG_MIN alt. Quellenangabe: EUMETSAT; bei GeoColour zusätzlich NASA (Black Marble,
   Katalogeintrag EO:EUM:DAT:0913).
   Aufruf: Wolken.seite(element, {sprache: "de"|"en"}) */
var Wolken = (function () {
  "use strict";
  var WMS = "https://view.eumetsat.int/geoserver/wms";
  var VERZUG_MIN = 65;            // >= 60 min plus Reserve (Zeitstempel = Beginn des 10-min-Scans)
  var SCHRITT_MIN = 10;           // MTG-I1 FCI, Takt PT10M
  var STUNDEN = 3;                // Animation
  var GLEICHZEITIG = 4;           // parallele Bildanfragen beim Vorladen
  var ZEITLIMIT_MS = 30000;       // je Bild
  var BOX = {w: 7.3, o: 14.3, s: 52.95, n: 55.95};   // Schleswig-Holstein, Hamburg, Süd-Dänemark, Mecklenburg
  var EBENEN = {
    farbe: {wms: "mtg_fd:rgb_geocolour", stil: "", caps: "mtg_fd/rgb_geocolour", nasa: true},
    ir: {wms: "mtg_fd:ir105_hrfi", stil: "mtg_fd:mtg_fd_ir105_hrfi_style_01", caps: "mtg_fd/ir105_hrfi", nasa: false}
  };
  // Name DE, Name EN, Breite, Länge, groß, Beschriftung [dx, dy] in Schrifthöhen (Standard rechts daneben)
  var ORTE = [
    ["Kiel", "Kiel", 54.323, 10.135, 1], ["Hamburg", "Hamburg", 53.551, 9.994, 1, [-0.45, 1.15]],
    ["Lübeck", "Lübeck", 53.866, 10.686, 0], ["Flensburg", "Flensburg", 54.784, 9.436, 0],
    ["Rostock", "Rostock", 54.092, 12.099, 0], ["Sylt", "Sylt", 54.907, 8.310, 0],
    ["Bremen", "Bremen", 53.079, 8.802, 0], ["Kopenhagen", "Copenhagen", 55.676, 12.568, 0],
    ["Schwerin", "Schwerin", 53.629, 11.414, 0, [0.5, -0.35]], ["Fehmarn", "Fehmarn", 54.45, 11.17, 0],
    ["Helgoland", "Heligoland", 54.18, 7.885, 0], ["Odense", "Odense", 55.396, 10.388, 0]
  ];
  var TXT = {
    de: {farbe: "Farbbild", ir: "Infrarot", play: "▶ Letzte 3 Stunden abspielen", pause: "⏸ Anhalten",
         neu: "neuestes freigegebenes Bild", laden: "Lade Satellitenbild …", vor: "vor", h: "h", min: "min",
         fehler: "Das Satellitenbild ließ sich gerade nicht laden. Direkt bei EUMETSAT: ",
         fehlt: "{k} von {n} Bildern fehlen, sie werden übersprungen.",
         stand: "Aufnahme", regler: "Aufnahmezeit wählen", kueste: "Küsten",
         bildalt: "Meteosat-Satellitenbild der Wolken über Schleswig-Holstein und Norddeutschland",
         legende: {
           farbe: "<b>Tags:</b> Wolken weiß, Land grün-braun, Wasser dunkel.<br><b>Nachts:</b> weißlich = Eiswolken (meist hoch), bläulich = Wasserwolken (tief, auch Nebel); dunkle Flächen sind meist wolkenfrei, unauffällige Wolken können aber fehlen. Die Stadtlichter sind eine feste Hintergrundkarte, kein Zeichen für klaren Himmel.",
           ir: "Wärmebild: Grau heißt warm (Boden, tiefe Wolken), je heller, desto kälter. Kalte, hohe Wolken sind farbig: violett und blau, noch kälter magenta, die kältesten gelb bis grün. Tiefe Wolken und Nebel heben sich kaum vom Boden ab."},
         quelle: "Satellitenbild: enthält modifizierte EUMETSAT-Meteosat-Daten {J} (MTG-I1, FCI){N}. Küsten: Natural Earth.",
         nasa: "; GeoColour nachts auf der Karte NASA Black Marble",
         lade_n: "Lade Bilder {i} von {n} …"},
    en: {farbe: "Colour", ir: "Infrared", play: "▶ Play last 3 hours", pause: "⏸ Pause",
         neu: "latest released image", laden: "Loading satellite image …", vor: "", h: "h", min: "min",
         fehler: "The satellite image could not be loaded right now. Directly at EUMETSAT: ",
         fehlt: "{k} of {n} images are missing and will be skipped.",
         stand: "Taken", regler: "Choose image time", kueste: "Coasts",
         bildalt: "Meteosat satellite image of the clouds over Schleswig-Holstein and northern Germany",
         legende: {
           farbe: "<b>By day:</b> clouds white, land green-brown, water dark.<br><b>At night:</b> whitish = ice clouds (mostly high), bluish = water clouds (low, also fog); dark areas are mostly cloud-free, but inconspicuous clouds can be missed. The city lights are a fixed background map, not a sign of clear sky.",
           ir: "Thermal image: grey means warm (ground, low cloud), the brighter the colder. Cold, high clouds are coloured: violet and blue, colder still magenta, the coldest yellow to green. Low cloud and fog barely stand out from the ground."},
         quelle: "Satellite image: contains modified EUMETSAT Meteosat data {J} (MTG-I1, FCI){N}. Coasts: Natural Earth.",
         nasa: "; GeoColour at night on the NASA Black Marble map",
         lade_n: "Loading images {i} of {n} …"}
  };

  var R = 6378137;
  function mx(lon) { return R * lon * Math.PI / 180; }
  function my(lat) { return R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)); }
  var X0 = mx(BOX.w), X1 = mx(BOX.o), Y0 = my(BOX.s), Y1 = my(BOX.n);
  var SEITENVERH = (X1 - X0) / (Y1 - Y0);

  function el(tag, attr, kinder) {
    var e = document.createElement(tag);
    for (var k in attr || {}) {
      if (k === "text") e.textContent = attr[k]; else if (k === "html") e.innerHTML = attr[k]; else e.setAttribute(k, attr[k]);
    }
    (kinder || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }
  function svgEl(tag, attr) {
    var e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (var k in attr) e.setAttribute(k, attr[k]);
    return e;
  }
  function abrunden(ms) { var s = SCHRITT_MIN * 60000; return Math.floor(ms / s) * s; }
  function freigabe() { return abrunden(Date.now() - VERZUG_MIN * 60000); }   // jüngste erlaubte Aufnahmezeit

  function getmap(ebene, zeit, b, h) {
    // nie ohne Zeit (der Server gäbe sonst sein jüngstes Bild) und nie jünger als die Freigabe
    var ms = Math.min(+zeit, freigabe());
    var p = {service: "WMS", version: "1.3.0", request: "GetMap", layers: ebene.wms, styles: ebene.stil || "",
             crs: "EPSG:3857", bbox: [X0, Y0, X1, Y1].map(function (v) { return v.toFixed(0); }).join(","),
             width: b, height: h, format: "image/jpeg", time: new Date(ms).toISOString().slice(0, 19) + "Z"};
    return WMS + "?" + Object.keys(p).map(function (k) { return k + "=" + encodeURIComponent(p[k]); }).join("&");
  }
  function kuestenUrl(b, h) {
    var p = {service: "WMS", version: "1.3.0", request: "GetMap", layers: "backgrounds:ne_10m_coastline,backgrounds:ne_boundary_lines_land",
             styles: "", crs: "EPSG:3857", bbox: [X0, Y0, X1, Y1].map(function (v) { return v.toFixed(0); }).join(","),
             width: b, height: h, format: "image/png", transparent: "true"};
    return WMS + "?" + Object.keys(p).map(function (k) { return k + "=" + encodeURIComponent(p[k]); }).join("&");
  }

  // jüngste Aufnahme laut Capabilities der Einzelebene (klein, CORS erlaubt); ersatzweise aus der Uhr
  function letzteZeit(ebene) {
    var url = "https://view.eumetsat.int/geoserver/" + ebene.caps + "/ows?service=WMS&version=1.3.0&request=GetCapabilities";
    var ab = window.AbortController ? new AbortController() : null;
    var uhr = ab && setTimeout(function () { ab.abort(); }, 15000);
    return fetch(url, ab ? {signal: ab.signal} : {}).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }).then(function (t) {
      var m = /<Dimension[^>]*name="time"[^>]*>([^<]*)</.exec(t);
      var teile = m ? m[1].trim().split(",").pop().split("/") : [];
      var ende = Date.parse(teile.length === 3 ? teile[1] : teile[0]);
      if (isNaN(ende)) throw new Error("time");
      return ende;
    }).catch(function () { return Date.now() - 30 * 60000; }).then(function (x) { if (uhr) clearTimeout(uhr); return x; });
  }

  function zeitText(d, lang) {
    return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "de-DE", {timeZone: "Europe/Berlin", weekday: "short",
      day: "numeric", month: lang === "en" ? "short" : "numeric", hour: "2-digit", minute: "2-digit",
      timeZoneName: "short"}).format(d);
  }
  function alterText(d, t) {
    var m = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000)), h = Math.floor(m / 60);
    var s = (h ? h + " " + t.h + " " : "") + (m % 60) + " " + t.min;
    return t.vor ? t.vor + " " + s : s + " ago";
  }

  function seite(wurzel, opt) {
    var lang = (opt && opt.sprache) === "en" ? "en" : "de", t = TXT[lang];
    wurzel.textContent = "";
    var anzeige = wurzel.clientWidth || 800;
    var breite = anzeige * (window.devicePixelRatio || 1) > 900 ? 1000 : 700;
    var hoehe = Math.round(breite / SEITENVERH);
    var s = breite / Math.max(280, anzeige);            // Bildpunkte des Bildes je CSS-Pixel

    // Aufbau
    var knoepfe = el("div", {class: "wolken-ebenen", role: "group", "aria-label": lang === "en" ? "Image type" : "Bildart"});
    var kuesteKnopf = el("label", {class: "wolken-kuestenwahl"}, [el("input", {type: "checkbox", checked: "checked"}),
      document.createTextNode(" " + t.kueste)]);
    var bild = el("img", {class: "wolken-rahmen", width: breite, height: hoehe, alt: t.bildalt, decoding: "async"});
    var kueste = el("canvas", {class: "wolken-kueste", width: breite, height: hoehe, "aria-hidden": "true"});
    var orte = svgEl("svg", {class: "wolken-orte", viewBox: "0 0 " + breite + " " + hoehe, "aria-hidden": "true"});
    var fl = el("div", {class: "wolken-flaeche", style: "aspect-ratio:" + breite + "/" + hoehe}, [bild, kueste, orte]);
    var legende = el("p", {class: "wolken-legende"});
    var status = el("div", {class: "wolken-status", "aria-live": "polite", text: t.laden});
    var zeit = el("p", {class: "wolken-zeit"});
    var regler = el("input", {type: "range", min: 0, max: 0, value: 0, step: 1, class: "wolken-regler", "aria-label": t.regler, disabled: ""});
    var spiel = el("button", {type: "button", class: "wolken-spiel", text: t.play, "aria-pressed": "false", disabled: ""});
    var steuer = el("div", {class: "wolken-steuer"}, [spiel, regler]);
    var quelle = el("p", {class: "wolken-quelle"});
    wurzel.append(el("div", {class: "wolken-kopf"}, [knoepfe, kuesteKnopf]), zeit, fl, legende, steuer, status, quelle);

    // Orte (Web-Mercator, linear im Bild)
    var schrift = (anzeige < 500 ? 12 : 14.5) * s;
    ORTE.forEach(function (o) {
      var x = (mx(o[3]) - X0) / (X1 - X0) * breite, y = (Y1 - my(o[2])) / (Y1 - Y0) * hoehe;
      var gross = o[4], v = o[5] || [0, 0];
      var g = svgEl("g", {class: gross ? "wolken-ort wolken-ort-gross" : "wolken-ort"});
      g.appendChild(svgEl("circle", {cx: x.toFixed(1), cy: y.toFixed(1), r: ((gross ? 4.5 : 3.2) * s).toFixed(1),
                                     "stroke-width": (1.3 * s).toFixed(1)}));
      var tx = svgEl("text", {x: (x + 6 * s + v[0] * schrift).toFixed(1), y: (y + 0.35 * schrift + v[1] * schrift).toFixed(1),
                              "stroke-width": (3 * s).toFixed(1)});
      tx.textContent = lang === "en" ? o[1] : o[0];
      g.appendChild(tx);
      orte.appendChild(g);
    });
    orte.style.fontSize = schrift.toFixed(1) + "px";

    // Küstenlinien: weißes PNG vom WMS, auf der Leinwand gelb eingefärbt, mit dunklem Saum (in CSS-Pixeln gemessen)
    var ki = new Image();
    ki.crossOrigin = "anonymous";
    ki.onload = function () {
      var c = kueste.getContext("2d"), tmp = document.createElement("canvas");
      tmp.width = breite; tmp.height = hoehe;
      var tc = tmp.getContext("2d");
      function faerben(farbe) {
        tc.globalCompositeOperation = "source-over"; tc.clearRect(0, 0, breite, hoehe); tc.drawImage(ki, 0, 0);
        tc.globalCompositeOperation = "source-in"; tc.fillStyle = farbe; tc.fillRect(0, 0, breite, hoehe);
      }
      faerben("#000");
      var r = Math.max(1, Math.round(1.1 * s));
      c.globalAlpha = 0.7;
      for (var dx = -r; dx <= r; dx++) for (var dy = -r; dy <= r; dy++) if (dx * dx + dy * dy <= r * r) c.drawImage(tmp, dx, dy);
      faerben("#ffd34d");
      c.globalAlpha = 1;
      c.drawImage(tmp, 0, 0); c.drawImage(tmp, 0, 0);
    };
    ki.onerror = function () { kuesteKnopf.hidden = true; };
    ki.src = kuestenUrl(breite, hoehe);
    kuesteKnopf.querySelector("input").onchange = function () { kueste.style.visibility = this.checked ? "" : "hidden"; };

    // Zustand: frei | lädt | spielt; gen verwirft Rückmeldungen veralteter Ladevorgänge
    var z = {ebene: "farbe", zeiten: [], ok: [], i: 0, modus: "frei", lauf: null, gen: 0, vorrat: [], abfrage: 0};

    function quelleSetzen(d) {
      quelle.innerHTML = t.quelle.replace("{J}", String(d.getUTCFullYear())).replace("{N}", EBENEN[z.ebene].nasa ? t.nasa : "") +
        ' <a href="https://user.eumetsat.int/resources/user-guides/data-registration-and-licensing">' +
        (lang === "en" ? "Licence" : "Lizenz") + '</a> · <a href="https://view.eumetsat.int/">EUMETView</a>';
    }
    function zeitSetzen() {
      if (!z.zeiten.length) return;
      var d = z.zeiten[z.i], neu = z.i === z.zeiten.length - 1;
      zeit.textContent = "";
      zeit.append(el("strong", {text: t.stand + ": " + zeitText(d, lang)}),
                  document.createTextNode(" · " + alterText(d, t) + (neu ? " · " + t.neu : "")));
    }
    function zeige(i) {
      if (!z.zeiten.length) return;
      z.i = i;
      regler.value = i;
      var url = getmap(EBENEN[z.ebene], z.zeiten[i], breite, hoehe);
      if (bild.getAttribute("src") !== url) {
        bild.src = url;
        if (!bild.complete && z.modus !== "spielt") { status.className = "wolken-status"; status.textContent = t.laden; }
      }
      zeitSetzen();
      quelleSetzen(z.zeiten[i]);
    }
    bild.onload = function () { if (z.modus === "frei") { status.textContent = ""; status.className = "wolken-status"; } };
    bild.onerror = function () {
      if (z.modus === "spielt") return;
      status.className = "wolken-status wolken-fehler";
      status.textContent = "";
      status.append(document.createTextNode(t.fehler), el("a", {href: "https://view.eumetsat.int/", text: "EUMETView"}));
    };

    function vorratLeeren() {
      z.vorrat.forEach(function (im) { im.onload = im.onerror = null; if (!im.complete) im.src = ""; });   // offene Anfragen abbrechen
      z.vorrat = [];
    }
    function anhalten() {
      z.gen++;                                   // laufendes Vorladen verwerfen
      vorratLeeren();
      if (z.lauf) clearInterval(z.lauf);
      z.lauf = null;
      z.modus = "frei";
      spiel.textContent = t.play;
      spiel.setAttribute("aria-pressed", "false");
    }
    // alle Bilder der Animation laden, höchstens GLEICHZEITIG parallel, je mit Zeitlimit; Fehlschläge merken
    function vorladen(fertig) {
      var gen = z.gen, n = z.zeiten.length, naechstes = 0, erledigt = 0, ok = new Array(n);
      vorratLeeren();                            // nur das aktuelle Zeitfenster im Speicher halten
      status.className = "wolken-status";
      status.textContent = t.lade_n.replace("{i}", 0).replace("{n}", n);
      function eins() {
        if (gen !== z.gen || naechstes >= n) return;
        var k = naechstes++, im = new Image(), fertigEins = false;
        var uhr = setTimeout(function () { im.onload = im.onerror = null; im.src = ""; ende(false); }, ZEITLIMIT_MS);
        function ende(gut) {
          if (fertigEins) return;
          fertigEins = true; clearTimeout(uhr);
          if (gen !== z.gen) return;
          ok[k] = gut; erledigt++;
          status.textContent = t.lade_n.replace("{i}", erledigt).replace("{n}", n);
          if (erledigt === n) {
            z.ok = ok;
            var fehlt = ok.filter(function (x) { return !x; }).length;
            status.textContent = fehlt ? t.fehlt.replace("{k}", fehlt).replace("{n}", n) : "";
            fertig(fehlt < n);
          } else eins();
        }
        im.onload = function () { ende(true); };
        im.onerror = function () { ende(false); };
        im.src = getmap(EBENEN[z.ebene], z.zeiten[k], breite, hoehe);
        z.vorrat.push(im);
      }
      for (var p = 0; p < GLEICHZEITIG; p++) eins();
    }
    function abspielen() {
      var n = z.zeiten.length, pause = 0;
      z.modus = "spielt";
      var i = z.i >= n - 1 ? -1 : z.i;
      z.lauf = setInterval(function () {
        if (i === n - 1 && pause++ < 4) return;      // am neuesten Bild kurz stehen bleiben
        pause = 0;
        for (var k = 0; k < n; k++) { i = (i + 1) % n; if (z.ok[i]) break; }   // fehlende Bilder überspringen
        zeige(i);
      }, 350);
    }
    spiel.onclick = function () {
      if (z.modus !== "frei") { anhalten(); status.textContent = ""; return; }
      z.modus = "lädt";
      spiel.textContent = t.pause;
      spiel.setAttribute("aria-pressed", "true");
      vorladen(function (etwas) { if (etwas) abspielen(); else { anhalten(); bild.onerror(); } });
    };
    regler.oninput = function () { if (z.modus !== "frei") anhalten(); zeige(+regler.value); };

    function legendeSetzen() { legende.innerHTML = t.legende[z.ebene]; }

    function laden(erzwingen) {
      var ebene = z.ebene, nr = ++z.abfrage;
      return letzteZeit(EBENEN[ebene]).then(function (ende) {
        if (ebene !== z.ebene || nr !== z.abfrage) return;      // überholte Antwort
        var neueste = Math.min(abrunden(ende), freigabe());
        var n = STUNDEN * 60 / SCHRITT_MIN + 1, zt = [];
        for (var k = n - 1; k >= 0; k--) zt.push(new Date(neueste - k * SCHRITT_MIN * 60000));
        var gleich = z.zeiten.length && +z.zeiten[z.zeiten.length - 1] === neueste;
        if (gleich && !erzwingen) { zeitSetzen(); return; }
        if (z.modus !== "frei") anhalten();
        var amEnde = !z.zeiten.length || z.i === z.zeiten.length - 1;
        var gewaehlt = z.zeiten.length ? +z.zeiten[z.i] : 0;
        z.zeiten = zt;
        z.ok = zt.map(function () { return true; });
        regler.max = n - 1;
        regler.disabled = false; spiel.disabled = false;
        Array.prototype.forEach.call(knoepfe.children, function (x) { x.disabled = false; });
        var alt = zt.map(Number).indexOf(gewaehlt);
        zeige(amEnde || erzwingen || alt < 0 ? n - 1 : alt);
      });
    }

    Object.keys(EBENEN).forEach(function (k) {
      var b = el("button", {type: "button", "aria-pressed": k === z.ebene ? "true" : "false", text: t[k], disabled: ""});
      b.onclick = function () {
        if (z.ebene === k) return;
        anhalten();
        z.ebene = k;
        Array.prototype.forEach.call(knoepfe.children, function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        legendeSetzen();
        zeige(z.i);                              // gleiche Zeit in der anderen Ebene, dann Verfügbarkeit prüfen
        laden(false);
      };
      knoepfe.appendChild(b);
    });
    legendeSetzen();

    laden(true);
    // jede Minute: Altersangabe erneuern; alle 10 Minuten bzw. beim Zurückkehren zur Seite nach neuem Bild sehen
    var letzteAbfrage = Date.now();
    setInterval(function () {
      if (document.hidden) return;
      if (z.modus === "frei") zeitSetzen();
      if (z.modus === "frei" && Date.now() - letzteAbfrage > 10 * 60000) { letzteAbfrage = Date.now(); laden(false); }
    }, 60000);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { if (z.modus !== "frei") { anhalten(); status.textContent = ""; } return; }
      letzteAbfrage = Date.now();
      laden(false);
    });
  }

  return {seite: seite, _box: BOX};
})();
