// Lecture des sources : une source lente ou en panne ne retient jamais une page.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { cityPage } from '../src/pages.ts';
import { placeOf } from '../src/places.ts';
import { hurried, reuse, seconds } from '../src/source.ts';

let kept;
let works;
const ctx = { waitUntil: (work) => works.push(work) };
const after = (ms, value) => new Promise((resolve) => { setTimeout(resolve, ms, value); });
beforeEach(() => {
  [kept, works] = [new Map(), []];
  globalThis.caches = { default: { match: async (key) => kept.get(key)?.clone(), put: async (key, response) => { kept.set(key, response); } } };
});
const old = (data, age) => kept.set([...kept.keys()][0], Response.json({ data, at: seconds() - age }));

test('source lente : la page part sans elle, puis la copie sert à la suivante', async () => {
  const quick = hurried(ctx, 30);
  const start = Date.now();
  await assert.rejects(reuse(quick, 'x', () => after(150, 'neuf'), 60));
  assert.ok(Date.now() - start < 120);
  assert.equal(quick.patience.late, true);
  await Promise.all(works);
  const next = hurried(ctx, 30);
  assert.equal((await reuse(next, 'x', () => assert.fail('déjà lue'), 60)).data, 'neuf');
  assert.equal(next.patience.late, false);
});
test('source lente : une vieille copie sert, et l’aveu reste', async () => {
  await reuse(ctx, 'x', async () => 'vieux', 60);
  await Promise.all(works);
  old('vieux', 1000);
  const quick = hurried(ctx, 30);
  const { data, failing } = await reuse(quick, 'x', () => after(100, 'neuf'), 60);
  assert.deepEqual([data, failing, quick.patience.late], ['vieux', true, true]);
});
test('sans limite, la lecture attend la source ; une panne n’est pas un retard', async () => {
  assert.equal((await reuse(ctx, 'x', () => after(60, 'neuf'), 60)).data, 'neuf');
  const quick = hurried(ctx, 30);
  await assert.rejects(reuse(quick, 'y', async () => { throw new Error('panne'); }, 60), /panne/);
  assert.equal(quick.patience.late, false);
});
test('une section qui échoue laisse les autres en place, et ne dit jamais « aucun »', () => {
  const log = console.error;
  console.error = () => {};
  try {
    const bad = new Proxy({}, { get() { throw new Error('donnée imprévue'); } });
    const now = seconds();
    const page = cityPage(SAY.fr, 'https://x', placeOf('rimouski'), { data: bad, at: now, failing: false }, { data: [bad], at: now, failing: false }, now, null, bad, bad);
    assert.match(page, /Température indisponible/);
    assert.match(page, /Impossible de vérifier les avis/);
    assert.doesNotMatch(page, /Aucun avis officiel/);
    for (const id of ['routes', 'eau']) assert.match(page, new RegExp(`id="${id}"[^]*?Cette section est indisponible`));
    for (const id of ['cartes', 'derniers', 'autour']) assert.ok(page.includes(`id="${id}"`), id);
  } finally { console.error = log; }
});
