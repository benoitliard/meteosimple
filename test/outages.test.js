import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { OWN_NETWORK, isCurrent, outagesBlock, provinceTone, outagesMap, parseOutages, parseVersion } from '../src/outages.ts';
import { placeOf } from '../src/places.ts';

const NOW = Date.parse('2026-12-26T22:45:00-05:00') / 1000;
// Lignes réelles du 26 décembre 2026 ; la troisième a un code de cause inconnu.
const ROWS = [
  [2, '2026-12-24 15:25:39', '2026-12-27 12:15:00', 'P', '[-70.69132986910662, 46.75251819433738]', 'N', '', '', '7710', ''],
  [4, '2026-12-26 09:36:32', '', 'P', '[-73.82764896304924, 45.58935233545707]', 'L', '1', '11', '2261', ''],
  [35, '2026-12-26 22:05:51', '2026-12-27 00:00:00', 'P', '[-71.22, 46.82]', 'R', '5', '99', '1149', ''],
];
const read = (rows) => parseOutages(JSON.stringify({ messages: {}, pannes: rows }), NOW - 300);
const QUEBEC = placeOf('quebec');

test('pannes : l’heure est celle du Québec, en hiver comme en été', () => {
  assert.equal(parseVersion('"20261226224019"').t, Date.parse('2026-12-26T22:40:19-05:00') / 1000);
  assert.equal(parseVersion('"20260726224019"').t, Date.parse('2026-07-26T22:40:19-04:00') / 1000);
  assert.throws(() => parseVersion('"erreur"'));
});

test('pannes : un code inconnu ou une heure absente reste inconnu', () => {
  const { list } = read(ROWS);
  assert.deepEqual(list.map(({ clients, state, cause }) => [clients, state, cause]), [[2, null, null], [4, 'équipe au travail', 'bris d’équipement'], [35, 'équipe en route', null]]);
  assert.equal(list[1].until, null);
  assert.equal(list[0].until, Date.parse('2026-12-27T12:15:00-05:00') / 1000);
});

test('pannes : une liste illisible ou vieille ne devient jamais « aucune panne »', () => {
  assert.throws(() => parseOutages('{}', NOW));
  assert.throws(() => read(ROWS.map(() => ['?'])));
  const old = { ...read(ROWS), t: NOW - 2 * 3600 };
  assert.ok(!isCurrent(old, NOW) && outagesMap(SAY.fr, old, NOW) === null);
  for (const known of [old, null]) assert.match(outagesBlock(SAY.fr, QUEBEC, known, NOW).text, /Impossible de vérifier/);
});

test('pannes : la phrase d’une ville compte celles à moins de 15 km', () => {
  const { text } = outagesBlock(SAY.fr, QUEBEC, read(ROWS), NOW);
  assert.match(text, /1 panne à moins de 15 km : 35 clients sans courant\./);
  assert.match(text, /class="verdict yellow"/);
  assert.match(text, /Dans tout le Québec : 3 pannes, 41 clients sans courant\./);
  assert.match(text, /Retour prévu demain à 0\sh\s00\./);
  assert.match(outagesBlock(SAY.fr, QUEBEC, read([]), NOW).text, /ne signale aucune panne à moins de 15 km/);
  assert.match(outagesBlock(SAY.fr, QUEBEC, read(ROWS), NOW + 40 * 60).text, /Retour prévu|Impossible/);
  assert.match(outagesBlock(SAY.fr, QUEBEC, { ...read(ROWS), t: NOW + 7200 }, NOW + 7200).text, /Heure de retour inconnue/); // heure prévue déjà passée
});

test('pannes : un signal pour tout le Québec, seulement quand il y en a beaucoup', () => {
  assert.deepEqual([0, 9999, 10000, 49999, 50000, 199999, 200000, 1100000].map(provinceTone), [null, null, 'yellow', 'yellow', 'orange', 'orange', 'red', 'red']);
  const far = (clients) => outagesBlock(SAY.fr, QUEBEC, { t: NOW, list: [1, 2].map(() => ({ at: [-65, 48.5], clients: clients / 2, since: null, until: null, state: null, cause: null })) }, NOW).text;
  assert.match(far(60000), /verdict green[^]*verdict orange[^]*Beaucoup de pannes au Québec : 2 pannes, 60\s000 clients/); // rien ici, beaucoup ailleurs
  assert.match(far(400000), /verdict red[^]*Pannes massives au Québec/);
  assert.match(far(800), /<p>Dans tout le Québec : 2 pannes/);
});
test('pannes : une ville avec son propre réseau le dit', () => {
  for (const slug of OWN_NETWORK) assert.match(outagesBlock(SAY.fr, placeOf(slug), read([]), NOW).text, /son propre réseau/, slug);
  assert.doesNotMatch(outagesBlock(SAY.fr, QUEBEC, read([]), NOW).text, /son propre réseau/);
});

test('pannes : la carte garde le compte et le total', () => {
  const { count, clients, marks } = outagesMap(SAY.fr, read(ROWS), NOW);
  assert.deepEqual([count, clients, marks.features.length], [3, 41, 3]);
  assert.equal(marks.features[0].properties.head, '2 clients sans courant');
});
