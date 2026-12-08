// Quellen-Monitor im Impressum: zeigt je externer Datenquelle eine Ampel.
// - Server-Stand: /sat/quellen-status.json, vom sat-Container alle 30 Minuten geschrieben. Ist die Datei aelter
//   als 2 Stunden, steht hier "Monitor offline" und die Server-Ampeln sind grau.
// - Solange es keinen frischen Server-Stand gibt, prueft der Browser die Quellen, die diese Seite selbst im
//   Browser laedt (gruppe "seite"), beim Oeffnen live mit je einer leichten Anfrage (HEAD, kleines JSON oder
//   kleines Bild, hoechstens 8 s). Die uebrigen Quellen bleiben grau mit "wird vom Server geprueft".
// Die Quellenliste kommt aus dem Server-Stand oder, solange es den nicht gibt, aus quellen-beispiel.json.
(function () {
  "use strict";
  var box = document.getElementById("quellenmonitor");
  if (!box) return;
  var en = document.documentElement.lang === "en";
  var OFFLINE_MIN = 120, LANGSAM_MS = 5000, TIMEOUT_MS = 8000;
  var T = en ? {
    stand: "Checked", takt: "your local time; the server checks every 30 minutes",
    offline: "Server monitor offline: no server check since",
    offlineNach: ". The sources this site loads in your browser have just been checked live by your browser; the server lights are grey because they may be outdated.",
    inaktiv: "The sources this site loads in your browser have just been checked live by your browser. The server's own check of all sources will follow once the monitor on the server is running.",
    fehlt: "Server status currently unavailable. The sources this site loads in your browser have just been checked live by your browser.",
    kaputt: "The status could not be loaded.",
    kopf: ["status light", "Source", "used by", "status"],
    gruppe: { seite: "this site (in your browser)", wyse: "server computation", bau: "annual site build" },
    gruen: "responding", gelb_l: "slow", gelb_a: "stale data", gelb_u: "age unclear", rot: "checks failing since",
    rot_b: "no answer (two attempts of 8 s each)", ampel: { gruen: "OK", gelb: "warning", rot: "failure", grau: "not checked" },
    daten: "data", alt: "old", zuletzt: "last OK", unbekannt: "unknown", nie: "not yet",
    pruefe: "checking …", imBrowser: "checked in your browser at",
    server: "server check pending (monitor not yet active)", serverOff: "server check pending (monitor offline)",
    geaendert: "last updated", vor: "ago",
    min: "min", h: "h", d: "days", dDat: "days", s: "s", ms: "ms"
  } : {
    stand: "Stand", takt: "Ortszeit; der Server prüft alle 30 Minuten",
    offline: "Server-Monitor offline: keine Server-Prüfung seit",
    offlineNach: ". Die Quellen, die diese Seite im Browser lädt, hat Ihr Browser gerade live geprüft; die Server-Ampeln sind grau, weil sie veraltet sein können.",
    inaktiv: "Die Quellen, die diese Seite im Browser lädt, hat Ihr Browser gerade live geprüft. Die Prüfung aller Quellen durch den Server folgt, sobald der Monitor auf dem Server läuft.",
    fehlt: "Server-Stand derzeit nicht abrufbar. Die Quellen, die diese Seite im Browser lädt, hat Ihr Browser gerade live geprüft.",
    kaputt: "Der Stand ließ sich nicht laden.",
    kopf: ["Ampel", "Quelle", "genutzt von", "Zustand"],
    gruppe: { seite: "dieser Seite (im Browser)", wyse: "Rechnung auf dem Server", bau: "jährlicher Seitenbau" },
    gruen: "liefert", gelb_l: "langsam", gelb_a: "Daten alt", gelb_u: "Alter unklar", rot: "gestört seit",
    rot_b: "keine Antwort (zwei Versuche zu je 8 s)", ampel: { gruen: "in Ordnung", gelb: "Warnung", rot: "Ausfall", grau: "nicht geprüft" },
    daten: "Daten", alt: "alt", zuletzt: "zuletzt OK", unbekannt: "unbekannt", nie: "noch nie",
    pruefe: "wird geprüft …", imBrowser: "im Browser geprüft um",
    server: "wird vom Server geprüft (noch nicht aktiv)", serverOff: "wird vom Server geprüft (Monitor offline)",
    geaendert: "zuletzt geändert vor", vor: "",
    min: "min", h: "h", d: "Tage", dDat: "Tagen", s: "s", ms: "ms"
  };

  // Live-Pruefung im Browser je Quelle (nur Quellen, die die Seite ohnehin im Browser laedt).
  // art: kopf = HEAD, Alter aus Last-Modified (CORS-freigegeben); json = kleines JSON mit Zeitfeld;
  // bild = kleines Bild per <img> (ohne CORS, daher ohne Alter). gelb: Daten aelter als so viele Minuten.
  var SWPC = "https://services.swpc.noaa.gov";
  var BROWSER = {
    "swpc-rtsw-mag": { art: "kopf", url: SWPC + "/json/rtsw/rtsw_mag_1m.json", gelb: 15 },
    "swpc-rtsw-wind": { art: "kopf", url: SWPC + "/json/rtsw/rtsw_wind_1m.json", gelb: 15 },
    "swpc-wind-kurz": { art: "json", url: SWPC + "/products/summary/solar-wind-speed.json", gelb: 15,
      zeit: function (d) { return d && d[0] && d[0].time_tag; } },
    "swpc-regionen": { art: "kopf", url: SWPC + "/json/solar_regions.json", gelb: 2 * 1440 },
    "sdo-bild": { art: "bild", url: "https://sdo.gsfc.nasa.gov/assets/img/latest/latest_256_HMIIF.jpg" },
    "nasa-news": { art: "kopf", url: "https://www.nasa.gov/news-release/feed/", info: true },
    "esahubble-news": { art: "kopf", url: "https://esahubble.org/news/feed/", info: true },
    "esawebb-news": { art: "kopf", url: "https://esawebb.org/news/feed/", info: true },
    "cds-hips2fits": { art: "bild", url: "https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS/P/DSS2/color&width=16&height=16&fov=0.1&ra=83.6&dec=22.0&projection=TAN&format=jpg" },
    "osm-kacheln": { art: "bild", url: "https://tile.openstreetmap.org/0/0/0.png" }
  };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function zeit(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return T.unbekannt;
    return d.toLocaleString(en ? "en-GB" : "de-DE",
      { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  function dauer(min, dativ) {
    if (min < 90) return Math.round(min) + " " + T.min;
    if (min < 48 * 60) return (Math.round(min / 6) / 10).toLocaleString(en ? "en" : "de") + " " + T.h;
    return Math.round(min / 1440) + " " + (dativ ? T.dDat : T.d);
  }
  function uhrzeit(d) {
    return d.toLocaleTimeString(en ? "en-GB" : "de-DE", { hour: "2-digit", minute: "2-digit" });
  }
  function zahl(x, st) {
    return x.toLocaleString(en ? "en" : "de", { maximumFractionDigits: st });
  }
  function msText(ms) {
    return ms > LANGSAM_MS ? zahl(ms / 1000, 1) + " " + T.s : ms + " " + T.ms;
  }

  // Zustandstext fuer einen Server-Eintrag
  function serverText(q) {
    var teile = [];
    if (q.ampel === "rot") {
      teile.push(T.rot + " " + zeit(q.rot_seit));
      if (q.fehler) teile.push(q.fehler);
      teile.push(T.zuletzt + ": " + (q.letzt_ok ? zeit(q.letzt_ok) : T.nie));
      return teile.join(" · ");
    }
    var langsam = q.ms > LANGSAM_MS;
    var alt = q.gelb_min && q.alter_min != null && q.alter_min > q.gelb_min;
    teile.push(q.ampel === "gelb" ? (alt ? T.gelb_a : langsam ? T.gelb_l : T.gelb_u) : T.gruen);
    teile.push(msText(q.ms));
    if (q.alter_min != null && q.gelb_min) teile.push(T.daten + " " + dauer(q.alter_min) + " " + T.alt);
    return teile.join(" · ");
  }

  // Eine Zeile (Ampel und Zustand) setzen
  function setze(zeile, farbe, text, zusatz) {
    zeile.punkt.className = "qm-punkt qm-" + farbe;
    zeile.sr.textContent = T.ampel[farbe] || farbe;
    zeile.z.className = "qm-z qm-z-" + farbe;
    zeile.z.textContent = text;
    if (zusatz) zeile.z.appendChild(el("span", "qm-wo", " · " + zusatz));
  }

  // --- Live-Pruefung im Browser ---
  function mitZeitlimit(p, ms) {
    return new Promise(function (ok, nein) {
      var t = setTimeout(function () { nein(new Error("timeout")); }, ms);
      p.then(function (x) { clearTimeout(t); ok(x); }, function (e) { clearTimeout(t); nein(e); });
    });
  }
  function pruefeBrowser(c) {
    var t0 = performance.now();
    if (c.art === "bild") {
      return mitZeitlimit(new Promise(function (ok, nein) {
        var img = new Image();
        img.onload = function () { ok({ ms: Math.round(performance.now() - t0) }); };
        img.onerror = function () { nein(new Error("load")); };
        img.referrerPolicy = "no-referrer";
        img.src = c.url + (c.url.indexOf("?") < 0 ? "?" : "&") + "_=" + Date.now();
        setTimeout(function () { img.onload = img.onerror = null; img.src = ""; }, TIMEOUT_MS + 100);
      }), TIMEOUT_MS);
    }
    var ctl = window.AbortController ? new AbortController() : null;
    var p = fetch(c.url, { method: c.art === "kopf" ? "HEAD" : "GET", cache: "no-store",
                           referrerPolicy: "no-referrer", signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        if (c.art === "kopf") return { ms: Math.round(performance.now() - t0), zeit: r.headers.get("Last-Modified") };
        return r.json().then(function (d) {   // Zeit erst nach dem vollstaendigen Laden messen
          var z = c.zeit ? c.zeit(d) : null;
          if (!d || d.error || (c.zeit && !z)) throw new Error("JSON");
          return { ms: Math.round(performance.now() - t0), zeit: z };
        });
      });
    return mitZeitlimit(p, TIMEOUT_MS).catch(function (e) { if (ctl) ctl.abort(); throw e; });
  }
  function browserZeile(zeile, c) {
    setze(zeile, "grau", T.pruefe);
    // ein zweiter Versuch, bevor es rot wird (einzelne Ausreisser, z. B. esahubble.org braucht manchmal > 8 s)
    pruefeBrowser(c).catch(function () { return pruefeBrowser(c); }).then(function (r) {
      var alter = null;
      if (r.zeit) {
        var z = new Date(/Z$|[+-]\d\d:?\d\d$|GMT/.test(r.zeit) ? r.zeit : r.zeit + "Z");
        if (!isNaN(z)) alter = (Date.now() - z.getTime()) / 60000;
      }
      var teile = [], farbe = "gruen";
      var alt = c.gelb && alter != null && alter > c.gelb;
      var unklar = c.gelb && (alter == null || alter < -10);
      if (r.ms > LANGSAM_MS || alt || unklar) farbe = "gelb";
      teile.push(farbe === "gelb" ? (alt ? T.gelb_a : r.ms > LANGSAM_MS ? T.gelb_l : T.gelb_u) : T.gruen);
      teile.push(msText(r.ms));
      if (alter != null && alter >= -10) {
        if (c.info) teile.push((T.geaendert + " " + dauer(Math.max(0, alter), true) + " " + T.vor).trim());
        else teile.push(T.daten + " " + dauer(Math.max(0, alter)) + " " + T.alt);
      }
      setze(zeile, farbe, teile.join(" · "), T.imBrowser + " " + uhrzeit(new Date()));
    }).catch(function () {
      setze(zeile, "rot", T.rot_b, T.imBrowser + " " + uhrzeit(new Date()));
    });
  }

  // --- Anzeige ---
  // modus: aktiv (frischer Server-Stand) | offline (Server-Stand zu alt) | inaktiv (Datei fehlt) |
  //        fehlt (Datei da, aber nicht lesbar)
  function zeige(stand, modus) {
    box.textContent = "";
    var aktiv = modus === "aktiv";
    var kopf = el("p", "qm-stand");
    if (modus === "offline") {
      kopf.className = "qm-stand qm-offline";
      kopf.textContent = T.offline + " " + zeit(stand.erzeugt) + T.offlineNach;
    } else if (modus === "fehlt") {
      kopf.className = "qm-stand qm-offline";
      kopf.textContent = T.fehlt;
    } else if (modus === "inaktiv") {
      kopf.className = "qm-stand hinweis";
      kopf.textContent = T.inaktiv;
    } else {
      kopf.textContent = T.stand + ": " + zeit(stand.erzeugt) + " (" + T.takt + ")";
    }
    box.appendChild(kopf);
    var tab = el("table", "qm");
    var tr = el("tr");
    T.kopf.forEach(function (k, i) { tr.appendChild(el("th", i === 0 ? "qm-sr" : null, k)); });
    var thead = el("thead"); thead.appendChild(tr); tab.appendChild(thead);
    var tb = el("tbody");
    (stand.quellen || []).forEach(function (q) {
      var r = el("tr");
      var td0 = el("td", "qm-a");
      var zeile = { punkt: el("span", "qm-punkt"), sr: el("span", "qm-sr"), z: el("td", "qm-z") };
      zeile.punkt.setAttribute("aria-hidden", "true");
      td0.appendChild(zeile.punkt);
      td0.appendChild(zeile.sr);
      r.appendChild(td0);
      var td1 = el("td", "qm-n");
      var a = el("a", null, en ? q.name_en : q.name);
      a.href = q.url;
      a.rel = "noopener";
      td1.appendChild(a);
      r.appendChild(td1);
      r.appendChild(el("td", "qm-g", T.gruppe[q.gruppe] || q.gruppe));
      r.appendChild(zeile.z);
      tb.appendChild(r);
      if (aktiv) {
        setze(zeile, q.ampel, serverText(q));
      } else if (BROWSER[q.id]) {
        browserZeile(zeile, BROWSER[q.id]);
      } else {
        setze(zeile, "grau", modus === "offline" ? T.serverOff : T.server);
      }
    });
    tab.appendChild(tb);
    box.appendChild(tab);
  }

  function hole(url) {
    return mitZeitlimit(fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) { var e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
      return r.json();
    }), 10000);
  }

  var letzter = null, modusJetzt = null;   // zuletzt gelesener Server-Stand und gezeigter Modus
  function bewerte() {
    var alter = (Date.now() - new Date(letzter.erzeugt).getTime()) / 60000;
    // zu alt, ungueltig oder deutlich in der Zukunft: nicht als aktiv zeigen
    var modus = (alter <= OFFLINE_MIN && alter > -10) ? "aktiv" : "offline";
    zeige(letzter, modus);      // im Offline-Fall laufen dabei die Browser-Pruefungen neu
    modusJetzt = modus;
  }
  function laden() {
    if (letzter && modusJetzt === "aktiv") bewerte();   // Alter sofort neu bewerten, auch wenn der Abruf haengt
    hole(box.getAttribute("data-quelle")).then(function (stand) {
      letzter = stand;
      bewerte();
    }).catch(function (e) {
      if (letzter) { bewerte(); return; }       // schon etwas gezeigt: das Alter entscheidet weiter
      hole(box.getAttribute("data-beispiel")).then(function (b) {
        modusJetzt = e && e.status === 404 ? "inaktiv" : "fehlt";
        zeige(b, modusJetzt);                    // Browser-Pruefungen alle 5 Minuten neu
      }).catch(function () {
        box.textContent = T.kaputt;
      });
    });
  }
  laden();
  setInterval(laden, 5 * 60000);   // offene Tabs bleiben aktuell und werden rechtzeitig grau
})();
