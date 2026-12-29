// Sentiers de motoneige : tracés de la FCMQ, publiés dans AQréseau+ (CC-BY 4.0). Sans DOM : partagé avec les tests et scripts/trails.js.
// Le fichier dit où passe un sentier, jamais s'il est ouvert : seule la FCMQ le sait.
export const TRAIL_KINDS = ['tq', 'regional', 'local'];
/** Carte de la FCMQ, avec l'état de chaque sentier. Sur un téléphone, elle mène à iMotoneige. */
export const TRAIL_STATE = 'https://www.fcmq.qc.ca/carte-interactive-sentiers-motoneige/';
/** Du 1er décembre au 15 avril : l'onglet a sa saison. */
export const isSledSeason = (date) => { const day = (date.getMonth() + 1) * 100 + date.getDate(); return day >= 1201 || day <= 415; };

const SCALE = 1e4; // environ 10 m
/** Écarts d'un point à l'autre, en caractères : l'écriture « polyline » de Google, longitude d'abord. */
export function encodeLine(line) {
  let last = [0, 0];
  let text = '';
  for (const point of line) {
    const now = point.map((v) => Math.round(v * SCALE));
    for (const i of [0, 1]) {
      const step = now[i] - last[i];
      let v = step < 0 ? -2 * step - 1 : 2 * step;
      for (; v >= 32; v = Math.floor(v / 32)) text += String.fromCharCode(v % 32 + 95);
      text += String.fromCharCode(v + 63);
    }
    last = now;
  }
  return text;
}
export function decodeLine(text) {
  const values = [];
  let [v, unit] = [0, 1];
  for (let i = 0; i < text.length; i++) {
    const part = text.charCodeAt(i) - 63;
    if (!(part >= 0 && part < 64)) throw new Error('sentier illisible');
    v += part % 32 * unit;
    unit *= 32;
    if (part < 32) { values.push(v % 2 ? -(v + 1) / 2 : v / 2); [v, unit] = [0, 1]; }
  }
  if (unit !== 1 || values.length % 2 || values.length < 4) throw new Error('sentier illisible');
  const line = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < values.length; i += 2) { x += values[i]; y += values[i + 1]; line.push([x / SCALE, y / SCALE]); }
  return line;
}

/** Fichier -> [{ kind, number, club, lines }], et la date des données. */
export function parseTrails(data) {
  if (!Array.isArray(data?.trails) || !data.trails.length || !Array.isArray(data.clubs) || !/^\d{4}-\d\d-\d\d$/.test(data.date)) throw new Error('sentiers illisibles');
  return { date: data.date, trails: data.trails.map(([kind, number, club, lines]) => {
    if (!TRAIL_KINDS[kind] || !Number.isInteger(number) || typeof data.clubs[club] !== 'string') throw new Error('sentiers illisibles');
    return { kind: TRAIL_KINDS[kind], number: number || null, club: data.clubs[club] || null, lines: lines.map(decodeLine) };
  }) };
}

const KM = 111.2; // par degré de latitude
/** Le sentier le plus proche du point : { trail, km }. */
export function nearestTrail(trails, [lon, lat]) {
  const flat = Math.cos(lat * Math.PI / 180);
  let best = null;
  for (const trail of trails) for (const line of trail.lines) for (let i = 1; i < line.length; i++) {
    const [ax, ay] = [(line[i - 1][0] - lon) * flat, line[i - 1][1] - lat];
    const [dx, dy] = [(line[i][0] - lon) * flat - ax, line[i][1] - lat - ay];
    const along = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    const km = Math.hypot(ax + along * dx, ay + along * dy) * KM;
    if (!best || km < best.km) best = { trail, km };
  }
  return best;
}

/** Repères de la carte. `wordsOf(trail)` donne les textes de la fenêtre. Un sentier local n'a pas de numéro ici. */
export const trailMarks = (trails, wordsOf) => ({ type: 'FeatureCollection', features: trails.map((trail, i) => ({
  type: 'Feature', geometry: { type: 'MultiLineString', coordinates: trail.lines }, properties: { kind: 'trail', key: `m${i}`, class: trail.kind, number: trail.number ? String(trail.number) : '', ...wordsOf(trail) },
})) });
