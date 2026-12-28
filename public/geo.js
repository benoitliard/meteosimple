// Projection de la carte (EPSG:3857). Sans DOM.
const RADIUS = 6378137; // m
const DEGREE = 180 / Math.PI;
/** Étendue de la carte. */
export const LAND = { west: -80.8, east: -56, south: 41.5, north: 63 };
/** Au nord de cette latitude, aucun radar ne voit et aucune route de Québec 511 ne passe. */
export const NO_RADAR = 53;
export const lonOf = (x) => (x / RADIUS) * DEGREE;
export const latOf = (y) => Math.atan(Math.sinh(y / RADIUS)) * DEGREE;
export const xOf = (lon) => (lon / DEGREE) * RADIUS;
export const yOf = (lat) => Math.asinh(Math.tan(lat / DEGREE)) * RADIUS;
/** [ouest, sud, est, nord] -> coins dans l'ordre de MapLibre */
export const cornersOf = ([west, south, east, north]) => [[west, north], [east, north], [east, south], [west, south]];
/**
 * Garde la carte dans [ouest, sud, est, nord], et laisse reculer jusqu'à voir toute cette étendue. Une étendue plus petite que la vue reste au milieu.
 * `size` : largeur et hauteur de la carte, en pixels. `zoom` : celui de MapLibre, où le monde fait 512 pixels au zoom 0.
 */
export function holdView([west, south, east, north], [width, height], [lon, lat], zoom, maxZoom) {
  const world = 2 * Math.PI * RADIUS;
  const [left, bottom, right, top] = [xOf(west), yOf(south), xOf(east), yOf(north)];
  const least = Math.log2(world / 512 / Math.max((right - left) / width, (top - bottom) / height));
  const held = Math.min(maxZoom, Math.max(least, zoom));
  const pixel = world / 512 / 2 ** held; // m
  const within = (value, from, to, half) => (to - from <= 2 * half ? (from + to) / 2 : Math.min(to - half, Math.max(from + half, value)));
  return { center: [lonOf(within(xOf(lon), left, right, width * pixel / 2)), latOf(within(yOf(lat), bottom, top, height * pixel / 2))], zoom: held };
}

/** Îles du Saint-Laurent : [nom, longitude, latitude, zoom où le nom apparaît]. Position officielle, selon Ressources naturelles Canada. « L’Isle-aux-Coudres », la municipalité, prend le relais de l’île de près. */
export const ISLANDS = [
  ['Île d’Anticosti', -62.539, 49.478, 5], ['Île d’Orléans', -70.947, 46.936, 7], ['Île Perrot', -73.943, 45.372, 9], ['Île des Sœurs', -73.547, 45.461, 10],
  ['Île Sainte-Hélène', -73.534, 45.514, 10], ['Îles de Boucherville', -73.472, 45.615, 9], ['Île Sainte-Thérèse', -73.470, 45.682, 10], ['Île Dupas', -73.103, 46.119, 9],
  ['Île Saint-Ignace', -73.110, 46.083, 9], ['Île Madame', -70.790, 46.970, 9], ['Île aux Ruaux', -70.738, 47.013, 9], ['Grosse Île', -70.672, 47.028, 9],
  ['Île aux Grues', -70.499, 47.124, 8], ['Île aux Coudres', -70.389, 47.397, 8], ['Îles de Kamouraska', -69.883, 47.599, 9], ['Île aux Lièvres', -69.732, 47.854, 8],
  ['Îles du Pot à l’Eau-de-Vie', -69.684, 47.876, 9], ['Île Rouge', -69.555, 48.070, 9], ['Île Verte', -69.442, 48.023, 8], ['Île aux Pommes', -69.324, 48.105, 9],
  ['Île aux Basques', -69.249, 48.142, 9], ['Île du Bic', -68.860, 48.401, 8], ['Île Saint-Barnabé', -68.571, 48.470, 8], ['Île du Corossol', -66.386, 50.091, 9],
  ['Île Grande Basque', -66.364, 50.162, 9], ['Île Bonaventure', -64.161, 48.495, 8], ['Île Quarry', -63.812, 50.214, 9], ['Île du Havre Aubert', -61.950, 47.233, 8],
  ['Île du Cap aux Meules', -61.910, 47.380, 8], ['Île d’Entrée', -61.700, 47.278, 8], ['Île Brion', -61.480, 47.791, 8],
];
