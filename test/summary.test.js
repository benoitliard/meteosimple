// Résumé par IA : une seule écriture par bulletin et par langue, un plafond, et rien d'inventé. Aucun appel réseau.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { MOST, faultOf, forget, isRobot, plain, sourceOf, summaryOf } from '../src/summary.ts';

const NOW = Date.parse('2026-12-27T15:00:00Z') / 1000; // un dimanche
const city = (issued = NOW - 3600) => ({ issued, days: [{ day: { name: 'Aujourd’hui', text: 'Nuageux. Maximum 6.' }, night: { name: 'Ce soir et cette nuit', text: 'Nuageux. Minimum zéro.' } }, { day: { name: 'Lundi', text: 'Neige. Maximum moins 2.' } }] });
const GOOD = 'Le ciel sera nuageux aujourd’hui avec un maximum de 6 degrés. Il neigera lundi.';
function memory() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0004_resumes.sql', import.meta.url), 'utf8'));
  const prepare = (sql, values = []) => ({ bind: (...next) => prepare(sql, next), all: async () => ({ results: db.prepare(sql).all(...values) }) });
  return { prepare, db };
}
const writer = (...texts) => { const ai = { calls: 0, run: async () => { const text = texts[Math.min(ai.calls++, texts.length - 1)]; if (text instanceof Error) throw text; await new Promise((resolve) => { setTimeout(resolve, 5); }); return { choices: [{ message: { content: text }, finish_reason: 'stop' }] }; } }; return ai; };

test('un seul appel par bulletin et par langue, même à dix visiteurs en même temps', async () => {
  const [db, ai] = [memory(), writer(GOOD)];
  const all = await Promise.all(Array.from({ length: 10 }, () => summaryOf(db, ai, 'qc-1', 'fr', city(), NOW)));
  assert.equal(ai.calls, 1);
  assert.equal(all.filter((text) => text === GOOD).length, 1);
  assert.equal(await summaryOf(db, ai, 'qc-1', 'fr', city(), NOW + 60), GOOD);
  assert.equal(ai.calls, 1);
  await summaryOf(db, ai, 'qc-1', 'fr', city(NOW), NOW + 60);
  assert.equal(ai.calls, 2, 'nouveau bulletin, nouveau résumé');
});
test('texte refusé : un second essai, puis rien pendant une heure', async () => {
  const [db, ai] = [memory(), writer('Il fera 25 degrés aujourd’hui et il fera très beau partout.', GOOD)];
  assert.equal(await summaryOf(db, ai, 'qc-1', 'fr', city(), NOW), GOOD);
  const bad = writer('Il fera 25 degrés aujourd’hui et il fera très beau partout.');
  assert.equal(await summaryOf(db, bad, 'qc-2', 'fr', city(), NOW), null);
  assert.equal(await summaryOf(db, bad, 'qc-2', 'fr', city(), NOW + 1800), null);
  assert.equal(bad.calls, 2);
  assert.equal(await summaryOf(db, writer(GOOD), 'qc-2', 'fr', city(), NOW + 3700), GOOD);
});
test('IA en panne ou bulletin trop vieux : aucun résumé, aucune erreur', async () => {
  const [db, ai] = [memory(), writer(new Error('panne'))];
  assert.equal(await summaryOf(db, ai, 'qc-1', 'fr', city(), NOW), null);
  assert.equal(await summaryOf(db, ai, 'qc-1', 'fr', city(NOW - 20 * 3600), NOW), null);
  assert.equal(ai.calls, 1);
});
test('plafond du jour : aucun appel de plus, puis tout repart le lendemain', async () => {
  const [db, ai] = [memory(), writer(GOOD)];
  db.db.prepare('INSERT INTO summaries VALUES (?, ?, ?, ?, ?, ?)').run('qc-9', 'fr', 1, 'x', MOST - 1, NOW - 60);
  assert.equal(await summaryOf(db, ai, 'qc-1', 'fr', city(), NOW), GOOD);
  assert.equal(await summaryOf(db, ai, 'qc-2', 'fr', city(), NOW), null);
  assert.equal(ai.calls, 1);
  assert.equal(await summaryOf(db, ai, 'qc-2', 'fr', city(NOW + 80000), NOW + 86400), GOOD);
  await forget(db, NOW + 86400 * 2 + 10);
  assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM summaries').get().n, 1);
});
test('ce que l’IA ne peut pas dire', () => {
  const source = sourceOf(city());
  const fault = (text, lang = 'fr', from = source) => faultOf(text, from, lang, NOW - 3600);
  assert.equal(fault(GOOD), null);
  assert.equal(fault('Le ciel sera nuageux ce dimanche soir. Il neigera lundi, avec −2 degrés.'), null);
  assert.equal(fault('Le ciel sera nuageux aujourd’hui avec 6 degrés. Il neigera jeudi.'), 'jour');
  assert.equal(fault('Il fera 7 degrés aujourd’hui et le ciel sera nuageux.'), 'chiffre');
  assert.equal(fault('Il fera −6 degrés aujourd’hui et le ciel sera nuageux.'), 'chiffre', 'signe inversé');
  assert.equal(fault('Il fera 2 degrés lundi, et la neige tombera toute la journée.'), 'chiffre', 'signe perdu');
  assert.equal(fault('It will be cloudy with a high of 6 degrees. Averses are possible on Monday.', 'en'), 'langue');
  assert.equal(fault('Le ciel sera nuageux aujourd’hui.\n- Il neigera lundi, 6 degrés.'), 'forme');
  assert.equal(fault('Le ciel sera nuageux aujourd’hui avec 6 degrés. De la neige est possible lundi.'), 'certitude');
  assert.equal(fault('Hoy estará nublado con 6 grados. Habrá snow or rain el lunes por la noche.', 'es'), 'langue');
  assert.equal(fault('Le ciel sera nuageux aujourd’hui avec des rafales et 6 degrés. Il neigera lundi.'), 'vent');
  const ice = `${source}\nMardi: Pluie verglaçante.`;
  assert.equal(fault(GOOD, 'fr', ice), 'verglas');
  assert.equal(fault('Le ciel sera nuageux aujourd’hui. Il y aura de la pluie verglaçante mardi.', 'fr', ice), null);
});
test('robots', () => {
  assert.ok(['Mozilla/5.0 (compatible; Googlebot/2.1)', 'ClaudeBot/1.0', null].every(isRobot));
  assert.ok(!isRobot('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Version/27.2 Mobile/15E148 Safari/604.1'));
});
test('le texte donné à l’IA garde ce qui compte', () => {
  assert.equal(plain('Neige. Vents du nord de 20 km/h avec rafales à 40. Maximum moins 2. Refroidissement éolien moins 11. Indice UV de 1 ou bas.'), 'Neige (will happen). Maximum moins 2.');
  assert.equal(plain('Nuageux avec 60 pour cent de probabilité d’averses de neige.'), 'Nuageux avec 60 pour cent de probabilité d’averses de neige (only possible).');
  const storm = 'Clear. Wind northwest 40 km/h gusting to 70. Low minus 31. Wind chill minus 45.';
  assert.equal(plain(storm), storm);
});
