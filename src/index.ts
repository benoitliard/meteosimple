import { briefRow, cityPage, hereBlock, homePage, messagePage, searchPage } from './pages.ts';
import type { Brief } from './pages.ts';
import { guess, placeOf, slugs } from './places.ts';
import type { Place } from './places.ts';
import { GRID, NEXT_URL, TIMES_URL, isOffered, nextTimes, parseRun, parseTimes, tileUrl } from './radar.ts';
import { find } from '../public/search.js';
import { parseCameras, parseEvents, parseSegments, parseWorks, roadsAt, roadsUrl } from './roads.ts';
import { download, message, seconds, shared } from './source.ts';
import { ALERTS_URL, airStation, airUrl, alertsAt, cityUrl, currentAt, parseAir, parseAlerts, parseCity } from './weather.ts';

const MAIN = ['montreal', 'quebec', 'gatineau', 'sherbrooke', 'trois-rivieres', 'saguenay', 'rimouski', 'gaspe', 'rouyn-noranda', 'sept-iles'];
const MOST = 12; // lieux par demande
const MINUTE = 60;

const readCity = (ctx: ExecutionContext, station: string) => shared(ctx, `ville/${station}`, cityUrl(station), 'json', parseCity, 10 * MINUTE);
const readAlerts = (ctx: ExecutionContext) => shared(ctx, 'avis', ALERTS_URL, 'json', parseAlerts, 5 * MINUTE);
const readTimes = (ctx: ExecutionContext) => shared(ctx, 'radar', TIMES_URL, 'xml', parseTimes, 2 * MINUTE);
const readRun = (ctx: ExecutionContext) => shared(ctx, 'radar-prevu', NEXT_URL, 'xml', parseRun, 2 * MINUTE);
const readAir = (ctx: ExecutionContext, id: string) => shared(ctx, `air/${id}`, airUrl(id), 'json', parseAir, 60 * MINUTE);
async function readRoads(ctx: ExecutionContext) {
  const [segments, events, works, cameras] = await Promise.all([
    orNull(shared(ctx, 'routes/etat', roadsUrl('conditions_routieres'), 'json', parseSegments, 5 * MINUTE)),
    orNull(shared(ctx, 'routes/avis', roadsUrl('evenements'), 'json', parseEvents, 5 * MINUTE)),
    orNull(shared(ctx, 'routes/travaux', roadsUrl('chantiers_mtmdet'), 'json', parseWorks, 30 * MINUTE)),
    orNull(shared(ctx, 'routes/cameras', roadsUrl('infos_cameras'), 'json', parseCameras, 360 * MINUTE)),
  ]);
  return { segments, events, works, cameras };
}
/** Une source en panne ne bloque pas les autres. */
const orNull = <T>(reading: Promise<T>): Promise<T | null> => reading.catch(() => null);

// La vidéo d'une caméra va de Québec 511 au navigateur, seulement au toucher.
const HEADERS = {
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; media-src https://www.quebec511.info; connect-src 'self'; manifest-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};
const page = (body: string, status = 200, scope = 'public') => new Response(body, { status, headers: { ...HEADERS, 'content-type': 'text/html; charset=utf-8', 'cache-control': status === 200 ? `${scope}, max-age=60` : 'no-store' } });
const json = (value: unknown, status = 200, age = 60) => Response.json(value, { status, headers: { ...HEADERS, 'cache-control': status === 200 ? `public, max-age=${age}` : 'no-store' } });

async function briefs(ctx: ExecutionContext, places: Place[]): Promise<Brief[]> {
  const now = seconds();
  const alerts = orNull(readAlerts(ctx));
  return Promise.all(places.map(async (place) => {
    const [city, all] = await Promise.all([orNull(readCity(ctx, place.station)), alerts]);
    const current = city && currentAt(city.data, place.at, now);
    const shown = current && (current.measured ? current.now : current.hour);
    const near = city?.data.hours[0];
    return {
      slug: place.slug, name: place.name, temp: shown?.temp ?? null, sky: shown?.sky ?? near?.sky ?? null, condition: shown?.condition ?? near?.condition ?? null,
      alert: all ? alertsAt(all.data, place.at, now)[0]?.name ?? null : null,
    };
  }));
}
async function here(ctx: ExecutionContext, place: Place) {
  const [city, alerts] = await Promise.all([orNull(readCity(ctx, place.station)), orNull(readAlerts(ctx))]);
  return hereBlock(place, city, alerts, seconds());
}
const placesOf = (list: string[]) => list.slice(0, MOST).map(placeOf).filter((place) => place !== null);

async function radarTile(ctx: ExecutionContext, t: number, column: number, row: number, run: number | null): Promise<Response> {
  if (column >= GRID.columns || row >= GRID.rows) return json({ error: 'Introuvable.' }, 404);
  // Seules les heures publiées sont lues : personne ne peut remplir le cache d'adresses inventées.
  const offered = run ? isOffered((await readRun(ctx)).data, run, t) : (await readTimes(ctx)).data.includes(t);
  if (!offered) return json({ error: 'Heure non offerte.' }, 404);
  const key = `https://copie.invalid/radar/${run ?? 'vu'}/${t}/${column}/${row}`;
  const found = await caches.default.match(key);
  if (found) return found;
  const image = new Response((await download(tileUrl(t, column, row, run), 'image/png')).body, {
    headers: { ...HEADERS, 'content-type': 'image/png', 'cache-control': 'public, max-age=7200, immutable' },
  });
  ctx.waitUntil(caches.default.put(key, image.clone()));
  return image;
}

async function route(request: Request, ctx: ExecutionContext): Promise<Response> {
  const { pathname, searchParams, origin } = new URL(request.url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Méthode refusée.' }, 405);
  if (pathname === '/') {
    const { longitude, latitude, city } = request.cf ?? {};
    const place = guess(longitude, latitude, city);
    const [cities, block] = await Promise.all([briefs(ctx, placesOf(MAIN)), place && here(ctx, place)]);
    return page(homePage(origin, cities, place && block && { slug: place.slug, block }), 200, 'private'); // propre à chaque visiteur
  }
  if (pathname.startsWith('/api/ici/')) {
    const place = placeOf(pathname.slice('/api/ici/'.length));
    return place ? json((await here(ctx, place)).text) : json({ error: 'Lieu inconnu.' }, 404);
  }
  if (pathname === '/recherche') {
    const query = (searchParams.get('q') ?? '').slice(0, 80);
    const found = find(slugs().map((slug) => placeOf(slug) as Place), query, 20);
    return found.length === 1 && found[0] ? Response.redirect(`${origin}/${found[0].slug}`, 302) : page(searchPage(origin, query, found));
  }
  if (pathname === '/api/lieux') return json((await briefs(ctx, placesOf((searchParams.get('v') ?? '').split(',')))).map((brief) => briefRow(brief).text));
  if (pathname === '/api/radar') {
    const [seen, run] = await Promise.all([readTimes(ctx), orNull(readRun(ctx))]);
    // Une vieille extrapolation annoncerait des heures déjà passées.
    const next = run && seconds() - run.data < 30 * MINUTE ? { run: run.data, times: nextTimes(run.data) } : null;
    return json({ seen: seen.data, next });
  }
  const [, run, t, column, row] = /^\/api\/radar\/(?:prevu\/(\d{10})\/)?(\d{10})\/(\d)\/(\d)\.png$/.exec(pathname) ?? [];
  if (t) return radarTile(ctx, Number(t), Number(column), Number(row), run ? Number(run) : null);
  if (pathname === '/sitemap.xml') {
    const urls = ['', ...slugs()].map((slug) => `<url><loc>${origin}/${slug}</loc></url>`).join('');
    return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, { headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=86400' } });
  }
  const place = placeOf(pathname.slice(1));
  if (!place) return page(messagePage(origin, 'Page introuvable', 'Cherche ta ville ou ton village.'), 404);
  const air = airStation(place.at);
  const [city, alerts, quality, roads] = await Promise.all([orNull(readCity(ctx, place.station)), orNull(readAlerts(ctx)), air ? orNull(readAir(ctx, air)) : null, readRoads(ctx)]);
  return page(cityPage(origin, place, city, alerts, seconds(), quality?.data ?? null, roadsAt(roads, place.at, seconds())), city ? 200 : 503);
}

export default {
  async fetch(request, _env, ctx): Promise<Response> {
    try {
      return await route(request, ctx);
    } catch (error) {
      console.error(JSON.stringify({ message: 'demande en échec', path: new URL(request.url).pathname, error: message(error) }));
      return json({ error: 'Source indisponible pour le moment.' }, 502);
    }
  },
} satisfies ExportedHandler<Env>;
