// Température et nuages : relus par la carte tels que le serveur les écrit.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SKY_BYTES, skyAt, skyColors } from '../public/sky.js';
import { isSky, packSky } from '../src/sky.ts';

const flat = (value) => new Float32Array(SKY_BYTES).fill(value);

test('ciel : le navigateur relit ce que le serveur écrit', () => {
  for (const wanted of [-42, -0.4, 0, 21.3, 38]) assert.ok(Math.abs(skyAt('temperature', packSky('temperature', flat(wanted)), -71.2, 46.8) - wanted) <= 0.26, String(wanted));
  for (const wanted of [0, 55, 100]) assert.equal(skyAt('nuages', packSky('nuages', flat(wanted)), -71.2, 46.8), wanted);
  assert.equal(skyColors('nuages', packSky('nuages', flat(0)), 2, 2)[3], 0); // un ciel dégagé laisse voir la carte
  assert.equal(skyColors('temperature', packSky('temperature', flat(-10)), 2, 2)[3], 255);
});

test('ciel : une valeur impossible ou une couche inconnue est refusée', () => {
  for (const wrong of [NaN, 9999, -273]) for (const kind of ['temperature', 'nuages']) assert.throws(() => packSky(kind, flat(wrong)));
  assert.ok(isSky('nuages') && !isSky('toString') && !isSky(''));
});
