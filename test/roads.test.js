// Réponses du ministère des Transports, réduites, lues le 25 décembre 2026. Aucun appel réseau.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAY } from '../src/lang.ts';
import { cityPage } from '../src/pages.ts';
import { placeOf } from '../src/places.ts';
import { isGood, parseCameras, parseEvents, parseSegments, parseWorks, quebecTime, roadsAt } from '../src/roads.ts';

const at = (iso) => Date.parse(iso) / 1000;
const NOW = at('2026-12-25T11:50:00Z');
const NEAR = [[-70.56, 47.4], [-70.52, 47.43]];
const collection = (...features) => JSON.stringify({ features: features.map(([properties, coordinates]) => ({ properties, geometry: { type: typeof coordinates[0] === 'number' ? 'Point' : 'LineString', coordinates } })) });
const segment = (more = {}) => ({ NumeroRoute: 138, NomRegion: 'Québec (Capitale-Nationale)', LocalisationDebutFR: 'Petite-Rivière-Saint-François', LocalisationFinFR: 'Baie-Saint-Paul',
  CodeEtatChaussee: 'Dm', DescriptionEtatChausseeFR: 'Dégagée et mouillée', CodeVisibilite: 'B', DescriptionVisibiliteFR: 'Bonne', IndicateurPresenceLamesNeige: 'N', EnVigueurDepuis: '2026-12-25T04:17:53', ...more });
const copy = (data, age = 0) => ({ data, at: NOW - age, failing: false });
const sources = (more = {}) => ({
  segments: copy(parseSegments(collection([segment(), NEAR]))), events: copy([]), works: copy([]), cameras: copy([]), ...more,
});
const place = placeOf('baie-saint-paul');
const shown = (from, now = NOW) => cityPage(SAY.fr, '', place, null, null, now, null, roadsAt(from, place.at, now));

test('heure du Québec, hiver, été et valeur absente', () => {
  assert.equal(quebecTime('2026-12-25T04:17:53'), at('2026-12-25T09:17:00Z'));
  assert.equal(quebecTime('2026/07/01 00:05:00'), at('2026-07-01T04:05:00Z'));
  assert.equal(quebecTime(null), null);
});

test('ne dit jamais qu’une route est dégagée sans le savoir', () => {
  const good = (more) => isGood(parseSegments(collection([segment(more), NEAR]))[0]);
  assert.ok(good({}));
  for (const more of [{ CodeEtatChaussee: 'PG' }, { CodeEtatChaussee: 'XX' }, { CodeEtatChaussee: null }, { CodeVisibilite: 'R' }, { CodeVisibilite: null }, { IndicateurPresenceLamesNeige: 'O' }]) assert.ok(!good(more), JSON.stringify(more));
  assert.throws(() => parseSegments('{"error":"panne"}'));
  assert.match(shown(sources()), /Chaussée dégagée et bonne visibilité/);
  for (const from of [sources({ segments: null }), sources({ segments: { ...sources().segments, at: NOW - 3 * 3600 } })]) assert.match(shown(from), /État des routes inconnu/);
  assert.match(shown(sources({ segments: copy([]) })), /en hiver seulement/);
  assert.match(shown(sources({ events: null })), /manquent peut-être pour le moment/);
});

test('garde les routes proches, sans l’autre rive du fleuve', () => {
  const data = parseSegments(collection([segment({ NumeroRoute: 132, NomRegion: 'Chaudière-Appalaches' }), [[-70.4, 47.3]].concat([[-70.35, 47.28]])], [segment(), NEAR], [segment({ NumeroRoute: 20 }), [[-73.5, 45.5], [-73.6, 45.5]]]));
  assert.deepEqual(roadsAt(sources({ segments: copy(data) }), place.at, NOW).segments.map(({ route }) => route), ['138']);
});

test('fermetures d’abord, travaux finis retirés, texte et liens sûrs', () => {
  const events = parseEvents(collection([{ entrave: 'Fermeture', numeroRoute: '138', localisation: 'Tunnel<br/><br/>Hauteur <b>libre</b>', cause: 'Inondation', enVigueurDepuis: '2026-12-25T01:41:00' }, NEAR],
    [{ entrave: 'Fermeture de 1 voie sur 2', localisation: 'Pont' }, NEAR], [{ entrave: '' }, NEAR]));
  assert.deepEqual(events.map(({ closed, where }) => [closed, where]), [[true, 'Tunnel, Hauteur libre'], [false, 'Pont']]);
  assert.deepEqual(parseEvents(collection([{ entrave: '', localisation: 'À Wentworth-Nord, pont fermé.' }, NEAR], [{ localisation: 'Tunnel, hauteur réduite' }, NEAR])).map(({ closed }) => closed), [true, false]);
  const page = shown(sources({ events: copy(events) }));
  assert.match(page, /1 fermeture à moins de 25 km/);
  assert.match(page, /Fermeture, route 138/);
  const works = parseWorks(collection([{ routeAutoroute: '138', debut: '2026/12/28 08:00:00', fin: '2026/12/28 13:00:00', descriptionFrancais: 'Services publics' }, NEAR]));
  assert.match(shown(sources({ works: copy(works) })), /Travaux à venir, route 138/);
  assert.equal(roadsAt(sources({ works: { ...copy(works), at: at('2026-12-28T19:00:00Z') } }), place.at, at('2026-12-28T19:00:00Z')).works.length, 0);
  assert.deepEqual(parseCameras(collection([{ IDEcamera: '3996', DescriptionLocalisationFr: 'x' }, NEAR[0]], [{ IDEcamera: '1"><script>' }, NEAR[0]])).map(({ id }) => id), ['3996']);
});
