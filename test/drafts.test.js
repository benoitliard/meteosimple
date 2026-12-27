// Essais en langues autochtones : adresses, mots, avertissement, et aucune copie partagée avec le français.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DRAFTS, momentWords } from '../public/drafts.js';
import { TEXTS as BROWSER } from '../public/texts.js';
import { SAY, TRIES, clock, languageOf } from '../src/lang.ts';
import { cityPage } from '../src/pages.ts';
import { placeOf } from '../src/places.ts';
import { parseAlerts } from '../src/weather.ts';
import { TEXTS as SERVER } from '../src/texts.ts';

const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
/** Mots des bulletins d'Environnement Canada, remplacés seulement s'ils sont seuls. */
const FORECAST = ["Aujourd'hui", 'Brouillard', 'Bruine'];
const NOW = Date.UTC(2026, 11, 28, 17) / 1000; // un lundi

test('essais : chaque adresse mène à sa langue, le reste demeure en français', () => {
  assert.deepEqual(['/atj/quebec', '/iu', '/iulaval'].map((path) => { const { say, path: rest } = languageOf(path); return `${say.tag} ${say.lang} ${rest}`; }), ['atj fr /quebec', 'iu fr /', 'fr fr /iulaval']);
  assert.equal(TRIES.atj('Neige'), 'sokipon');
  assert.equal(TRIES.iu('Prochaines heures'), 'Prochaines heures');
  assert.equal(clock(TRIES.atj, 'America/Toronto', NOW).weekday(NOW), 'ockorkananiwon');
  assert.equal(clock(SAY.fr, 'America/Toronto', NOW).weekday(NOW), 'lundi');
});

test('essais : un mot remplace un texte qui existe, les sept jours y sont, et l’inuktitut est en syllabique', () => {
  for (const { words } of Object.values(DRAFTS)) {
    for (const text of Object.keys(words)) assert.ok(DAYS.includes(text) || FORECAST.includes(text) || text in SERVER || text in BROWSER, text);
    assert.ok(DAYS.every((day) => words[day]));
  }
  for (const word of Object.values({ ...DRAFTS.iu.words, ...DRAFTS.iu.more })) assert.match(word, /^\p{Script=Canadian_Aboriginal}+$/u);
});

test('essais : la page dit qu’elle est à corriger, et les moteurs de recherche la laissent', () => {
  for (const [tag, say] of Object.entries(TRIES)) {
    const text = String(cityPage(say, 'https://x', placeOf('quebec'), null, null, NOW));
    assert.match(text, /à corriger/);
    assert.match(text, new RegExp(`data-draft="${tag}"`));
    assert.match(text, /content="noindex"/);
    assert.match(text, /github\.com\/benoitliard\/meteosimple\/issues\/new/);
    assert.match(text, new RegExp(`href="/${tag}/laval|href="/${tag}/`));
  }
  assert.doesNotMatch(String(cityPage(SAY.fr, 'https://x', placeOf('quebec'), null, null, NOW)), /data-draft|class="try"/);
});

test('essais : une copie gardée ne passe pas d’une langue à l’autre', () => {
  assert.doesNotMatch(readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8'), /\$\{say\.lang\}/);
});

test('essais : un avis officiel reste tout en français, même son jour', () => {
  const [alert] = parseAlerts(readFileSync(new URL('fixtures/alerts.json', import.meta.url), 'utf8'), 'fr');
  const all = [{ ...alert, shape: [[[[-80, 40], [-60, 40], [-60, 60], [-80, 60], [-80, 40]]]], issued: NOW - 86400, expires: 2e9 }];
  const block = (say) => String(cityPage(say, 'https://x', placeOf('quebec'), null, { data: all, at: NOW, failing: false }, NOW)).match(/<div class="alerts">.*?<\/details><\/div>/s)[0];
  assert.match(block(SAY.fr), /dimanche/);
  assert.equal(block(TRIES.atj), block(SAY.fr));
});

test('essais : le temps du moment, un mot à la fois, sans rien affirmer d’incertain', () => {
  const texts = (draft, condition, wind, temp) => momentWords(draft, { day: 'lundi', condition, wind, temp }).map(([, text]) => text).join();
  assert.equal(texts('atj', 'Faible neige', 30, -15), 'lundi,neige,vent,il fait froid');
  assert.equal(texts('iu', 'Généralement nuageux', 5, -15), 'lundi,nuage');
  assert.equal(texts('atj', 'Possibilité de neige', null, null), 'lundi');
  assert.equal(texts('atj', null, null, null), 'lundi');
});

test('essais : le jour d’un bulletin est traduit, avec ou sans majuscule', () => {
  assert.equal(TRIES.atj.label('Lundi'), 'ockorkananiwon');
  assert.equal(TRIES.iu.label("Aujourd'hui"), 'ᐅᓪᓗᒥ');
  assert.equal(SAY.fr.label('Lundi'), 'Lundi');
});
