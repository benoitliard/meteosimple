// Pistes ouvertes : extraits des vraies pages du 26 décembre 2026. Une page changée ne donne aucun compte. Aucun appel réseau.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { SITES, collectRuns, isReading, runsIn, runsOf } from '../src/runs.ts';
import { SAY } from '../src/lang.ts';
import { MOUNTAINS, skiBlock, skiMarks } from '../src/ski.ts';

const NOW = Date.parse('2026-12-26T17:25:00Z') / 1000;
const HOUR = 3600;
const spotOf = (name) => SITES.flatMap(({ spots }) => spots).find(({ mountain }) => mountain === name);
const sommet = (tab, name, day, night) => `<img alt="Sommet ${name} Ski"><p>${day}</p> <p class="x">Pistes ouvertes</p><p>6 / 9</p><p>Remontées ouvertes</p><p>${night}</p><p>Pistes ouvertes</p><a href="https://www.sommets.com/fr/quoi-faire/ski-et-planche/conditions-des-pistes/?tabBlockId=c40e-1&amp;tabId=${tab}">Voir</a>${' '.repeat(5600)}`;
const PAGES = {
  'Mont Saint-Sauveur': [sommet(0, 'Saint Sauveur', '12 / 41', '12 / 28') + sommet(2, 'Morin Heights', '3 / 38', '0 / 15'), 12, 41],
  'Belle Neige': ['REMONTÉES OUVERTES <p>1/4</p><p class="title">PISTES OUVERTES</p></div><p>3/22</p>', 3, 22],
  'La Réserve': ['<meta content="Pistes ouvertes 9/40"><span>Pistes ouvertes : 2 / 40</span>', 2, 40],
  'Camp Fortune': ['<strong>3<span class="cf26-sp"> </span>/<span class="cf26-sp"> </span>25</strong> pistes ouvertes</p>', 3, 25],
  'Mont Rigaud': ['<p class="a">PISTES</p> <script>document.x = "9/99"</script><p>4 / 15</p>', 4, 15],
  'Mont Orford': ['<span class="label">Pistes</span> <span class="values"> <span class="opened">6</span> <span class="total">/ 43</span>', 6, 43],
  'Vallée du Parc': ['<strong>⛷️ Pistes jour</strong> <p>5/33</p>', 5, 33],
  'Le Massif de Charlevoix': ['<div class="h3">Pistes ouvertes</div> <div class="value"> 12 <span class="unit">/53</span>', 12, 53],
  'Mont Grand-Fonds': ['<h2>Ski Alpin</h2> <h3>Pistes (6 / 27)</h3>', 6, 27],
  'Le Valinouët': ['<div class="infos-meteo"><p class="number">0/36</p><p class="description">Pentes ouvertes</p>', 0, 36],
  'Mont-Comi': ['<span> Pistes ouvertes </span><p>Jour : 0/30 | Soir : 0/0</p>', 0, 30],
  'Vallée Bleue': ['<div class="maneige-card-header">\n Pistes ouvertes\n </div> <div class="maneige-card-body">\n 9 / 25 </div>', 9, 25],
  'Mont Cascades': ['<span> Run<br> status </span></h3><p class="elementor-icon-box-description"> 0/21 </p>', 0, 21],
  'Mont Bellevue': ['<h4>Pistes ouvertes</h4><h4>Jour</h4><h6>0/14</h6><h4>Nuit</h4><h6>0/12</h6>', 0, 14],
  'Le Relais': ['<span class="label">Pistes de jour</span> <span class="data"> 8<span>/35</span> </span>', 8, 35],
  'Ski Saint-Georges': ['<strong class="day"><i class="fas fa-sun"></i> 0 / 13</strong> <strong class="night">0 / 9</strong>', 0, 13],
  'Mont-Bélu': ['<li><strong>Pistes</strong> <!-- -->0<!-- --> / <!-- -->8</li><li><strong>Sous-bois</strong> 0 / 3</li>', 0, 8],
  'Mont-Fortin': ['<div>Pistes ouvertes</div> <table> <tr> <td>JOUR</td> <td>1 / 11</td> </tr>', 1, 11],
  'Mont Édouard': ['<strong>Secteur Alpin</strong></span></h3><p data-x="true">6/45 pistes ouvertes</p>', 6, 45],
  'Mont Saint-Mathieu': ['<h6 class="x">Pistes</h6> </div><div data-id="b522caf"><h5>4/21</h5>', 4, 21],
  'Mont-Castor': ['<img src="/assets/icons/day.svg"> 9 h <img src="/assets/icons/day.svg" alt="" class="w-4"> <span> 0 / 19 </span>', 0, 19],
  'Pin Rouge': ['<span>Pistes ouvertes</span><p style="font-size:42px;"><span>3 / 28</span></p>', 3, 28],
};

test('pistes : chaque lecteur trouve le bon compte, et chaque nom est une montagne connue', () => {
  for (const [name, [body, open, total]] of Object.entries(PAGES)) assert.deepEqual(runsIn(body, spotOf(name)), { open, total }, name);
  for (const { spots } of SITES.slice(1)) assert.ok(PAGES[spots[0].mountain], spots[0].mountain);
  const names = SITES.flatMap(({ spots }) => spots.map(({ mountain }) => mountain));
  assert.equal(new Set(names).size, names.length);
  for (const name of names) assert.ok(MOUNTAINS.some((one) => one.name === name), name);
});

test('pistes : une page changée ou un compte impossible ne donne rien', () => {
  for (const { spots } of SITES) for (const spot of spots) assert.equal(runsIn('<p>Nouveau site : 3 / 20</p>', spot), null, spot.mountain);
  assert.equal(runsIn('<strong>⛷️ Pistes jour</strong> <p>40/33</p>', spotOf('Vallée du Parc')), null);
  assert.equal(runsIn('<strong>⛷️ Pistes jour</strong> <p>0/0</p>', spotOf('Vallée du Parc')), null);
  assert.equal(runsIn(sommet(4, 'Olympia', '3 / 40', '0 / 17'), spotOf('Mont Gabriel')), null); // l'ordre des onglets a changé
});

test('pistes : lues le jour, en saison ; une panne laisse les autres et l’ancien compte, qui expire', async () => {
  const at = (text) => Date.parse(text) / 1000;
  assert.deepEqual(['2026-12-26T09:25:00Z', '2026-12-26T10:25:00Z', '2026-12-27T03:25:00Z', '2026-12-27T04:25:00Z', '2027-07-01T17:25:00Z'].map((text) => isReading(at(text))), [false, true, true, false, false]);
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0002_pistes.sql', import.meta.url), 'utf8'));
  const prepare = (sql, values = []) => ({ bind: (...next) => prepare(sql, next), all: async () => ({ results: db.prepare(sql).all(...values) }) });
  const d1 = { prepare, batch: (list) => Promise.all(list.map((one) => one.all())) };
  const only = (...names) => async (url) => { const name = names.find((one) => SITES.find((site) => site.url === url).spots[0].mountain === one); if (!name) throw new Error('panne'); return PAGES[name][0]; };
  const quiet = console.error; console.error = () => {};
  try {
    await collectRuns(d1, NOW, only('Mont Orford', 'Pin Rouge'));
    await collectRuns(d1, NOW + HOUR, only('Pin Rouge'));
  } finally { console.error = quiet; }
  assert.deepEqual(await runsOf(d1, NOW + HOUR), { 'Mont Orford': { open: 6, total: 43, t: NOW }, 'Pin Rouge': { open: 3, total: 28, t: NOW + HOUR } });
  assert.deepEqual(Object.keys(await runsOf(d1, NOW + 12.5 * HOUR)), ['Pin Rouge']);
});

test('pistes : le compte et son heure s’affichent ; trop vieux ou absent, rien', () => {
  const known = { t: NOW, temps: null, winds: null, soon: null, later: null, snowSoon: null, snowLater: null, ground: null, runs: { 'Mont Orford': { open: 0, total: 43, t: NOW } } };
  const orford = MOUNTAINS.find(({ name }) => name === 'Mont Orford').at;
  assert.match(skiBlock(SAY.fr, orford, known, NOW).text, /Pistes ouvertes : 0 sur 43, lu à 12\sh\s25/);
  assert.ok(!skiBlock(SAY.fr, orford, known, NOW + 13 * HOUR).text.includes('Pistes ouvertes : '));
  assert.equal(skiMarks(SAY.fr, known, NOW).marks.features.filter(({ properties }) => properties.runs).length, 1);
});
