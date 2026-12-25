// Écrit public/places.json : les municipalités du Québec et le bulletin d'Environnement Canada de chacune.
// À relancer si une ville change de nom : npm run places
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NAMES = 'https://geogratis.gc.ca/services/geoname/fr/geonames.json?province=24';
const CITIES = 'https://api.weather.gc.ca/collections/citypageweather-realtime/items?f=json&bbox=-80,44.9,-57,63&limit=1000';
const read = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} : réponse ${response.status}`);
  return response.json();
};
const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const round = (value) => Number(value.toFixed(3));
function distance([aLon, aLat], [bLon, bLat]) {
  const x = (bLon - aLon) * Math.cos(((aLat + bLat) / 2) * Math.PI / 180);
  return Math.hypot(x, bLat - aLat) * 111.2;
}

const stations = (await read(CITIES)).features.filter(({ properties }) => properties.identifier.startsWith('qc-'))
  .map(({ properties, geometry }) => ({ id: properties.identifier, name: properties.name.fr.replace(/ \(.*\)$/, ''), at: geometry.coordinates.slice(0, 2).map(round), issued: Date.parse(properties.forecastGroup?.timestamp?.fr) }));
// Certains bulletins ne sont plus mis à jour depuis des semaines : leurs lieux lisent le bulletin vivant le plus proche.
const live = stations.filter(({ issued }) => Date.now() - issued < 2 * 86_400_000);
const FAR = 75; // km : plus loin, une prévision ne vaut plus pour ce lieu

// La source saute des noms au hasard d'une page à l'autre : elle est relue jusqu'à ce que rien de nouveau n'apparaisse.
const found = new Map(); // identifiant -> municipalité
for (const kind of ['CITY', 'TOWN', 'VILG']) {
  for (let pass = 0, quiet = 0; quiet < 3 && pass < 15; pass++) {
    const before = found.size;
    for (let skip = 0; ; skip += 1000) {
      const { items } = await read(`${NAMES}&concise=${kind}&num=1000&skip=${skip}`);
      for (const { id, name, status, location, longitude, latitude } of items) {
        if (status.code === 'official') found.set(id, { name, region: location.split('; ').at(-1), at: [longitude, latitude].map(round) });
      }
      if (items.length < 1000) break;
    }
    quiet = found.size === before ? quiet + 1 : 0;
  }
}
const towns = [...found.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr') || a.region.localeCompare(b.region, 'fr') || a.at[0] - b.at[0]);

const places = new Map(); // nom et région -> lieu : un même nom peut exister dans deux régions
for (const town of towns) places.set(`${town.name} ${town.region}`, town);
// Un lieu du bulletin qui n'est pas une municipalité (parc, secteur, réservoir) garde sa propre page.
for (const { name, at, id } of stations) {
  const same = [...places.values()].filter((town) => plain(town.name) === plain(name)).sort((a, b) => distance(a.at, at) - distance(b.at, at))[0];
  if (same && distance(same.at, at) < 40) same.station = id;
  else places.set(id, { name, region: '', at, station: id });
}

const regionOf = new Map([...places.values()].filter(({ station, region }) => station && region).map(({ station, region }) => [station, region]));
const count = Map.groupBy(places.values(), ({ name }) => plain(name));
const list = [...places.values()].map((place) => {
  // Le bulletin de la même région passe avant celui d'en face : Sainte-Foy lit Québec, pas Lévis.
  const cost = ({ id, at }) => distance(place.at, at) + (regionOf.get(id) === place.region ? 0 : 15);
  const near = live.reduce((best, station) => (cost(station) < cost(best) ? station : best));
  const slug = plain(count.get(plain(place.name)).length > 1 && place.region ? `${place.name} ${place.region}` : place.name);
  const own = stations.find(({ id }) => id === place.station);
  const nearest = distance(place.at, near.at) <= FAR ? near : stations.reduce((best, station) => (cost(station) < cost(best) ? station : best));
  const station = own && (live.includes(own) || nearest !== near) ? own : nearest;
  return [slug, place.name, place.region === place.name ? '' : place.region, ...place.at, station.id];
}).sort((a, b) => a[1].localeCompare(b[1], 'fr'));

const slugs = new Set(list.map(([slug]) => slug));
if (slugs.size !== list.length) throw new Error('deux lieux ont la même adresse');
if (list.length < 1000 || live.length < 150) throw new Error('liste trop courte : la source a changé');
const data = { stations: Object.fromEntries(stations.map(({ id, name, at }) => [id, [name, ...at]])), places: list };
writeFileSync(join(import.meta.dirname, '../public/places.json'), JSON.stringify(data).replaceAll('],[', '],\n['));
console.log(`${list.length} lieux, ${stations.length} bulletins, dont ${live.length} à jour`);
