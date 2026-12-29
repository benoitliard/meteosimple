// Écrit les sentiers de motoneige : node scripts/trails.js public/motoneige.json
// Source : AQréseau+, produit Adresses Québec, ministère des Ressources naturelles et des Forêts (CC-BY 4.0). Tracés de la FCMQ, revus chaque trimestre.
// À relancer une fois par an, en novembre. Météo BSP garde une copie du même fichier.
import { writeFile } from 'node:fs/promises';
import { TRAIL_KINDS, encodeLine, parseTrails } from '../public/trails.js';

const LAYER = 'https://servicescarto.mrnf.gouv.qc.ca/pes/rest/services/Territoire/AQreseauPlus_WMS/MapServer/113/query';
const PAGE = 1000;
const TOLERANCE = 0.0005; // degrés, environ 50 m
const [file] = process.argv.slice(2);
if (!file) throw new Error('fichier à écrire ?');
const KINDS = { 'Sentiers Trans-Québec': 'tq', 'Sentiers régionaux': 'regional', 'Sentiers locaux': 'local', 'Sentiers locaux non-subventionnés': 'local', 'Voies navigables': null }; // les traversiers ne sont pas des sentiers

const found = [];
for (let from = 0; ; from += PAGE) {
  const response = await fetch(`${LAYER}?${new URLSearchParams({
    where: '1=1', f: 'geojson', outSR: 4326, outFields: 'OBJECTID,CATEGORIE,NOM,TQ1,REGIONAL1,DATESAISIE', orderByFields: 'OBJECTID', geometryPrecision: 4, maxAllowableOffset: TOLERANCE, resultOffset: from, resultRecordCount: PAGE,
  })}`, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`réponse ${response.status}`);
  const { features, error } = await response.json();
  if (error || !features) throw new Error(`réponse inattendue : ${error?.message}`);
  found.push(...features);
  if (features.length < PAGE) break;
}
const groups = new Map(); // même sentier, même club : un seul élément
const clubs = [];
let latest = 0;
for (const { properties: { CATEGORIE, NOM, TQ1, REGIONAL1, DATESAISIE }, geometry } of found) {
  if (!(CATEGORIE in KINDS)) throw new Error(`catégorie inconnue : ${CATEGORIE}`);
  const kind = KINDS[CATEGORIE];
  if (!kind || !geometry) continue;
  latest = Math.max(latest, DATESAISIE ?? 0);
  const club = NOM?.replace(/\s+/g, ' ').trim() ?? '';
  if (!clubs.includes(club)) clubs.push(club);
  const number = kind === 'tq' ? TQ1 : kind === 'regional' ? REGIONAL1 : 0;
  const key = [TRAIL_KINDS.indexOf(kind), number || 0, clubs.indexOf(club)].join();
  const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
  groups.set(key, [...(groups.get(key) ?? []), ...lines.filter((line) => line.length > 1).map(encodeLine)]);
}
const data = { date: new Date(latest).toISOString().slice(0, 10), clubs, trails: [...groups].map(([key, lines]) => [...key.split(',').map(Number), lines]) };
parseTrails(data); // un fichier illisible n'est jamais écrit
const text = JSON.stringify(data);
await writeFile(file, text);
console.log(`${found.length} segments, ${data.trails.length} sentiers, ${clubs.length} clubs, ${Math.round(text.length / 1000)} ko, données du ${data.date}`);
