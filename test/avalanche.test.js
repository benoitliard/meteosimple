import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { avalancheBlock, hasAvalanches, parseBulletin } from '../src/avalanche.ts';
import { SAY } from '../src/lang.ts';
import { placeOf } from '../src/places.ts';
import { TEXTS } from '../src/texts.ts';

// Bulletin réel des Chic-Chocs, publié le 29 décembre 2026.
const raw = readFileSync(new URL('fixtures/avalanche.json', import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-30T15:00:00Z') / 1000;
const edit = (change) => { const data = JSON.parse(raw); change(data); return parseBulletin(JSON.stringify(data)); };
const show = (known, now = NOW, say = SAY.fr) => avalancheBlock(say, known, now).text;

test('avalanches : cotes du jour et des jours suivants, avec la source', () => {
  const text = show(parseBulletin(raw));
  assert.match(text, /Danger aujourd’hui : 1 sur 5, faible\./);
  assert.match(text, /mercredi<\/th><th scope="col">jeudi<\/th><th scope="col">vendredi/);
  assert.match(text, /data-level="2">2 Modéré/);
  assert.equal(text.match(/Début de saison/g).length, 6);
  assert.match(text, /plaque à vent/);
  assert.match(text, /href="https:\/\/avalanche\.ca\/fr\/forecasts\//);
  assert.match(text, /Avalanche Québec/);
  assert.doesNotMatch(text, /verdict green/); // faible n'est pas « rien à signaler »
});
test('avalanches : un bulletin expiré ne montre plus de cote', () => {
  const text = show(parseBulletin(raw), Date.parse('2026-12-30T23:00:00Z') / 1000);
  assert.match(text, /a expiré/);
  assert.doesNotMatch(text, /<table|sur 5/);
});
test('avalanches : une source muette, un bulletin absent ou un code nouveau ne rassurent jamais', () => {
  assert.match(show(null), /Impossible de vérifier/);
  assert.match(show(parseBulletin('{"id":"","report":{"dangerRatings":[]}}')), /Cela ne veut pas dire aucun danger/);
  const odd = show(edit(({ report }) => { for (const { ratings } of report.dangerRatings) for (const one of Object.values(ratings)) one.rating.value = 'nouveau'; report.problems[0].type.value = 'nouveau'; }));
  assert.match(odd, /Aucune cote de danger aujourd’hui/);
  assert.match(odd, /Inconnu/);
  assert.match(odd, /autre danger/);
  assert.throws(() => edit((data) => { data.owner.value = 'autre'; }));
  assert.throws(() => edit(({ report }) => { report.validUntil = null; }));
  assert.throws(() => parseBulletin('{}'));
});
test('avalanches : la pire altitude du jour donne la couleur', () => {
  for (const [value, level, tone] of [['moderate', 2, 'yellow'], ['considerable', 3, 'orange'], ['high', 4, 'red'], ['extreme', 5, 'red']]) {
    const text = show(edit(({ report }) => { report.dangerRatings[0].ratings.tln.rating.value = value; }));
    assert.match(text, new RegExp(`verdict ${tone}[^]*${level} sur 5`));
  }
});
test('avalanches : près des Chic-Chocs seulement, et pas en été', () => {
  for (const slug of ['sainte-anne-des-monts', 'murdochville']) assert.ok(hasAvalanches(placeOf(slug).at, NOW), slug);
  for (const slug of ['baie-saint-paul', 'quebec', 'rimouski']) assert.ok(!hasAvalanches(placeOf(slug).at, NOW), slug);
  assert.ok(!hasAvalanches(placeOf('murdochville').at, Date.parse('2027-07-01T15:00:00Z') / 1000));
});
test('avalanches : traduites, et chaque nom de la liste a sa traduction', () => {
  const names = [...readFileSync(new URL('../src/avalanche.ts', import.meta.url), 'utf8').matchAll(/(?:\[\d, |\['\w{3}', |\/, |OTHER = )'([^']+)'/g)].map(([, text]) => text);
  assert.ok(names.length >= 21, String(names.length));
  assert.deepEqual(names.filter((text) => !Object.hasOwn(TEXTS, text)), []);
  for (const lang of ['en', 'es', 'ar']) assert.doesNotMatch(show(parseBulletin(raw), NOW, SAY[lang]).replace(/<[^>]+>/g, ' '), /Danger aujourd|Faible|plaque|Publié|undefined|\{/);
});
