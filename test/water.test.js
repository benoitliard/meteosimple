// Cours d'eau, marées, météo maritime, lune et vent. Valeurs réduites ; aucun appel réseau.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { GRID_BYTES, fromOf, windAt } from '../public/wind.js';
import { roadsMap, waterMap } from '../src/map.ts';
import { moonAltitude, moonAt, moonEvents, nextFull, nextNew } from '../src/moon.ts';
import { cityPage, homePage, isChecked, surgeBlock, tideBlock } from '../src/pages.ts';
import { placeOf } from '../src/places.ts';
import { parseCover } from '../src/radar.ts';
import { parseSea, parseStations, portNear, stationsNear, surgeAt, surgeTimes, surgesIn, tideAt, turnsOf, zoneNear } from '../src/water.ts';
import { packWind } from '../src/wind.ts';

const HOUR = 3600;
const NOW = Date.parse('2026-12-26T12:00:00Z') / 1000;
const SHERBROOKE = placeOf('sherbrooke').at;
const station = (more = {}, at = SHERBROOKE) => ({ geometry: { coordinates: at }, properties: {
  station: '1', plan_deau: 'Rivière Magog', description: 'Au pont', etat: 'État normal', dern_valeur_niv: 143.4, dern_valeur_deb: null,
  dern_date_prise_valeur_utc: '2026/12/26 11:45:00', url_vigilance: 'https://vigilance.geo.msp.gouv.qc.ca/x', fournisseur_nom: 'CEHQ', ...more } });
const read = (...features) => parseStations(JSON.stringify({ features }));

test('stations : un état inconnu ne devient jamais normal', () => {
  const [one] = read(station({ etat: 'Autre chose' }));
  assert.equal(one.state, 'unknown');
  assert.equal(one.label, 'État inconnu');
  assert.equal(read(station({ etat: 'Désactivée' })).length, 0);
  assert.equal(read(station({ url_vigilance: 'javascript:alert(1)' }))[0].url, null);
  assert.throws(() => parseStations('{}'));
});

test('stations : une par cours d’eau, récentes et proches', () => {
  const [x, y] = SHERBROOKE;
  const all = read(station({}, [x, y + 0.1]), station({ station: '2' }), station({ station: '3', plan_deau: 'Lac', dern_date_prise_valeur_utc: '2026/12/20 11:45:00' }), station({ station: '4', plan_deau: 'Loin' }, [x, y + 1]));
  assert.deepEqual(stationsNear(all, SHERBROOKE, NOW).map(({ id }) => id), ['2']);
  assert.equal(waterMap(SAY.fr, { data: all, at: NOW, failing: false }, NOW).data.features.length, 3); // la mesure de six jours est absente
});

test('stations : une station normale plus proche ne cache pas une alerte', () => {
  const [x, y] = SHERBROOKE;
  const list = stationsNear(read(station(), station({ station: '2', etat: 'Inondation majeure' }, [x, y + 0.1]), station({ station: '3', plan_deau: 'Lac', etat: 'En surveillance' }, [x, y + 0.05])), SHERBROOKE, NOW);
  assert.deepEqual(list.map(({ id }) => id), ['2', '3']);
});

test('eau : une source en panne se dit sur la page', () => {
  const water = { stations: [], zone: null, port: null, marine: true, stationsAt: null, marineAt: null };
  const shown = (more) => cityPage(SAY.fr, '', placeOf('rimouski'), null, null, NOW, null, null, { ...water, ...more });
  assert.doesNotMatch(shown({}), /class="water"/);
  assert.match(shown({ marine: false }), /Impossible de vérifier la météo maritime/);
  assert.match(shown({ stations: null }), /inconnu pour le moment/);
  assert.match(shown({ stationsAt: NOW - HOUR, port: 'rimouski' }), /Vigilance ne répond pas/);
  const sea = { t: NOW, water: null, waves: null, ice: 0 };
  assert.match(tideBlock(SAY.fr, 'rimouski', null, sea, NOW).text, /pas de glace/);
  assert.doesNotMatch(tideBlock(SAY.fr, 'rimouski', null, { ...sea, t: NOW - 5 * HOUR }, NOW).text, /pas de glace/);
});

test('avis : une lecture en panne ou trop vieille n’est pas une vérification', () => {
  assert.equal(isChecked({ data: [], at: NOW - 60, failing: false }, NOW), true);
  for (const copy of [null, { data: [], at: NOW - 60, failing: true }, { data: [], at: NOW - HOUR, failing: false }]) assert.equal(isChecked(copy, NOW), false);
  assert.match(homePage(SAY.fr, '', [], false, null), /unchecked">Impossible/);
});

test('radar : hors de portée, aucun objet n’est rendu', () => {
  assert.equal(parseCover('{"features":[{}]}'), true);
  assert.equal(parseCover('{"features":[]}'), false);
  assert.throws(() => parseCover('{}'));
});

test('marées : pleines et basses mers à quelques minutes près', () => {
  const [period, top] = [12.42 * HOUR, NOW + 1.3 * HOUR];
  const turns = turnsOf(Array.from({ length: 24 }, (_, i) => { const t = NOW + (i - 1) * HOUR; return [t, 2 * Math.cos(2 * Math.PI * (t - top) / period)]; }));
  assert.deepEqual(turns.map(({ high }) => high), [true, false, true, false]);
  assert.ok(Math.abs(turns[0].t - top) < 180);
  assert.ok(Math.abs(turns[1].t - top - period / 2) < 180);
  assert.ok(Math.abs(turns[0].height - 2) < 0.05);
  assert.throws(() => parseSea('{"features":[{"properties":{"value":1e20}}]}'));
});

test('marées en amont : retard ajouté, et rien si une marée récente peut manquer', () => {
  const tide = { from: NOW - 5 * HOUR, turns: [{ t: NOW, high: true, height: 2 }, { t: NOW + 6 * HOUR, high: false, height: -2 }] };
  assert.deepEqual(tideAt('quebec', tide, NOW).map(({ t }) => (t - NOW) / 60), [40, 410]);
  assert.equal(tideAt('rimouski', tide, NOW), tide.turns);
  assert.equal(tideAt('portneuf', { ...tide, from: NOW - 3 * HOUR }, NOW), null);
  for (const [slug, port] of [['quebec', 'quebec'], ['levis', 'quebec'], ['donnacona', 'portneuf'], ['saguenay', 'chicoutimi'], ['tadoussac', 'tadoussac'], ['montmagny', 'saint-francois'], ['lac-beauport', null], ['trois-rivieres', null]]) assert.equal(portNear(placeOf(slug).at), port, slug);
});

test('marées et zones maritimes : seulement près de la mer', () => {
  assert.equal(portNear(placeOf('rimouski').at), 'rimouski');
  assert.deepEqual(['les-iles-de-la-madeleine', 'grosse-ile'].map((slug) => portNear(placeOf(slug).at)), ['cap-aux-meules', 'grosse-ile']);
  const calm = tideBlock(SAY.fr, 'cap-aux-meules', null, { t: NOW, water: 2.6, waves: 0.7, ice: 0 }, NOW).text;
  assert.ok(calm.includes('vagues de 0,7 m') && calm.includes('marees.gc.ca') && !calm.includes('monte'));
  for (const slug of ['laval', 'montreal', 'sherbrooke']) assert.equal(portNear(placeOf(slug).at), null);
  const zone = (issued) => ({ name: 'Zone', issued, rings: [[[-65, 48], [-64, 48], [-64, 49], [-65, 49], [-65, 48]]] });
  assert.equal(zoneNear([zone(NOW - HOUR)], [-64.5, 48.5], NOW)?.name, 'Zone');
  assert.equal(zoneNear([zone(NOW - HOUR)], [-70, 48.5], NOW), null);
  assert.equal(zoneNear([zone(NOW - 30 * 24 * HOUR)], [-64.5, 48.5], NOW), null);
});

test('lune : elle franchit l’horizon aux heures données, et la pleine lune est pleine', () => {
  const events = moonEvents(NOW, SHERBROOKE);
  assert.ok(events.length > 0);
  for (const { t, rises } of events) {
    assert.ok(t > NOW);
    assert.equal(moonAltitude(t + 900, SHERBROOKE) > moonAltitude(t - 900, SHERBROOKE), rises);
  }
  assert.ok(moonAt(nextFull(NOW)).lit > 0.98);
  const eclipse = Date.parse('2027-02-06T16:00:00Z') / 1000; // éclipse annulaire de soleil
  assert.ok(Math.abs(nextNew(eclipse - 12 * 86400) - eclipse) < 4 * 3600 && Math.abs(nextNew(eclipse - 7200) - eclipse) < 4 * 3600);
});

test('vent : le navigateur relit ce que le serveur écrit', () => {
  const cells = GRID_BYTES / 2;
  const grid = packWind(new Float32Array(cells).fill(10), new Float32Array(cells).fill(270));
  assert.equal(grid.byteLength, GRID_BYTES);
  const speeds = windAt(grid, ...SHERBROOKE);
  assert.ok(Math.abs(Math.hypot(...speeds) - 36) < 1);
  assert.equal(Math.round(fromOf(speeds)), 270);
  assert.throws(() => packWind(new Float32Array(cells).fill(9999), new Float32Array(cells)));
});

test('carte des routes : une source absente se dit', () => {
  const copy = (data) => ({ data, at: NOW, failing: false });
  const all = { segments: copy([]), events: copy([]), works: copy([]), cameras: copy([]) };
  assert.equal(roadsMap(SAY.fr, all, NOW).sure, true);
  assert.equal(roadsMap(SAY.fr, { ...all, events: null }, NOW).sure, false);
  assert.equal(roadsMap(SAY.fr, { ...all, works: { ...copy([]), failing: true } }, NOW).sure, false);
  assert.equal(roadsMap(SAY.fr, { ...all, events: { ...copy([]), at: NOW - 600 } }, NOW).at, NOW - 600);
  assert.equal(roadsMap(SAY.fr, { ...all, events: { ...copy([]), at: NOW - 10 * HOUR } }, NOW).at, NOW); // avis trop vieux, donc écartés
  assert.equal(roadsMap(SAY.fr, { ...all, segments: null }, NOW).at, null);
});

test('onde de tempête : la case d’eau la plus proche, jamais la terre', () => {
  const cell = (lon, lat) => Math.floor((63 - lat) / 21.5 * 374) * 300 + Math.floor((lon + 81) / 25 * 300);
  const grid = new Float32Array(112200);
  assert.throws(() => surgesIn(grid));
  grid[cell(-68.514, 48.478) - 1] = 0.7; // à côté de Rimouski
  grid[cell(-68.514, 48.478) + 2] = 0.2;
  const found = surgesIn(grid);
  assert.ok(Math.abs(found.rimouski - 0.7) < 1e-6);
  assert.equal(found.matane, null);
});

test('onde de tempête : seulement si elle compte, et une panne se dit', () => {
  const times = surgeTimes(NOW);
  assert.ok(times.length === 25 && times[0] <= NOW && times.at(-1) >= NOW + 69 * HOUR);
  const list = (high) => times.map((t, i) => ({ t, heights: { rimouski: i === 9 ? high : 0.1, 'saint-francois': i === 9 ? high : -0.2, matane: null } }));
  assert.deepEqual(surgeAt('rimouski', list(0.62), NOW).peak, { t: times[9], height: 0.62 });
  assert.equal(surgeAt('rimouski', list(0.39), NOW).peak, null);
  assert.equal(surgeAt('matane', list(0.9), NOW), null);
  assert.equal(surgeAt('rimouski', list(0.62), times[9] + 2 * HOUR).peak, null); // déjà passée
  const text = (port, surge) => surgeBlock(SAY.fr, port, surge, NOW).text;
  assert.match(text('rimouski', surgeAt('rimouski', list(0.62), NOW)), /environ 60 cm à la marée normale dimanche vers.*non un risque d’inondation/s);
  assert.doesNotMatch(text('rimouski', surgeAt('rimouski', list(0.62), NOW)), /Prévision à/);
  assert.match(text('quebec', surgeAt('quebec', list(0.62), NOW)), /Prévision à Saint-François/);
  assert.equal(text('rimouski', surgeAt('rimouski', list(0.1), NOW)), '');
  assert.match(text('matane', null), /inconnue pour le moment/);
});
