// Carte MapLibre GL JS (https://maplibre.org, licence BSD-3-Clause : maplibre-LICENSE.txt), servie par ce site. Repris du projet acurite.
// Rivage, lacs, rivières et limites : Natural Earth 1:10m (https://www.naturalearthdata.com), domaine public.
// Rivage du Québec : adapté de Statistique Canada, limites des provinces de 2021, par scripts/land.py.
import { ISLANDS, LAND, cornersOf, holdView } from './geo.js';
import { tr } from './lang.js';
import { SEA } from './sea.js';
import { SMOKE } from './smoke.js';
import { WIND_BOX } from './wind.js';

const MAX_ZOOM = 11.5; // plus près, le rivage simplifié se voit
const RADAR_OPACITY = 0.75;
const BOLT = 'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z';
const FEW = 4; // caméras : un groupe plus grand s'ouvre d'abord en approchant la carte
const EMPTY = { type: 'FeatureCollection', features: [] };
const ALERT = 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01';
const FLAME = 'M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4';
const CAMERA = 'm16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** [couche, propriété, couleur de style.css] : suit le thème clair ou sombre. */
const COLORS = [
  ['sea', 'background-color', '--sea'], ['land', 'fill-color', '--land'], ['lake', 'fill-color', '--sea'],
  ['river', 'line-color', '--shore'], ['border', 'line-color', '--shore'], ['shore', 'line-color', '--shore'],
  ['outside', 'fill-color', '--page'],
  ['places', 'circle-color', '--ink'], ['places', 'circle-stroke-color', '--page'],
  ['road-case', 'line-color', '--page'], ['trail-case', 'line-color', '--page'], ['road-dim', 'line-color', '--ink'], ['stations', 'circle-stroke-color', '--page'],
  ['islands', 'text-color', '--soft'], ['islands', 'text-halo-color', '--page'],
  ['names', 'text-color', '--ink'], ['names', 'text-halo-color', '--page'],
  ['here', 'text-color', '--ink'], ['here', 'text-halo-color', '--page'],
];
const pick = (property, prefix, names, other) => ['match', ['get', property], ...names.flatMap((name) => [name, css(`--${prefix}-${name}`)]), css(other)];

/** Repère carré, lisible sur les deux thèmes. */
function pin(path, paper, ink, width = 52) {
  const side = 52;
  const canvas = Object.assign(document.createElement('canvas'), { width, height: side });
  const context = canvas.getContext('2d');
  Object.assign(context, { fillStyle: paper, strokeStyle: ink, lineWidth: 3 });
  context.beginPath();
  context.roundRect(2, 2, width - 4, side - 4, 12);
  context.fill();
  context.stroke();
  context.translate(10, 10);
  context.scale(32 / 24, 32 / 24);
  Object.assign(context, { lineWidth: 2.2, lineCap: 'round', lineJoin: 'round' });
  context.stroke(new Path2D(path));
  return context.getImageData(0, 0, width, side);
}

/** Boîte d'une montagne : son nom, la neige tombée sur fond blanc, la neige prévue sur fond bleu. */
function hillBox(head, rows) {
  const [scale, edge, line, pad] = [2, 1.5, 16, 7];
  const context = document.createElement('canvas').getContext('2d');
  const [bold, plain] = ['700 12.5px Barlow, sans-serif', '500 12px Barlow, sans-serif'];
  const wide = (text, font) => { context.font = font; return context.measureText(text).width; };
  const inner = Math.max(...rows.map(([label, value]) => wide(label, plain) + 10 + wide(value, bold)), Math.min(wide(head, bold), 140));
  let name = head;
  while (wide(name, bold) > inner) name = `${name.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
  const [width, height] = [Math.ceil(inner + 2 * pad), line * (rows.length + 1) + 4];
  Object.assign(context.canvas, { width: width * scale, height: height * scale });
  context.scale(scale, scale);
  context.beginPath();
  context.roundRect(edge / 2, edge / 2, width - edge, height - edge, 6);
  context.save();
  context.clip();
  const bands = [['#14202b', 0, line + 2], ['#ffffff', line + 2, line], ['#1f5fa8', 2 * line + 2, height]];
  for (const [color, top, tall] of bands) { context.fillStyle = color; context.fillRect(0, top, width, tall); }
  context.restore();
  const rtl = document.documentElement.dir === 'rtl';
  Object.assign(context, { strokeStyle: '#1f5fa8', lineWidth: edge, textBaseline: 'middle' });
  context.stroke();
  const write = (text, font, color, y, end) => { Object.assign(context, { font, fillStyle: color, direction: /[\u0600-\u06ff]/.test(text) ? 'rtl' : 'ltr', textAlign: end === rtl ? 'left' : 'right' }); context.fillText(text, end === rtl ? pad : width - pad, y); };
  write(name, bold, '#ffffff', line / 2 + 2, false);
  rows.forEach(([label, value], i) => { const [y, color] = [line * (i + 1.5) + 2.5, i ? '#ffffff' : '#14202b']; write(label, plain, color, y, false); write(value, bold, color, y, true); });
  return context.getImageData(0, 0, width * scale, height * scale);
}

function style(places, box) {
  const only = (...kinds) => ['in', ['get', 'kind'], ['literal', kinds]];
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  const picture = (id, opacity) => ({ id, type: 'raster', source: id, layout: { visibility: 'none' }, paint: { 'raster-opacity': opacity, 'raster-fade-duration': 0 } });
  const layers = [
    { id: 'sea', type: 'background' },
    picture('water', 0.9), // sous la terre : le vrai rivage découpe la couche
    { id: 'land', type: 'fill', source: 'land', filter: only('land') },
    { id: 'lake', type: 'fill', source: 'land', filter: only('lake') },
    picture('wind', 0.8), picture('air', 0.85), picture('radar', RADAR_OPACITY), picture('radar-next', RADAR_OPACITY),
    { id: 'river', type: 'line', source: 'land', filter: only('river'), minzoom: 6.5, paint: { 'line-width': 0.7, 'line-opacity': 0.6 } },
    { id: 'border', type: 'line', source: 'land', filter: only('border'), paint: { 'line-width': 1, 'line-dasharray': [4, 3] } },
    { id: 'shore', type: 'line', source: 'land', filter: only('land', 'lake'), paint: { 'line-width': 1 } },
    { id: 'outside', type: 'fill', source: 'outside', paint: { 'fill-antialias': false } }, // de très loin : une marge unie autour de la région
    { id: 'bans', type: 'fill', source: 'marks', filter: only('ban'), paint: { 'fill-color': pick('ban', 'ban', ['open', 'access'], '--ban-open'), 'fill-opacity': 0.18 } },
    { id: 'ban-edges', type: 'line', source: 'marks', filter: only('ban'), paint: { 'line-width': 2, 'line-color': pick('ban', 'ban', ['open', 'access'], '--ban-open') } },
    { id: 'road-case', type: 'line', source: 'marks', filter: only('road', 'closed'), layout: round, paint: { 'line-width': 9 } },
    { id: 'road', type: 'line', source: 'marks', filter: only('road'), layout: round, paint: { 'line-width': 5.5, 'line-color': pick('state', 'road', ['clear', 'partly', 'covered'], '--road-unknown') } },
    { id: 'road-dim', type: 'line', source: 'marks', filter: ['all', only('road'), ['get', 'dim']], paint: { 'line-width': 2, 'line-dasharray': [2, 3] } },
    { id: 'road-closed', type: 'line', source: 'marks', filter: only('closed'), layout: round, paint: { 'line-width': 5.5, 'line-color': css('--road-closed') } },
    // Aucune de ces couleurs ne veut dire ouvert ou fermé.
    { id: 'trail-case', type: 'line', source: 'marks', filter: only('trail'), layout: round, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0, 8, 4, 11, 8] } },
    { id: 'trail', type: 'line', source: 'marks', filter: only('trail'), layout: { ...round, 'line-sort-key': ['match', ['get', 'class'], 'tq', 2, 'regional', 1, 0] },
      paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 5, ['match', ['get', 'class'], 'tq', 1.6, 0.7], 8, ['match', ['get', 'class'], 'tq', 3, 1.8], 11, ['match', ['get', 'class'], 'tq', 5, 3.5]], 'line-color': pick('class', 'trail', ['tq', 'regional'], '--trail-local') } },
    { id: 'places', type: 'circle', source: 'places', filter: ['any', ['<', ['get', 'rank'], 13], ['all', ['<', ['get', 'rank'], 100], ['>=', ['zoom'], 5.5]], ['>=', ['zoom'], 8.5]],
      paint: { 'circle-radius': ['case', ['==', ['get', 'rank'], 0], 5, 3], 'circle-stroke-width': 1.5 } },
    { id: 'stations', type: 'circle', source: 'marks', filter: only('station'), layout: { 'circle-sort-key': ['match', ['get', 'state'], 'unknown', 0, 'normal', 1, 2] },
      paint: { 'circle-radius': 8, 'circle-stroke-width': 2, 'circle-color': pick('state', 'water', ['normal', 'watch', 'minor', 'medium', 'major'], '--road-unknown') } },
    // Une montagne sans place pour sa boîte garde son point.
    { id: 'hill-dots', type: 'circle', source: 'marks', filter: only('hill'), paint: { 'circle-radius': 5, 'circle-color': '#1f5fa8', 'circle-stroke-width': 1.5, 'circle-stroke-color': '#ffffff' } },
    // Sous les noms, donc placées après eux : une borne ne cache jamais une ville.
    { id: 'chargers', type: 'symbol', source: 'marks', filter: only('charger'), layout: { 'icon-image': ['case', ['get', 'fast'], 'fast', 'slow'], 'icon-size': 0.68, 'icon-padding': 1, 'symbol-sort-key': ['get', 'order'] } },
    { id: 'quakes', type: 'circle', source: 'marks', filter: only('quake'), layout: { 'circle-sort-key': ['-', ['get', 'magnitude']] },
      paint: { 'circle-radius': ['interpolate', ['linear'], ['get', 'magnitude'], 0, 4, 2, 8, 3, 13, 5, 26], 'circle-color': ['case', ['get', 'human'], css('--blast'), css('--quake')], 'circle-opacity': 0.8, 'circle-stroke-width': 1.5, 'circle-stroke-color': '#ffffff' } },
    // Sous les noms des villes. La plus petite passe par-dessus : une grande panne ne la cache pas. De loin, les points rapetissent : une tempête en compte plus de mille.
    { id: 'outages', type: 'circle', source: 'marks', filter: only('outage'), layout: { 'circle-sort-key': ['-', ['get', 'clients']] },
      paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, ['interpolate', ['linear'], ['log10', ['max', 1, ['get', 'clients']]], 0, 2.5, 2, 4, 3, 7, 4.5, 14], 8, ['interpolate', ['linear'], ['log10', ['max', 1, ['get', 'clients']]], 0, 5, 2, 8, 3, 13, 4.5, 22], 11, ['interpolate', ['linear'], ['log10', ['max', 1, ['get', 'clients']]], 0, 8, 2, 12, 3, 17, 4.5, 28]], 'circle-color': css('--outage'), 'circle-opacity': 0.85, 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 9, 2], 'circle-stroke-color': '#ffffff' } },
    // Sous les villes : un nom d'île cède toujours sa place.
    { id: 'islands', type: 'symbol', source: 'islands', filter: ['all', ['>=', ['zoom'], ['get', 'from']], ['<', ['zoom'], ['get', 'to']], ['any', ['<', ['zoom'], 9], ['!=', ['get', 'name'], 'Île aux Coudres']]], layout: {
      'text-field': ['get', 'name'], 'text-font': ['Barlow'], 'text-size': 12.5, 'text-max-width': 7, 'text-justify': 'auto',
      'text-variable-anchor-offset': ['center', [0, 0], 'top', [0, 0.5], 'bottom', [0, -0.5], 'left', [0.5, 0], 'right', [-0.5, 0], 'top-left', [1.5, 0.5], 'bottom-left', [1.5, -0.5], 'top-right', [-1.5, 0.5], 'bottom-right', [-1.5, -0.5]], // un peu plus loin en coin : deux îles voisines gardent leur nom
    }, paint: { 'text-halo-width': 1.5 } },
    { id: 'names', type: 'symbol', source: 'places', layout: {
      'text-field': ['get', 'name'], 'text-font': ['Barlow Bold', 'Barlow'], 'text-size': 15, 'symbol-sort-key': ['get', 'rank'],
      'text-variable-anchor': ['left', 'right', 'top', 'bottom', 'top-left', 'bottom-left', 'top-right', 'bottom-right'], 'text-radial-offset': 0.6, 'text-justify': 'auto',
    }, paint: { 'text-halo-width': 2 } },
    // Les caméras voisines forment un groupe, avec leur nombre. Un avertissement passe par-dessus.
    { id: 'cameras', type: 'symbol', source: 'cameras', filter: ['!', ['has', 'point_count']], layout: { 'icon-image': 'camera', 'icon-size': 0.72, 'icon-allow-overlap': true } },
    { id: 'groups', type: 'symbol', source: 'cameras', filter: ['has', 'point_count'], layout: {
      'icon-image': 'group', 'icon-size': 0.86, 'icon-allow-overlap': true, 'text-field': ['to-string', ['get', 'point_count']], 'text-font': ['Barlow Bold', 'Barlow'], 'text-size': 14, 'text-offset': [0.7, 0], 'text-allow-overlap': true,
    }, paint: { 'text-color': '#ffffff' } },
    // Deux repères ne se recouvrent jamais : le prix le plus bas passe d'abord.
    { id: 'gas', type: 'symbol', source: 'marks', filter: only('gas'), layout: { 'icon-image': 'price', 'icon-size': 0.9, 'icon-padding': 1, 'symbol-sort-key': ['get', 'order'], 'text-field': ['get', 'price'], 'text-font': ['Barlow Bold', 'Barlow'], 'text-size': 14 }, paint: { 'text-color': '#ffffff' } },
    { id: 'hills', type: 'symbol', source: 'marks', filter: only('hill'), layout: { 'text-field': ['format', ['image', ['get', 'icon']], {}], 'text-font': ['Barlow Bold', 'Barlow'], 'text-size': 14, 'text-variable-anchor': ['bottom', 'top', 'left', 'right', 'bottom-left', 'bottom-right', 'top-left', 'top-right'], 'text-radial-offset': 0.6, 'text-padding': 2, 'symbol-sort-key': ['get', 'order'] } },
    { id: 'trail-numbers', type: 'symbol', source: 'marks', filter: ['all', only('trail'), ['!=', ['get', 'number'], '']], minzoom: 6.5, layout: {
      'symbol-placement': 'line', 'symbol-spacing': 220, 'text-max-angle': 180, 'text-field': ['get', 'number'], 'text-font': ['Barlow Bold', 'Barlow'], 'text-size': 13, 'text-rotation-alignment': 'viewport', 'text-padding': 6, 'symbol-sort-key': ['match', ['get', 'class'], 'tq', 0, 1],
    }, paint: { 'text-color': '#ffffff', 'text-halo-color': pick('class', 'trail', ['tq', 'regional'], '--trail-local'), 'text-halo-width': 4 } },
    { id: 'fires', type: 'symbol', source: 'marks', filter: only('fire'), layout: { 'icon-image': 'fire', 'icon-size': 0.72, 'icon-allow-overlap': true } },
    { id: 'pins', type: 'symbol', source: 'marks', filter: only('note'), layout: { 'icon-image': 'note', 'icon-size': 0.72, 'icon-padding': 0 } },
  ];
  const names = layers.find(({ id }) => id === 'names');
  names.filter = ['all', ['>', ['get', 'rank'], 0], layers.find(({ id }) => id === 'places').filter];
  // La couche du dessus se place en premier : le nom du lieu choisi passe avant les caméras.
  layers.push({ ...names, id: 'here', filter: ['==', ['get', 'rank'], 0], paint: { ...names.paint } });
  for (const [id, property, name] of COLORS) (layers.find((layer) => layer.id === id).paint ??= {})[property] = css(name);
  return {
    version: 8,
    sources: {
      land: { type: 'geojson', data: new URL('land.json?v=5', import.meta.url).href, tolerance: 0.3 },
      places: { type: 'geojson', data: { type: 'FeatureCollection', features: places.map(({ name, rank, at }) => ({ type: 'Feature', properties: { name, rank }, geometry: { type: 'Point', coordinates: at } })) } },
      outside: { type: 'geojson', data: { type: 'Polygon', coordinates: [cornersOf([-179, -60, 0, 84]), cornersOf([LAND.west, LAND.south, LAND.east, LAND.north]).reverse()].map((ring) => [...ring, ring[0]]) } },
      islands: { type: 'geojson', data: { type: 'FeatureCollection', features: ISLANDS.map(([name, lon, lat, from, to = 99]) => ({ type: 'Feature', properties: { name, from, to }, geometry: { type: 'Point', coordinates: [lon, lat] } })) } },
      marks: { type: 'geojson', data: EMPTY },
      cameras: { type: 'geojson', data: EMPTY, cluster: true, clusterRadius: 44 },
      air: { type: 'image', coordinates: cornersOf(SMOKE.box) },
      wind: { type: 'image', coordinates: cornersOf(WIND_BOX) },
      water: { type: 'image', coordinates: cornersOf(SEA.box) },
      radar: { type: 'image', coordinates: cornersOf(box) },
      'radar-next': { type: 'image', coordinates: cornersOf(box) },
    },
    layers,
  };
}

/**
 * Rend la carte prête, ou lance une erreur : bibliothèque absente, ou appareil sans WebGL 2.
 * `box` : étendue des images radar au départ. `limits` : jusqu'où la carte se déplace. `bounds` : première vue.
 * `whole` : la carte recule jusqu'à montrer toutes les limites d'un coup ; sinon, elles remplissent toujours la carte.
 */
export async function createMap(container, { places, box, limits, bounds, label, whole = false }) {
  const { LngLat, Map, Marker } = await import('./maplibre-gl.mjs');
  const map = new Map({
    container, style: style(places, box), bounds, maxZoom: MAX_ZOOM,
    ...(whole ? { transformConstrain: ({ lng, lat }, zoom) => {
      const held = holdView(limits, [container.clientWidth || 1, container.clientHeight || 1], [lng, lat], zoom ?? 0, MAX_ZOOM);
      return { center: new LngLat(...held.center), zoom: held.zoom };
    } } : { maxBounds: limits }),
    pixelRatio: Math.min(devicePixelRatio || 1, 2),
    dragRotate: false, pitchWithRotate: false, touchPitch: false, rollEnabled: false, renderWorldCopies: false,
    cooperativeGestures: true, // un doigt ou la molette font défiler la page ; deux doigts déplacent la carte
    attributionControl: false, localIdeographFontFamily: 'Barlow, sans-serif',
    locale: { 'Map.Title': label, 'CooperativeGesturesHandler.MobileHelpText': tr('Déplace la carte avec deux doigts'), 'CooperativeGesturesHandler.WindowsHelpText': tr('Ctrl et la molette changent le zoom'), 'CooperativeGesturesHandler.MacHelpText': tr('⌘ et la molette changent le zoom') },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.on('error', ({ error }) => console.warn('Carte :', error));
  await new Promise((resolve) => { map.once('load', resolve); });
  map.addImage('camera', pin(CAMERA, '#14202b', '#ffffff'), { pixelRatio: 2 });
  map.addImage('group', pin(CAMERA, '#14202b', '#ffffff', 104), { pixelRatio: 2 }); // place pour le nombre, à droite
  map.addImage('note', pin(ALERT, '#ffd23c', '#14202b'), { pixelRatio: 2 });
  map.addImage('fire', pin(FLAME, '#c2281d', '#ffffff'), { pixelRatio: 2 });
  map.addImage('price', pin('', '#14202b', '#ffffff', 104), { pixelRatio: 2 });
  map.addImage('fast', pin(BOLT, '#0f7a4d', '#ffffff'), { pixelRatio: 2 });
  map.addImage('slow', pin(BOLT, '#ffffff', '#0f7a4d'), { pixelRatio: 2 });
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const repaint = () => { for (const [id, property, name] of COLORS) if (!(drawn.photo && ['shore', 'border'].includes(id))) map.setPaintProperty(id, property, css(name)); };
  dark.addEventListener('change', repaint);
  const TOUCH = ['road', 'road-closed', 'pins', 'stations', 'cameras', 'groups', 'fires', 'gas', 'chargers', 'hills', 'hill-dots', 'outages', 'quakes', 'trail'];
  for (const id of TOUCH) {
    map.on('mousemove', id, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
  }

  let [front, back] = ['radar', 'radar-next'];
  const drawn = {}; // ce que la carte montre déjà : rien n'est renvoyé à la carte graphique sans changement
  const fresh = (id, key) => { if (drawn[id] === key) return false; drawn[id] = key; return true; };
  return {
    map, Marker,
    setWind(key, image) { // clé : la donnée elle-même, neuve à chaque relecture
      if (!fresh('wind', key)) return;
      if (key) map.getSource('wind').updateImage({ image: image(), coordinates: cornersOf(WIND_BOX) });
      map.setLayoutProperty('wind', 'visibility', key ? 'visible' : 'none');
    },
    /** Fumée, température ou nuages : une seule à la fois. */
    setAir(key, image, box = SMOKE.box) {
      if (!fresh('air', key)) return;
      if (key) map.getSource('air').updateImage({ image: image(), coordinates: cornersOf(box) });
      map.setLayoutProperty('air', 'visibility', key ? 'visible' : 'none');
    },
    setSea(key, image, box = SEA.box) {
      if (!fresh('water', key)) return;
      if (key) map.getSource('water').updateImage({ image: image(), coordinates: cornersOf(box) });
      map.setLayoutProperty('water', 'visibility', key ? 'visible' : 'none');
    },
    /** `fade` : durée en ms du passage de l'ancienne image à la nouvelle. */
    setRadar(image, fade = 0, extent = box, strength = RADAR_OPACITY) {
      if (!fresh('radar', image)) return;
      if (!image) { for (const id of [front, back]) map.setLayoutProperty(id, 'visibility', 'none'); return; }
      [front, back] = [back, front];
      map.getSource(front).updateImage({ image, coordinates: cornersOf(extent) });
      for (const [id, opacity] of [[front, strength], [back, 0]]) {
        map.setPaintProperty(id, 'raster-opacity-transition', { duration: fade, delay: 0 });
        map.setPaintProperty(id, 'raster-opacity', opacity);
      }
      map.setLayoutProperty(front, 'visibility', 'visible');
    },
    /** Routes et caméras, stations des cours d'eau, ou foyers et interdictions. */
    setMarks(data) {
      if (!fresh('marks', data)) return;
      for (const { properties } of data?.features ?? []) {
        if (properties.kind !== 'hill') continue;
        properties.icon = `hill-${properties.head}-${properties.rows.flat().join('-')}`;
        if (!map.hasImage(properties.icon)) map.addImage(properties.icon, hillBox(properties.head, properties.rows), { pixelRatio: 2 });
      }
      const [cameras, others] = [true, false].map((wanted) => ({ ...EMPTY, features: (data?.features ?? []).filter(({ properties }) => (properties.kind === 'camera') === wanted) }));
      map.getSource('cameras').setData(cameras);
      map.getSource('marks').setData(others);
    },
    /** Sur une photo du ciel, le rivage devient blanc : la couleur de la carte s'y perdrait. */
    setPhoto(on) {
      if (!fresh('photo', on)) return;
      for (const id of ['shore', 'border']) map.setPaintProperty(id, 'line-color', on ? '#ffffff' : css('--shore'));
      map.setPaintProperty('shore', 'line-width', on ? 1.6 : 1);
    },
    /** Ce qui est sous le doigt : d'abord les repères, sinon les routes. Un grand groupe de caméras approche la carte et ne rend rien. */
    async marksAt({ x, y }) {
      const under = (reach, layers) => [...new globalThis.Map(map.queryRenderedFeatures([[x - reach, y - reach], [x + reach, y + reach]], { layers }).map(({ properties }) => [properties.key, properties])).values()];
      const [group] = map.queryRenderedFeatures([[x - 4, y - 4], [x + 4, y + 4]], { layers: ['groups'] });
      const pins = under(8, ['pins', 'stations', 'cameras', 'fires', 'gas', 'chargers', 'hills', 'hill-dots', 'outages', 'quakes']);
      if (group && !pins.some(({ kind }) => kind === 'note')) { // un avertissement passe avant le groupe qu'il recouvre
        const source = map.getSource('cameras');
        const { cluster_id: id, point_count: count } = group.properties;
        const zoom = await source.getClusterExpansionZoom(id);
        if (count > FEW && zoom <= map.getMaxZoom()) {
          map.easeTo({ center: group.geometry.coordinates, zoom, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500 });
          return [];
        }
        return (await source.getClusterLeaves(id, count, 0)).map(({ properties }) => properties);
      }
      return pins.length ? pins : under(14, ['road', 'road-closed', 'trail']);
    },
    remove() { dark.removeEventListener('change', repaint); map.remove(); },
  };
}
