// Prochaine heure du radar : l'extrapolation d'Environnement Canada donne la force, pas le type (pluie, neige…).
// Le type vient de la dernière image observée, au même endroit ; les couleurs restent ainsi celles de la légende.
// Sans DOM : importé aussi par les tests. Une image est un tableau RGBA carré.

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Couleurs officielles du type : faible, modérée, abondante. */
const TYPES = [
  ['#9bfe9b', '#00cc00', '#008000'], // pluie
  ['#e1bee7', '#c46dd3', '#9c27b0'], // mixte
  ['#7fe0ec', '#47a4f0', '#0000e1'], // neige
  ['#fecbc8', '#fe1e0d', '#fe1e0d'], // verglas
].map((colors) => colors.map(rgb));
/** Couleurs officielles de la force : de 4 à 16 mm/h, « modérée » ; au-delà, « abondante ». Même partage que les images observées. */
const MODERATE = new Set([0x00cc00, 0x009900, 0x006600]);
const HEAVY = new Set([0xffff00, 0xffcc00, 0xff9900, 0xff6600, 0xff0000, 0xff0299, 0x9933cc, 0x660099]);
const CELLS = 140; // cases par côté, d'environ 11 km sur l'image la plus large

function typeOf(r, g, b) {
  let best = 0;
  let least = 1200; // une couleur trop différente (grêle) compte comme de la pluie
  TYPES.forEach((colors, type) => {
    for (const [r1, g1, b1] of colors) {
      const gap = (r - r1) ** 2 + (g - g1) ** 2 + (b - b1) ** 2;
      if (gap < least) [best, least] = [type, gap];
    }
  });
  return best;
}

/** Type de précipitation par case, d'après l'image observée. Une case sèche prend le type de la plus proche. */
export function typesOf(data, side) {
  const counts = new Uint16Array(CELLS * CELLS * TYPES.length);
  const known = new Map();
  for (let y = 0, i = 0; y < side; y++) {
    const row = Math.floor(y * CELLS / side) * CELLS;
    for (let x = 0; x < side; x++, i += 4) {
      if (!data[i + 3]) continue;
      const color = data[i] << 16 | data[i + 1] << 8 | data[i + 2];
      if (!known.has(color)) known.set(color, typeOf(data[i], data[i + 1], data[i + 2]));
      counts[(row + Math.floor(x * CELLS / side)) * TYPES.length + known.get(color)] += 1;
    }
  }
  const types = new Int8Array(CELLS * CELLS).fill(-1);
  const queue = [];
  for (let cell = 0; cell < types.length; cell++) {
    const mine = counts.subarray(cell * TYPES.length, (cell + 1) * TYPES.length);
    const most = Math.max(...mine);
    if (most) { types[cell] = mine.indexOf(most); queue.push(cell); }
  }
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    const x = cell % CELLS;
    for (const [next, inside] of [[cell - 1, x > 0], [cell + 1, x < CELLS - 1], [cell - CELLS, cell >= CELLS], [cell + CELLS, cell < types.length - CELLS]]) {
      if (inside && types[next] < 0) { types[next] = types[cell]; queue.push(next); }
    }
  }
  return types;
}

/** Remplace sur place les couleurs de force par celles du type. `share` : largeur de l'image, en part de l'image la plus large (même centre). */
export function tint(data, side, types, share) {
  const cellAt = Array.from({ length: side }, (_, i) => Math.floor((0.5 + ((i + 0.5) / side - 0.5) * share) * CELLS));
  for (let y = 0, i = 0; y < side; y++) {
    for (let x = 0; x < side; x++, i += 4) {
      if (!data[i + 3]) continue;
      const color = data[i] << 16 | data[i + 1] << 8 | data[i + 2];
      const force = HEAVY.has(color) ? 2 : MODERATE.has(color) ? 1 : 0;
      const [r, g, b] = TYPES[Math.max(0, types[cellAt[y] * CELLS + cellAt[x]])][force];
      data[i] = r; data[i + 1] = g; data[i + 2] = b;
    }
  }
}
