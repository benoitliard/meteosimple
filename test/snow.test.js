// Neige à venir : deux modèles à la suite, sans saut ni retour en arrière.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SNOW_BYTES, snowAt, snowColors } from '../public/snow.js';
import { SMOKE } from '../public/smoke.js';
import { SAY } from '../src/lang.ts';
import { cityPage } from '../src/pages.ts';
import { placeOf } from '../src/places.ts';
import { momentsOf, pourAt, poursOf } from '../src/hourly.ts';
import { checkSnow, daily, endsOf, guessesOf, isPlanned, keyOf, packSnow, partsOf, planFrom, planNow, roughSnow, roughly, smooth, stepsOf } from '../src/snow.ts';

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

test('quantités par jour : bornes à 12 h TU, estimation arrondie, inconnu jamais nul', () => {
  const at = (text) => Date.parse(text) / 1000;
  assert.equal(endsOf(at('2026-12-27T09:00:00Z'))[0], at('2026-12-27T12:00:00Z'));
  assert.equal(endsOf(at('2026-12-27T12:00:00Z'))[0], at('2026-12-28T12:00:00Z'));
  assert.deepEqual(daily([2, 5, null, 9, 8]), [2, 3, null, null, 0]);
  assert.deepEqual([0.9, 1.2, 9.6, 12, 23].map(roughly), [0, 1, 10, 10, 25]);
  assert.deepEqual([roughSnow(25, -5), roughSnow(25, 3), roughSnow(1, 2), roughSnow(25, null)], ['25', '15 à 25', '1', '25']);
});

test('prochains jours : le bulletin passe avant l’estimation, pour le bon jour', () => {
  const issued = Date.parse('2026-12-27T10:00:00Z') / 1000;
  const part = (name, temp, amounts = []) => ({ name, temp, amounts, uv: null, sky: null, short: null, text: name });
  const city = { issued, now: null, hours: [], sunrise: null, sunset: null, normals: null, days: [{ day: part('Dimanche', -4) }, { day: part('Lundi', -4, [{ kind: 'neige', size: '2', unit: 'cm', about: false, spread: false }]) }, { day: { ...part('Mardi', 2), text: 'Neige.' } }] };
  const ends = endsOf(issued - HOUR);
  const falls = { from: issued - HOUR, ends, neige: [9, 0, 30, 25, 0, 0, 0, null], pluie: [0, 0, 6, null, 0, 0, 0, 0] };
  const page = cityPage(SAY.fr, 'https://x', placeOf('quebec'), { data: city, at: issued, failing: false }, null, issued + 60, null, null, null, null, falls);
  const rows = [...page.slice(page.indexOf('class="days"')).matchAll(/<summary>(.*?)<\/summary>/gs)].slice(0, 3).map(([, row]) => row.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '));
  assert.doesNotMatch(rows[0], /cm|mm/);
  assert.match(rows[1], /2 cm de neige Environ 6 mm de pluie/);
  assert.doesNotMatch(rows[1], /30/);
  assert.match(rows[2], /Environ 15 à 25 cm de neige/);
  assert.match(page, /estimation des modèles/);
});

test('quantité par heure : l’écart entre deux totaux, sans jamais montrer un trou comme un zéro', () => {
  assert.deepEqual(momentsOf(RUN, NOW).slice(0, 2), [RUN + 8 * HOUR, RUN + 9 * HOUR]);
  assert.equal(momentsOf(RUN, RUN + 40 * HOUR).at(-1), RUN + 48 * HOUR);
  const times = Array.from({ length: 6 }, (_, i) => NOW - 0.5 * HOUR + i * HOUR);
  // 1,4 cm de neige ; 1 cm avec 0,5 mm de pluie ; rien ; puis un total perdu.
  const pours = poursOf(times, [0.3, 1.7, 3.2, 3.2, null, 5], [0.3, 1.7, 2.7, 2.7, 2.7, 3]);
  assert.deepEqual(pourAt(pours, times[0]), { snow: 1.4, rain: 0 });
  assert.deepEqual(pourAt(pours, times[1]), { snow: 1, rain: 0.5 });
  assert.deepEqual(pourAt(pours, times[2]), { snow: 0, rain: 0 });
  for (const t of [times[3], times[4], times[5], times[0] - HOUR]) assert.equal(pourAt(pours, t), null);
  assert.equal(pourAt(null, times[0]), null);
});

test('prochaines heures : la quantité devant, la probabilité en petit, et l’ancien graphique sans le modèle', () => {
  const at = Date.parse('2026-12-28T13:50:00Z') / 1000;
  const hours = [0, 1, 2].map((i) => ({ t: at + 600 + i * HOUR, temp: -1, sky: 'snow', kind: 'neige', condition: 'Neige', chance: i ? 100 : 0, wind: 20, gust: null, feels: null, direction: 'NE' }));
  const city = { data: { issued: at - HOUR, now: null, hours, days: [{ day: { name: 'Lundi', amounts: [], uv: null, temp: 1, sky: 'cloudy', short: 'Nuageux', text: 'Nuageux.' } }], sunrise: null, sunset: null, normals: null }, at, failing: false };
  const page = (say, pours) => cityPage(say, 'https://x.ca', placeOf('baie-saint-paul'), city, null, at, null, null, null, null, null, pours);
  const pours = { from: at + 600, snow: [0.3, 1.5, 12.4], rain: [0, 0.2, 0] };
  const shown = page(SAY.fr, pours);
  for (const text of ['>0,3 cm<', '>1,5 cm<', '>0,2 mm<', '>12 cm<', 'environ 1,5 cm de neige, environ 0,2 mm de pluie', 'modèle HRDPS']) assert.ok(shown.includes(text), text);
  assert.match(page(SAY.en, pours), /about 1\.5 cm of snow/);
  const without = page(SAY.fr, null);
  assert.ok(!without.includes('modèle HRDPS d’Environnement Canada. Neige'));
  assert.match(without, /Probabilité de précipitations\. L’heure du début est approximative/);
});

test('prochaines heures : une seule vue, avec la température, les quantités et le vent ; sans grand vide quand rien ne tombe', () => {
  const at = Date.parse('2026-12-28T13:50:00Z') / 1000;
  const hours = [0, 1].map((i) => ({ t: at + 600 + i * HOUR, temp: -3, sky: 'cloudy', kind: null, condition: 'Nuageux', chance: 0, wind: 20, gust: i ? 40 : null, feels: -9, direction: 'NE' }));
  const city = { data: { issued: at - HOUR, now: null, hours, days: [{ day: { name: 'Lundi', amounts: [], uv: null, temp: 1, sky: 'cloudy', short: 'Nuageux', text: 'Nuageux.' } }], sunrise: null, sunset: null, normals: null }, at, failing: false };
  const page = (pours) => cityPage(SAY.fr, 'https://x.ca', placeOf('baie-saint-paul'), city, null, at, null, null, null, null, null, pours);
  const wet = page({ from: at + 600, snow: [0, 1.5], rain: [0, 0] });
  for (const text of ['of-temp', '>−9°<', '>1,5 cm<', '<b>20</b> <small>km/h</small>', '>NE<', '>raf. 40<']) assert.ok(wet.includes(text), text);
  assert.ok(!wet.includes('panel marked') && !wet.includes('class="hazard"'));
  Object.assign(hours[1], { hazard: 'Verglas ?', sky: 'freezing' });
  const icy = page(null);
  for (const text of ['panel dry marked', '>Verglas ?</b>', 'pluie ou bruine verglaçante']) assert.ok(icy.includes(text), text);
  assert.ok(!wet.includes('name="mesure"') && !wet.includes('panel dry'));
  for (const pours of [null, { from: at + 600, snow: [0, 0], rain: [0, 0] }]) assert.ok(page(pours).includes('panel dry'));
});

test('prochaines heures : 100 % et presque rien selon le modèle, c’est écrit, et la bande reste basse', () => {
  const at = Date.parse('2026-12-29T20:14:00Z') / 1000;
  const hours = [100, 40, 10].map((chance, i) => ({ t: at + 2760 + i * HOUR, temp: -1, sky: 'snow', kind: 'neige', condition: 'Neige', chance, wind: 15, gust: null, feels: -6, direction: 'NO' }));
  const city = { data: { issued: at - HOUR, now: null, hours, days: [{ day: { name: 'Mardi', amounts: [], uv: null, temp: 1, sky: 'snow', short: 'Neige', text: 'Neige.' } }], sunrise: null, sunset: null, normals: null }, at, failing: false };
  const page = (snow) => cityPage(SAY.fr, 'https://x.ca', placeOf('montreal'), city, null, at, null, null, null, null, null, { from: at + 2760, snow, rain: [0, 0, 0] });
  const quiet = page([0, 0, 0]);
  assert.equal(quiet.match(/>&lt; 0,1</g)?.length, 2); // l'heure à 10 % reste vide
  assert.ok(quiet.includes('quantité presque nulle') && quiet.includes('le modèle ne prévoit presque rien'));
  assert.match(quiet, /id="heures" class="hourly panel thin"/);
  const heavy = page([0, 2, 0]);
  assert.match(heavy, /id="heures" class="hourly panel"/); // une vraie barre garde sa hauteur
  assert.ok(heavy.includes('>2 cm<') || heavy.includes('>2,0 cm<'));
});

test('pas de contradiction : il neige encore mais ça cesse, et un modèle seul ne met pas de neige sous « Ensoleillé »', () => {
  const at = Date.parse('2026-12-30T02:46:00Z') / 1000;
  const hours = [0, 1, 2].map((i) => ({ t: at + 840 + i * HOUR, temp: -3, sky: 'cloudy', kind: null, condition: 'Nuageux', chance: 0, wind: 15, gust: null, feels: -8, direction: 'NO' }));
  const page = (condition) => cityPage(SAY.fr, 'https://x.ca', placeOf('trois-rivieres'), { data: { issued: at - HOUR, now: { t: at - 2100, temp: -2.5, station: 'Aéroport de Trois-Rivières', at: [-72.68, 46.35], feels: -6, sky: 'snow', condition, wind: 9, gust: null, direction: 'NO', humidity: 97, pressure: 100.9, tendency: null }, hours, days: [{ day: { name: 'Mercredi', amounts: [], uv: null, temp: -2, sky: 'cloudy', short: 'Nuageux', text: 'Nuageux.' } }], sunrise: null, sunset: null, normals: null }, at, failing: false }, null, at);
  assert.match(page('Neige faible'), /Devrait cesser bientôt, puis rien de probable/);
  for (const dry of ['Nuageux', 'Averses à proximité']) assert.match(page(dry), /Pas de précipitations probables/);
  const falls = { from: 0, ends: [10], neige: [2], pluie: [0] };
  const part = (text) => ({ name: 'Jeudi', amounts: [], uv: null, temp: -2, sky: null, short: null, text });
  assert.deepEqual(guessesOf({ day: part('Ensoleillé. Maximum moins 2.'), night: part('Ennuagement. Minimum moins 10.') }, falls, 10), []);
  assert.equal(guessesOf({ day: part('Ensoleillé.'), night: part('Faible neige.') }, falls, 10).length, 1);
});
