import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { placeOf } from '../src/places.ts';
import { hasTransit, parseRem, transitBlock } from '../src/transit.ts';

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
    assert.match(text, /Impossible de vérifier/);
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
