// Neige à venir : deux modèles à la suite, sans saut ni retour en arrière.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SNOW_BYTES, snowAt, snowColors } from '../public/snow.js';
import { SMOKE } from '../public/smoke.js';
import { checkSnow, isPlanned, keyOf, packSnow, partsOf, planFrom, planNow, smooth, stepsOf } from '../src/snow.ts';

const HOUR = 3600;
const RUN = Date.parse('2026-12-26T06:00:00Z') / 1000;
const WIDE = RUN - 6 * HOUR;
const NOW = RUN + 8.5 * HOUR;
const plan = planNow(RUN, WIDE, NOW);
const flat = (value) => new Float32Array(SNOW_BYTES).fill(value);
/** Total d'un modèle où il tombe `rate` mm par heure depuis le début du calcul. */
const read = (rates) => (t) => snowAt(packSnow(partsOf(plan, t).map(({ model, run, t: at, sign }) => ({ values: flat(rates[model] * (at - run) / HOUR), sign }))), -71.2, 46.8);

test('neige : heures du matin et du soir, jusqu’à 10 jours, ou 48 h sans le modèle mondial', () => {
  assert.equal(plan.from, RUN + 6 * HOUR);
  const times = stepsOf(plan);
  assert.ok(times.every((t) => t % (12 * HOUR) === 0 && t > plan.from));
  assert.equal(times.at(-1), WIDE + 240 * HOUR);
  assert.ok(stepsOf(planNow(RUN, null, NOW)).at(-1) <= RUN + 48 * HOUR);
  assert.throws(() => planNow(RUN, WIDE, RUN + 25 * HOUR));
});

test('neige : le total compte depuis maintenant et continue après 48 h', () => {
  const total = read({ fin: 1, mondial: 0.5 });
  for (const t of stepsOf(plan)) {
    const fine = Math.min(t, RUN + 48 * HOUR);
    const wanted = (fine - plan.from) / HOUR + 0.5 * (t - fine) / HOUR;
    assert.ok(Math.abs(total(t) - wanted) < 1, `${total(t)} au lieu de ${wanted}`);
  }
});

test('neige : le lissage garde la quantité et efface les marches', () => {
  assert.ok(smooth(flat(7)).every((value) => Math.abs(value - 7) < 0.001));
  const stairs = smooth(flat(0).map((_, i) => (i % SMOKE.cols < 100 ? 0 : 30)));
  assert.ok(stairs.every((value, i) => i % SMOKE.cols === 0 || Math.abs(value - stairs[i - 1]) <= 10.001));
});

test('neige : adresses inventées et valeurs impossibles refusées', () => {
  assert.deepEqual(planFrom(keyOf(plan)), plan);
  assert.equal(planFrom('1-2-3'), null);
  const t = stepsOf(plan)[2];
  assert.ok(isPlanned(plan, plan, t) && isPlanned({ ...plan, wide: 0 }, plan, stepsOf(plan)[0]));
  for (const [asked, at] of [[plan, t + HOUR], [{ ...plan, fine: RUN - HOUR }, t], [{ ...plan, wide: WIDE - HOUR }, t], [{ ...plan, from: plan.from + 60 }, t], [{ ...plan, from: plan.from + 3 * HOUR }, t]]) assert.ok(!isPlanned(asked, plan, at));
  for (const wrong of [NaN, 1e20, -9999]) assert.throws(() => checkSnow(flat(wrong)));
  assert.equal(snowColors(packSnow([{ values: flat(0.2), sign: 1 }]), 2, 2)[3], 0);
});
