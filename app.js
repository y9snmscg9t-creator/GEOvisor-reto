/* Visor RETO: KMZ / KML / Shapefile (ZIP) en el navegador. Todo se procesa en el dispositivo. */
{
'use strict';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let IN_CLAUDE = false; try { IN_CLAUDE = !!window.claude || window.self !== window.top; } catch (e) { IN_CLAUDE = true; }
const PALETTE = ['#F36E21','#FFD23F','#3DDC97','#FF5DA2','#4CC9F0','#C77DFF','#FF8F5A','#B8F35B'];

/* ---------- Sistemas de coordenadas ---------- */
const tm = (lat, lon, k, x, y, ell = 'GRS80', tw = '0,0,0,0,0,0,0') =>
  `+proj=tmerc +lat_0=${lat} +lon_0=${lon} +k=${k} +x_0=${x} +y_0=${y} +ellps=${ell} +towgs84=${tw} +units=m +no_defs`;
const CRS = {
  'EPSG:4326': ['WGS84, geográficas (lat/long)', '+proj=longlat +datum=WGS84 +no_defs'],
  'EPSG:4686': ['MAGNA-SIRGAS, geográficas', '+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs'],
  'EPSG:9377': ['MAGNA-SIRGAS / CTM12 Origen Nacional', tm(4, -73, 0.9992, 5000000, 2000000)],
  'EPSG:3116': ['MAGNA-SIRGAS / Colombia Bogotá', tm(4.596200416666666, -74.07750791666666, 1, 1000000, 1000000)],
  'EPSG:3115': ['MAGNA-SIRGAS / Colombia Oeste', tm(4.596200416666666, -77.07750791666666, 1, 1000000, 1000000)],
  'EPSG:3114': ['MAGNA-SIRGAS / Colombia Oeste Oeste', tm(4.596200416666666, -80.07750791666666, 1, 1000000, 1000000)],
  'EPSG:3117': ['MAGNA-SIRGAS / Colombia Este Central', tm(4.596200416666666, -71.07750791666666, 1, 1000000, 1000000)],
  'EPSG:3118': ['MAGNA-SIRGAS / Colombia Este', tm(4.596200416666666, -68.07750791666666, 1, 1000000, 1000000)],
  'EPSG:21897': ['Datum Bogotá 1975 / Colombia Bogotá', tm(4.599047222222222, -74.08091666666667, 1, 1000000, 1000000, 'intl', '307,304,-318,0,0,0,0')],
  'EPSG:32617': ['WGS84 / UTM zona 17N', '+proj=utm +zone=17 +datum=WGS84 +units=m +no_defs'],
  'EPSG:32618': ['WGS84 / UTM zona 18N', '+proj=utm +zone=18 +datum=WGS84 +units=m +no_defs'],
  'EPSG:32619': ['WGS84 / UTM zona 19N', '+proj=utm +zone=19 +datum=WGS84 +units=m +no_defs'],
};
for (const [k, v] of Object.entries(CRS)) proj4.defs(k, v[1]);
const crsName = c => CRS[c] ? `${CRS[c][0]} (${c})` : c;
const toCTM = proj4('EPSG:4326', 'EPSG:9377');
const inColombia = (lon, lat) => lon > -82 && lon < -66 && lat > -5 && lat < 14;

function guessCRS(b) { // b = [minx,miny,maxx,maxy] en coordenadas del archivo
  const [x0, y0, x1, y1] = b;
  if (x0 >= -180 && x1 <= 180 && y0 >= -90 && y1 <= 90) return ['EPSG:4326', 'Las coordenadas parecen geográficas (grados).'];
  if (x0 > 3.5e6 && x1 < 6.5e6 && y0 > 0.8e6 && y1 < 3.6e6) return ['EPSG:9377', 'Las coordenadas coinciden con el rango de CTM12 (Este ≈ 5.000.000).'];
  if (x0 > 2e5 && x1 < 1.95e6 && y0 > 0 && y1 < 2.1e6) return ['EPSG:3116', 'Las coordenadas parecen planas de Gauss-Krüger (origen Bogotá). Si el archivo es de otra zona de Colombia, cámbiala abajo.'];
  if (x0 > 1.5e5 && x1 < 8.5e5 && y1 < 1e7) return ['EPSG:32618', 'Las coordenadas parecen UTM.'];
  return ['EPSG:9377', 'No se pudo reconocer el rango de las coordenadas.'];
}
function crsFromPrj(wkt) {
  const t = wkt.toUpperCase();
  if (/ORIGEN.?NACIONAL|CTM.?12/.test(t)) return 'EPSG:9377';
  const m = t.match(/AUTHORITY\["EPSG",\s*"?(\d+)"?\]\s*\]\s*$/);
  if (m && CRS['EPSG:' + m[1]]) return 'EPSG:' + m[1];
  try { proj4(wkt, 'EPSG:4326', [0, 0]); return wkt; } catch (e) { return null; }
}
function prjTitle(wkt) { const m = wkt.match(/^\s*(?:PROJCS|GEOGCS|PROJCRS|GEOGCRS)\["([^"]+)"/i); return m ? m[1].replace(/_/g, ' ') : 'definido en el .prj'; }

/* ---------- Geometría ---------- */
const mapCoords = (g, fn) => {
  if (!g) return g;
  if (g.type === 'GeometryCollection') return {type: g.type, geometries: g.geometries.map(x => mapCoords(x, fn))};
  const rec = c => typeof c[0] === 'number' ? fn(c) : c.map(rec);
  return {type: g.type, coordinates: rec(g.coordinates)};
};
function eachCoord(g, fn) {
  if (!g) return;
  if (g.type === 'GeometryCollection') return g.geometries.forEach(x => eachCoord(x, fn));
  const rec = c => typeof c[0] === 'number' ? fn(c) : c.forEach(rec);
  rec(g.coordinates);
}
function bboxOf(fc) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const f of fc.features) eachCoord(f.geometry, c => { if (c[0] < b[0]) b[0] = c[0]; if (c[1] < b[1]) b[1] = c[1]; if (c[0] > b[2]) b[2] = c[0]; if (c[1] > b[3]) b[3] = c[1]; });
  return b;
}
const flatGeoms = g => !g ? [] : g.type === 'GeometryCollection' ? g.geometries.flatMap(flatGeoms) : [g];
const G = geodesic.Geodesic.WGS84;
function ringGeo(ring, closed) { // ring: [[lon,lat],...]
  const p = G.Polygon(!closed);
  const pts = closed && ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring;
  for (const c of pts) p.AddPoint(c[1], c[0]);
  const r = p.Compute(false, true);
  return {area: Math.abs(r.area || 0), perim: r.perimeter || 0};
}
function planarArea(ring) { let a = 0; for (let i = 0, n = ring.length; i < n; i++) { const p = ring[i], q = ring[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function measureGeom(geom) {
  let area = 0, perim = 0, len = 0, ctm = 0, polys = 0, lines = 0, pts = 0;
  for (const g of flatGeoms(geom)) {
    const P = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const rings of P) {
      polys++;
      rings.forEach((r, i) => { const m = ringGeo(r, true); const s = i ? -1 : 1; area += s * m.area; perim += m.perim; ctm += s * Math.abs(planarArea(r.map(c => toCTM.forward([c[0], c[1]])))); });
    }
    const L = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const l of L) { lines++; len += ringGeo(l, false).perim; }
    if (g.type === 'Point' || g.type === 'MultiPoint') pts++;
  }
  return {area, perim, len, ctm, polys, lines, pts};
}
const nf = (v, d = 0) => v.toLocaleString('es-CO', {minimumFractionDigits: d, maximumFractionDigits: d});
const fmtLen = m => m >= 1000 ? nf(m / 1000, m >= 1e5 ? 1 : 3) + ' km' : nf(m, m < 100 ? 2 : 1) + ' m';
const fmtArea = m2 => m2 >= 1e4 ? nf(m2 / 1e4, m2 >= 1e7 ? 1 : 4) + ' ha' : nf(m2, 1) + ' m²';
function dms(v, pos, neg) { const s = v < 0 ? neg : pos; v = Math.abs(v); const d = Math.floor(v), mm = (v - d) * 60, m = Math.floor(mm), ss = (mm - m) * 60; return `${d}° ${m}′ ${nf(ss, 2)}″ ${s}`; }

/* ---------- Mapa ---------- */
const map = L.map('map', {preferCanvas: true, zoomControl: true, attributionControl: true, tap: false}).setView([4.6, -74.1], 6);
map.zoomControl.setPosition('bottomright');
const esriAttr = 'Imágenes © Esri, Maxar, Earthstar Geographics';
const T = (url, o) => L.tileLayer(url, Object.assign({maxZoom: 21, crossOrigin: 'anonymous'}, o));
const BASES = {
  sat: ['Satélite', () => T('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxNativeZoom: 19, attribution: esriAttr})],
  hyb: ['Satélite + nombres', () => L.layerGroup([
    T('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxNativeZoom: 19, attribution: esriAttr}),
    T('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {maxNativeZoom: 19}),
    T('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', {maxNativeZoom: 19, opacity: .8})])],
  osm: ['Calles (OpenStreetMap)', () => T('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxNativeZoom: 19, attribution: '© colaboradores de OpenStreetMap'})],
  topo: ['Topográfico', () => T('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {maxNativeZoom: 19, attribution: '© Esri'})],
};
let baseKey = 'hyb', baseLayer = null, tileErrors = 0, tileWarned = false;
function setBase(k) {
  if (baseLayer) map.removeLayer(baseLayer);
  baseKey = k; baseLayer = BASES[k][1]().addTo(map);
  const each = baseLayer.eachLayer ? f => baseLayer.eachLayer(f) : f => f(baseLayer);
  each(l => l.on('tileerror', () => { if (++tileErrors > 6 && !tileWarned) { tileWarned = true; toast(IN_CLAUDE ? 'En esta vista previa el mapa de fondo está bloqueado. En el enlace publicado sí aparece el satélite.' : 'No se pudo cargar el mapa de fondo (¿sin internet?). Tus capas sí se ven.', 'warn', 7000); } }));
  try { localStorage.setItem('reto.base', k); } catch (e) {}
}
try { const b = localStorage.getItem('reto.base'); if (BASES[b]) baseKey = b; } catch (e) {}
setBase(baseKey);
const hlLayer = L.layerGroup().addTo(map);

/* ---------- Estado ---------- */
const layers = [];
let nextId = 1, showLabels = true;
let blobUrls = [];

/* ---------- UI básica ---------- */
let toastTimer;
function toast(msg, kind = '', ms = 3500) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast ' + kind; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, ms);
}
let sheetKind = null;
function openSheet(kind, title, html) {
  sheetKind = kind; $('#sheetTitle').textContent = title; $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false; $('#sheetBody').scrollTop = 0;
  document.querySelectorAll('.dock button').forEach(b => b.classList.toggle('on', b.dataset.k === kind));
}
function closeSheet() { $('#sheet').hidden = true; sheetKind = null; hlLayer.clearLayers(); document.querySelectorAll('.dock button').forEach(b => b.classList.toggle('on', b.id === 'btnMeasure' && measure.on)); }
$('#sheetClose').onclick = closeSheet;
$('#btnLayers').dataset.k = 'layers'; $('#btnExport').dataset.k = 'export'; $('#btnHelp').dataset.k = 'help';
function refreshChrome() {
  $('#empty').hidden = layers.length > 0;
  const c = $('#layerCount'); c.hidden = !layers.length; c.textContent = layers.length;
  if (sheetKind === 'layers') showLayers();
  if (sheetKind === 'export') showExport();
}

/* ---------- Lectura de archivos ---------- */
$('#btnOpen').onclick = $('#btnOpen2').onclick = () => $('#file').click();
$('#file').onchange = e => { handleFiles([...e.target.files]); e.target.value = ''; };
async function handleFiles(files) {
  if (!files.length) return;
  toast(files.length > 1 ? `Abriendo ${files.length} archivos…` : `Abriendo ${files[0].name}…`, '', 60000);
  let added = 0;
  for (const f of files) {
    try { added += await loadFile(f); }
    catch (err) { console.error(err); toast(`No se pudo abrir ${f.name}: ${err.message || err}`, 'warn', 7000); return; }
  }
  if (added) { zoomAll(); toast(added === 1 ? 'Capa cargada. Toca un elemento para ver sus datos.' : `${added} capas cargadas. Toca un elemento para ver sus datos.`); }
  refreshChrome();
  const warn = layers.find(l => l.warnNew); if (warn) { warn.warnNew = false; showLayers(); }
}
async function loadFile(file) {
  const buf = await file.arrayBuffer();
  const u8 = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  const isZip = u8[0] === 0x50 && u8[1] === 0x4b;
  const base = file.name.replace(/\.[^.]+$/, '');
  if (isZip) return loadZip(buf, base, /\.kmz$/i.test(file.name));
  const text = new TextDecoder().decode(buf);
  if (/<kml[\s>]/i.test(text.slice(0, 5000)) || /\.kml$/i.test(file.name)) return addKml(text, base, null);
  if (/\.(shp|dbf|shx|prj)$/i.test(file.name)) throw new Error('para Shapefile envía o abre el ZIP que contiene .shp, .dbf, .shx y .prj juntos');
  throw new Error('formato no reconocido. Usa KMZ, KML o Shapefile en ZIP');
}
async function loadZip(buf, base, isKmz) {
  const zip = await JSZip.loadAsync(buf);
  const entries = Object.values(zip.files).filter(e => !e.dir && !/(^|\/)(__MACOSX|\.)/.test(e.name));
  let n = 0;
  const kmls = entries.filter(e => /\.kml$/i.test(e.name));
  if (kmls.length) {
    const main = kmls.find(e => /(^|\/)doc\.kml$/i.test(e.name)) || kmls[0];
    const list = isKmz ? [main] : kmls;
    for (const k of list) n += await addKml(await k.async('string'), list.length > 1 ? k.name.replace(/^.*\/|\.kml$/gi, '') : base, zip, k.name);
  }
  for (const e of entries.filter(e => /\.kmz$/i.test(e.name))) n += await loadZip(await e.async('arraybuffer'), e.name.replace(/^.*\/|\.kmz$/gi, ''), true);
  const shps = entries.filter(e => /\.shp$/i.test(e.name));
  for (const s of shps) {
    const stem = s.name.slice(0, -4).toLowerCase();
    const sib = ext => entries.find(e => e.name.toLowerCase() === stem + ext);
    n += await addShp(s, sib('.dbf'), sib('.prj'), sib('.cpg'), shps.length > 1 ? s.name.replace(/^.*\/|\.shp$/gi, '') : base);
  }
  if (!n) throw new Error(isKmz ? 'el KMZ no contiene un KML válido' : 'el ZIP no contiene un .shp ni un .kml');
  return n;
}

/* KML / KMZ */
async function addKml(text, name, zip, kmlPath) {
  const dom = new DOMParser().parseFromString(text, 'text/xml');
  if (dom.querySelector('parsererror')) throw new Error('el KML está dañado o incompleto');
  const fc = toGeoJSON.kml(dom, {skipNullGeometry: true});
  const docName = dom.querySelector('Document > name, Folder > name');
  const resolve = async href => {
    if (!href) return null;
    if (/^(https?:|data:)/i.test(href)) return /^https:|^data:/i.test(href) ? href : href.replace(/^http:/i, 'https:');
    if (!zip) return null;
    const dir = kmlPath && kmlPath.includes('/') ? kmlPath.replace(/[^/]*$/, '') : '';
    const clean = decodeURIComponent(href).replace(/^\.\//, '');
    const ent = zip.file(dir + clean) || zip.file(clean) || Object.values(zip.files).find(e => e.name.toLowerCase().endsWith(clean.toLowerCase()));
    if (!ent) return null;
    const url = URL.createObjectURL(await ent.async('blob')); blobUrls.push(url); return url;
  };
  const overlays = [];
  for (const f of fc.features) {
    const p = f.properties || (f.properties = {});
    if (p['@geometry-type'] === 'groundoverlay') { overlays.push(f); continue; }
    if (p.icon) p.icon = await resolve(p.icon);
    expandDescription(p);
  }
  for (const o of overlays) o.properties.icon = await resolve(o.properties.icon);
  fc.features = fc.features.filter(f => f.properties['@geometry-type'] !== 'groundoverlay');
  if (!fc.features.length && !overlays.length) return 0;
  addLayer({name: (docName && docName.textContent.trim()) || name, kind: zip ? 'KMZ' : 'KML', fc, overlays, crs: 'EPSG:4326', crsSource: 'kml'});
  return 1;
}
function expandDescription(p) { // tablas HTML de ArcGIS/Google Earth -> atributos; resto -> texto plano
  const d = p.description; if (!d) return;
  const html = typeof d === 'object' ? d.value : String(d);
  if (!/<[a-z][\s\S]*>/i.test(html)) { p.description = html; return; }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let got = 0;
  doc.querySelectorAll('tr').forEach(tr => {
    const c = tr.querySelectorAll('td,th');
    if (c.length === 2) { const k = c[0].textContent.trim(), v = c[1].textContent.trim(); if (k && !(k in p)) { p[k] = v; got++; } }
  });
  const txt = doc.body.textContent.replace(/\s+/g, ' ').trim();
  if (got) delete p.description; else p.description = txt;
}

/* Shapefile */
async function addShp(shpE, dbfE, prjE, cpgE, name) {
  const shpBuf = await shpE.async('arraybuffer');
  const dbfBuf = dbfE ? await dbfE.async('arraybuffer') : null;
  let enc = 'utf-8';
  if (cpgE) { const c = (await cpgE.async('string')).trim().toLowerCase(); enc = /1252|latin|8859/.test(c) ? 'windows-1252' : c.includes('utf') ? 'utf-8' : (c || 'utf-8'); }
  else if (dbfBuf) { try { new TextDecoder('utf-8', {fatal: true}).decode(dbfBuf); } catch (e) { enc = 'windows-1252'; } }
  const raw = await shapefile.read(shpBuf, dbfBuf, {encoding: enc});
  raw.features = raw.features.filter(f => f.geometry);
  if (!raw.features.length) return 0;
  const notes = [];
  let crs, crsSource;
  const prjText = prjE ? (await prjE.async('string')).trim() : '';
  if (prjText) {
    crs = crsFromPrj(prjText); crsSource = 'prj';
    if (!crs) { const g = guessCRS(bboxOf(raw)); crs = g[0]; crsSource = 'assumed'; notes.push(`El .prj (“${prjTitle(prjText)}”) no se pudo interpretar. ${g[1]}`); }
  } else {
    const g = guessCRS(bboxOf(raw)); crs = g[0]; crsSource = 'assumed'; notes.push(g[1]);
  }
  const L0 = addLayer({name, kind: 'Shape', raw, crs, crsSource, prjTitle: prjText ? prjTitle(prjText) : '', notes, enc});
  if (crsSource === 'assumed') { L0.warnNew = true; toast(`“${name}” no trae .prj: se asumió ${CRS[crs] ? CRS[crs][0] : crs}. Puedes cambiarlo en Capas.`, 'warn', 9000); }
  return 1;
}
function project(raw, crs) {
  if (crs === 'EPSG:4326' || crs === 'EPSG:4686') return raw;
  const tr = proj4(crs, 'EPSG:4326');
  return {type: 'FeatureCollection', features: raw.features.map(f => ({type: 'Feature', properties: f.properties, geometry: mapCoords(f.geometry, c => tr.forward([c[0], c[1]]))}))};
}

/* ---------- Capas ---------- */
const STYLE_KEYS = new Set(['stroke', 'stroke-opacity', 'stroke-width', 'fill', 'fill-opacity', 'icon', 'icon-color', 'icon-opacity', 'icon-scale', 'icon-heading', 'icon-offset', 'icon-offset-units', 'label-color', 'label-opacity', 'label-scale', 'marker-color', 'styleUrl', 'styleHash', 'styleMapHash', '@geometry-type', 'visibility', 'timespan', 'timestamp']);
function addLayer(o) {
  const L0 = Object.assign({id: nextId++, visible: true, color: PALETTE[(nextId - 2) % PALETTE.length], overlays: [], notes: []}, o);
  if (L0.raw) L0.fc = project(L0.raw, L0.crs);
  layers.push(L0); render(L0); return L0;
}
function featureName(p) { for (const k of ['name', 'Name', 'NAME', 'nombre', 'Nombre', 'NOMBRE', 'label', 'id', 'ID']) if (p[k] != null && String(p[k]).trim()) return String(p[k]).trim(); return ''; }
function render(L0) {
  if (L0.group) map.removeLayer(L0.group);
  const g = L.featureGroup();
  const useStyle = L0.kind !== 'Shape';
  const gj = L.geoJSON(L0.fc, {
    style: f => {
      const p = f.properties || {};
      const c = useStyle && p.stroke || L0.color;
      return {color: c, weight: useStyle && p['stroke-width'] ? Math.max(1.5, Math.min(+p['stroke-width'], 8)) : 2.5, opacity: useStyle && p['stroke-opacity'] != null ? Math.max(+p['stroke-opacity'], .6) : 1,
        fillColor: useStyle && p.fill || c, fillOpacity: useStyle && p['fill-opacity'] != null ? Math.min(+p['fill-opacity'], .5) : .22, bubblingMouseEvents: false};
    },
    pointToLayer: (f, ll) => {
      const p = f.properties || {};
      if (useStyle && p.icon) {
        const m = L.marker(ll, {icon: L.icon({iconUrl: p.icon, iconSize: [30, 30], iconAnchor: [15, 15]}), bubblingMouseEvents: false});
        m.on('add', () => m._icon && m._icon.addEventListener('error', () => m.setIcon(L.divIcon({className: '', html: `<div class="gpsdot" style="background:${esc(p['icon-color'] || L0.color)};animation:none"></div>`, iconSize: [18, 18]})), {once: true}));
        return m;
      }
      return L.circleMarker(ll, {radius: 7, color: '#fff', weight: 2, fillColor: useStyle && p['icon-color'] || L0.color, fillOpacity: 1, bubblingMouseEvents: false});
    },
    onEachFeature: (f, lyr) => {
      lyr.on('click', e => { if (measure.on) { addMeasurePt(e.latlng); return; } showFeature(L0, f); });
      const n = showLabels && L0.fc.features.length <= 400 && featureName(f.properties || {});
      if (n) lyr.bindTooltip(esc(n), {permanent: true, direction: f.geometry.type.includes('Point') ? 'right' : 'center', className: 'lbl', offset: f.geometry.type.includes('Point') ? [8, 0] : [0, 0]});
    }
  });
  gj.addTo(g);
  for (const o of L0.overlays) if (o.properties.icon && o.bbox) L.imageOverlay(o.properties.icon, [[o.bbox[1], o.bbox[0]], [o.bbox[3], o.bbox[2]]], {opacity: .9}).addTo(g);
  L0.group = g;
  if (L0.visible) g.addTo(map);
  L0.count = L0.fc.features.length;
}
function layerBounds(L0) { const b = L0.group.getBounds(); return b.isValid() ? b : null; }
function zoomAll() { let b = null; for (const l of layers) if (l.visible) { const lb = layerBounds(l); if (lb) b = b ? b.extend(lb) : L.latLngBounds(lb.getSouthWest(), lb.getNorthEast()); } if (b) map.fitBounds(b, {padding: [30, 30], maxZoom: 18}); }

function showLayers() {
  const rows = layers.map(l => {
    const sub = `${l.kind} · ${l.count} elemento${l.count === 1 ? '' : 's'}${l.overlays.length ? ` · ${l.overlays.length} imagen(es)` : ''}`;
    let crsBox = '';
    if (l.kind === 'Shape') {
      const opts = Object.keys(CRS).map(k => `<option value="${k}" ${k === l.crs ? 'selected' : ''}>${esc(crsName(k))}</option>`).join('') + (CRS[l.crs] ? '' : `<option value="__prj" selected>${esc(l.prjTitle)} (del .prj)</option>`);
      crsBox = l.crsSource === 'assumed'
        ? `<div class="note"><b>Este archivo no tiene .prj (sistema de coordenadas)</b>Se asumió <b style="display:inline">${esc(crsName(l.crs))}</b>. ${esc(l.notes.join(' '))} Si la capa queda en un lugar equivocado, elige otro sistema:<select data-crs="${l.id}">${opts}</select></div>`
        : `<p style="font-size:13px;color:var(--mute);margin:6px 0 0">Sistema: ${esc(CRS[l.crs] ? crsName(l.crs) : l.prjTitle)} (leído del .prj)</p>`;
    }
    return `<div class="layer"><div class="lrow"><span class="sw" style="background:${l.color}"></span><div class="lname">${esc(l.name)}<small>${esc(sub)}</small></div><input type="checkbox" class="tog" data-vis="${l.id}" ${l.visible ? 'checked' : ''} aria-label="Mostrar capa"></div>${crsBox}
      <div class="lact"><button class="btn" data-zoom="${l.id}">Acercar</button><button class="btn" data-table="${l.id}">Ver elementos</button><button class="btn" data-del="${l.id}">Quitar</button></div></div>`;
  }).join('') || '<p style="color:var(--mute)">Aún no hay capas. Toca <b>Abrir</b> para cargar un KMZ, KML o ZIP.</p>';
  const bases = Object.entries(BASES).map(([k, v]) => `<button data-base="${k}" class="${k === baseKey ? 'on' : ''}">${esc(v[0])}</button>`).join('');
  openSheet('layers', 'Capas', `${rows}
    <div class="rowbtns" style="margin-top:0"><button class="btn pri" id="addMore">+ Abrir otro archivo</button>${layers.length > 1 ? '<button class="btn" id="zoomAllB">Ver todo</button>' : ''}</div>
    <h3>Mapa de fondo</h3><div class="bases">${bases}</div>
    <label class="opt"><span>Mostrar nombres en el mapa</span><input type="checkbox" class="tog" id="lblTog" ${showLabels ? 'checked' : ''}></label>`);
}
$('#btnLayers').onclick = () => sheetKind === 'layers' ? closeSheet() : showLayers();
$('#sheetBody').addEventListener('click', e => {
  const t = e.target.closest('button,[data-vis]'); if (!t) return;
  const d = t.dataset, get = id => layers.find(l => l.id === +id);
  if (d.zoom) { const b = layerBounds(get(d.zoom)); if (b) map.fitBounds(b, {padding: [30, 30], maxZoom: 18}); if (innerWidth < 760) closeSheet(); }
  else if (d.del) { const l = get(d.del); map.removeLayer(l.group); layers.splice(layers.indexOf(l), 1); refreshChrome(); }
  else if (d.table) showTable(get(d.table));
  else if (d.base) { setBase(d.base); showLayers(); }
  else if (d.feat) { const [lid, i] = d.feat.split(':'); const l = get(lid); const f = l.fc.features[+i]; zoomFeature(f); showFeature(l, f); }
  else if (t.id === 'addMore') $('#file').click();
  else if (t.id === 'zoomAllB') { zoomAll(); closeSheet(); }
  else if (d.fmt) { exportFmt = d.fmt; showExport(); }
  else if (t.id === 'doExport') doExport(false);
  else if (t.id === 'doShare') doExport(true);
  else if (t.id === 'stopGps') { stopGps(); closeSheet(); }
  else if (d.copy) copyText(d.copy);
});
$('#sheetBody').addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.vis) { const l = layers.find(x => x.id === +d.vis); l.visible = t.checked; t.checked ? l.group.addTo(map) : map.removeLayer(l.group); }
  else if (d.crs) { const l = layers.find(x => x.id === +d.crs); if (t.value === '__prj') return; l.crs = t.value; l.fc = project(l.raw, l.crs); render(l); const b = layerBounds(l); if (b) map.fitBounds(b, {padding: [30, 30], maxZoom: 18}); toast(`Capa reubicada con ${CRS[l.crs][0]}.`); showLayers(); }
  else if (t.id === 'lblTog') { showLabels = t.checked; layers.forEach(render); }
  else if (t.id === 'expLayer') { exportLayer = t.value; showExport(); }
});

function showTable(l) {
  const rows = l.fc.features.slice(0, 500).map((f, i) => {
    const n = featureName(f.properties || {}) || `Elemento ${i + 1}`;
    const m = measureGeom(f.geometry);
    const v = m.polys ? fmtArea(m.area) : m.lines ? fmtLen(m.len) : '';
    return `<tr><th><button class="btn" style="min-height:36px;width:100%;justify-content:flex-start" data-feat="${l.id}:${i}">${esc(n)}</button></th><td style="text-align:right;white-space:nowrap">${v}</td></tr>`;
  }).join('');
  const tot = measureGeom({type: 'GeometryCollection', geometries: l.fc.features.map(f => f.geometry).filter(Boolean)});
  const figs = [tot.polys && ['Área total', fmtArea(tot.area)], tot.lines && ['Longitud total', fmtLen(tot.len)], ['Elementos', nf(l.count)]].filter(Boolean)
    .map(([a, b]) => `<div class="fig"><small>${a}</small><b>${b}</b></div>`).join('');
  openSheet('table', l.name, `<div class="figs">${figs}</div><h3>Elementos</h3><table class="kv">${rows}</table>${l.count > 500 ? '<p style="color:var(--mute)">Se muestran los primeros 500.</p>' : ''}`);
}
function zoomFeature(f) { const b = L.geoJSON(f).getBounds(); if (b.isValid()) map.fitBounds(b, {padding: [40, 40], maxZoom: 19}); }

/* ---------- Detalle de un elemento ---------- */
function coordBlock(lat, lon) {
  const c = toCTM.forward([lon, lat]);
  const dd = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  return `<table class="kv">
    <tr><th>Lat, Long (WGS84)</th><td>${dd}</td></tr>
    <tr><th>Grados, min, seg</th><td>${dms(lat, 'N', 'S')}<br>${dms(lon, 'E', 'O')}</td></tr>
    ${inColombia(lon, lat) ? `<tr><th>CTM12 (EPSG:9377)</th><td>E ${nf(c[0], 2)}<br>N ${nf(c[1], 2)}</td></tr>` : ''}
  </table>
  <div class="rowbtns"><button class="btn" data-copy="${dd}">Copiar coordenadas</button><a class="btn pri" href="https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}" target="_blank" rel="noopener">Cómo llegar</a></div>`;
}
async function copyText(s) { try { await navigator.clipboard.writeText(s); toast('Copiado: ' + s); } catch (e) { toast('No se pudo copiar. Coordenadas: ' + s, '', 6000); } }
function showFeature(l, f) {
  hlLayer.clearLayers();
  L.geoJSON(f, {style: {color: '#FFE600', weight: 5, fillOpacity: .1, interactive: false}, pointToLayer: (_, ll) => L.circleMarker(ll, {radius: 12, color: '#FFE600', weight: 4, fill: false, interactive: false})}).addTo(hlLayer);
  const p = f.properties || {};
  const m = measureGeom(f.geometry);
  const figs = [];
  if (m.polys) {
    figs.push(['Área', fmtArea(m.area), m.area >= 1e4 ? nf(m.area, 1) + ' m²' : nf(m.area / 1e4, 4) + ' ha']);
    figs.push(['Perímetro', fmtLen(m.perim), '']);
  }
  if (m.lines) figs.push(['Longitud', fmtLen(m.len), '']);
  const b = L.geoJSON(f).getBounds().getCenter();
  const isPt = !m.polys && !m.lines;
  const attrs = Object.entries(p).filter(([k, v]) => !STYLE_KEYS.has(k) && v !== null && v !== '' && typeof v !== 'object')
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(typeof v === 'number' ? nf(v, Number.isInteger(v) ? 0 : 3) : v)}</td></tr>`).join('');
  const ctmNote = m.polys && inColombia(b.lng, b.lat) ? `<p style="font-size:13px;color:var(--mute)">Área calculada sobre el elipsoide. Área plana en CTM12: <b>${fmtArea(m.ctm)}</b> (${nf(m.ctm, 1)} m²).</p>` : '';
  openSheet('feature', featureName(p) || `${l.name}`, `
    ${figs.length ? `<div class="figs">${figs.map(([a, v, s]) => `<div class="fig"><small>${a}</small><b>${v}</b>${s ? `<em>${s}</em>` : ''}</div>`).join('')}</div>${ctmNote}` : ''}
    <h3>Atributos · capa “${esc(l.name)}”</h3>
    ${attrs ? `<div style="overflow-x:auto"><table class="kv">${attrs}</table></div>` : '<p style="color:var(--mute)">Este elemento no tiene atributos.</p>'}
    <h3>${isPt ? 'Coordenadas' : 'Coordenadas del centro'}</h3>${coordBlock(b.lat, b.lng)}`);
}
map.on('contextmenu', e => { if (measure.on) return; hlLayer.clearLayers(); L.marker(e.latlng, {icon: L.divIcon({className: '', html: '<div class="pin" style="background:#F36E21"></div>', iconSize: [22, 22], iconAnchor: [11, 26]}), interactive: false}).addTo(hlLayer); openSheet('point', 'Punto seleccionado', coordBlock(e.latlng.lat, e.latlng.lng)); });
map.on('click', e => { if (measure.on) addMeasurePt(e.latlng); else if (sheetKind === 'feature' || sheetKind === 'point') closeSheet(); });

/* ---------- Medición ---------- */
const measure = {on: false, mode: 'dist', pts: [], layer: L.layerGroup()};
function setMeasure(on) {
  measure.on = on; $('#measureBar').hidden = !on; $('#btnMeasure').classList.toggle('on', on);
  if (on) { closeSheet(); measure.layer.addTo(map); drawMeasure(); map.getContainer().style.cursor = 'crosshair'; }
  else { measure.layer.remove(); measure.pts = []; map.getContainer().style.cursor = ''; }
}
$('#btnMeasure').onclick = () => setMeasure(!measure.on);
$('#mClose').onclick = () => setMeasure(false);
$('#mDist').onclick = () => { measure.mode = 'dist'; drawMeasure(); };
$('#mArea').onclick = () => { measure.mode = 'area'; drawMeasure(); };
$('#mUndo').onclick = () => { measure.pts.pop(); drawMeasure(); };
$('#mClear').onclick = () => { measure.pts = []; drawMeasure(); };
function addMeasurePt(ll) { measure.pts.push(ll); drawMeasure(); }
function measureGeomNow() {
  const c = measure.pts.map(p => [p.lng, p.lat]);
  return measure.mode === 'area' && c.length >= 3 ? {type: 'Polygon', coordinates: [[...c, c[0]]]} : c.length >= 2 ? {type: 'LineString', coordinates: c} : null;
}
function drawMeasure() {
  const {pts, mode} = measure, lay = measure.layer; lay.clearLayers();
  $('#mDist').classList.toggle('on', mode === 'dist'); $('#mArea').classList.toggle('on', mode === 'area');
  const o = {color: '#F36E21', weight: 3.5, dashArray: '8 6', interactive: false};
  if (mode === 'area' && pts.length >= 3) L.polygon(pts, {...o, fillColor: '#F36E21', fillOpacity: .18}).addTo(lay);
  else if (pts.length >= 2) L.polyline(pts, o).addTo(lay);
  pts.forEach((p, i) => L.circleMarker(p, {radius: i ? 5 : 7, color: '#fff', weight: 2, fillColor: '#F36E21', fillOpacity: 1, interactive: false}).addTo(lay));
  if (mode === 'dist') for (let i = 1; i < pts.length; i++) {
    const d = ringGeo([[pts[i - 1].lng, pts[i - 1].lat], [pts[i].lng, pts[i].lat]], false).perim;
    L.tooltip({permanent: true, direction: 'center', className: 'mlabel', interactive: false}).setLatLng(L.latLng((pts[i - 1].lat + pts[i].lat) / 2, (pts[i - 1].lng + pts[i].lng) / 2)).setContent(fmtLen(d)).addTo(lay);
  }
  const v = $('#mVal'), s = $('#mSub'), g = measureGeomNow();
  $('#mUndo').disabled = $('#mClear').disabled = !pts.length; $('#mSave').disabled = !g;
  if (!g) { v.className = 'mval hint'; v.textContent = pts.length ? (mode === 'area' ? `Agrega ${3 - pts.length} punto(s) más` : 'Agrega otro punto') : (mode === 'area' ? 'Toca el mapa para marcar los vértices del área' : 'Toca el mapa para marcar puntos'); s.textContent = ''; return; }
  const m = measureGeom(g); v.className = 'mval';
  if (mode === 'area') { v.textContent = fmtArea(m.area); s.textContent = `${m.area >= 1e4 ? nf(m.area, 1) + ' m²' : nf(m.area / 1e4, 4) + ' ha'} · perímetro ${fmtLen(m.perim)} · ${pts.length} vértices`; }
  else { v.textContent = fmtLen(m.len); s.textContent = `${pts.length} puntos · ${pts.length - 1} tramo(s)`; }
}
let mCount = 0;
$('#mSave').onclick = () => {
  const g = measureGeomNow(); if (!g) return;
  const m = measureGeom(g); mCount++;
  const props = measure.mode === 'area' ? {name: `Área medida ${mCount}`, area_m2: +m.area.toFixed(2), area_ha: +(m.area / 1e4).toFixed(4), perim_m: +m.perim.toFixed(2)} : {name: `Distancia medida ${mCount}`, long_m: +m.len.toFixed(2)};
  let l = layers.find(x => x.kind === 'Medición');
  if (!l) l = addLayer({name: 'Mis mediciones', kind: 'Medición', fc: {type: 'FeatureCollection', features: []}, crs: 'EPSG:4326', color: '#F36E21'});
  l.fc.features.push({type: 'Feature', properties: props, geometry: g}); render(l);
  measure.pts = []; drawMeasure(); refreshChrome();
  toast('Guardado en la capa “Mis mediciones”. Puedes exportarla.');
};

/* ---------- GPS ---------- */
let gps = {on: false, marker: null, circle: null, first: true, last: null};
function startGps() {
  if (!navigator.geolocation) return toast('Este navegador no permite ubicación.', 'warn');
  gps.on = true; gps.first = true; $('#btnGps').classList.add('on');
  map.locate({watch: true, enableHighAccuracy: true, setView: false, maximumAge: 5000, timeout: 20000});
  toast('Buscando tu ubicación…');
}
function stopGps() { map.stopLocate(); gps.on = false; $('#btnGps').classList.remove('on'); if (gps.marker) { gps.marker.remove(); gps.circle.remove(); gps.marker = gps.circle = null; } }
map.on('locationfound', e => {
  gps.last = e;
  if (!gps.marker) {
    gps.circle = L.circle(e.latlng, {radius: e.accuracy, color: '#2a8cff', weight: 1, fillOpacity: .12, interactive: false}).addTo(map);
    gps.marker = L.marker(e.latlng, {icon: L.divIcon({className: '', html: '<div class="gpsdot"></div>', iconSize: [18, 18]}), zIndexOffset: 1000}).addTo(map);
    gps.marker.on('click', () => { const l = gps.last; openSheet('gps', 'Mi ubicación', `<div class="figs"><div class="fig"><small>Precisión</small><b>± ${nf(l.accuracy, 0)} m</b></div>${l.altitude != null ? `<div class="fig"><small>Altitud GPS</small><b>${nf(l.altitude, 0)} m</b></div>` : ''}</div><h3>Coordenadas</h3>${coordBlock(l.latlng.lat, l.latlng.lng)}<div class="rowbtns"><button class="btn" id="stopGps">Dejar de seguir mi ubicación</button></div>`); });
  } else { gps.marker.setLatLng(e.latlng); gps.circle.setLatLng(e.latlng).setRadius(e.accuracy); }
  if (gps.first) { gps.first = false; map.setView(e.latlng, Math.max(map.getZoom(), 17)); toast(`Ubicación encontrada (± ${nf(e.accuracy, 0)} m). Toca el punto azul para ver tus coordenadas.`); }
});
map.on('locationerror', e => {
  stopGps();
  const msg = IN_CLAUDE ? 'La vista previa de Claude no permite usar el GPS. Funciona en el enlace publicado (GitHub Pages).'
    : e.code === 1 ? 'Permiso de ubicación negado. Actívalo en los ajustes del navegador para este sitio.'
    : e.code === 3 ? 'El GPS tardó demasiado. Intenta al aire libre.' : 'No se pudo obtener tu ubicación.';
  toast(msg, 'warn', 7000);
});
$('#btnGps').onclick = () => { if (!gps.on) startGps(); else if (gps.last) map.setView(gps.last.latlng, Math.max(map.getZoom(), 17)); };

/* ---------- Exportar ---------- */
let exportFmt = 'kmz', exportLayer = 'all';
const FMTS = {
  kmz: ['KMZ', 'Google Earth (comprimido)', 'Para abrir en Google Earth o reenviar por WhatsApp.'],
  kml: ['KML', 'Google Earth / Google My Maps', ''],
  geojson: ['GeoJSON', 'Web, QGIS', ''],
  shp: ['SHP', 'Shapefile ZIP en WGS84', 'Para ArcGIS o QGIS, coordenadas geográficas.'],
  shp9377: ['SHP', 'Shapefile ZIP en CTM12 (EPSG:9377)', 'Origen Nacional, el sistema oficial de Colombia.'],
};
function showExport() {
  if (!layers.length) return openSheet('export', 'Exportar', '<p style="color:var(--mute)">Primero abre un archivo. Luego podrás convertirlo a KMZ, KML, GeoJSON o Shapefile.</p><div class="rowbtns"><button class="btn pri" id="addMore">Abrir archivo</button></div>');
  if (exportLayer !== 'all' && !layers.some(l => String(l.id) === exportLayer)) exportLayer = 'all';
  const opts = (layers.length > 1 ? `<option value="all">Todas las capas (${layers.length})</option>` : '') + layers.map(l => `<option value="${l.id}" ${String(l.id) === exportLayer ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
  const canShare = !IN_CLAUDE && navigator.canShare && navigator.canShare({files: [new File(['x'], 'a.kmz', {type: 'application/octet-stream'})]});
  openSheet('export', 'Exportar', `
    <h3>Capa</h3><select id="expLayer">${opts}</select>
    <h3>Formato</h3><div class="fmts">${Object.entries(FMTS).map(([k, v]) => `<button class="fmt ${k === exportFmt ? 'on' : ''}" data-fmt="${k}"><i>${v[0]}</i><span><b>${v[1]}</b>${v[2] ? `<small>${v[2]}</small>` : ''}</span></button>`).join('')}</div>
    <div class="rowbtns"><button class="btn or" id="doExport">Descargar</button>${canShare ? '<button class="btn pri" id="doShare">Compartir (WhatsApp, correo…)</button>' : ''}</div>
    <p style="font-size:13px;color:var(--mute)">El archivo se genera en tu dispositivo.</p>`);
}
$('#btnExport').onclick = () => sheetKind === 'export' ? closeSheet() : showExport();
const cleanProps = p => Object.fromEntries(Object.entries(p || {}).filter(([k, v]) => !STYLE_KEYS.has(k) && (v == null || typeof v !== 'object')));
function exportSet() {
  const sel = exportLayer === 'all' ? layers : layers.filter(l => String(l.id) === exportLayer);
  const name = (sel.length === 1 ? sel[0].name : 'capas_reto').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'capa';
  return {sel, name};
}
async function buildExport() {
  const {sel, name} = exportSet();
  if (exportFmt === 'geojson') {
    const fc = {type: 'FeatureCollection', features: sel.flatMap(l => l.fc.features.map(f => ({type: 'Feature', properties: {...cleanProps(f.properties), ...(sel.length > 1 ? {capa: l.name} : {})}, geometry: f.geometry})))};
    return {filename: name + '.geojson', blob: new Blob([JSON.stringify(fc)], {type: 'application/geo+json'})};
  }
  if (exportFmt === 'kml' || exportFmt === 'kmz') {
    const kml = toKML(sel, name);
    if (exportFmt === 'kml') return {filename: name + '.kml', blob: new Blob([kml], {type: 'application/vnd.google-earth.kml+xml'})};
    const z = new JSZip(); z.file('doc.kml', kml);
    return {filename: name + '.kmz', blob: await z.generateAsync({type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.google-earth.kmz'})};
  }
  const ctm = exportFmt === 'shp9377';
  const z = new JSZip();
  for (const l of sel) {
    const parts = writeShapefiles(l.fc.features, ctm);
    const stem = sel.length > 1 ? l.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').slice(0, 40) : name;
    for (const [suffix, files] of Object.entries(parts)) for (const [ext, data] of Object.entries(files)) z.file(`${stem}${suffix}.${ext}`, data);
  }
  return {filename: name + (ctm ? '_CTM12' : '_WGS84') + '_shp.zip', blob: await z.generateAsync({type: 'blob', compression: 'DEFLATE'})};
}
async function doExport(share) {
  let out;
  try { out = await buildExport(); } catch (e) { console.error(e); return toast('No se pudo generar el archivo: ' + e.message, 'warn', 6000); }
  if (share) {
    try { await navigator.share({files: [new File([out.blob], out.filename, {type: out.blob.type || 'application/octet-stream'})], title: out.filename}); } catch (e) { if (e.name !== 'AbortError') toast('No se pudo compartir. Usa Descargar.', 'warn'); }
    return;
  }
  if (IN_CLAUDE) {
    const dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
    if (!dl) return toast('La vista previa no permite descargar. Usa el enlace publicado.', 'warn', 6000);
    let fname = out.filename, data = out.blob;
    if (/\.(kmz|kml|geojson)$/.test(fname)) { // la vista previa solo acepta algunas extensiones
      if (fname.endsWith('.geojson')) fname = fname.replace(/\.geojson$/, '.json');
      else { const z = new JSZip(); z.file(fname, data); data = await z.generateAsync({type: 'blob'}); fname += '.zip'; toast('En la vista previa el KML/KMZ se entrega dentro de un .zip. En el enlace publicado se descarga directo.', '', 7000); }
    }
    try { await dl.save({filename: fname, data}); } catch (e) { if (e.code !== 'declined') toast('No se pudo descargar: ' + (e.message || e.code), 'warn'); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(out.blob); a.download = out.filename;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  toast('Descargado: ' + out.filename);
}

/* KML */
const xesc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const kmlColor = (hex, a) => { const h = hex.replace('#', ''); return a + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2); };
function geomKML(g) {
  const cs = c => c.map(p => `${+p[0].toFixed(8)},${+p[1].toFixed(8)}${p.length > 2 && p[2] != null ? ',' + p[2] : ''}`).join(' ');
  const poly = rings => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${cs(rings[0])}</coordinates></LinearRing></outerBoundaryIs>${rings.slice(1).map(r => `<innerBoundaryIs><LinearRing><coordinates>${cs(r)}</coordinates></LinearRing></innerBoundaryIs>`).join('')}</Polygon>`;
  switch (g.type) {
    case 'Point': return `<Point><coordinates>${cs([g.coordinates])}</coordinates></Point>`;
    case 'LineString': return `<LineString><tessellate>1</tessellate><coordinates>${cs(g.coordinates)}</coordinates></LineString>`;
    case 'Polygon': return poly(g.coordinates);
    case 'MultiPoint': return `<MultiGeometry>${g.coordinates.map(c => geomKML({type: 'Point', coordinates: c})).join('')}</MultiGeometry>`;
    case 'MultiLineString': return `<MultiGeometry>${g.coordinates.map(c => geomKML({type: 'LineString', coordinates: c})).join('')}</MultiGeometry>`;
    case 'MultiPolygon': return `<MultiGeometry>${g.coordinates.map(poly).join('')}</MultiGeometry>`;
    case 'GeometryCollection': return `<MultiGeometry>${g.geometries.map(geomKML).join('')}</MultiGeometry>`;
  }
  return '';
}
function toKML(sel, name) {
  const styles = sel.map(l => `<Style id="s${l.id}"><LineStyle><color>${kmlColor(l.color, 'ff')}</color><width>2.5</width></LineStyle><PolyStyle><color>${kmlColor(l.color, '55')}</color></PolyStyle><IconStyle><color>${kmlColor(l.color, 'ff')}</color><Icon><href>https://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>`).join('');
  const folders = sel.map(l => `<Folder><name>${xesc(l.name)}</name>${l.fc.features.filter(f => f.geometry).map(f => {
    const p = cleanProps(f.properties), n = featureName(p);
    const data = Object.entries(p).filter(([k]) => k !== 'name').map(([k, v]) => `<Data name="${xesc(k)}"><value>${xesc(v)}</value></Data>`).join('');
    return `<Placemark>${n ? `<name>${xesc(n)}</name>` : ''}<styleUrl>#s${l.id}</styleUrl>${data ? `<ExtendedData>${data}</ExtendedData>` : ''}${geomKML(f.geometry)}</Placemark>`;
  }).join('')}</Folder>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xesc(name)}</name>${styles}${folders}</Document></kml>`;
}

/* Shapefile (escritor propio: SHP + SHX + DBF UTF-8 + PRJ + CPG) */
const PRJ = {
  wgs: 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]',
  ctm: 'PROJCS["MAGNA-SIRGAS_Origen-Nacional",GEOGCS["GCS_MAGNA",DATUM["D_MAGNA",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",5000000.0],PARAMETER["False_Northing",2000000.0],PARAMETER["Central_Meridian",-73.0],PARAMETER["Scale_Factor",0.9992],PARAMETER["Latitude_Of_Origin",4.0],UNIT["Meter",1.0]]',
};
function writeShapefiles(features, ctm) {
  const tr = ctm ? c => toCTM.forward([c[0], c[1]]) : c => [c[0], c[1]];
  const groups = {point: [], line: [], poly: []};
  for (const f of features) for (const g0 of flatGeoms(f.geometry)) {
    const g = mapCoords(g0, tr), p = cleanProps(f.properties);
    if (g.type === 'Point') groups.point.push({p, parts: [[g.coordinates]]});
    else if (g.type === 'MultiPoint') g.coordinates.forEach(c => groups.point.push({p, parts: [[c]]}));
    else if (g.type === 'LineString') groups.line.push({p, parts: [g.coordinates]});
    else if (g.type === 'MultiLineString') groups.line.push({p, parts: g.coordinates});
    else if (g.type === 'Polygon' || g.type === 'MultiPolygon') {
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      const parts = [];
      for (const rings of polys) rings.forEach((r, i) => { const cw = planarArea(r) < 0; parts.push((i === 0) === cw ? r : r.slice().reverse()); });
      groups.poly.push({p, parts});
    }
  }
  const out = {}, kinds = Object.entries(groups).filter(([, v]) => v.length);
  for (const [k, recs] of kinds) {
    const suffix = kinds.length > 1 ? {point: '_puntos', line: '_lineas', poly: '_poligonos'}[k] : '';
    const type = {point: 1, line: 3, poly: 5}[k];
    out[suffix] = {...shpShx(recs, type), dbf: dbf(recs.map(r => r.p)), prj: ctm ? PRJ.ctm : PRJ.wgs, cpg: 'UTF-8'};
  }
  return out;
}
function shpShx(recs, type) {
  const sizes = recs.map(r => type === 1 ? 20 : 44 + 4 * r.parts.length + 16 * r.parts.reduce((a, p) => a + p.length, 0));
  const shpLen = 100 + sizes.reduce((a, s) => a + 8 + s, 0), shxLen = 100 + 8 * recs.length;
  const shp = new DataView(new ArrayBuffer(shpLen)), shx = new DataView(new ArrayBuffer(shxLen));
  const all = [Infinity, Infinity, -Infinity, -Infinity];
  const bb = parts => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const pt of parts.flat()) { b[0] = Math.min(b[0], pt[0]); b[1] = Math.min(b[1], pt[1]); b[2] = Math.max(b[2], pt[0]); b[3] = Math.max(b[3], pt[1]); } return b; };
  const header = (v, len) => { v.setInt32(0, 9994); v.setInt32(24, len / 2); v.setInt32(28, 1000, true); v.setInt32(32, type, true); };
  let o = 100;
  recs.forEach((r, i) => {
    const b = bb(r.parts); for (let j = 0; j < 2; j++) { all[j] = Math.min(all[j], b[j]); all[j + 2] = Math.max(all[j + 2], b[j + 2]); }
    shx.setInt32(100 + 8 * i, o / 2); shx.setInt32(104 + 8 * i, sizes[i] / 2);
    shp.setInt32(o, i + 1); shp.setInt32(o + 4, sizes[i] / 2); o += 8;
    shp.setInt32(o, type, true);
    if (type === 1) { shp.setFloat64(o + 4, r.parts[0][0][0], true); shp.setFloat64(o + 12, r.parts[0][0][1], true); o += 20; return; }
    b.forEach((v, j) => shp.setFloat64(o + 4 + 8 * j, v, true));
    const n = r.parts.reduce((a, p) => a + p.length, 0);
    shp.setInt32(o + 36, r.parts.length, true); shp.setInt32(o + 40, n, true);
    let q = o + 44, start = 0;
    r.parts.forEach(p => { shp.setInt32(q, start, true); q += 4; start += p.length; });
    r.parts.flat().forEach(pt => { shp.setFloat64(q, pt[0], true); shp.setFloat64(q + 8, pt[1], true); q += 16; });
    o = q;
  });
  header(shp, shpLen); header(shx, shxLen);
  for (const v of [shp, shx]) all.forEach((x, j) => v.setFloat64(36 + 8 * j, x, true));
  return {shp: shp.buffer, shx: shx.buffer};
}
function dbf(rows) {
  const te = new TextEncoder();
  const keys = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const used = new Set();
  const fields = keys.map(k => {
    let n = k.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 10) || 'CAMPO';
    for (let i = 1; used.has(n.toUpperCase()); i++) n = n.slice(0, 10 - String(i).length) + i;
    used.add(n.toUpperCase());
    const vals = rows.map(r => r[k]).filter(v => v != null && v !== '');
    const num = vals.length && vals.every(v => typeof v === 'number' && isFinite(v));
    if (num) { const dec = vals.some(v => !Number.isInteger(v)) ? 6 : 0; const len = Math.min(19, Math.max(...vals.map(v => v.toFixed(dec).length), 1)); return {k, n, t: 'N', len: Math.max(len, dec ? dec + 2 : 1), dec}; }
    return {k, n, t: 'C', len: Math.min(254, Math.max(1, ...vals.map(v => te.encode(String(v)).length))), dec: 0};
  });
  if (!fields.length) fields.push({k: '__id', n: 'ID', t: 'N', len: 9, dec: 0});
  const recLen = 1 + fields.reduce((a, f) => a + f.len, 0), hLen = 32 + 32 * fields.length + 1;
  const buf = new Uint8Array(hLen + recLen * rows.length + 1), v = new DataView(buf.buffer), d = new Date();
  buf[0] = 3; buf[1] = d.getFullYear() - 1900; buf[2] = d.getMonth() + 1; buf[3] = d.getDate();
  v.setUint32(4, rows.length, true); v.setUint16(8, hLen, true); v.setUint16(10, recLen, true);
  fields.forEach((f, i) => { const o = 32 + 32 * i; buf.set(te.encode(f.n), o); buf[o + 11] = f.t.charCodeAt(0); buf[o + 16] = f.len; buf[o + 17] = f.dec; });
  buf[hLen - 1] = 0x0d;
  rows.forEach((r, ri) => {
    let o = hLen + ri * recLen; buf[o++] = 0x20;
    for (const f of fields) {
      let val = f.k === '__id' ? ri + 1 : r[f.k];
      let bytes;
      if (f.t === 'N') { const s = val == null || val === '' ? '' : (+val).toFixed(f.dec); bytes = te.encode(s.padStart(f.len).slice(-f.len)); }
      else {
        let b = te.encode(val == null ? '' : String(val));
        if (b.length > f.len) { let cut = f.len; while (cut > 0 && (b[cut] & 0xc0) === 0x80) cut--; b = b.slice(0, cut); }
        bytes = new Uint8Array(f.len).fill(0x20); bytes.set(b);
      }
      buf.set(bytes, o); o += f.len;
    }
  });
  buf[buf.length - 1] = 0x1a;
  return buf.buffer;
}

/* ---------- Ayuda ---------- */
$('#btnHelp').onclick = () => sheetKind === 'help' ? closeSheet() : openSheet('help', 'Cómo usar el visor', `<div class="help">
  <ol>
    <li><b>Abrir:</b> toca <b>Abrir</b> y elige el KMZ, KML o ZIP con el Shapefile (en WhatsApp: abre el documento, “Guardar” o “Descargar”, y luego búscalo en Descargas).</li>
    <li><b>Ver datos:</b> toca un polígono, línea o punto para ver sus atributos, área, perímetro y coordenadas.</li>
    <li><b>Coordenadas de cualquier punto:</b> mantén presionado el mapa.</li>
    <li><b>Medir:</b> toca <b>Medir</b>, elige Distancia o Área y marca puntos en el mapa. Puedes guardar la medición como capa y exportarla.</li>
    <li><b>Ubicación:</b> muestra tu posición GPS con su precisión.</li>
    <li><b>Exportar:</b> convierte a KMZ, KML, GeoJSON o Shapefile (WGS84 o CTM12).</li>
  </ol>
  <p><b>Shapefile sin .prj:</b> el visor revisa el rango de las coordenadas y asume un sistema (normalmente CTM12 Origen Nacional, EPSG:9377). Siempre te avisa y puedes cambiarlo en Capas.</p>
  <p><b>Privacidad:</b> los archivos se abren en tu dispositivo y no se envían a ningún servidor. Solo el mapa de fondo se descarga de internet.</p>
  <p style="color:var(--mute);font-size:13px">RETO Ingeniería · Imágenes satelitales © Esri y sus proveedores · Calles © OpenStreetMap.</p></div>`);

/* ---------- Ejemplo ---------- */
$('#btnSample').onclick = () => {
  const o = [-74.3655, 4.3395], s = 0.00001;
  const P = pts => pts.map(([x, y]) => [+(o[0] + x * s).toFixed(7), +(o[1] + y * s).toFixed(7)]);
  const ring = pts => { const r = P(pts); r.push(r[0]); return r; };
  const fc = {type: 'FeatureCollection', features: [
    {type: 'Feature', properties: {name: 'Lote 1 (ejemplo)', propietario: 'Ejemplo S.A.S.', uso: 'Cultivo de café', matricula: '157-00000'}, geometry: {type: 'Polygon', coordinates: [ring([[0, 0], [160, 20], [190, 130], [60, 170], [-20, 90]])]}},
    {type: 'Feature', properties: {name: 'Lote 2 (ejemplo)', propietario: 'Ejemplo S.A.S.', uso: 'Potrero'}, geometry: {type: 'Polygon', coordinates: [ring([[190, 130], [330, 110], [350, 240], [210, 260]])]}},
    {type: 'Feature', properties: {name: 'Vía de acceso', tipo: 'Destapada', ancho_m: 5}, geometry: {type: 'LineString', coordinates: P([[-120, -60], [-40, -10], [0, 0], [120, 60], [190, 130], [260, 300]])}},
    ...[[0, 0], [160, 20], [190, 130], [60, 170], [-20, 90]].map((c, i) => ({type: 'Feature', properties: {name: `M${i + 1}`, tipo: 'Mojón'}, geometry: {type: 'Point', coordinates: P([c])[0]}})),
  ]};
  addLayer({name: 'Predio de ejemplo', kind: 'KML', fc, crs: 'EPSG:4326'});
  zoomAll(); refreshChrome(); toast('Ejemplo cargado. Toca un lote para ver su área.');
};

/* ---------- Arrastrar y soltar, archivos compartidos, PWA ---------- */
let dragDepth = 0;
addEventListener('dragenter', e => { if (e.dataTransfer?.types?.includes('Files')) { dragDepth++; $('#drop').hidden = false; e.preventDefault(); } });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#drop').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); dragDepth = 0; $('#drop').hidden = true; handleFiles([...(e.dataTransfer?.files || [])]); });

if (!IN_CLAUDE && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if ('launchQueue' in window) launchQueue.setConsumer(async p => { if (p.files?.length) handleFiles(await Promise.all(p.files.map(h => h.getFile()))); });
if (/[?&]shared=1/.test(location.search) && 'caches' in window) (async () => {
  try {
    const c = await caches.open('reto-share'), reqs = await c.keys(), files = [];
    for (const r of reqs) { const res = await c.match(r); files.push(new File([await res.blob()], decodeURIComponent(res.headers.get('x-name') || 'archivo'))); await c.delete(r); }
    history.replaceState(null, '', location.pathname);
    if (files.length) handleFiles(files);
  } catch (e) { console.error(e); }
})();
refreshChrome();
}
