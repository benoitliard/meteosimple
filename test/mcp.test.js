// Serveur MCP, essayé avec le client officiel. Aucun appel réseau vers l'extérieur.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcp } from '../src/mcp.ts';
import { placeOf } from '../src/places.ts';
import { visitorOf } from '../src/source.ts';

const NOW = Date.parse('2026-12-26T13:20:00Z') / 1000;
const copy = (data, fields) => ({ data, at: NOW - 60, failing: false, ...fields });
const around = ([lon, lat]) => [[[[lon - 1, lat - 1], [lon + 1, lat - 1], [lon + 1, lat + 1], [lon - 1, lat + 1], [lon - 1, lat - 1]]]];
const { at } = placeOf('rimouski');
const nothing = { humidity: null, pressure: null, sight: null, ceiling: null, yesterday: null };
const SILENT = {
  city: async () => null, observed: async () => nothing, air: async () => null, alerts: async () => null, fires: async () => ({ fires: null, bans: [null, null] }),
  energy: async () => null, past: async () => null, recent: async () => null, curious: async () => ({ records: null, snowRecords: null, high: null, ground: null, days: [], models: [] }), night: async () => ({ kp: null, clouds: [], auroraClouds: [] }), tide: async () => ({ turns: null, sea: null }), roads: async () => ({ segments: null, events: null, works: null, cameras: null }), marine: async () => null, buoys: async () => null, stations: async () => null, snow: async () => null,
};

async function connect(reads) {
  const handler = createMcp({ ...SILENT, ...reads }, 'https://exemple.test', () => NOW);
  const client = new Client({ name: 'essai', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL('https://exemple.test/mcp'), { fetch: (url, init) => handler.fetch(new Request(url, init)) }));
  return { client, call: async (name, args = {}) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text) };
}

test('neuf outils, tous en lecture seule', async () => {
  const { client } = await connect({});
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(({ name }) => name), ['meteo', 'avis', 'neige', 'essence', 'curiosites', 'historique', 'maree', 'routes', 'fleuve']);
  assert.ok(tools.every(({ annotations }) => annotations.readOnlyHint));
});

test('une source muette donne « inconnu », jamais « aucun »', async () => {
  const { call } = await connect({});
  const [weather, alerts, tide, roads, river] = [await call('meteo', { lieu: 'Rimouski' }), await call('avis', { lieu: 'Rimouski' }), await call('maree', { lieu: 'Rimouski' }), await call('routes', { lieu: 'Rimouski' }), await call('fleuve')];
  for (const part of [weather.maintenant, weather.previsions, alerts.avis_meteo, alerts.feux_de_foret.interdictions_ici, alerts.feux_de_foret.foyer_le_plus_proche_km, tide.maree, roads.avertissements, roads.travaux, river.bulletins_maritimes, river.bouees]) assert.equal(part.etat, 'inconnu');
  assert.equal(roads.etat.autres_troncons.etat, 'inconnu');
});

test('avis : une liste trop vieille ne dit pas « aucun »', async () => {
  const calm = await connect({ alerts: async () => copy([]) });
  assert.equal((await calm.call('avis', { lieu: 'Rimouski' })).avis_meteo.nombre, 0);
  const old = await connect({ alerts: async () => copy([], { at: NOW - 3600 }) });
  assert.equal((await old.call('avis', { lieu: 'Rimouski' })).avis_meteo.etat, 'inconnu');
});

test('avis, feux et interdictions du lieu', async () => {
  const alert = { name: 'avertissement de neige', text: 'Texte officiel.', color: 'yellow', colorName: 'jaune', area: 'Rimouski', issued: NOW - 600, expires: NOW + 3600, shape: around(at) };
  const { call } = await connect({ alerts: async () => copy([alert]), fires: async () => ({ fires: copy([{ at: [at[0], at[1] + 0.9], t: NOW, n: 1 }]), bans: [copy([{ kind: 'open', area: around(at) }]), null] }) });
  const here = await call('avis', { lieu: 'Rimouski' });
  assert.deepEqual([here.avis_meteo.liste[0].texte_officiel, here.avis_meteo.liste[0].publie_a], ['Texte officiel.', '2026-12-26 08:10']);
  assert.deepEqual(here.feux_de_foret.interdictions_ici.liste, ['feux à ciel ouvert interdits']);
  assert.match(here.feux_de_foret.interdictions_ici.attention, /incomplète/);
  assert.equal(here.feux_de_foret.foyer_le_plus_proche_km, 100);
  assert.equal((await call('avis', { lieu: 'Gatineau' })).avis_meteo.nombre, 0);
});

test('mesures : la pression reste en kPa', async () => {
  const { call } = await connect({ observed: async () => ({ ...nothing, pressure: { value: 101.32, away: 4.6 } }) });
  assert.deepEqual((await call('meteo', { lieu: 'Rimouski' })).mesures_proches.pression_kpa, { valeur: 101.3, distance_km: 5 });
});

test('neige : le total, puis ce qui tombe entre deux heures', async () => {
  const { call } = await connect({ snow: async () => ({ from: NOW, fineUntil: NOW + 48 * 3600, steps: [[NOW + 43200, 0.3], [NOW + 86400, 12.4], [NOW + 6 * 86400, 30]] }) });
  const { cumuls } = (await call('neige', { lieu: 'Rimouski' })).neige_a_venir;
  assert.deepEqual(cumuls.map((one) => [one.total_cm, one.dont_depuis_la_ligne_precedente_cm, one.precision]), [[0.3, 0.3, undefined], [12, 12, undefined], [30, 18, 'tendance seulement']]);
  assert.equal((await (await connect({})).call('neige', { lieu: 'Rimouski' })).neige_a_venir.etat, 'inconnu');
});

test('marée : le sens, puis les prochaines', async () => {
  const turns = [{ t: NOW - 7200, high: true, height: 1.5 }, { t: NOW + 14400, high: false, height: -1 }, { t: NOW + 36000, high: true, height: 1.2 }];
  const { call } = await connect({ tide: async () => ({ turns, sea: null }) });
  const { maree } = await call('maree', { lieu: 'Rimouski' });
  assert.equal(maree.sens, 'baisse');
  assert.deepEqual(maree.prochaines[0], { type: 'basse mer', vers: '2026-12-26 12:20', ecart_m: 2.5 });
  assert.equal((await call('maree', { lieu: 'Sherbrooke' })).maree, 'aucune ici');
});

test('routes : une route, une fermeture ; hors saison, l’état est inconnu', async () => {
  const event = { route: '00132', region: '', what: 'Route fermée', closed: true, where: 'À Matane', cause: 'Accident', detour: '', since: NOW, path: [at] };
  const { call } = await connect({ roads: async () => ({ segments: copy([]), events: copy([{ ...event, route: '20', closed: false }, event]), works: copy([]), cameras: null }) });
  const all = await call('routes', { route: '132' });
  assert.deepEqual([all.avertissements.length, all.avertissements[0].fermeture, all.etat.etat], [1, true, 'inconnu']);
  assert.match((await call('routes')).erreur, /Donne un lieu/);
});

test('un nom ambigu ou inconnu n’est jamais deviné', async () => {
  const { call } = await connect({});
  const several = await call('meteo', { lieu: 'Saint' });
  assert.equal(several.lieu, 'à préciser');
  assert.equal((await call('meteo', { lieu: several.lieux_possibles[0].id })).lieu.id, several.lieux_possibles[0].id);
  assert.equal((await call('meteo', { lieu: 'Toronto' })).lieu, 'introuvable');
});

test('une panne interne ne montre pas son détail', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { client } = await connect({ city: async () => { throw new Error('secret'); } });
  const result = await client.callTool({ name: 'meteo', arguments: { lieu: 'Rimouski' } });
  assert.ok(result.isError && !result.content[0].text.includes('secret'));
});

test('plafond : une clé par adresse, et par bloc /64 en IPv6', () => {
  assert.equal(visitorOf('203.0.113.7'), '203.0.113.7');
  assert.equal(visitorOf('2001:db8:0:1::5'), '2001:db8:0:1');
  assert.equal(visitorOf('2001:0DB8:0000:0001:aaaa:bbbb:cccc:dddd'), visitorOf('2001:db8:0:1::5'));
  assert.notEqual(visitorOf('2001:db8:0:2::5'), visitorOf('2001:db8:0:1::5'));
  assert.equal(visitorOf('2001:db8::1'), '2001:db8:0:0');
  assert.equal(visitorOf(null), 'inconnu');
});

test('historique : sans date, les dernières 24 et 48 heures d’abord ; avec une date, seulement la période', async () => {
  const end = NOW - 1200; // 13 h UTC, 8 h à Rimouski
  const hours = Array.from({ length: 51 }, (_, i) => [end - (50 - i) * 3600, -3, 50, i > 40 ? 1.5 : 0, i > 40 ? 10 : 0]);
  const reads = { recent: async () => copy([{ name: 'RIMOUSKI', at, hours }]), past: async () => copy({ since: NOW - 9e6, station: { name: 'RIMOUSKI', away: 0 }, days: [], hours: [] }) };
  const { call } = await connect(reads);
  const { dernieres_heures: last } = await call('historique', { lieu: 'Rimouski' });
  assert.equal(last.jusqu_a, '2026-12-26 08:00');
  assert.deepEqual([last.neige_au_sol_changement_cm.sur_24_h, last.neige_au_sol_changement_cm.hauteur_presente_cm, last.eau_tombee_mm.sur_48_h, last.plus_forte_rafale_kmh.sur_24_h, last.temperature_c.sur_24_h], [10, 10, 15, 50, { min: -3, max: -3 }]);
  assert.match(last.eau_tombee_mm.surtout, /^neige/);
  assert.equal((await call('historique', { lieu: 'Rimouski', du: '2026-12-20' })).dernieres_heures, undefined);
  const silent = await connect({});
  assert.equal((await silent.call('historique', { lieu: 'Rimouski' })).dernieres_heures.etat, 'inconnu');
});
