import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { placeOf } from '../src/places.ts';
import { hasTransit, parseMetro, parseRem, transitBlock } from '../src/transit.ts';

// Fichier réel du 29 décembre 2026 : interruption causée par la neige.
const known = parseRem(new Uint8Array(readFileSync(new URL('fixtures/rem.pb', import.meta.url))));
const NOW = known.t + 60;

test('REM : l’interruption en cours est montrée dans la langue officielle', () => {
  const { text } = transitBlock(SAY.fr, known, NOW, NOW);
  assert.match(text, /Interruption de service/);
  assert.match(text, /Conditions météo/);
  assert.match(text, /Début : /);
  assert.match(text, /class="verdict red"/); // effet « aucun service »
  assert.doesNotMatch(text, /verdict green/);
  assert.match(transitBlock(SAY.es, known, NOW, NOW).text, /lang="en" dir="ltr">Service interruption/);
});
test('REM : une liste vieille, absente ou coupée ne devient jamais « aucune perturbation »', () => {
  for (const [list, now] of [[known, NOW + 3600], [null, NOW]]) {
    const { text } = transitBlock(SAY.fr, list, NOW, now);
    assert.match(text, /Impossible de vérifier l’état du REM/);
    assert.doesNotMatch(text, /aucune perturbation/);
  }
  const bytes = new Uint8Array(readFileSync(new URL('fixtures/rem.pb', import.meta.url)));
  assert.throws(() => parseRem(bytes.subarray(0, 500)));
  assert.throws(() => parseRem(new Uint8Array()));
});
test('REM : une liste inchangée depuis longtemps reste valide si elle vient d’être lue', () => {
  assert.match(transitBlock(SAY.fr, known, NOW + 7200, NOW + 7200).text, /Conditions météo/);
});
test('REM : sans alerte, la phrase le dit ; une alerte finie disparaît, une alerte à venir n’est pas en cours', () => {
  assert.match(transitBlock(SAY.fr, { t: NOW, list: [] }, NOW, NOW).text, /aucune perturbation/);
  const one = known.list[0];
  const ended = transitBlock(SAY.fr, { t: NOW, list: [{ ...one, until: NOW - 60 }] }, NOW, NOW).text;
  assert.match(ended, /aucune perturbation/);
  assert.doesNotMatch(ended, /Conditions météo/);
  const later = transitBlock(SAY.fr, { t: NOW, list: [{ ...one, from: NOW + 3600 }] }, NOW, NOW).text;
  assert.match(later, /aucune perturbation[^]*Conditions météo/);
});
test('métro et REM : seulement autour de Montréal', () => {
  for (const slug of ['montreal', 'laval', 'longueuil', 'brossard', 'deux-montagnes', 'kirkland', 'terrebonne', 'repentigny', 'chateauguay', 'vaudreuil-dorion', 'mirabel', 'beloeil']) assert.ok(hasTransit(placeOf(slug).at), slug);
  for (const slug of ['quebec', 'baie-saint-paul', 'gatineau', 'sherbrooke', 'trois-rivieres', 'granby']) assert.ok(!hasTransit(placeOf(slug).at), slug);
});

// Réponse réelle du 29 décembre 2026, réduite au métro et à un message d'autobus.
const body = JSON.parse(readFileSync(new URL('fixtures/metro.json', import.meta.url), 'utf8'));
const T = body.header.timestamp + 60;
const metroText = (alerts, { now = T, at = T, say = SAY.fr } = {}) => transitBlock(say, null, 0, now, { data: parseMetro(JSON.stringify({ ...body, alerts })), at }).text.split('<h3>REM</h3>')[0];
const said = (line, text) => ({ active_periods: { start: T - 600, end: null }, informed_entities: [{ route_short_name: line }], description_texts: [{ language: 'fr', text }] });
const others = (line) => body.alerts.filter(({ informed_entities: about }) => about[0].route_short_name !== line);

test('métro : service normal sur les quatre lignes ; un accès fermé et un autobus ne comptent pas', () => {
  const text = metroText(body.alerts);
  assert.match(text, /verdict green[^]*Service normal sur les quatre lignes/);
  assert.doesNotMatch(text, /édicule|accès|Votre arrêt|État inconnu/);
  assert.match(metroText(body.alerts, { say: SAY.en }), /Normal service on all four lines/);
});
test('métro : la gravité vient du message, et un message inconnu n’est jamais vert', () => {
  for (const [text, tone] of [['Interruption de service entre Berri-UQAM et Lionel-Groulx. Reprise prévue vers 8h10.', 'red'], ['Service ralenti', 'orange'], ['Reprise graduelle du service', 'yellow'], ['Tout autre message', 'yellow']]) {
    const shown = metroText([...others('1'), said('1', text)]);
    assert.match(shown, new RegExp(`verdict ${tone}"[^]*Ligne 1, verte[^]*${text.slice(0, 12)}`), text);
    assert.match(shown, /Service normal : Ligne 2, orange ; Ligne 4, jaune ; Ligne 5, bleue/);
  }
  assert.match(metroText([...body.alerts, { ...said('2', 'La station Mont-Royal est fermée.'), informed_entities: [{ route_short_name: '2' }, { stop_code: '10200' }] }]), /verdict orange[^]*Mont-Royal/);
});
test('métro : une ligne absente, une vieille liste ou une réponse illisible n’est jamais « normale »', () => {
  assert.match(metroText(others('4')), /État inconnu : Ligne 4, jaune/);
  for (const when of [{ now: T + 7200, at: T + 7200 }, { now: T + 1200 }]) assert.match(metroText(body.alerts, when), /Impossible de vérifier l’état du métro/);
  assert.match(transitBlock(SAY.fr, known, NOW, NOW).text, /Impossible de vérifier l’état du métro[^]*Interruption de service/);
  for (const bad of ['{}', '{"header":{"timestamp":1},"alerts":[]}', 'Invalid API Key']) assert.throws(() => parseMetro(bad));
});
