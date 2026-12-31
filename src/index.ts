import { FIRES_URL, OLDEST_URL, SMOKE_EVERY, SMOKE_TIMES_URL, banUrl, packSmoke, parseBans, parseFires, smokeUrl } from './fire.ts';
import type { BanKind } from './fire.ts';
import { firesMap, roadsMap, waterMap } from './map.ts';
import { SAY, languageOf } from './lang.ts';
import type { Say } from './lang.ts';
import { HELPERS_PATH, INSTALL_PATH, helpersPage, installPage, alertName, briefRow, buoysBlock, cityPage, hereBlock, homePage, isChecked, messagePage, riverPage, searchPage, skiPage, surgeBlock, tideBlock, safe } from './pages.ts';
import type { Brief, Water } from './pages.ts';
import { AURORA_URL, KP_URL, RIVALS, afternoons, curiousBlock, groundTime, groundUrl, nightsOf, parseAurora, parseGround, parseKp, parseRecords, parseSnowRecords, recordsUrl, rivalTimesUrl, rivalUrl, sample, mornings, perDay, rainUrl } from './curious.ts';
import type { Compared, Curious, Rival } from './curious.ts';
import { cloudHours, nightAt, nightBlock } from './night.ts';
import type { NightSky } from './night.ts';
import { collectRuns, runsOf } from './runs.ts';
import { AVALANCHE_URL, avalancheBlock, hasAvalanches, parseBulletin } from './avalanche.ts';
import { MOUNTAINS, SKI_PATH, skiBlock, skiHour, skiMarks, skiSteps } from './ski.ts';
import type { Ski } from './ski.ts';
import { NAMES as TRENDS, RUNS_URL, daysOf, fortnightBlock, parseMidnight, readTrend, sapBlock, trendUrl } from './fortnight.ts';
import type { Layer, Trend } from './fortnight.ts';
import { rinkBlock } from './rink.ts';
import { windAt } from '../public/wind.js';
import { CHARGERS_URL, gasUrl, parseChargers, parseGas } from './energy.ts';
import { collect, dayOf, fallenAround, pastOf, pressureBlock, pressuresOf, recentBlock, recentOf, weekBlock, weekOf } from './history.ts';
import { dailyUrl, hourlyUrl, observedAt, parseDaily, parseHourly } from './observed.ts';
import type { Observed } from './observed.ts';
import { METRO_URL, REM_URL, hasTransit, parseMetro, parseRem, transitBlock } from './transit.ts';
import { OUTAGE_VERSION_URL, outagesBlock, outagesMap, outagesUrl, parseOutages, parseVersion } from './outages.ts';
import { guess, placeOf, slugs, zoneOf } from './places.ts';
import type { Place, Point } from './places.ts';
import { FLASHES_URL, GRID, NEXT_URL, SATELLITE_URL, TIMES_URL, coverUrl, isOffered, isSeen, lastTime, nextTimes, satelliteTimes, satelliteUrl, parseCover, parseRun, parseTimes, tileUrl } from './radar.ts';
import { find } from '../public/search.js';
import { parseCameras, parseEvents, parseSegments, parseWorks, roadsAt, roadsUrl } from './roads.ts';
import { buoysUrl } from '../public/buoys.js';
import { isSea, packSea, parseBuoys, seaTimesUrl, seaUrls } from './sea.ts';
import type { SeaKind } from '../public/sea.js';
import { SEA } from '../public/sea.js';
import { isSky, packSky, skyTimesUrl, skyUrl } from './sky.ts';
import type { SkyKind } from '../public/sky.js';
import { skyAt } from '../public/sky.js';
import { MODELS, checkSnow, daily, endsOf, isPlanned, rainTotalUrl, keyOf, packSnow, parseSnowRun, partsOf, smooth, planFrom, planNow, snowTimesUrl, snowUrl, stepsOf } from './snow.ts';
import type { Fall, Falls, Model, Plan } from './snow.ts';
import { TOTALS, momentsOf, poursOf, totalUrl, totalsAt } from './hourly.ts';
import type { Pours, Total } from './hourly.ts';
import { snowAt } from '../public/snow.js';
import { download, hurried, unhurried, kept, message, reuse, seconds, shared, visitorOf } from './source.ts';
import type { Asker, Copy } from './source.ts';
import { DELAYS, MARINE_URL, NO_TIDE, PORTS, STATIONS_URL, parseMarine, parseSea, parseStations, portNear, seaUrl, stationsNear, SURGE, surgeAt, surgeTimes, surgesIn, tideAt, turnsOf, zoneNear } from './water.ts';
import type { Tide } from './water.ts';
import { ALERTS_URL, IQA_URL, airAt, airStation, airUrl, alertsAt, cityUrl, currentAt, iqaAt, parseAir, parseAlerts, parseCity, parseIqa } from './weather.ts';
import type { Quality } from './weather.ts';
import { WINDS_URL, isBlowing, packWind, gridUrl, parseTiff, parseWinds, timesUrl, windUrl } from './wind.ts';

const MAIN = ['montreal', 'quebec', 'gatineau', 'sherbrooke', 'trois-rivieres', 'saguenay', 'rimouski', 'gaspe', 'rouyn-noranda', 'sept-iles'];
const MOST = 13; // lieux par demande : « Ici » et 12 favoris
const MINUTE = 60;

/* Une copie par langue de la source : la page anglaise, l'espagnole et l'arabe partagent la même. */
const readCity = (ctx: Asker, station: string, { official }: Say) => shared(ctx, `ville/${official}/${station}`, cityUrl(station), 'json', (body) => parseCity(body, official), 10 * MINUTE);
const readAlerts = (ctx: Asker, { official }: Say) => shared(ctx, `avis/${official}`, ALERTS_URL, 'json', (body) => parseAlerts(body, official), 5 * MINUTE);
const readTimes = (ctx: Asker) => shared(ctx, 'radar', TIMES_URL, 'xml', parseTimes, 2 * MINUTE);
const readRun = (ctx: Asker) => shared(ctx, 'radar-prevu', NEXT_URL, 'xml', parseRun, 2 * MINUTE);
const readAir = (ctx: Asker, id: string, { official }: Say) => shared(ctx, `air/${official}/${id}`, airUrl(id), 'json', (body) => parseAir(body, official), 60 * MINUTE);
const readIqa = (ctx: Asker) => shared(ctx, 'iqa', IQA_URL, 'json', parseIqa, 20 * MINUTE);
/** Cote air santé prévue près des trois villes couvertes ; sinon, indice mesuré par le Québec. Null : source injoignable. */
async function readQuality(ctx: Asker, { at }: Place, say: Say): Promise<Quality | null> {
  const id = airStation(at);
  const air = id && await orNull(readAir(ctx, id, say));
  const now = air && airAt(air.data, seconds());
  if (now) return { kind: 'forecast', station: now.station, value: now.value };
  const iqa = await orNull(readIqa(ctx));
  const here = iqa && iqaAt(iqa.data, at, seconds());
  return here?.kind === 'none' && id ? null : here; // près d'une ville couverte, l'absence est une panne
}
const readWinds = (ctx: Asker) => shared(ctx, 'vent', WINDS_URL, 'xml', parseWinds, 10 * MINUTE);
const readForecast = (ctx: Asker, kind: SeaKind) => shared(ctx, `mer-prevue/${kind}`, seaTimesUrl(kind), 'xml', parseWinds, 10 * MINUTE);
const readSky = (ctx: Asker, kind: SkyKind) => shared(ctx, `ciel/${kind}`, skyTimesUrl(kind), 'xml', parseWinds, 10 * MINUTE);
const readSmoke = (ctx: Asker) => shared(ctx, 'fumee', SMOKE_TIMES_URL, 'xml', (body) => {
  const { run, times } = parseWinds(body);
  return { run, times: times.filter((t) => t <= run + 48 * HOUR) };
}, 10 * MINUTE);
const readBans = (ctx: Asker, kind: BanKind) => orNull(shared(ctx, `interdictions/${kind}`, banUrl(kind), 'json', (body) => parseBans(body, kind), 30 * MINUTE));
async function readFires(ctx: Asker) {
  const text = async (url: string) => (await download(url, 'json')).text();
  const [fires, open, access] = await Promise.all([
    orNull(reuse(ctx, 'foyers', async () => parseFires(await text(FIRES_URL), await text(OLDEST_URL), seconds()), 30 * MINUTE)),
    readBans(ctx, 'open'), readBans(ctx, 'access'),
  ]);
  return { fires, bans: [open, access] };
}
/** Deux lectures : l'heure de la liste, puis la liste. */
const readOutages = (ctx: Asker) => reuse(ctx, 'pannes', async () => {
  const { version, t } = parseVersion(await (await download(OUTAGE_VERSION_URL, 'json')).text());
  return parseOutages(await (await download(outagesUrl(version), 'json')).text(), t);
}, 5 * MINUTE);
const readRem = (ctx: Asker) => reuse(ctx, 'rem2', async () => parseRem(new Uint8Array(await (await download(REM_URL, 'protobuf')).arrayBuffer())), 1 * MINUTE);
// La clé du métro est un secret du Worker : npx wrangler secret put STM_KEY. Sans elle, la section garde le lien vers la STM.
declare global { interface Env { STM_KEY?: string } }
/** La STM permet 10 000 demandes par jour, et chaque centre de Cloudflare a sa copie : 3 minutes, pas moins. */
const readMetro = (ctx: Asker, key: string | undefined) => (key ? orNull(reuse(ctx, 'metro', async () => parseMetro(await (await download(METRO_URL, 'json', { apiKey: key })).text()), 3 * MINUTE)) : null);
const readAvalanche = (ctx: Asker) => shared(ctx, 'avalanche', AVALANCHE_URL, 'json', parseBulletin, 30 * MINUTE);
const readBuoys = (ctx: Asker) => reuse(ctx, 'bouees', async () => parseBuoys(await (await download(buoysUrl(seconds()), 'json')).text()), 60 * MINUTE);
const readStations = (ctx: Asker) => shared(ctx, 'eau', STATIONS_URL, 'json', parseStations, 15 * MINUTE);
const readMarine = (ctx: Asker, { official }: Say) => shared(ctx, `maritime/${official}`, MARINE_URL, 'json', (body) => parseMarine(body, official), 15 * MINUTE);
/* Un seul relevé pour toutes les stations du Québec. */
async function readObserved(ctx: Asker, { at }: Place): Promise<Observed> {
  const now = seconds();
  const [hourly, daily] = await Promise.all([orNull(shared(ctx, 'mesures', hourlyUrl(now), 'json', parseHourly, 15 * MINUTE)), orNull(shared(ctx, 'veille', dailyUrl(now), 'json', parseDaily, 60 * MINUTE))]);
  return observedAt(hourly?.data ?? null, daily?.data ?? null, at, zoneOf(at), now);
}
/** `drawn` : avec des tracés assez fins pour la carte. Cette copie est à part : chaque page n'a pas à la relire. */
async function readRoads(ctx: Asker, { official }: Say, drawn = false) {
  const name = drawn ? 'carte' : 'routes';
  const [segments, events, works, cameras] = await Promise.all([
    orNull(shared(ctx, `${name}/etat/${official}`, roadsUrl('conditions_routieres'), 'json', (body) => parseSegments(body, drawn, official), 5 * MINUTE)),
    orNull(shared(ctx, `${name}/avis`, roadsUrl('evenements'), 'json', (body) => parseEvents(body, drawn), 5 * MINUTE)),
    orNull(shared(ctx, `${name}/travaux/${official}`, roadsUrl('chantiers_mtmdet'), 'json', (body) => parseWorks(body, drawn, official), 30 * MINUTE)),
    orNull(shared(ctx, `${name}/cameras/${official}`, roadsUrl('infos_cameras'), 'json', (body) => parseCameras(body, drawn, official), 360 * MINUTE)),
  ]);
  return { segments, events, works, cameras };
}
async function readWater(ctx: Asker, say: Say, { at }: Place): Promise<Water> {
  const [stations, zones] = await Promise.all([orNull(readStations(ctx)), orNull(readMarine(ctx, say))]);
  return { stations: stations && stationsNear(stations.data, at, seconds()), zone: zones && zoneNear(zones.data, at, seconds()), port: portNear(at),
    stationsAt: stations?.failing ? stations.at : null, marine: Boolean(zones), marineAt: zones?.failing ? zones.at : null };
}

const HOUR = 60 * MINUTE;
const readSea = async (kind: Parameters<typeof seaUrl>[0], port: string, t: number) => parseSea(await (await download(seaUrl(kind, port, t), 'json')).text());
/**
 * Une hauteur par heure, quatre lectures à la fois. Les heures passées peuvent manquer : le modèle commence à son dernier calcul.
 * Ensuite, une heure manquante ferait naître une fausse marée : tout est refusé.
 */
const readTide = (ctx: Asker, port: string) => reuse(ctx, `maree2/${port}`, async (): Promise<Tide> => {
  const now = seconds();
  const times = Array.from({ length: 38 }, (_, i) => (Math.floor(now / HOUR) - 7 + i) * HOUR);
  const heights: (number | null)[] = [];
  const left = [...times.keys()];
  const work = async () => { for (let i = left.shift(); i !== undefined; i = left.shift()) heights[i] = await orNull(readSea('tide', port, times[i] as number)); };
  await Promise.all([work(), work(), work(), work()]);
  const from = heights.findIndex((height) => height !== null);
  const points = times.map((t, i) => [t, heights[i]] as [number, number]).slice(from);
  if (from < 0 || (times[from] as number) > now - HOUR || heights.slice(from).includes(null)) throw new Error('marée incomplète');
  return { from: times[from] as number, turns: turnsOf(points) };
}, 6 * HOUR);
const readState = (ctx: Asker, port: string) => reuse(ctx, `mer/${port}`, async () => {
  const t = Math.round(seconds() / HOUR) * HOUR;
  const [water, waves, ice] = await Promise.all((['water', 'waves', 'ice'] as const).map((kind) => orNull(readSea(kind, port, t)))) as [number | null, number | null, number | null];
  if (water === null && waves === null && ice === null) throw new Error('état de la mer absent');
  return { t, water: water === null ? null : water - 273.15, waves, ice };
}, HOUR);

/** Marée et état de la mer d'un port. L'état vaut seulement là où le modèle a un point. */
async function readPort(ctx: Asker, port: string) {
  const source = DELAYS[port]?.from ?? port;
  const [tide, state] = await Promise.all([NO_TIDE.has(port) ? null : orNull(readTide(ctx, source)), source === port ? orNull(readState(ctx, port)) : null]);
  return { turns: tide && tideAt(port, tide.data, seconds()), sea: state?.data ?? null };
}

/** Onde de tempête aux ports, toutes les 3 heures, sur 3 jours. Une heure manquante est refusée : la pire pourrait être celle-là. */
async function readSurge(ctx: Asker, port: string) {
  const run = (await shared(ctx, 'surcote', timesUrl(SURGE), 'xml', parseSnowRun, 10 * MINUTE)).data;
  if (seconds() - run > 36 * HOUR) throw new Error('calcul trop ancien');
  const times = surgeTimes(seconds());
  const copy = await kept(ctx, `onde2/${run}/${times[0]}`, async () => {
    const left = [...times.keys()];
    const list: { t: number; heights: Record<string, number | null> }[] = [];
    const work = async () => { for (let i = left.shift(); i !== undefined; i = left.shift()) { 
      const t = times[i] as number;
      const once = async () => surgesIn(parseTiff(await (await download(gridUrl(SURGE, run, t), 'image/tiff')).arrayBuffer()));
      list[i] = { t, heights: await once().catch(once) }; // une grille perdue sur 25 suffirait à tout refuser : second essai
    } };
    await Promise.all([work(), work(), work(), work(), work()]);
    return json(list, 200, 21600);
  });
  return surgeAt(port, await copy.json(), seconds());
}

/** Une source en panne ne bloque pas les autres. */
const orNull = <T>(reading: Promise<T>): Promise<T | null> => reading.catch(() => null);

// La vidéo d'une caméra va de Québec 511 au navigateur, seulement au toucher. Les séismes vont de Séismes Canada au navigateur, seulement à l'ouverture de leur onglet. Les bouées vont de l'Observatoire global du Saint-Laurent au navigateur, sur la page du fleuve.
// Cloudflare ajoute son script de statistiques aux pages ; il envoie ses mesures à notre propre adresse, /cdn-cgi/rum.
const HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; font-src 'self'; img-src 'self'; worker-src 'self'; media-src https://www.quebec511.info; connect-src 'self' https://www.earthquakescanada.nrcan.gc.ca https://erddap.ogsl.ca; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};
const page = (body: string, status = 200, scope = 'public') => new Response(body, { status, headers: { ...HEADERS, 'content-type': 'text/html; charset=utf-8', 'cache-control': status === 200 ? `${scope}, max-age=60` : 'no-store' } });
/** Réponse partie avant la fin de ses lectures : public/app.js la redemande avec une limite plus longue, `x-attendre`, puis complète ce qui manque. */
const partial = (response: Response, { patience }: Asker): Response => {
  if (!patience?.late) return response;
  response.headers.set('cache-control', 'no-store');
  response.headers.set('x-en-retard', '1');
  return response;
};
const pageOf = (ctx: Asker, body: string, status = 200, scope = 'public') => partial(page(ctx.patience?.late ? body.replace('<body>', '<body data-late>') : body, ctx.patience?.late ? 200 : status, scope), ctx);
const json = (value: unknown, status = 200, age = 60) => Response.json(value, { status, headers: { ...HEADERS, 'cache-control': status === 200 ? `public, max-age=${age}` : 'no-store' } });

/** `sure` : faux si les avis n'ont pas pu être vérifiés. Une liste sans avis ne veut alors rien dire. */
async function briefs(ctx: Asker, say: Say, places: Place[]): Promise<{ list: Brief[]; sure: boolean }> {
  const now = seconds();
  const alerts = orNull(readAlerts(ctx, say));
  let sure = true;
  const read = async (place: Place): Promise<Brief> => {
    const [city, all] = await Promise.all([orNull(readCity(ctx, place.station, say)), alerts]);
    const current = city && currentAt(city.data, place.at, now);
    const shown = current && (current.measured ? current.now : current.hour);
    const near = city?.data.hours[0];
    const alert = all ? alertsAt(all.data, place.at, now)[0] : null;
    return {
      slug: place.slug, name: place.name, temp: shown?.temp ?? null, sky: shown?.sky ?? near?.sky ?? null, condition: shown?.condition ?? near?.condition ?? null,
      alert: alert ? alertName(say, alert) : null,
    };
  };
  // Une ville illisible laisse sa ligne vide, et ses avis inconnus.
  const list = await Promise.all(places.map((place) => read(place).catch(() => { sure = false; return { slug: place.slug, name: place.name, temp: null, sky: null, condition: null, alert: null }; })));
  return { list, sure: sure && isChecked(await alerts, now) };
}
/** Tout ce que montre un lieu, à l'accueil comme sur sa page. */
async function readPlace(ctx: Asker, say: Say, place: Place) {
  const [city, alerts, quality, falls, pours, roads, water, observed] = await Promise.all([orNull(readCity(ctx, place.station, say)), orNull(readAlerts(ctx, say)), orNull(readQuality(ctx, place, say)), orNull(readFalls(ctx, place)), orNull(readPours(ctx, place)),
    readRoads(ctx, say).then((roads) => roadsAt(roads, place.at, seconds())).catch(() => roadsAt({ segments: null, events: null, works: null, cameras: null }, place.at, seconds())),
    readWater(ctx, say, place).catch((): Water => ({ stations: null, zone: null, port: portNear(place.at), stationsAt: null, marine: false, marineAt: null })), orNull(readObserved(ctx, place))]);
  return { city, alerts, quality, roads, water, observed, falls, pours };
}
async function here(ctx: Asker, say: Say, place: Place) {
  const { city, alerts, quality, roads, water, observed, falls, pours } = await readPlace(ctx, say, place);
  return hereBlock(say, place, city, alerts, seconds(), quality, roads, water, observed, falls, pours);
}
const lieux = (say: Say, { list, sure }: Awaited<ReturnType<typeof briefs>>) => json({ sure, rows: list.map((brief) => briefRow(say, brief).text) });
const placesOf = (list: string[]) => list.slice(0, MOST).map(placeOf).filter((place) => place !== null);

async function radarTile(ctx: Asker, t: number, spot: [number, number] | null, run: number | null): Promise<Response> {
  if (spot && (spot[0] >= GRID.columns || spot[1] >= GRID.rows)) return json({ error: 'Introuvable.' }, 404);
  // Seules les heures publiées sont lues : personne ne peut remplir le cache d'adresses inventées.
  const offered = run ? isOffered((await readRun(ctx)).data, run, t) : (await readTimes(ctx)).data.includes(t);
  if (!offered) return json({ error: 'Heure non offerte.' }, 404);
  return kept(ctx, `radar/${run ?? 'vu'}/${t}/${spot?.join('/') ?? 'tout'}`, async () => new Response((await download(tileUrl(t, spot, run), 'image/png')).body, {
    headers: { ...HEADERS, 'content-type': 'image/png', 'cache-control': 'public, max-age=7200, immutable' },
  }));
}

/** Dernière image que le satellite et le réseau de foudre ont tous les deux. */
const readSatellite = async (ctx: Asker) => Math.min(...(await Promise.all([shared(ctx, 'satellite', SATELLITE_URL, 'xml', lastTime, 3 * MINUTE), shared(ctx, 'foudre', FLASHES_URL, 'xml', lastTime, 3 * MINUTE)])).map(({ data }) => data));
async function satelliteImage(ctx: Asker, kind: 'nuages' | 'foudre', t: number, north: boolean): Promise<Response> {
  if (!isSeen(await readSatellite(ctx), t)) return json({ error: 'Heure non offerte.' }, 404);
  const type = kind === 'nuages' ? 'image/jpeg' : 'image/png';
  return kept(ctx, `satellite/${north ? 'nord/' : ''}${kind}/${t}`, async () => new Response((await download(satelliteUrl(kind, t, north), type)).body, { headers: { ...HEADERS, 'content-type': type, 'cache-control': 'public, max-age=14400, immutable' } }));
}

/** Prix du matin. Avant leur publication, ceux de la veille servent, avec leur date. */
async function readGas(ctx: Asker) {
  const day = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', dateStyle: 'short' }).format(t * 1000);
  return reuse(ctx, 'essence', async () => {
    for (const date of [day(seconds()), day(seconds() - 24 * HOUR)]) {
      const list = await orNull(download(gasUrl(date), 'json').then(async (response) => parseGas(await response.text())));
      if (list) return { date, list };
    }
    throw new Error('prix absents');
  }, 60 * MINUTE);
}
async function energy(ctx: Asker) {
  const [gas, sites] = await Promise.all([orNull(readGas(ctx)), orNull(shared(ctx, 'bornes', CHARGERS_URL, 'csv', parseChargers, 12 * 60 * MINUTE))]);
  if (!gas && !sites) throw new Error('essence et bornes absentes');
  const recent = gas && seconds() - Date.parse(`${gas.data.date}T12:00:00Z`) / 1000 < 3 * 24 * HOUR ? gas.data : null; // un vieux prix ne sert plus
  return { date: recent?.date ?? null, gas: recent?.list ?? null, sites: sites?.data ?? null };
}

async function windGrid(ctx: Asker, run: number, t: number): Promise<Response> {
  if (!isBlowing((await readWinds(ctx)).data, run, t)) return json({ error: 'Heure non offerte.' }, 404);
  return kept(ctx, `vent2/${run}/${t}`, async () => {
    const [speeds, directions] = await Promise.all((['Speed', 'Dir'] as const).map(async (kind) => parseTiff(await (await download(windUrl(kind, run, t), 'image/tiff')).arrayBuffer()))) as [Float32Array, Float32Array];
    return new Response(packWind(speeds, directions), { headers: { ...HEADERS, 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=21600, immutable' } });
  });
}

async function smokeGrid(ctx: Asker, run: number, t: number): Promise<Response> {
  if (!isBlowing((await readSmoke(ctx)).data, run, t, SMOKE_EVERY)) return json({ error: 'Heure non offerte.' }, 404);
  return kept(ctx, `fumee2/${run}/${t}`, async () => new Response(packSmoke(parseTiff(await (await download(smokeUrl(run, t), 'image/tiff')).arrayBuffer())), {
    headers: { ...HEADERS, 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=21600, immutable' },
  }));
}

async function skyGrid(ctx: Asker, kind: SkyKind, run: number, t: number): Promise<Response> {
  if (!isBlowing((await readSky(ctx, kind)).data, run, t)) return json({ error: 'Heure non offerte.' }, 404);
  return kept(ctx, `ciel2/${kind}/${run}/${t}`, async () => new Response(packSky(kind, parseTiff(await (await download(skyUrl(kind, run, t), 'image/tiff')).arrayBuffer())), {
    headers: { ...HEADERS, 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=21600, immutable' },
  }));
}

async function readSnow(ctx: Asker): Promise<Plan> {
  const run = (model: Model) => shared(ctx, `neige/${model}`, snowTimesUrl(model), 'xml', parseSnowRun, 10 * MINUTE);
  const [fine, wide] = await Promise.all([run('fin'), orNull(run('mondial'))]);
  return planNow(fine.data, wide?.data ?? null, seconds());
}
const GRID_HEADERS = { ...HEADERS, 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=21600, immutable' };
/** Total d'un modèle, gardé à part : plusieurs heures de la carte s'en servent. */
const readTotal = async (ctx: Asker, model: Model, run: number, t: number, fall: Fall = 'neige') => new Float32Array(await (await kept(ctx, `${fall}/cumul2/${model}/${run}/${t}`, async () => new Response(
  (model === 'mondial' ? smooth : (values: Float32Array) => values)(checkSnow(parseTiff(await (await download((fall === 'neige' ? snowUrl : rainTotalUrl)(model, run, t), 'image/tiff')).arrayBuffer()))).buffer as ArrayBuffer, { headers: GRID_HEADERS }))).arrayBuffer());
const snowGrid = (ctx: Asker, plan: Plan, t: number) => kept(ctx, `neige/grille2/${keyOf(plan)}/${t}`, async () => new Response(
  packSnow(await Promise.all(partsOf(plan, t).map(async ({ model, run, t: at, sign }) => ({ values: await readTotal(ctx, model, run, at), sign })))), { headers: GRID_HEADERS }));
/** Neige à venir en un lieu : [heure, cm depuis `from`]. Toutes les 12 heures pendant 3 jours, puis chaque soir. */
async function snowHere(ctx: Asker, { at }: Place) {
  const plan = await readSnow(ctx);
  const times = stepsOf(plan).filter((t) => t - plan.from <= 72 * HOUR || t % (24 * HOUR) === 0);
  const steps = await Promise.all(times.map(async (t) => [t, snowAt(new Uint8Array(await (await snowGrid(ctx, plan, t)).arrayBuffer()), ...at)] as [number, number]));
  return { from: plan.from, fineUntil: plan.fine + MODELS.fin.reach, steps };
}

/** Neige et pluie de chaque jour, lues une fois pour tous les lieux. */
/** Tendance de tous les lieux à la fois : le calcul change une fois par jour. Pendant qu'un nouveau calcul se lit, l'ancien sert encore. Une grille perdue laisse un trou ; plus de dix, et la lecture échoue. */
async function readFortnight(ctx: Asker, { slug }: Place): Promise<Trend> {
  const { data: { run, data } } = await reuse(ctx, 'quatorze4', async () => {
    const run = (await shared(unhurried(ctx), 'tendance', RUNS_URL, 'xml', parseMidnight, 60 * MINUTE)).data;
    const points = slugs().map((one) => (placeOf(one) as Place).at);
    const tasks = TRENDS.flatMap((layer) => daysOf(layer).map((day) => ({ layer, day })));
    const values = Object.fromEntries(TRENDS.map((layer) => [layer, []])) as unknown as Record<Layer, (number[] | null)[]>;
    let lost = 0;
    const work = async () => { for (let task = tasks.shift(); task; task = tasks.shift()) {
      const { layer, day } = task;
      const once = async () => readTrend(await (await download(trendUrl(layer, run, day), 'image/tiff')).arrayBuffer(), layer, points);
      values[layer][day] = await once().catch(once).catch(() => { lost += 1; return null; });
      if (lost > 10) throw new Error('tendance incomplète');
    } };
    await Promise.all(Array.from({ length: 6 }, work));
    return { run, data: values };
  }, 6 * HOUR);
  const i = slugs().indexOf(slug);
  return { run, values: Object.fromEntries(TRENDS.map((layer) => [layer, data[layer].map((all) => all?.[i] ?? null)])) as Trend['values'] };
}
async function readFalls(ctx: Asker, { slug }: Place): Promise<Falls> {
  const { data } = await reuse(ctx, 'quantites2', async () => {
    const whole = unhurried(ctx);
    const plan = await readSnow(whole);
    const ends = endsOf(plan.from);
    const points = slugs().map((one) => (placeOf(one) as Place).at);
    const last = plan.wide ? plan.wide + MODELS.mondial.reach : plan.fine + MODELS.fin.reach;
    const total = (fall: Fall, t: number) => (t > last ? null : Promise.all(partsOf(plan, t).map(async ({ model, run, t: at, sign }) => sample(await readTotal(whole, model, run, at, fall), points, [-1, 3000]).map((v) => v * sign)))
      .then((parts) => points.map((_, i) => Math.round(parts.reduce((sum, part) => sum + (part[i] as number), 0) * 10) / 10)));
    const all = (fall: Fall) => orNull(Promise.all(ends.map((t) => total(fall, t))));
    const [neige, pluie] = await Promise.all([all('neige'), all('pluie')]);
    if (!neige && !pluie) throw new Error('quantités absentes');
    return { from: plan.from, ends, neige, pluie } as { from: number; ends: number[]; neige: ((number | null)[] | null)[] | null; pluie: ((number | null)[] | null)[] | null };
  }, 60 * MINUTE);
  const i = slugs().indexOf(slug);
  const here = (totals: ((number | null)[] | null)[] | null) => daily(data.ends.map((_, day) => { const v = totals?.[day]?.[i]; return typeof v === 'number' && Number.isFinite(v) ? v : null; }));
  return { from: data.from, ends: data.ends, neige: here(data.neige), pluie: here(data.pluie) };
}

/** Neige et pluie de chaque heure, lues une fois pour tous les lieux. Une heure perdue reste inconnue ; plus de six, et la lecture échoue. */
async function readPours(ctx: Asker, { slug }: Place): Promise<Pours> {
  const { data } = await reuse(ctx, 'heures', async () => {
    const run = (await shared(unhurried(ctx), 'neige/fin', snowTimesUrl('fin'), 'xml', parseSnowRun, 10 * MINUTE)).data;
    const points = slugs().map((one) => (placeOf(one) as Place).at);
    const times = momentsOf(run, seconds());
    if (times.length < 2) throw new Error('calcul trop ancien');
    const totals: Record<Total, ((number | null)[] | null)[]> = { tout: [], neige: [] };
    const tasks = times.flatMap((t, i) => TOTALS.map((total) => ({ total, t, i })));
    let lost = 0;
    const work = async () => { for (let task = tasks.shift(); task; task = tasks.shift()) {
      const { total, t, i } = task;
      const once = async () => (t === run ? points.map(() => 0) : await (await kept(ctx, `heure/${total}/${run}/${t}`, async () => json(totalsAt(await (await download(totalUrl(total, run, t), 'image/tiff')).arrayBuffer(), points), 200, 21600))).json() as (number | null)[]);
      totals[total][i] = await once().catch(once).catch(() => { lost += 1; return null; });
      if (lost > 6) throw new Error('quantités par heure incomplètes');
    } };
    await Promise.all(Array.from({ length: 6 }, work));
    return { times, totals };
  }, 60 * MINUTE);
  const i = slugs().indexOf(slug);
  const here = (total: Total) => data.times.map((_, hour) => data.totals[total][hour]?.[i] ?? null);
  return poursOf(data.times, here('tout'), here('neige'));
}

/** Un modèle, lu une fois par calcul pour tous les lieux. */
async function readRival(ctx: Asker, rival: Rival, days: number[], slug: string): Promise<Compared> {
  const run = (await shared(ctx, `modele/${rival}`, rivalTimesUrl(rival), 'xml', parseSnowRun, 10 * MINUTE)).data;
  if (seconds() - run > 36 * HOUR) throw new Error('calcul trop ancien');
  const copy = await kept(ctx, `modele2/${rival}/${run}/${days[0]}`, async () => {
    const points = slugs().map((one) => (placeOf(one) as Place).at);
    const values = await Promise.all(days.map(async (t) => (t > run + RIVALS[rival].reach ? null : sample(parseTiff(await (await download(rivalUrl(rival, run, t), 'image/tiff')).arrayBuffer()), points))));
    return json(values, 200, 21600);
  });
  const at = slugs().indexOf(slug);
  const temps = (await copy.json() as ((number | null)[] | null)[]).map((values) => values?.[at] ?? null);
  return { rival, run, temps, rains: await orNull(readRain(ctx, rival, days, at)) };
}
/** Précipitations du même modèle. En panne, les températures restent. */
async function readRain(ctx: Asker, rival: Rival, days: number[], at: number): Promise<(number | null)[] | null> {
  const { rain, reach } = RIVALS[rival];
  if (!rain) return null;
  const run = (await shared(ctx, `pluie/${rival}`, timesUrl(rain), 'xml', parseSnowRun, 10 * MINUTE)).data;
  if (seconds() - run > 36 * HOUR) throw new Error('calcul trop ancien');
  const copy = await kept(ctx, `pluie2/${rival}/${run}/${days[0]}`, async () => {
    const points = slugs().map((one) => (placeOf(one) as Place).at);
    // Au début du calcul, le total vaut zéro. Le premier jour ne commence jamais avant le dernier calcul.
    return json(await Promise.all(mornings(days).map(async (t) => (t > run + reach || t < run ? null : t === run ? points.map(() => 0) : sample(parseTiff(await (await download(rainUrl(rain, run, t), 'image/tiff')).arrayBuffer()), points, [-1, 3000])))), 200, 21600);
  });
  return perDay((await copy.json() as ((number | null)[] | null)[]).map((values) => values?.[at] ?? null));
}
const readGround = (ctx: Asker) => reuse(ctx, 'sol', async () => {
  const t = groundTime(seconds());
  const [today, yesterday] = await Promise.all([t, t - 24 * HOUR].map(async (hour) => (await download(groundUrl(hour), 'json')).text())) as [string, string];
  return parseGround(today, yesterday);
}, 60 * MINUTE);
/** Une copie de plus d'un jour ne sert plus. */
const known = async <T>(copy: Promise<Copy<T>>) => { const read = await orNull(copy); return read && seconds() - read.at < 24 * HOUR ? read.data : null; };
async function readCurious(ctx: Asker, say: Say, place: Place): Promise<Curious> {
  const now = seconds();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zoneOf(place.at), dateStyle: 'short' }).format(now * 1000).slice(5);
  const days = afternoons(now);
  const [records, snowRecords, ground, city, ...models] = await Promise.all([
    known(shared(ctx, `records/${day}`, recordsUrl('temperature', day), 'json', parseRecords, 12 * 60 * MINUTE)), known(shared(ctx, `records-neige/${day}`, recordsUrl('snowfall', day), 'json', parseSnowRecords, 12 * 60 * MINUTE)),
    known(readGround(ctx)), orNull(readCity(ctx, place.station, say)),
    ...(Object.keys(RIVALS) as Rival[]).map((rival) => orNull(readRival(ctx, rival, days, place.slug))),
  ]);
  return { records, snowRecords, ground, days, high: city && now - city.data.issued < 24 * HOUR ? city.data.days[0]?.day?.temp ?? null : null, models: models.filter((one) => one !== null) };
}
async function readNight(ctx: Asker, { at }: Place): Promise<NightSky> {
  const now = seconds();
  const kp = await known(shared(ctx, 'kp', KP_URL, 'json', parseKp, 60 * MINUTE));
  const night = nightAt(now, at);
  const cloudy = (times: number[]) => Promise.all(times.map((t) => orNull(cloudsAt(ctx, at, t))));
  const [clouds, auroraClouds] = await Promise.all([cloudy(night ? cloudHours(night) : []), cloudy((kp ? nightsOf(kp, at, now) : []).map(({ t }) => t))]);
  return { kp, clouds, auroraClouds };
}
/** Une lecture pour toutes les montagnes : les grilles servent aussi à la carte. */
const readSki = (asker: Asker) => reuse(asker, `ski3/${MOUNTAINS.length}`, async (): Promise<Ski> => {
  const ctx = unhurried(asker);
  const now = seconds();
  const t = skiHour(now);
  const bytes = async (grid: Response) => { if (!grid.ok) throw new Error('grille refusée'); return new Uint8Array(await grid.arrayBuffer()); };
  const each = <T>(read: (at: Point) => T) => MOUNTAINS.map(({ at }) => read(at));
  const plan = await orNull(readSnow(ctx));
  const { soon, later } = skiSteps(plan ? stepsOf(plan) : [], now);
  const snow = async (step: number | null) => { if (!plan || step === null) return null; const grid = await bytes(await snowGrid(ctx, plan, step)); return each((at) => snowAt(grid, ...at)); };
  const [temps, winds, snowSoon, snowLater, ground] = await Promise.all([
    orNull((async () => { const { run } = (await readSky(ctx, 'temperature')).data; const grid = await bytes(await skyGrid(ctx, 'temperature', run, t)); return each((at) => skyAt('temperature', grid, ...at)); })()),
    orNull((async () => { const { run } = (await readWinds(ctx)).data; const grid = new Int8Array((await bytes(await windGrid(ctx, run, t))).buffer); return each((at) => Math.hypot(...windAt(grid, ...at))); })()),
    orNull(snow(soon)), orNull(snow(later)), known(readGround(ctx)),
  ]);
  if (!temps && !winds && !snowSoon) throw new Error('météo des montagnes absente');
  return { t, temps, winds, soon, later, snowSoon, snowLater, ground };
}, 20 * MINUTE);
/** Nuages prévus en un lieu. Au-delà des 48 heures du modèle : inconnus. */
async function cloudsAt(ctx: Asker, at: Point, t: number): Promise<number | null> {
  const { run, times } = (await readSky(ctx, 'nuages')).data;
  const hour = Math.round(t / HOUR) * HOUR;
  if (!times.includes(hour)) return null;
  const grid = await skyGrid(ctx, 'nuages', run, hour);
  return grid.ok ? skyAt('nuages', new Uint8Array(await grid.arrayBuffer()), ...at) : null;
}
/** La météo des montagnes et les pistes ouvertes. Sans les pistes, la météo sert quand même. */
async function readSlopes(env: Env, ctx: Asker): Promise<Ski> {
  const [ski, runs] = await Promise.all([readSki(ctx), orNull(reuse(ctx, 'pistes', () => runsOf(env.HISTORY, seconds()), 5 * MINUTE))]);
  return { ...ski.data, runs: runs?.data ?? {} };
}

async function seaGrid(ctx: Asker, kind: SeaKind, run: number, t: number): Promise<Response> {
  if (!isBlowing((await readForecast(ctx, kind)).data, run, t)) return json({ error: 'Heure non offerte.' }, 404);
  return kept(ctx, `mer/${kind}/${run}/${t}`, async () => {
    const grids = await Promise.all(seaUrls(kind, run, t).map(async (url) => parseTiff(await (await download(url, 'image/tiff')).arrayBuffer(), SEA.cols, SEA.rows)));
    return new Response(packSea(kind, grids), { headers: { ...HEADERS, 'content-type': 'application/octet-stream', 'cache-control': 'public, max-age=21600, immutable' } });
  });
}

const readRecent = (env: Env, ctx: Asker) => reuse(ctx, 'recent48', () => recentOf(env.HISTORY, seconds()), 15 * MINUTE);
/** Serveur MCP, sur les mêmes copies que le site. Un par demande : `ctx` n'appartient qu'à elle. */
async function assistant(request: Request, env: Env, ctx: Asker, origin: string): Promise<Response> {
  const { success } = await env.MCP_LIMIT.limit({ key: visitorOf(request.headers.get('cf-connecting-ip')) });
  if (!success) return Response.json({ error: 'Trop de demandes. Réessaie dans une minute.' }, { status: 429, headers: { 'retry-after': '60', 'cache-control': 'no-store' } });
  const say = SAY.fr;
  const { createMcp } = await import('./mcp.ts'); // sa bibliothèque est lourde : les pages ne l'attendent pas
  const handler = createMcp({
    city: (place) => orNull(readCity(ctx, place.station, say)),
    observed: (place) => readObserved(ctx, place),
    air: (place) => readQuality(ctx, place, say),
    alerts: () => orNull(readAlerts(ctx, say)), fires: () => readFires(ctx), tide: (port) => readPort(ctx, port), roads: () => readRoads(ctx, say),
    marine: () => orNull(readMarine(ctx, say)), buoys: () => orNull(readBuoys(ctx)), stations: () => orNull(readStations(ctx)), snow: (place) => orNull(snowHere(ctx, place)), energy: () => orNull(energy(ctx)), curious: (place) => readCurious(ctx, say, place), night: (place) => readNight(ctx, place),
    past: (place, from, to, hourly) => orNull(reuse(ctx, `passe/${place.slug}/${from}/${to}/${hourly ? 'heure' : 'jour'}`, () => pastOf(env.HISTORY, place.at, from, to, hourly), 10 * MINUTE)),
    recent: () => orNull(readRecent(env, ctx)),
  }, origin);
  const response = await handler.fetch(request);
  const headers = new Headers(response.headers);
  headers.set('cache-control', 'no-store');
  headers.set('x-content-type-options', 'nosniff');
  return new Response(response.body, { status: response.status, headers });
}

async function route(request: Request, env: Env, ctx: Asker): Promise<Response> {
  const { pathname: asked, searchParams, origin } = new URL(request.url);
  const { say, path: pathname } = languageOf(asked);
  if (asked === '/mcp') return assistant(request, env, ctx, origin);
  // Le navigateur envoie la liste des bouées lue à la source. Elle sert à cette réponse seulement : rien n'est gardé, car elle pourrait être inventée.
  if (pathname === '/api/bouees' && request.method === 'POST') {
    const size = Number(request.headers.get('content-length') ?? Infinity);
    return size <= 20_000 ? json(buoysBlock(say, parseBuoys(await request.text()), seconds()).text, 200, 0) : json({ error: 'Liste trop longue.' }, 413);
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Méthode refusée.' }, 405);
  // Une seule adresse par page : sans barre à la fin ni majuscules.
  const tidy = asked.toLowerCase().replace(/(?<=.)\/+$/, '');
  if (tidy !== asked && !asked.startsWith('/api/')) return Response.redirect(`${origin}${tidy}${new URL(request.url).search}`, 308);
  // Aucune source ne retient une page : après une seconde, elle part avec ce qu'elle a.
  // Le navigateur redemande ce qui manque avec une limite de plus en plus longue (ms) : la source la plus lente ne retient pas les autres.
  const wait = Number(request.headers.get('x-attendre'));
  const quick: Asker = wait >= 1000 ? hurried(ctx, Math.min(wait, 30_000)) : hurried(ctx);
  if (pathname === '/') {
    const { longitude, latitude, city } = request.cf ?? {};
    const place = guess(longitude, latitude, city);
    const [cities, block] = await Promise.all([briefs(quick, say, placesOf(MAIN)), place && here(quick, say, place)]);
    return pageOf(quick, homePage(say, origin, cities.list, cities.sure, place && block && { slug: place.slug, block }), 200, 'private'); // propre à chaque visiteur
  }
  if (pathname.startsWith('/api/ici/')) {
    const place = placeOf(pathname.slice('/api/ici/'.length));
    return place ? partial(json((await here(quick, say, place)).text), quick) : json({ error: 'Lieu inconnu.' }, 404);
  }
  if (pathname.startsWith('/api/quatorze/')) {
    const place = placeOf(pathname.slice('/api/quatorze/'.length));
    if (!place) return json({ error: 'Lieu inconnu.' }, 404);
    const soon = hurried(ctx, 8000); // sans les quantités, le graphique part quand même
    // Source lente : la réponse part à temps et la lecture finit derrière. La page redemande.
    const [city, trend, falls] = await Promise.all([orNull(readCity(soon, place.station, say)), orNull(readFortnight(soon, place)), orNull(readFalls(soon, place))]);
    const block = fortnightBlock(say, place, city?.data ?? null, trend, seconds(), falls);
    return partial(block ? json(block.text, 200, 600) : json({ error: 'Tendance absente.' }, 503), soon);
  }
  if (pathname.startsWith('/api/coulee/')) {
    const place = placeOf(pathname.slice('/api/coulee/'.length));
    if (!place) return json({ error: 'Lieu inconnu.' }, 404);
    const soon = hurried(ctx, 8000);
    const [city, trend] = await Promise.all([orNull(readCity(soon, place.station, say)), orNull(readFortnight(soon, place))]); // l'un des deux suffit
    const block = sapBlock(say, place, city?.data ?? null, trend, seconds());
    return partial(block ? json(block.text, 200, 600) : json({ error: 'Prévision absente.' }, 503), soon);
  }
  if (pathname.startsWith('/api/patinoire/')) {
    const place = placeOf(pathname.slice('/api/patinoire/'.length));
    if (!place) return json({ error: 'Lieu inconnu.' }, 404);
    const soon = hurried(ctx, 8000);
    const [city, trend] = await Promise.all([orNull(readCity(soon, place.station, say)), orNull(readFortnight(soon, place))]); // l'un des deux suffit
    const block = rinkBlock(say, place, city?.data ?? null, trend, seconds());
    return partial(block ? json(block.text, 200, 600) : json({ error: 'Prévision absente.' }, 503), soon);
  }
  if (pathname.startsWith('/api/curieux/')) {
    const place = placeOf(pathname.slice('/api/curieux/'.length));
    if (!place) return json({ error: 'Lieu inconnu.' }, 404);
    return kept(ctx, `curieux/${say.tag}/${place.slug}`, async () => json(curiousBlock(say, place, await readCurious(ctx, say, place), seconds()).text, 200, 600));
  }
  if (pathname.startsWith('/api/derniers/')) {
    const place = placeOf(pathname.slice('/api/derniers/'.length));
    if (!place) return json({ error: 'Lieu inconnu.' }, 404);
    const [week, pressures, recent] = await Promise.all([reuse(ctx, `derniers3/${dayOf(seconds())}`, () => weekOf(env.HISTORY, seconds()), 60 * MINUTE), orNull(reuse(ctx, 'pression48', () => pressuresOf(env.HISTORY, seconds()), 15 * MINUTE)), orNull(readRecent(env, ctx))]);
    return json(recentBlock(say, place, recent?.data ?? null, seconds()).text + weekBlock(say, place, week.data, seconds()).text + pressureBlock(say, place, pressures?.data ?? null, seconds()).text, 200, 600);
  }
  if (pathname.startsWith('/api/tombe/')) { // lu par meteobsp.org
    const place = placeOf(pathname.slice('/api/tombe/'.length));
    if (!place) return json({ error: 'Lieu inconnu.' }, 404);
    return json({ stations: fallenAround(place.at, (await readRecent(env, ctx)).data, seconds()) }, 200, 600);
  }
  if (pathname.startsWith('/api/soir/')) {
    const place = placeOf(pathname.slice('/api/soir/'.length));
    if (!place) return json({ error: 'Lieu inconnu.' }, 404);
    return kept(ctx, `soir/${say.tag}/${place.slug}`, async () => json(nightBlock(say, place, await readNight(ctx, place), seconds()).text, 200, 600));
  }
  if (pathname === '/api/ski') return json(skiMarks(say, await readSlopes(env, ctx), seconds()), 200, 300);
  if (pathname.startsWith('/api/ski/')) {
    const place = placeOf(pathname.slice('/api/ski/'.length));
    return place ? json(skiBlock(say, place.at, await readSlopes(env, ctx), seconds()).text, 200, 300) : json({ error: 'Lieu inconnu.' }, 404);
  }
  if (pathname === SKI_PATH) {
    const known = await orNull(readSlopes(env, quick));
    return pageOf(quick, safe(() => skiPage(say, origin, known, seconds()), () => skiPage(say, origin, null, seconds())));
  }
  if (pathname === '/recherche') {
    const query = (searchParams.get('q') ?? '').slice(0, 80);
    const found = find(slugs().map((slug) => placeOf(slug) as Place), query, 20);
    return found.length === 1 && found[0] ? Response.redirect(`${origin}${say.base}/${found[0].slug}`, 302) : page(searchPage(say, origin, query, found));
  }
  if (pathname === '/api/lieux') return partial(lieux(say, await briefs(quick, say, placesOf((searchParams.get('v') ?? '').split(',')))), quick);
  if (pathname === '/api/radar') {
    const [seen, run] = await Promise.all([readTimes(ctx), orNull(readRun(ctx))]);
    // Une vieille extrapolation annoncerait des heures déjà passées.
    const next = run && seconds() - run.data < 30 * MINUTE ? { run: run.data, times: nextTimes(run.data) } : null;
    return json({ seen: seen.data, next });
  }
  if (pathname.startsWith('/api/radar/portee/')) {
    const place = placeOf(pathname.slice('/api/radar/portee/'.length));
    return place ? json((await shared(ctx, `portee/${place.slug}`, coverUrl(place.at), 'json', parseCover, 24 * 60 * MINUTE)).data, 200, 3600) : json({ error: 'Lieu inconnu.' }, 404);
  }
  const [, run, t, column, row] = /^\/api\/radar\/(?:prevu\/(\d{10})\/)?(\d{10})\/(?:(\d)\/(\d)|tout)\.png$/.exec(pathname) ?? [];
  if (t) return radarTile(ctx, Number(t), column ? [Number(column), Number(row)] : null, run ? Number(run) : null);
  if (pathname === '/api/satellite') return json({ times: satelliteTimes(await readSatellite(ctx)) });
  const [, up, shot, picture] = /^\/api\/satellite\/(nord\/)?(nuages|foudre)\/(\d{10})\.(?:jpg|png)$/.exec(pathname) ?? [];
  if (picture) return satelliteImage(ctx, shot as 'nuages' | 'foudre', Number(picture), up !== undefined);
  if (pathname === '/api/essence') return kept(ctx, 'carte/essence', async () => json(await energy(ctx), 200, 900));
  if (pathname === '/api/vent') return json((await readWinds(ctx)).data, 200, 300);
  const [, blown, hour] = /^\/api\/vent\/(\d{10})\/(\d{10})\.bin$/.exec(pathname) ?? [];
  if (hour) return windGrid(ctx, Number(blown), Number(hour));
  const [, layer = '', computed, moment] = /^\/api\/fleuve\/(\w+)(?:\/(\d{10})\/(\d{10})\.bin)?$/.exec(pathname) ?? [];
  if (isSea(layer)) return moment ? seaGrid(ctx, layer, Number(computed), Number(moment)) : json((await readForecast(ctx, layer)).data, 200, 300);
  if (pathname === '/api/neige') {
    const plan = await readSnow(ctx);
    return json({ run: plan.from, key: keyOf(plan), times: stepsOf(plan) }, 200, 300);
  }
  const [, snowKey = '', snowTime] = /^\/api\/neige\/([\d-]+)\/(\d{10})\.bin$/.exec(pathname) ?? [];
  const plan = planFrom(snowKey);
  if (plan) return isPlanned(plan, await readSnow(ctx), Number(snowTime)) ? snowGrid(ctx, plan, Number(snowTime)) : json({ error: 'Heure non offerte.' }, 404);
  const [, sky = '', skyRun, skyHour] = /^\/api\/ciel\/(\w+)(?:\/(\d{10})\/(\d{10})\.bin)?$/.exec(pathname) ?? [];
  if (isSky(sky)) return skyHour ? skyGrid(ctx, sky, Number(skyRun), Number(skyHour)) : json((await readSky(ctx, sky)).data, 200, 300);
  if (pathname === '/api/aurores') return json((await shared(ctx, 'aurores', AURORA_URL, 'json', parseAurora, 5 * MINUTE)).data, 200, 120);
  if (pathname === '/api/fumee') return json((await readSmoke(ctx)).data, 200, 300);
  const [, smoked, smokedAt] = /^\/api\/fumee\/(\d{10})\/(\d{10})\.bin$/.exec(pathname) ?? [];
  if (smokedAt) return smokeGrid(ctx, Number(smoked), Number(smokedAt));
  if (pathname === '/api/feux') return kept(ctx, `carte/feux/${say.tag}`, async () => json(firesMap(say, await readFires(ctx), seconds()), 200, 300));
  if (pathname === '/api/pannes') {
    const known = outagesMap(say, (await readOutages(ctx)).data, seconds());
    return known ? json(known, 200, 120) : json({ error: 'Liste des pannes trop vieille.' }, 503);
  }
  if (pathname.startsWith('/api/pannes/')) {
    const place = placeOf(pathname.slice('/api/pannes/'.length));
    return place ? json(outagesBlock(say, place, (await orNull(readOutages(ctx)))?.data ?? null, seconds()).text, 200, 120) : json({ error: 'Lieu inconnu.' }, 404);
  }
  if (pathname.startsWith('/api/avalanches/')) {
    const place = placeOf(pathname.slice('/api/avalanches/'.length));
    if (!place || !hasAvalanches(place.at, seconds())) return json({ error: 'Lieu inconnu.' }, 404);
    return json(avalancheBlock(say, (await orNull(readAvalanche(ctx)))?.data ?? null, seconds()).text, 200, 120);
  }
  if (pathname.startsWith('/api/metro/')) {
    const place = placeOf(pathname.slice('/api/metro/'.length));
    if (!place || !hasTransit(place.at)) return json({ error: 'Lieu inconnu.' }, 404);
    const [rem, metro] = await Promise.all([orNull(readRem(ctx)), readMetro(ctx, env.STM_KEY)]);
    return json(transitBlock(say, rem?.data ?? null, rem?.at ?? 0, seconds(), metro).text, 200, 60);
  }
  if (pathname === HELPERS_PATH) return page(helpersPage(say, origin));
  if (pathname === INSTALL_PATH) return page(installPage(say, origin));
  if (pathname === '/fleuve') {
    const marine = await orNull(readMarine(quick, say));
    return pageOf(quick, safe(() => riverPage(say, origin, marine, searchParams.get('port'), seconds()), () => riverPage(say, origin, null, searchParams.get('port'), seconds())));
  }
  if (pathname === '/api/routes') return kept(ctx, `carte/routes/${say.tag}`, async () => json(roadsMap(say, await readRoads(ctx, say, true), seconds()), 200, 120));
  if (pathname === '/api/eau') return kept(ctx, `carte/eau/${say.tag}`, async () => json(waterMap(say, await readStations(ctx), seconds()), 200, 300));
  if (pathname.startsWith('/api/maree/')) {
    const port = pathname.slice('/api/maree/'.length);
    if (!Object.hasOwn(PORTS, port)) return json({ error: 'Lieu inconnu.' }, 404);
    const { turns, sea } = await readPort(ctx, port);
    return json(tideBlock(say, port, turns, sea, seconds()).text);
  }
  if (pathname.startsWith('/api/surcote/')) {
    const port = pathname.slice('/api/surcote/'.length);
    if (!Object.hasOwn(PORTS, port)) return json({ error: 'Lieu inconnu.' }, 404);
    const surge = await readSurge(ctx, port).catch((error: unknown) => { console.error(JSON.stringify({ message: 'onde de tempête illisible', error: String(error) })); return null; });
    return json(surgeBlock(say, port, surge, seconds()).text, 200, surge ? 300 : 30);
  }
  if (pathname === '/sitemap.xml') {
    const urls = ['', '/en', '/es', '/ar'].flatMap((base) => [base || '/', `${base}/fleuve`, `${base}${SKI_PATH}`, `${base}${HELPERS_PATH}`, `${base}${INSTALL_PATH}`, ...slugs().map((slug) => `${base}/${slug}`)]).map((path) => `<url><loc>${origin}${path}</loc></url>`).join('');
    return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, { headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=86400' } });
  }
  const place = placeOf(pathname.slice(1));
  if (!place) return page(messagePage(say, origin, say('Page introuvable'), say('Cherche ta ville ou ton village.')), 404);
  const { city, alerts, quality, roads, water, observed, falls, pours } = await readPlace(quick, say, place);
  return pageOf(quick, cityPage(say, origin, place, city, alerts, seconds(), quality, roads, water, observed, falls, pours), city ? 200 : 503);
}

const HOME = 'meteosimple.org';
export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    // Une seule adresse : sans www, et chiffrée.
    if (url.hostname === `www.${HOME}` || (url.hostname === HOME && url.protocol === 'http:')) {
      return Response.redirect(`https://${HOME}${url.pathname}${url.search}`, 308);
    }
    try {
      return await route(request, env, ctx);
    } catch (error) {
      console.error(JSON.stringify({ message: 'demande en échec', path: url.pathname, error: message(error) }));
      return json({ error: 'Source indisponible pour le moment.' }, 502);
    }
  },
  async scheduled(_event, env) {
    const read = (type: string) => async (url: string) => (await download(url, type)).text();
    const done = await Promise.allSettled([collect(env.HISTORY, seconds(), read('json')), collectRuns(env.HISTORY, seconds(), read('html'))]);
    for (const one of done) if (one.status === 'rejected') throw one.reason;
  },
} satisfies ExportedHandler<Env>;
