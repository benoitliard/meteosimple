// Données de la carte : toute la province d'un coup, la même copie pour tous.
import { roadTexts, stationText } from './pages.ts';
import type { Text } from './pages.ts';
import type { Point } from './places.ts';
import { alive, poorSight, surfaceOf } from './roads.ts';
import type { Sources } from './roads.ts';
import type { Copy } from './source.ts';
import { isFresh } from './water.ts';
import type { Station } from './water.ts';

const feature = (type: string, coordinates: unknown, properties: Record<string, unknown>) => ({ type: 'Feature', properties, geometry: { type, coordinates } });
const words = ([head, text, more]: Text) => ({ head, text, more });
/** Point placé au milieu du tracé. */
const middle = (lines: Point[][] = []) => { const line = lines[Math.floor(lines.length / 2)] ?? []; return line[Math.floor(line.length / 2)]; };

export function roadsMap(sources: Sources, now: number) {
  const texts = roadTexts(now);
  const [segments, events, works] = [alive(sources.segments, now), alive(sources.events, now), alive(sources.works, now)];
  const running = (works ?? []).filter(({ to }) => to === null || to > now);
  const notes = [...(events ?? []).map((one) => ({ lines: one.lines, text: texts.event(one) })), ...running.map((one) => ({ lines: one.lines, text: texts.work(one) }))];
  const { segments: read, events: told, works: planned } = sources;
  return {
    at: segments && read ? Math.min(read.at, events && told ? told.at : read.at) : null, // la plus vieille des deux lectures
    sure: Boolean(segments && events && works) && ![read, told, planned].some((copy) => copy?.failing), // faux : une fermeture peut manquer
    season: Boolean(segments?.length),
    data: { type: 'FeatureCollection', features: [
      ...(segments ?? []).map((one) => feature('MultiLineString', one.lines, { kind: 'road', state: surfaceOf(one), dim: poorSight(one), ...words(texts.segment(one)) })),
      ...(events ?? []).filter(({ closed, lines }) => closed && (lines?.[0]?.length ?? 0) > 1).map((one) => feature('MultiLineString', one.lines, { kind: 'closed', ...words(texts.event(one)) })),
      ...(sources.cameras?.data ?? []).map(({ id, name, path }) => feature('Point', path[0], { kind: 'camera', id, head: name, text: '', more: '' })),
      ...notes.flatMap(({ lines, text }) => { const at = middle(lines); return at ? [feature('Point', at, { kind: 'note', ...words(text) })] : []; }),
    ].map((one, id) => ({ ...one, properties: { ...one.properties, key: id } })) },
  };
}

export const waterMap = ({ data: stations, at, failing }: Copy<Station[]>, now: number) => ({ at, failing, data: {
  type: 'FeatureCollection',
  features: stations.filter((station) => isFresh(station, now)).map((station, key) => feature('Point', station.at, { kind: 'station', key, state: station.state, label: station.label, url: station.url ?? '', ...words(stationText(station, now)) })),
} });
