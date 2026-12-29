// Records, neige au sol, aurores, essence et bornes : une donnée douteuse ne passe pas, une source muette se dit.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auroraAt, auroraColors } from '../public/aurora.js';
import { cheapest, energyMarks, nearestFast, readEnergy, routeTo } from '../public/energy.js';
import { afternoons, chanceAt, curiousBlock, kpNeeded, magneticLatitude, nightsOf, parseAurora, parseGround, parseKp, parseRecords, sample, sunAltitude, titled, RIVALS, mornings, perDay } from '../src/curious.ts';
import { parseChargers, parseGas } from '../src/energy.ts';
import { SAY } from '../src/lang.ts';
import { placeOf } from '../src/places.ts';
import { isSeen, satelliteTimes, satelliteUrl } from '../src/radar.ts';

const NOW = Date.parse('2026-12-26T15:00:00Z') / 1000;
const BSP = [-70.5, 47.44];
const collection = (...rows) => JSON.stringify({ features: rows.map(([at, properties]) => ({ properties, geometry: { type: 'Point', coordinates: at } })) });

test('records : valeur et année, noms lisibles', () => {
  assert.deepEqual(['BAIE-SAINT-PAUL', 'L\'ÎLE-AUX-COUDRES', 'QUÉBEC'].map(titled), ['Baie-Saint-Paul', 'L\'Île-aux-Coudres', 'Québec']);
  const [one, ...rest] = parseRecords(collection([BSP, { VIRTUAL_STATION_NAME_F: 'BAIE-SAINT-PAUL', RECORD_HIGH_MAX_TEMP: 8.9, RECORD_HIGH_MAX_TEMP_YR: 1964, RECORD_LOW_MIN_TEMP: null, MAX_TEMP_RECORD_BEGIN: '1957-01-01T00:00:00Z' }], [BSP, { VIRTUAL_STATION_NAME_F: 'VIDE' }]));
  assert.deepEqual([one.high, one.low, one.since, rest.length], [{ value: 8.9, year: 1964 }, null, 1957, 0]);
});

test('neige au sol : la mauvaise mesure est écartée, le changement demande deux relevés', () => {
  const depth = (at, cm, quality = 100) => [at, { avg_snw_dpth_pst5mts: cm, 'avg_snw_dpth_pst5mts-qa': quality }];
  const list = parseGround(collection(depth(BSP, 20), depth([-71, 47], 9, 0), depth([-72, 47], -1), depth([-73, 47], 5)), collection(depth(BSP, 8), depth([-72, 47], 0)));
  assert.deepEqual(list.map(({ cm, change }) => [cm, change]), [[20, 12], [0, 0], [5, null]]);
  assert.throws(() => parseGround(collection(), collection()));
});

test('aurores : la nuit seulement, et le Nord en voit plus', () => {
  assert.ok(Math.abs(sunAltitude(Date.parse('2026-12-26T16:41:00Z') / 1000, BSP) - (90 - 47.44 - 23.36)) < 0.3); // midi solaire
  assert.ok(magneticLatitude(BSP) > 55 && magneticLatitude(BSP) < 58);
  assert.equal(kpNeeded(BSP), 4);
  assert.deepEqual([1, 4, 9].map((kp) => chanceAt(BSP, kp)), ['peu probables', 'possibles, bas vers le nord', 'possibles, haut dans le ciel']);
  const list = parseKp(JSON.stringify(Array.from({ length: 24 }, (_, i) => ({ time_tag: new Date((NOW + i * 10800) * 1000).toISOString().slice(0, 19), kp: i === 3 ? 6 : 2 }))));
  const nights = nightsOf(list, BSP, NOW);
  assert.equal(nights.length, 3);
  assert.equal(nights[0].kp, 6);
  assert.ok(nights.every(({ t }) => sunAltitude(t, BSP) < -8));
  assert.deepEqual(nightsOf([{ t: Date.parse('2026-06-21T03:00:00Z') / 1000, kp: 9 }], [-77.9, 62.2], Date.parse('2026-06-21T00:00:00Z') / 1000), []); // Salluit en juin
  assert.throws(() => parseKp('[]'));
});

test('modèles : cinq après-midis à venir, une valeur impossible refuse la grille', () => {
  const days = afternoons(NOW);
  assert.ok(days.length === 5 && days[0] >= NOW && days.every((t) => t % 86400 === 18 * 3600));
  assert.deepEqual(sample(new Float32Array(112200).fill(-12.34), [BSP]), [-12.3]);
  assert.ok(Number.isNaN(sample(new Float32Array(112200), [[-75, 63.5]])[0]));
  assert.deepEqual(sample(new Float32Array(112200).fill(-30), [[-77.917, 62.417]]), [-30]); // Ivujivik, le village le plus au nord
  assert.throws(() => sample(new Float32Array(112200).fill(9999), [BSP]));
});

test('précipitations : des jours de 7 h à 7 h, et un total inconnu ne devient pas zéro', () => {
  const days = afternoons(NOW);
  const bounds = mornings(days);
  assert.ok(bounds.length === 6 && bounds.every((t) => t % 86400 === 12 * 3600) && days.every((t, i) => bounds[i] < t && bounds[i + 1] > t));
  assert.deepEqual(perDay([0, 1.2, 18.24, null, null, null]), [1.2, 17, null, null, null]);
  assert.deepEqual(perDay([null, 5, 4.99]), [null, 0]);
  assert.ok(RIVALS.geml.rain === null && RIVALS.gdps.rain);
  const one = (rival, rains) => ({ rival, run: NOW, temps: [1, 2, 3, 4, 5], rains });
  const block = (models) => curiousBlock(SAY.fr, placeOf('quebec'), { records: null, snowRecords: null, high: null, ground: null, days, models }, NOW).text;
  const text = block([one('gdps', [0, 17.2, 3, null, null]), one('rdps', [1, 10.5, null, null, null]), one('geml', null)]);
  assert.ok(text.includes('de 7 h à la même heure') && text.includes('<td>17</td>') && text.split('GEML<').length === 2);
  assert.ok(!block([one('gdps', null), one('rdps', null)]).includes('neige fondue'));
});

test('curieux : chaque source muette se dit', () => {
  const { text } = curiousBlock(SAY.fr, placeOf('quebec'), { records: null, snowRecords: null, high: null, ground: null, days: afternoons(NOW), models: [] }, NOW);
  for (const words of ['Les records sont indisponibles pour le moment', 'La hauteur de neige est indisponible pour le moment', 'La comparaison des modèles est indisponible pour le moment']) assert.ok(text.includes(words), words);
});

test('essence : prix absurde ou liste courte refusés, jamais de courriel', () => {
  const row = (i, more = {}) => ({ nom_station: 'x@exemple.test', banniere: 'Esso', adresse: `${i} rue A`, longitude: -70.5, latitude: 47.4 + i / 1e4, prix_regulier: 150 - i / 100, prix_super: null, prix_diesel: 1, ...more });
  const body = (rows) => JSON.stringify({ result: { records: rows } });
  const gas = parseGas(body([...Array.from({ length: 600 }, (_, i) => row(i)), row(0, { latitude: null }), row(0, { prix_regulier: 0 })]));
  assert.equal(gas.length, 600);
  assert.deepEqual(gas[0], [-70.5, 47.4, 'Esso', '0 rue A', 150, null, null]);
  assert.ok(!JSON.stringify(gas).includes('@'));
  assert.throws(() => parseGas(body([row(1)])));
  const known = readEnergy({ gas, sites: null });
  assert.equal(cheapest(known.gas, BSP).address, '599 rue A');
  assert.equal(cheapest(known.gas, [-79, 48]), null);
  const words = { price: String, gas: () => ({}), site: () => ({}) };
  assert.equal(energyMarks(known, words).features.length, 600);
});

test('bornes : réunies par lieu, guillemets et virgules compris', () => {
  const head = '"Nom de la borne de recharge","Nom du parc","Rue","Ville","Niveau de recharge","Latitude","Longitude","Coût","Puissance (kW)"';
  const line = (i, level, power) => `"C-${i}","BRCC - Aréna ""${i}""","9, rue Forget",Québec,"${level}",${46.5 + i / 1e3},-71.2,3,${power}`;
  const sites = parseChargers([head, ...Array.from({ length: 600 }, (_, i) => line(i, 'Niveau 2', 7.2)), line(3, 'BRCC', 180), ''].join('\n'));
  assert.equal(sites.length, 600);
  assert.deepEqual(sites[3], [-71.2, 46.503, 'Aréna "3"', '9, rue Forget, Québec', 1, 1, 180]);
  assert.equal(nearestFast(readEnergy({ sites }).sites, BSP).power, 180);
  assert.throws(() => parseChargers('a,b\n1,2'));
});

test('satellite : six images au plus, et aucune heure inventée', () => {
  const latest = Math.floor(NOW / 600) * 600 + 1200;
  const times = satelliteTimes(latest);
  assert.match(satelliteUrl('nuages', latest), /-9000000,5000000,-6200000,7100000&width=1120&height=840&/);
  assert.match(satelliteUrl('nuages', latest, true), /-9000000,6400000,-6200000,9200000&width=1120&height=1120&/);
  assert.ok(times.length <= 6 && times.at(-1) === latest && times.every((t) => isSeen(latest, t)));
  assert.ok(!isSeen(latest, latest + 600) && !isSeen(latest, latest - 4 * 3600) && !isSeen(latest, latest - 1));
});

test('itinéraire : Plans chez Apple, Google Maps ailleurs, latitude en premier', () => {
  assert.equal(routeTo([-70.5, 47.44], 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X)'), 'https://maps.apple.com/?daddr=47.44000,-70.50000');
  assert.equal(routeTo([-70.5, 47.44], 'Mozilla/5.0 (Linux; Android 15)'), 'https://www.google.com/maps/dir/?api=1&destination=47.44000%2C-70.50000');
});

test('carte des aurores : chaque degré à sa place, et rien d’inventé', () => {
  const world = (skip) => JSON.stringify({ 'Forecast Time': '2026-12-27T14:34:00Z', coordinates: Array.from({ length: 360 * 181 }, (_, i) => [Math.floor(i / 181), i % 181 - 90, i % 181 - 90 === 58 && Math.floor(i / 181) === 292 ? 40 : 0]).filter(([lon]) => lon !== skip) });
  const { t, grid } = parseAurora(world());
  assert.equal(t, Date.parse('2026-12-27T14:34:00Z') / 1000);
  assert.equal(auroraAt(grid, -68, 58), 40);
  assert.equal(auroraAt(grid, -68.5, 58), 20);
  assert.equal(auroraAt(grid, -71, 46), 0);
  assert.equal(auroraColors(grid, 4, 4).length, 64);
  assert.throws(() => parseAurora(world(290)));
  assert.throws(() => parseAurora('{}'));
});
