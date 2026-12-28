// Draws the map with ordinary 2D canvas (Leaflet for the base map and gestures).
// No WebGL and no background worker, so it also works where those are switched off.
import * as L from './vendor/leaflet.js';

const RAD = Math.PI / 180;
const wx = (lon) => (lon + 180) / 360;
const wy = (lat) => { const s = Math.sin(lat * RAD); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

// Small evaluator for the style expressions this site uses. p = properties, z = zoom.
function val(e, p, z) {
  if (!Array.isArray(e)) return e;
  switch (e[0]) {
    case 'get': return p[e[1]];
    case 'literal': return e[1];
    case '==': return val(e[1], p, z) === val(e[2], p, z);
    case 'in': return val(e[2], p, z).includes(val(e[1], p, z));
    case 'all': for (let i = 1; i < e.length; i++) if (!val(e[i], p, z)) return false; return true;
    case 'any': for (let i = 1; i < e.length; i++) if (val(e[i], p, z)) return true; return false;
    case 'match': { const v = val(e[1], p, z); for (let i = 2; i < e.length - 1; i += 2) if (e[i] === v) return e[i + 1]; return e[e.length - 1]; }
    case 'interpolate': {
      if (z <= e[3]) return e[4];
      for (let i = 5; i < e.length; i += 2) if (z <= e[i]) return e[i - 1] + (e[i + 1] - e[i - 1]) * (z - e[i - 2]) / (e[i] - e[i - 2]);
      return e[e.length - 1];
    }
  }
  throw new Error('unknown expression ' + e[0]);
}

class Source {
  constructor(m) { this.m = m; this.f = []; this.x = this.y = new Float64Array(0); }
  setData(d) {
    const f = this.f = d.features, n = f.length, x = this.x = new Float64Array(n), y = this.y = new Float64Array(n);
    for (let i = 0; i < n; i++) if (f[i].geometry.type === 'Point') { const c = f[i].geometry.coordinates; x[i] = wx(c[0]); y[i] = wy(c[1]); }
    this.m._draw();
  }
}

const Overlay = L.Renderer.extend({
  options: { padding: 0.2 },
  initialize(o) { L.Renderer.prototype.initialize.call(this, o); this._layers = {}; },
  _initContainer() { this._container = document.createElement('canvas'); this._container.style.pointerEvents = 'none'; },
  _destroyContainer() { this._container.remove(); this._container = null; },
  _updatePaths() {},
  _update() {
    if (this._map._animatingZoom && this._bounds) return;
    L.Renderer.prototype._update.call(this);
    const b = this._bounds, c = this._container, s = b.getSize(), r = Math.min(3, window.devicePixelRatio || 1);
    L.DomUtil.setPosition(c, b.min);
    c.width = Math.round(s.x * r); c.height = Math.round(s.y * r);
    c.style.width = s.x + 'px'; c.style.height = s.y + 'px';
    this.paint(this, c, r);
    this.fire('update');
  }
});

class Map2D {
  constructor(o) {
    this.o = o; this.src = {}; this.lay = []; this.byId = {}; this.img = {}; this.placed = {}; this.queued = false;
    const h = this._readHash(), box = document.getElementById(o.container);
    const m = this.m = L.map(box, { center: h ? h.center : [o.center[1], o.center[0]], zoom: (h ? h.zoom : o.zoom) + 1, minZoom: o.minZoom + 1, maxZoom: o.maxZoom + 1, zoomControl: false, attributionControl: false,
      maxBounds: [[o.maxBounds[0][1], o.maxBounds[0][0]], [o.maxBounds[1][1], o.maxBounds[1][0]]] });
    L.tileLayer(o.tiles.url, { minZoom: o.minZoom + 1, maxZoom: o.maxZoom + 1, maxNativeZoom: o.tiles.maxzoom, attribution: '' }).addTo(m);
    this.over = new Overlay(); this.over.paint = (a, c, r) => this._paint(a, c, r);
    this.over.addTo(m);
    this._controls(o.attribution);
    m.on('moveend', () => { const c = m.getCenter(); this._hash = '#' + this.getZoom() + '/' + c.lat.toFixed(4) + '/' + c.lng.toFixed(4); try { history.replaceState(history.state, '', this._hash); } catch (e) { /* not important */ } });
    addEventListener('hashchange', () => { if (location.hash === this._hash) return; const k = this._readHash(); if (k) m.setView(k.center, k.zoom + 1); });
    if (window.ResizeObserver) new ResizeObserver(() => m.invalidateSize({ pan: false })).observe(box);
  }
  _readHash() {
    const h = /^#([\d.]+)\/(-?[\d.]+)\/(-?[\d.]+)/.exec(location.hash);
    return h && h.slice(1).every((x) => isFinite(x)) && Math.abs(h[2]) < 85 ? { zoom: Math.round(Number(h[1])), center: [Number(h[2]), Number(h[3])] } : null;
  }
  _controls(attribution) {
    const m = this.m, add = (position, make) => { const C = L.Control.extend({ onAdd: make }); new C({ position: position }).addTo(m); };
    add('topleft', () => {
      const d = L.DomUtil.create('div', 'attr open'), b = L.DomUtil.create('button', '', d), t = L.DomUtil.create('span', '', d);
      b.type = 'button'; b.textContent = 'i'; b.setAttribute('aria-label', '地図の出典'); b.setAttribute('aria-expanded', 'true'); t.innerHTML = attribution;
      const set = (on) => { d.classList.toggle('open', on); b.setAttribute('aria-expanded', String(on)); };
      b.addEventListener('click', () => set(!d.classList.contains('open')));
      m.once('dragstart', () => set(false));
      L.DomEvent.disableClickPropagation(d);
      return d;
    });
    L.control.zoom({ position: 'topright', zoomInTitle: '拡大', zoomOutTitle: '縮小' }).addTo(m);
    add('topright', () => {
      const d = L.DomUtil.create('div', 'leaflet-bar loc'), b = L.DomUtil.create('button', '', d); let mark = null;
      b.type = 'button'; b.title = '現在地'; b.setAttribute('aria-label', '現在地へ移動');
      b.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="9" cy="9" r="5"/><path d="M9 0v4M9 14v4M0 9h4M14 9h4"/></svg>';
      b.addEventListener('click', () => {
        const fail = () => { b.classList.remove('busy'); this.fail && this.fail(); };
        if (!navigator.geolocation) { fail(); return; }
        b.classList.add('busy');
        navigator.geolocation.getCurrentPosition((p) => {
          b.classList.remove('busy');
          const at = [p.coords.latitude, p.coords.longitude];
          if (mark) mark.remove();
          mark = L.layerGroup([L.circle(at, { radius: p.coords.accuracy, weight: 1, color: '#1d74e8', fillOpacity: 0.12, interactive: false }), L.circleMarker(at, { radius: 7, weight: 3, color: '#fff', fillColor: '#1d74e8', fillOpacity: 1, interactive: false })]).addTo(m);
          m.setView(at, Math.max(m.getZoom(), 14));
        }, fail, { enableHighAccuracy: true, timeout: 15000 });
      });
      L.DomEvent.disableClickPropagation(d);
      return d;
    });
    L.control.scale({ position: 'topright', imperial: false }).addTo(m);
  }
  on(e, f) {
    if (e === 'load') setTimeout(f, 0);
    else if (e === 'click' || e === 'mousemove') this.m.on(e, (x) => f({ point: x.containerPoint, lngLat: x.latlng }));
    else this.m.on(e, f);
  }
  addSource(id) { this.src[id] = new Source(this); }
  getSource(id) { return this.src[id]; }
  addImage(id, d, o) { const c = document.createElement('canvas'); c.width = d.width; c.height = d.height; c.getContext('2d').putImageData(d, 0, 0); this.img[id] = { c: c, w: d.width / o.pixelRatio, h: d.height / o.pixelRatio }; }
  hasImage(id) { return id in this.img; }
  addLayer(l) { const x = { ...l, vis: true }; this.lay.push(x); this.byId[l.id] = x; }
  getLayer(id) { return this.byId[id]; }
  setFilter(id, f) { this.byId[id].filter = f; this._draw(); }
  setLayoutProperty(id, k, v) { this.byId[id].vis = v === 'visible'; this._draw(); }
  getLayoutProperty(id) { return this.byId[id].vis ? 'visible' : 'none'; }
  getZoom() { return this.m.getZoom() - 1; }
  getBounds() { return this.m.getBounds(); }
  getCenter() { return this.m.getCenter(); }
  getCanvas() { return this.m.getContainer(); }
  jumpTo(o) { this.m.setView([o.center[1], o.center[0]], Math.round(o.zoom) + 1, { animate: false }); }
  fitBounds(b, o) {
    const p = typeof o.padding === 'number' ? { top: o.padding, left: o.padding, right: o.padding, bottom: o.padding } : o.padding;
    this.m.fitBounds([[b[0][1], b[0][0]], [b[1][1], b[1][0]]], { paddingTopLeft: [p.left, p.top], paddingBottomRight: [p.right, p.bottom], maxZoom: (o.maxZoom || 18) + 1 });
  }
  _draw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; if (this.over._map) this.over._update(); });
  }
  _on(l, z) { return l.vis && !(l.minzoom != null && z < l.minzoom) && !(l.maxzoom != null && z >= l.maxzoom); }
  _circle(q, p, z, r, cache) {
    const col = val(q['circle-color'] || '#000', p, z), line = val(q['circle-stroke-color'] || '#000', p, z), key = col + line;
    let s = cache[key];
    if (s) return s;
    const rad = val(q['circle-radius'], p, z), w = val(q['circle-stroke-width'] || 0, p, z), half = Math.ceil((rad + w + 1) * r), c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = half * 2;
    g.beginPath(); g.arc(half, half, rad * r, 0, 7); g.globalAlpha = q['circle-opacity'] == null ? 1 : q['circle-opacity']; g.fillStyle = col; g.fill();
    if (w) { g.globalAlpha = 1; g.beginPath(); g.arc(half, half, (rad + w / 2) * r, 0, 7); g.lineWidth = w * r; g.strokeStyle = line; g.stroke(); }
    return cache[key] = { c: c, half: half };
  }
  _paint(over, canvas, r) {
    const g = canvas.getContext('2d'), m = this.m, z = this.getZoom(), size = 256 * Math.pow(2, m.getZoom()), o = m.getPixelOrigin(), b = over._bounds, ox = o.x + b.min.x, oy = o.y + b.min.y, W = canvas.width / r, H = canvas.height / r;
    for (const l of this.lay) {
      if (!this._on(l, z)) continue;
      const s = this.src[l.source], q = l.paint || {}, n = s.f.length;
      if (l.type === 'fill' || l.type === 'line') {
        for (const f of s.f) {
          g.beginPath();
          f.geometry.coordinates[0].forEach((c, i) => { const x = (wx(c[0]) * size - ox) * r, y = (wy(c[1]) * size - oy) * r; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
          g.closePath();
          if (l.type === 'fill') { g.globalAlpha = q['fill-opacity']; g.fillStyle = q['fill-color']; g.fill(); g.globalAlpha = 1; } else { g.lineWidth = q['line-width'] * r; g.strokeStyle = q['line-color']; g.stroke(); }
        }
        continue;
      }
      const cache = {}, y0 = l.layout || {}, scale = l.type === 'symbol' ? val(y0['icon-size'] || 1, {}, z) : 1, wait = y0['symbol-sort-key'] ? [] : null;
      g.globalAlpha = q['icon-opacity'] == null ? 1 : q['icon-opacity'];
      for (let i = 0; i < n; i++) {
        const x = s.x[i] * size - ox, y = s.y[i] * size - oy;
        if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
        const p = s.f[i].properties;
        if (l.filter && !val(l.filter, p, z)) continue;
        if (l.type === 'circle') { const c = this._circle(q, p, z, r, cache); g.drawImage(c.c, Math.round(x * r - c.half), Math.round(y * r - c.half)); continue; }
        const im = this.img[val(y0['icon-image'], p, z)];
        if (!im) continue;
        if (wait) wait.push([val(y0['symbol-sort-key'], p, z), x, y, im, i]);
        else g.drawImage(im.c, (x - im.w * scale / 2) * r, (y - im.h * scale / 2) * r, im.w * scale * r, im.h * scale * r);
      }
      if (wait) {
        const pad = y0['icon-padding'] || 2, boxes = [];
        wait.sort((a, c) => a[0] - c[0]).forEach((a) => {
          const w = a[3].w / 2 + pad / 2, h = a[3].h / 2 + pad / 2;
          if (boxes.some((k) => Math.abs(k.x - a[1]) < k.w + w && Math.abs(k.y - a[2]) < k.h + h)) return;
          boxes.push({ x: a[1], y: a[2], w: w, h: h, i: a[4] });
          g.drawImage(a[3].c, (a[1] - a[3].w / 2) * r, (a[2] - a[3].h / 2) * r, a[3].w * r, a[3].h * r);
        });
        this.placed[l.id] = boxes;
      }
      g.globalAlpha = 1;
    }
  }
  queryRenderedFeatures(a, o) {
    const m = this.m, z = this.getZoom(), size = 256 * Math.pow(2, m.getZoom()), k = m.getPixelBounds().min, out = [];
    const bx = Array.isArray(a) ? [a[0][0], a[0][1], a[1][0], a[1][1]] : [a.x, a.y, a.x, a.y];
    for (const id of o.layers) {
      const l = this.byId[id];
      if (!this._on(l, z)) continue;
      const s = this.src[l.source], q = l.paint || {}, hit = (i) => out.push({ type: 'Feature', geometry: s.f[i].geometry, properties: s.f[i].properties, layer: { id: id } });
      if (this.placed[id]) {
        const only = new Set(this.placed[id].map((b) => b.i));
        only.forEach((i) => { const x = s.x[i] * size - k.x, y = s.y[i] * size - k.y, im = this.img[val(l.layout['icon-image'], s.f[i].properties, z)]; if (x + im.w / 2 >= bx[0] && x - im.w / 2 <= bx[2] && y + im.h / 2 >= bx[1] && y - im.h / 2 <= bx[3]) hit(i); });
        continue;
      }
      const pad = l.type === 'circle' ? val(q['circle-radius'], {}, z) + (val(q['circle-stroke-width'] || 0, {}, z)) : 9 * val(l.layout['icon-size'] || 1, {}, z);
      const x0 = (bx[0] - pad + k.x) / size, x1 = (bx[2] + pad + k.x) / size, y0 = (bx[1] - pad + k.y) / size, y1 = (bx[3] + pad + k.y) / size;
      for (let i = 0; i < s.f.length; i++) if (s.x[i] >= x0 && s.x[i] <= x1 && s.y[i] >= y0 && s.y[i] <= y1 && (!l.filter || val(l.filter, s.f[i].properties, z))) hit(i);
    }
    return out;
  }
}

class Popup {
  constructor(o) { this.p = L.popup({ maxWidth: parseInt(o.maxWidth, 10), minWidth: 200, offset: [0, o.offset ? -o.offset + 7 : 2], autoPanPaddingTopLeft: [10, 20], autoPanPaddingBottomRight: [54, innerWidth < 720 ? 150 : 20] }); }
  setLngLat(c) { this.p.setLatLng([c[1], c[0]]); return this; }
  setDOMContent(d) { this.p.setContent(d); return this; }
  addTo(m) { this.p.openOn(m.m); return this; }
  on(e, f) { this.p.on(e === 'close' ? 'remove' : e, f); return this; }
}

export { Map2D as Map, Popup };
