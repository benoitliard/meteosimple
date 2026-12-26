// Projection de la carte (EPSG:3857). Sans DOM.
const RADIUS = 6378137; // m
const DEGREE = 180 / Math.PI;
/** Étendue de la carte. À l'ouest de -79°, land.json ne dessine que la terre et la frontière de l'Ontario, sans lacs. */
export const DRAWN_WEST = -79;
export const LAND = { west: -80.8, east: -56, south: 41.5, north: 53 };
export const lonOf = (x) => (x / RADIUS) * DEGREE;
export const latOf = (y) => Math.atan(Math.sinh(y / RADIUS)) * DEGREE;
export const xOf = (lon) => (lon / DEGREE) * RADIUS;
export const yOf = (lat) => Math.asinh(Math.tan(lat / DEGREE)) * RADIUS;
/** [ouest, sud, est, nord] -> coins dans l'ordre de MapLibre */
export const cornersOf = ([west, south, east, north]) => [[west, north], [east, north], [east, south], [west, south]];
