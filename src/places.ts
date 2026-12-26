// Lieux du Québec et bulletin d'Environnement Canada de chacun. Le fichier vient de scripts/places.js.
import data from '../public/places.json' with { type: 'json' };
import { plain } from '../public/search.js';

export type Point = [lon: number, lat: number];
export interface Place { slug: string; name: string; region: string; at: Point; station: string; stationName: string; stationDistance: number }

type Row = [slug: string, name: string, region: string, lon: number, lat: number, station: string];
type Station = [name: string, lon: number, lat: number];
const rows = new Map((data.places as Row[]).map((row) => [row[0], row]));
const stations = data.stations as unknown as Record<string, Station>;

export const slugs = (): string[] => [...rows.keys()];

export function distance([aLon, aLat]: Point, [bLon, bLat]: Point): number {
  const x = (bLon - aLon) * Math.cos(((aLat + bLat) / 2) * Math.PI / 180);
  return Math.hypot(x, bLat - aLat) * 111.2; // km
}

export function placeOf(slug: string): Place | null {
  const row = rows.get(slug);
  const station = row && stations[row[5]];
  if (!row || !station) return null;
  const at: Point = [row[3], row[4]];
  return { slug, name: row[1], region: row[2], at, station: row[5], stationName: station[0], stationDistance: distance(at, [station[1], station[2]]) };
}

const GUESS = 50; // km : au-delà, le visiteur est sans doute hors du Québec
/** Lieu probable d'une connexion Internet. Elle donne une ville, pas une adresse : le nom compte avant la distance. */
export function guess(lon: unknown, lat: unknown, city: unknown): Place | null {
  if (lon == null || lat == null || lon === '' || lat === '') return null;
  const at: Point = [Number(lon), Number(lat)];
  if (!at.every(Number.isFinite)) return null;
  const near = [...rows.values()].map((row) => ({ row, away: distance(at, [row[3], row[4]]) })).filter(({ away }) => away <= GUESS).sort((a, b) => a.away - b.away);
  const wanted = typeof city === 'string' ? plain(city) : '';
  const found = near.find(({ row }) => plain(row[1]) === wanted) ?? near[0];
  return found ? placeOf(found.row[0]) : null;
}

/** Heure locale. Les Îles suivent l'Atlantique ; l'extrême est de la Côte-Nord aussi, mais sans heure d'été. */
export function zoneOf([lon, lat]: Point): string {
  if (lon > -63 && lat < 48.5) return 'America/Halifax';
  return lon > -61 && lat > 50 ? 'America/Blanc-Sablon' : 'America/Toronto';
}
