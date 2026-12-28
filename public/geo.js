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

/** Îles du Saint-Laurent : [nom, longitude, latitude, zoom où le nom apparaît, zoom où il disparaît]. Position officielle, selon Ressources naturelles Canada. « L’Isle-aux-Coudres », la municipalité, prend le relais de l’île de près. */
export const ISLANDS = [
  ['Île d’Anticosti', -62.539, 49.478, 5], ['Île d’Orléans', -70.947, 46.936, 7], ['Île Perrot', -73.943, 45.372, 9], ['Île des Sœurs', -73.547, 45.461, 10],
  ['Île Sainte-Hélène', -73.534, 45.514, 10], ['Îles de Boucherville', -73.472, 45.615, 9], ['Île Sainte-Thérèse', -73.470, 45.682, 10], ['Île Dupas', -73.103, 46.119, 9],
  ['Île Saint-Ignace', -73.110, 46.083, 9], ['Île Madame', -70.790, 46.970, 9], ['Île aux Ruaux', -70.738, 47.013, 9], ['Grosse Île', -70.672, 47.028, 9],
  ['Île aux Grues', -70.499, 47.124, 8], ['Île aux Coudres', -70.389, 47.397, 8], ['Îles de Kamouraska', -69.883, 47.599, 9, 10], ['Île aux Lièvres', -69.732, 47.854, 8],
  ['Îles du Pot à l’Eau-de-Vie', -69.684, 47.876, 9], ['Île Rouge', -69.555, 48.070, 9], ['Île Verte', -69.442, 48.023, 8], ['Île aux Pommes', -69.324, 48.105, 9],
  ['Île aux Basques', -69.249, 48.142, 9], ['Île du Bic', -68.860, 48.401, 8], ['Île Saint-Barnabé', -68.571, 48.470, 8], ['Île du Corossol', -66.386, 50.091, 9],
  ['Île Grande Basque', -66.364, 50.162, 9], ['Île Bonaventure', -64.161, 48.495, 8], ['Île Quarry', -63.812, 50.214, 9], ['Île du Havre Aubert', -61.950, 47.233, 8],
  ['Île du Cap aux Meules', -61.910, 47.380, 8], ['Île d’Entrée', -61.700, 47.278, 8], ['Île Brion', -61.480, 47.791, 8],
  // Plus petites : elles cèdent leur place aux premières. Un groupe laisse ses îles prendre le relais de près.
  ['Les Pèlerins', -69.733, 47.730, 9, 10], ['Île aux Fraises', -69.804, 47.759, 9], ['Île de la Baie des Rochers', -69.804, 47.955, 9], ['Île Sainte-Marguerite', -70.623, 47.035, 9],
  ['Île à Deux Têtes', -70.627, 47.056, 9], ['Île au Canot', -70.560, 47.086, 9], ['Îles aux Loups Marins', -70.431, 47.233, 9], ['Île Bicquette', -68.891, 48.415, 9],
  ['Îlet Canuel', -68.583, 48.446, 9], ['Île de la Baie des Plongeurs', -68.986, 48.770, 9], ['Île Manowin', -66.397, 50.103, 9], ['La Petite Basque', -66.358, 50.134, 9],
  ['La Petite Boule', -66.300, 50.166, 9], ['La Grosse Boule', -66.291, 50.143, 9], ['Le Petit Pèlerin', -69.758, 47.703, 10], ['Le Long Pèlerin', -69.739, 47.725, 10],
  ['Le Pèlerin du Jardin', -69.724, 47.732, 10], ['Le Pèlerin du Milieu', -69.712, 47.737, 10], ['Le Gros Pèlerin', -69.694, 47.749, 10], ['La Grande Île', -69.864, 47.620, 10],
  ['Île Brûlée', -69.882, 47.601, 10], ['Île aux Corneilles', -69.884, 47.579, 10], ['Île de la Providence', -69.871, 47.595, 11], ['Le Gros Pot', -69.688, 47.874, 10],
  ['Île la Sottise', -70.645, 47.028, 10], ['Île Longue', -70.586, 47.048, 10], ['Île du Cheval', -70.578, 47.051, 11], ['Île Bizard', -73.899, 45.494, 9],
  ['Île Dowker', -73.897, 45.403, 10], ['Île Dorval', -73.742, 45.432, 11], ['Île Tekakwitha', -73.697, 45.413, 10], ['Île aux Hérons', -73.579, 45.423, 10],
  ['Île Notre-Dame', -73.527, 45.508, 11], ['Île Charron', -73.483, 45.584, 11], ['Île Grosbois', -73.464, 45.630, 11], ['Île de Varennes', -73.459, 45.657, 10],
  ['Île Beauregard', -73.409, 45.752, 10], ['Île Marie', -73.386, 45.774, 10], ['Île Ronde', -73.355, 45.811, 10], ['Île Bouchard', -73.332, 45.815, 9],
  ['Île Hurteau', -73.256, 45.864, 10], ['Île Saint-Ours', -73.223, 45.911, 10], ['Île aux Foins', -73.172, 46.043, 10], ['Île aux Castors', -73.150, 46.098, 10],
  ['Île aux Ours', -73.058, 46.114, 10], ['Île de Grâce', -73.037, 46.092, 10], ['La Grande Île', -73.026, 46.124, 10], ['Le Nid d’Aigle', -73.024, 46.156, 10],
  ['Île à la Pierre', -73.014, 46.091, 10], ['Île des Barques', -73.001, 46.081, 11], ['Île du Moine', -72.991, 46.074, 9], ['Île Plate', -72.988, 46.117, 11],
  ['Île aux Raisins', -72.964, 46.101, 10], ['Île aux Sternes', -72.628, 46.287, 10], ['Île Carignan', -72.408, 46.409, 10], ['Île de la Batture', -72.168, 46.565, 10],
  ['Île Nue de Mingan', -64.126, 50.211, 9], ['Île du Havre de Mingan', -64.012, 50.282, 9], ['Île à Bouleaux de Terre', -64.001, 50.241, 9], ['Île à Bouleaux du Large', -63.989, 50.222, 9],
  ['La Grande Île', -63.887, 50.225, 9], ['La Grosse Romaine', -63.822, 50.272, 9], ['Île Niapiskau', -63.749, 50.214, 9], ['Île à Firmin', -63.688, 50.208, 10],
  ['Île du Fantôme', -63.681, 50.230, 10], ['Île du Havre', -63.623, 50.221, 9], ['Petite île au Marteau', -63.561, 50.212, 10], ['Grosse île au Marteau', -63.548, 50.220, 10],
  ['Île de la Fausse Passe', -63.384, 50.207, 10], ['Île Saint-Charles', -63.318, 50.212, 9], ['Île à la Chasse', -63.148, 50.218, 9], ['Île Sainte-Geneviève', -63.065, 50.252, 9],
  ['Île Puyjalon', -62.993, 50.286, 10],
];
