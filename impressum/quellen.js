// Quellen-Monitor im Impressum: zeigt je externer Datenquelle eine Ampel aus /sat/quellen-status.json.
// Der sat-Container auf dem Server prueft alle 30 Minuten; ist die Datei aelter als 2 Stunden, steht hier
// "Monitor offline" statt einer alten gruenen Ampel. Fehlt die Datei ganz, zeigt die Seite die Quellenliste
// aus der Beispieldatei ohne Ampelfarben und sagt "Monitor noch nicht aktiv".
(function () {
  "use strict";
  var box = document.getElementById("quellenmonitor");
  if (!box) return;
  var en = document.documentElement.lang === "en";
  var OFFLINE_MIN = 120;
  var T = en ? {
    stand: "Checked", takt: "your local time; the server checks every 30 minutes",
    offline: "Monitor offline: no check since", offlineNach: ". The lights below are greyed out because they may be outdated.",
    inaktiv: "Monitor not yet active. The list shows which sources are checked; the lights appear once the server publishes its first check.",
    fehlt: "Status currently unavailable: the status file could not be loaded. The lights stay grey.",
    kopf: ["", "Source", "used by", "status"],
    gruppe: { seite: "this site (in your browser)", wyse: "server computation", bau: "annual site build" },
    gruen: "responding", gelb_l: "slow", gelb_a: "stale data", gelb_u: "age unclear", rot: "checks failing since",
    daten: "data", alt: "old", zuletzt: "last OK", unbekannt: "unknown", nie: "not yet",
    min: "min", h: "h", d: "days", s: "s", ms: "ms"
  } : {
    stand: "Stand", takt: "Ortszeit; der Server prüft alle 30 Minuten",
    offline: "Monitor offline: keine Prüfung seit", offlineNach: ". Die Ampeln unten sind grau, weil sie veraltet sein können.",
    inaktiv: "Monitor noch nicht aktiv. Die Liste zeigt, welche Quellen geprüft werden; die Ampeln erscheinen, sobald der Server seine erste Prüfung veröffentlicht.",
    fehlt: "Status derzeit nicht abrufbar: die Statusdatei ließ sich nicht laden. Die Ampeln bleiben grau.",
    kopf: ["", "Quelle", "genutzt von", "Zustand"],
    gruppe: { seite: "dieser Seite (im Browser)", wyse: "Rechnung auf dem Server", bau: "jährlicher Seitenbau" },
    gruen: "liefert", gelb_l: "langsam", gelb_a: "Daten alt", gelb_u: "Alter unklar", rot: "gestört seit",
    daten: "Daten", alt: "alt", zuletzt: "zuletzt OK", unbekannt: "unbekannt", nie: "noch nie",
    min: "min", h: "h", d: "Tage", s: "s", ms: "ms"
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
  function dauer(min) {
    if (min < 90) return Math.round(min) + " " + T.min;
    if (min < 48 * 60) return (Math.round(min / 6) / 10).toLocaleString(en ? "en" : "de") + " " + T.h;
    return Math.round(min / 1440) + " " + T.d;
  }
  function zahl(x, st) {
    return x.toLocaleString(en ? "en" : "de", { maximumFractionDigits: st });
  }

  function zustand(q, aktiv) {
    var teile = [];
    if (!aktiv) return "–";
    if (q.ampel === "rot") {
      teile.push(T.rot + " " + zeit(q.rot_seit));
      if (q.fehler) teile.push(q.fehler);
      teile.push(T.zuletzt + ": " + (q.letzt_ok ? zeit(q.letzt_ok) : T.nie));
      return teile.join(" · ");
    }
    var langsam = q.ms > 5000;
    var alt = q.gelb_min && q.alter_min != null && q.alter_min > q.gelb_min;
    teile.push(q.ampel === "gelb" ? (alt ? T.gelb_a : langsam ? T.gelb_l : T.gelb_u) : T.gruen);
    teile.push(langsam ? zahl(q.ms / 1000, 1) + " " + T.s : q.ms + " " + T.ms);
    if (q.alter_min != null && q.gelb_min) teile.push(T.daten + " " + dauer(q.alter_min) + " " + T.alt);
    return teile.join(" · ");
  }

  function zeige(stand, modus) {
    // modus: "aktiv" | "offline" | "inaktiv" (Datei fehlt) | "fehlt" (Datei da, aber nicht lesbar)
    box.textContent = "";
    var aktiv = modus === "aktiv";
    var kopf = el("p", "qm-stand");
    if (modus === "fehlt") {
      kopf.className = "qm-stand qm-offline";
      kopf.textContent = T.fehlt;
    } else if (modus === "inaktiv") {
      kopf.className = "qm-stand hinweis";
      kopf.textContent = T.inaktiv;
    } else if (modus === "offline") {
      kopf.className = "qm-stand qm-offline";
      kopf.textContent = T.offline + " " + zeit(stand.erzeugt) + T.offlineNach;
    } else {
      kopf.textContent = T.stand + ": " + zeit(stand.erzeugt) + " (" + T.takt + ")";
    }
    box.appendChild(kopf);
    var tab = el("table", "qm");
    var tr = el("tr");
    T.kopf.forEach(function (k, i) {
      var th = el("th", null, k);
      if (i === 0) { th.className = "qm-sr"; th.textContent = en ? "light" : "Ampel"; }
      tr.appendChild(th);
    });
    var thead = el("thead"); thead.appendChild(tr); tab.appendChild(thead);
    var tb = el("tbody");
    (stand.quellen || []).forEach(function (q) {
      var r = el("tr");
      var farbe = aktiv ? q.ampel : "grau";
      var td0 = el("td", "qm-a");
      var p = el("span", "qm-punkt qm-" + farbe);
      p.setAttribute("aria-hidden", "true");
      td0.appendChild(p);
      td0.appendChild(el("span", "qm-sr", aktiv ? (q.ampel === "gruen" ? T.gruen : q.ampel === "gelb" ? (en ? "warning" : "Warnung") : (en ? "failure" : "Ausfall")) : "–"));
      r.appendChild(td0);
      var td1 = el("td", "qm-n");
      var a = el("a", null, en ? q.name_en : q.name);
      a.href = q.url;
      a.rel = "noopener";
      td1.appendChild(a);
      r.appendChild(td1);
      r.appendChild(el("td", "qm-g", T.gruppe[q.gruppe] || q.gruppe));
      r.appendChild(el("td", "qm-z qm-z-" + farbe, zustand(q, aktiv)));
      tb.appendChild(r);
    });
    tab.appendChild(tb);
    box.appendChild(tab);
  }

  function hole(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) { var e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
      return r.json();
    });
  }

  var letzter = null;   // zuletzt gelesener Stand: auch ohne neue Datei nach 2 h auf "offline" schalten
  function bewerte() {
    if (!letzter) return;
    var alter = (Date.now() - new Date(letzter.erzeugt).getTime()) / 60000;
    // zu alt, ungueltig oder deutlich in der Zukunft: nicht als aktiv zeigen
    zeige(letzter, (alter <= OFFLINE_MIN && alter > -10) ? "aktiv" : "offline");
  }
  function laden() {
    hole(box.getAttribute("data-quelle")).then(function (stand) {
      letzter = stand;
      bewerte();
    }).catch(function (e) {
      if (letzter) { bewerte(); return; }       // schon etwas gezeigt: das Alter entscheidet weiter
      hole(box.getAttribute("data-beispiel")).then(function (b) {
        zeige(b, e && e.status === 404 ? "inaktiv" : "fehlt");
      }).catch(function () {
        box.textContent = T.fehlt;
      });
    });
  }
  laden();
  setInterval(laden, 5 * 60000);   // offene Tabs bleiben aktuell und werden rechtzeitig grau
})();
