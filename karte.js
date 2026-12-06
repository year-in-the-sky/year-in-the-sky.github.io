function karte(id, url){
  // gleich eine Ansicht setzen: ohne sie zeichnet Leaflet manche Linien (Zone bis 85°) beim spaeteren fitBounds nicht
  const m = L.map(id, {worldCopyJump:true, scrollWheelZoom:false, maxBoundsViscosity: 1}).setView([30, 0], 2);   // Mausrad erst nach Klick (Seite scrollt sonst nicht)
  m.once('click focus', () => m.scrollWheelZoom.enable());
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(m);
  fetch(url).then(r => r.json()).then(d => {
    const ctl = L.control.layers(null, null, {collapsed: innerWidth < 700}).addTo(m);   // am Handy eingeklappt
    const labels = [];
    let gesamt = null, hatOrt = false;
    d.ordner.forEach((o, i) => {
      const g = L.geoJSON(o.geojson, {
        style: f => ({color: f.properties.farbe || '#333', weight: f.properties.breite ?? 1.5, stroke: f.properties.breite !== 0,
                      dashArray: (f.properties.stil || '').includes('weg') ? '6 5' : null,
                      fillColor: f.properties.flaeche || f.properties.farbe, fillOpacity: f.properties.deckkraft || 0}),
        pointToLayer: (f, ll) => {
          const st = f.properties.stil || '';
          if (st.startsWith('lbl')) {        // reine Beschriftung (z. B. Uhrzeit an einer Linie)
            const mk = L.circleMarker(ll, {radius: 0, stroke: false, fillOpacity: 0, interactive: false});
            mk.bindTooltip(f.properties.name, {permanent: true, direction: 'center', className: 'lbl zeit'});
            mk.zmin = st === 'lbl_f' ? 7 : null;
            labels.push(mk);
            return mk;
          }
          const mk = st.includes('max') ? L.marker(ll)
            : st.includes('best')            // bester Beobachtungsort: Punkt statt grosser Nadel (verdeckt sonst die Mitte)
              ? L.circleMarker(ll, {radius: 6, color: '#fff', weight: 2, fillColor: '#2a6fdb', fillOpacity: 1})
              : L.circleMarker(ll, {radius: 3, color: '#222', weight: 1, fillOpacity: .8});
          if (f.properties.name && !st.includes('max') && !st.includes('best')) {
            mk.bindTooltip(f.properties.name, {permanent: true, direction: 'right', className: 'lbl'});
            mk.zmin = st === 'partlabel' ? 4 : null;          // Grad der Bedeckung ab Zoom 4 (darunter zu dicht)
            labels.push(mk);
          }
          if (st === 'ort') hatOrt = true;
          return mk;
        },
        onEachFeature: (f, l) => {
          const p = f.properties;
          if (p.name || p.beschreibung) l.bindPopup('<b>' + (p.name || '') + '</b>' + (p.beschreibung ? '<br>' + p.beschreibung : ''));
        }
      });
      if (o.sichtbar !== false) g.addTo(m);
      ctl.addOverlay(g, o.name);
      const b = g.getBounds();
      if (b.isValid() && o.rahmen) gesamt = gesamt ? gesamt.extend(b) : L.latLngBounds(b.getSouthWest(), b.getNorthEast());
    });
    if (d.ort && !hatOrt)                    // Standort markieren, falls die Karte ihn nicht selbst hat
      L.circleMarker([d.ort.lat, d.ort.lon], {radius: 6, color: '#fff', weight: 2, fillColor: '#d4145a', fillOpacity: 1})
        .bindTooltip(d.ort.name, {permanent: true, direction: 'right', className: 'lbl'}).addTo(m);
    if (gesamt)                              // Rahmen auf ±80° begrenzen (Mercator endet bei 85°)
      gesamt = L.latLngBounds([Math.max(gesamt.getSouth(), -80), gesamt.getWest()], [Math.min(gesamt.getNorth(), 80), gesamt.getEast()]);
    m.fitBounds(gesamt || [[20, -30], [65, 40]]);
    m.setMaxBounds([[-85, -1e3], [85, 1e3]]);   // kein grauer Rand ueber 85° (erst nach fitBounds, sonst zeichnet Leaflet ohne Ansicht)
    const zeige = () => labels.forEach(l => { const t = l.getTooltip(); if (!t) return;
      if (m.getZoom() >= (l.zmin || d.label_zoom || 5)) l.openTooltip(); else l.closeTooltip(); });
    m.on('zoomend overlayadd', zeige); zeige();
  });
}
