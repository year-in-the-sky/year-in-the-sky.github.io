function karte(id, url){
  const m = L.map(id, {worldCopyJump:true});
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(m);
  fetch(url).then(r => r.json()).then(d => {
    const ctl = L.control.layers(null, null, {collapsed: false}).addTo(m);
    const labels = [];
    let gesamt = null;
    d.ordner.forEach((o, i) => {
      const g = L.geoJSON(o.geojson, {
        style: f => ({color: f.properties.farbe || '#333', weight: f.properties.breite ?? 1.5, stroke: f.properties.breite !== 0,
                      fillColor: f.properties.flaeche || f.properties.farbe, fillOpacity: f.properties.deckkraft || 0}),
        pointToLayer: (f, ll) => {
          const st = f.properties.stil || '';
          const mk = st.includes('max') || st.includes('best')
            ? L.marker(ll)
            : L.circleMarker(ll, {radius: 3, color: '#222', weight: 1, fillOpacity: .8});
          if (f.properties.name && !st.includes('max') && !st.includes('best')) {
            mk.bindTooltip(f.properties.name, {permanent: true, direction: 'right', className: 'lbl'});
            labels.push(mk);
          }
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
    m.fitBounds(gesamt || [[20, -30], [65, 40]]);
    const zeige = () => labels.forEach(l => { const t = l.getTooltip(); if (!t) return;
      if (m.getZoom() >= (d.label_zoom || 5)) l.openTooltip(); else l.closeTooltip(); });
    m.on('zoomend overlayadd', zeige); zeige();
  });
}
