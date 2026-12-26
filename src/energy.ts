// Prix de l'essence (Régie de l'énergie) et bornes de recharge (Circuit électrique), tous deux sous licence CC-BY 4.0. Sans réseau.
const DATASET = '58f9e2ee-9873-483e-9341-63c4e42fb520';
/** Prix en vigueur à 7 h ce jour-là. Le champ « nom de la station » n'est pas demandé : il contient parfois une adresse courriel. */
export const gasUrl = (day: string) => `https://www.donneesquebec.ca/recherche/api/3/action/datastore_search?${new URLSearchParams({
  resource_id: DATASET, filters: JSON.stringify({ date_releve: day }), limit: '5000', fields: 'banniere,adresse,latitude,longitude,prix_regulier,prix_super,prix_diesel',
})}`;
export const CHARGERS_URL = 'https://data.lecircuitelectrique.com/stations/export_sites_fr.csv';

/** Lignes courtes, dans l'ordre lu par public/energy.js. Prix en cents le litre. */
export type Gas = [lon: number, lat: number, brand: string, address: string, regular: number | null, premium: number | null, diesel: number | null];
/** `fast`, `slow` : nombre de bornes ; `power` : kW de la plus forte. */
export type Site = [lon: number, lat: number, name: string, address: string, fast: number, slow: number, power: number];

const inQuebec = (lon: number, lat: number) => lon > -80 && lon < -56 && lat > 44.9 && lat < 63;
const round = (v: number) => Math.round(v * 1e5) / 1e5;
export function parseGas(body: string): Gas[] {
  const { result } = JSON.parse(body) as { result?: { records?: Record<string, unknown>[] } };
  if (!Array.isArray(result?.records)) throw new Error('réponse inattendue');
  const price = (value: unknown) => (typeof value === 'number' && value > 40 && value < 500 ? value : null);
  const list = result.records.flatMap((row): Gas[] => {
    const [lon, lat] = [Number(row.longitude ?? Number.NaN), Number(row.latitude ?? Number.NaN)];
    const prices = [price(row.prix_regulier), price(row.prix_super), price(row.prix_diesel)] as const;
    return inQuebec(lon, lat) && prices.some((one) => one !== null) ? [[round(lon), round(lat), String(row.banniere ?? '').trim(), String(row.adresse ?? '').trim(), ...prices]] : [];
  });
  if (list.length < 500) throw new Error('prix absents'); // la province en compte environ 2 500 : une liste courte tromperait
  return list;
}

/** Champs d'une ligne CSV, guillemets compris. */
function cells(line: string): string[] {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(([, quoted, bare]) => (quoted?.replaceAll('""', '"') ?? bare ?? '').trim());
}
export function parseChargers(body: string): Site[] {
  const [head = '', ...lines] = body.replace(/^\ufeff/, '').split(/\r?\n/);
  const names = cells(head);
  const [name, street, town, level, lat, lon, power] = ['Nom du parc', 'Rue', 'Ville', 'Niveau de recharge', 'Latitude', 'Longitude', 'Puissance (kW)'].map((title) => names.indexOf(title)) as [number, number, number, number, number, number, number];
  if ([name, street, town, level, lat, lon, power].includes(-1)) throw new Error('colonnes inattendues');
  const sites = new Map<string, Site>();
  for (const line of lines) {
    const row = cells(line);
    const [x, y] = [Number(row[lon] || Number.NaN), Number(row[lat] || Number.NaN)];
    if (!inQuebec(x, y)) continue;
    const key = `${row[name]} ${x.toFixed(3)} ${y.toFixed(3)}`;
    const site = sites.get(key) ?? [round(x), round(y), (row[name] ?? '').replace(/^BRCC\s*-\s*/, ''), [row[street], row[town]].filter(Boolean).join(', '), 0, 0, 0];
    site[row[level] === 'BRCC' ? 4 : 5] += 1;
    site[6] = Math.max(site[6], Number(row[power]) || 0);
    sites.set(key, site);
  }
  if (sites.size < 500) throw new Error('bornes absentes');
  return [...sites.values()];
}
