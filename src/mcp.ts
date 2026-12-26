// Serveur MCP public, en lecture seule : un assistant (Claude, etc.) y lit les mêmes données que le site. Repris du projet acurite.
// Sans session ni compte. Chaque outil rend du JSON court, avec des heures locales et l'âge des mesures.
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { find } from '../public/search.js';
import { isInside, kmBetween } from '../public/smoke.js';
import type { Ban, Fire } from './fire.ts';
import type { Observed } from './observed.ts';
import { isChecked } from './pages.ts';
import { placeOf, slugs, zoneOf } from './places.ts';
import type { Place, Point } from './places.ts';
import { alive, isGood, roadsAt } from './roads.ts';
import type { RoadEvent, Segment, Sources, Work } from './roads.ts';
import { BUOY_FRESH } from './sea.ts';
import type { Buoy } from './sea.ts';
import { message } from './source.ts';
import type { Copy } from './source.ts';
import { PORTS, RIVER, portNear, stationsNear, zoneNear, zonesOf } from './water.ts';
import type { Station, Turn, Zone } from './water.ts';
import { airAt, airRisk, alertsAt, currentAt, isRecent } from './weather.ts';
import type { Air, Alert, City } from './weather.ts';

const BODY_LIMIT = 64_000; // octets : les demandes n'ont presque pas d'arguments
const MOST = 30; // éléments par liste
const HOUR = 3600;
const LATE = 6 * HOUR; // s : une copie plus vieille ne dit plus rien

/** Lectures du site. `null` : la source ne répond pas. */
export interface Reads {
  city: (place: Place) => Promise<Copy<City> | null>;
  observed: (place: Place) => Promise<Observed>;
  air: (place: Place) => Promise<Copy<Air[]> | null>;
  alerts: () => Promise<Copy<Alert[]> | null>;
  fires: () => Promise<{ fires: Copy<Fire[]> | null; bans: (Copy<Ban[]> | null)[] }>;
  tide: (port: string) => Promise<{ turns: Turn[] | null; sea: { t: number; water: number | null; waves: number | null; ice: number | null } | null }>;
  roads: () => Promise<Sources>;
  marine: () => Promise<Copy<Zone[]> | null>;
  buoys: () => Promise<Copy<Buoy[]> | null>;
  stations: () => Promise<Copy<Station[]> | null>;
  snow: (place: Place) => Promise<{ from: number; fineUntil: number; steps: [number, number][] } | null>;
}

const INSTRUCTIONS = `Météo, neige, avis, marées, routes et fleuve pour tout le Québec, lus par Météo simple.
Donne le nom d'une ville ou d'un village. S'il en existe plusieurs, l'outil rend une liste : reprends l'appel avec un « id ».
Les heures sont locales. « inconnu » veut dire que la source ne répond pas : ce n'est jamais une bonne nouvelle, ni « aucun ».
Les textes officiels sont ceux de la source : cite-les sans les changer.
Ce n'est pas un service d'alerte : pour la sécurité, renvoie aux avis officiels (meteo.gc.ca, Québec 511, SOPFEU), et au 911 en cas d'urgence.
Les marées sont estimées à environ 30 minutes près. Elles ne servent pas à la navigation.`;

const unknown = (raison: string) => ({ etat: 'inconnu', raison });
const round = (v: number | null | undefined, decimals = 1) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** decimals) / 10 ** decimals : null);
/** Secondes -> « 2026-12-26 08:05 », heure du lieu. */
const timeIn = (timeZone: string) => {
  const format = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  return (t: number | null | undefined) => (typeof t === 'number' ? format.format(t * 1000) : null);
};
const minutes = (from: number, now: number) => Math.max(0, Math.round((now - from) / 60));
const fresh = <T>(copy: Copy<T> | null, now: number): Copy<T> | null => (copy && now - copy.at < LATE ? copy : null);
const late = (copy: { failing: boolean }) => (copy.failing ? { attention: 'la source ne répond plus : ancienne lecture' } : {});
/** Une liste coupée le dit. */
const listed = <T, R>(items: T[] | null, reason: string, show: (item: T) => R) => (!items ? unknown(reason) : items.length > MOST ? { nombre: items.length, montres: MOST, liste: items.slice(0, MOST).map(show) } : items.map(show));
const placeHead = ({ name, region, slug }: Place) => ({ nom: name, region, id: slug });

/** Un lieu, ou ce qu'il faut répondre s'il n'est pas clair. */
function lookup(asked: string): { place: Place } | { answer: object } {
  const exact = placeOf(asked.trim().toLowerCase());
  if (exact) return { place: exact };
  const found = find(slugs().map((slug) => placeOf(slug) as Place), asked, 8);
  const same = found.filter(({ name }) => find([{ name }], asked, 1).length && name.localeCompare(asked.trim(), 'fr', { sensitivity: 'base' }) === 0);
  const place = same.length === 1 ? same[0] : found.length === 1 ? found[0] : null;
  if (place) return { place };
  return { answer: found.length ? { lieu: 'à préciser', lieux_possibles: found.map(placeHead) } : { lieu: 'introuvable', note: 'Seuls les lieux du Québec sont connus.' } };
}

const SOURCE = 'Environnement et Changement climatique Canada';

export function createMcp(reads: Reads, origin: string, clock = () => Math.floor(Date.now() / 1000)) {
  async function weather(place: Place) {
    const now = clock();
    const when = timeIn(zoneOf(place.at));
    const [city, observed, air] = await Promise.all([reads.city(place), reads.observed(place), reads.air(place)]);
    const current = city && currentAt(city.data, place.at, now);
    const recent = city && isRecent(city.data, now) ? city.data : null;
    const quality = air && airAt(air.data, now);
    const { humidity, pressure, sight, ceiling, yesterday } = observed;
    return {
      maintenant: !current ? unknown('aucune mesure récente ni prévision de l’heure') : {
        ...(current.measured ? { type: 'mesure', station: current.now.station, distance_km: round(current.away, 0), a: when(current.now.t), il_y_a_min: minutes(current.now.t, now) } : { type: 'prévision de l’heure, sans station proche', a: when(current.hour.t) }),
        ...(({ temp, feels, condition, wind, gust, direction }) => ({ temperature_c: temp, ressenti_c: feels, ciel: condition, vent_kmh: wind, rafales_kmh: gust, vent_de: direction }))(current.measured ? current.now : current.hour),
      },
      mesures_proches: {
        humidite_pct: humidity && { valeur: round(humidity.value, 0), distance_km: round(humidity.away, 0) },
        pression_kpa: pressure && { valeur: round(pressure.value), distance_km: round(pressure.away, 0) },
        visibilite_km: sight && { valeur: round(sight.km), ...(sight.most ? { note: 'ou plus : limite de l’appareil' } : {}), distance_km: round(sight.away, 0) },
        plafond_des_nuages_m: ceiling && { valeur: ceiling.value === 'none' ? 'aucun' : round(ceiling.value, 0), distance_km: round(ceiling.away, 0) },
        hier: yesterday && { max_c: yesterday.high, min_c: yesterday.low, distance_km: round(yesterday.away, 0) },
        note: 'null : aucune station proche ne le mesure',
      },
      previsions: !recent ? unknown('bulletin absent ou trop vieux') : {
        publie_a: when(recent.issued), ...(city ? late(city) : {}), zone_du_bulletin: place.stationName,
        soleil: { lever: when(recent.sunrise), coucher: when(recent.sunset) },
        heures: recent.hours.filter(({ t }) => t > now - HOUR / 2).slice(0, 24).map((hour) => ({ a: when(hour.t), temperature_c: hour.temp, ciel: hour.condition, probabilite_pct: hour.chance, vent_kmh: hour.wind, rafales_kmh: hour.gust })),
        jours: recent.days.map(({ day, night }) => Object.fromEntries([['jour', day], ['nuit', night]].flatMap(([key, part]) => (part && typeof part === 'object' ? [[key, { nom: part.name, temperature_c: part.temp, texte_officiel: part.text }]] : [])))),
      },
      qualite_de_l_air: quality ? { cote_air_sante: quality.value, risque: airRisk(quality.value), station: quality.station, note: 'prévision' } : unknown('aucune cote publiée près d’ici'),
      sources: SOURCE,
    };
  }

  async function warnings(place: Place) {
    const now = clock();
    const when = timeIn(zoneOf(place.at));
    const [alerts, { fires, bans }] = await Promise.all([reads.alerts(), reads.fires()]);
    const [seen, known] = [fresh(fires, now), bans.map((copy) => fresh(copy, now))];
    const active = alerts ? alertsAt(alerts.data, place.at, now) : [];
    const sure = isChecked(alerts, now);
    const banned = known.flatMap((copy) => copy?.data ?? []).filter(({ area }) => isInside(place.at, { coordinates: area })).map(({ kind }) => (kind === 'open' ? 'feux à ciel ouvert interdits' : 'accès à la forêt interdit'));
    const near = seen && Math.min(...seen.data.map(({ at }) => kmBetween(place.at, at)));
    return {
      avis_meteo: !sure && !active.length ? unknown('impossible de vérifier les avis en ce moment')
        : { verifie_a: when(alerts?.at), ...(sure ? {} : { attention: 'liste peut-être incomplète' }), nombre: active.length, liste: active.map(({ name, text, colorName, area, issued, expires }) => ({ nom: name, niveau: colorName, secteur: area, publie_a: when(issued), expire_a: when(expires), texte_officiel: text })) },
      feux_de_foret: {
        interdictions_ici: known.includes(null) && !banned.length ? unknown('impossible de vérifier les interdictions') : { liste: banned, ...(known.includes(null) ? { attention: 'liste peut-être incomplète' } : {}), note: 'La municipalité peut avoir ses propres règles.' },
        foyer_le_plus_proche_km: near === null ? unknown('liste des foyers absente') : near < 300 ? round(near, 0) : 'aucun vu par satellite à moins de 300 km depuis deux jours',
      },
      a_consulter: ['https://meteo.gc.ca', 'https://sopfeu.qc.ca'],
      sources: `${SOURCE} ; ministère de la Sécurité publique du Québec (CC-BY 4.0)`,
    };
  }

  async function snow(place: Place) {
    const when = timeIn(zoneOf(place.at));
    const known = await reads.snow(place);
    return {
      neige_a_venir: !known ? unknown('la prévision de neige ne se charge pas') : {
        cumul_depuis: when(known.from),
        cumuls: known.steps.map(([t, cm], i) => ({ d_ici: when(t), total_cm: round(cm, cm < 1 ? 1 : 0), dont_depuis_la_ligne_precedente_cm: round(Math.max(0, cm - (known.steps[i - 1]?.[1] ?? 0)), cm < 1 ? 1 : 0), ...(t > known.fineUntil ? { precision: t - known.from > 5 * 24 * HOUR ? 'tendance seulement' : 'modèle à 15 km' } : {}) })),
      },
      note: 'Prévision automatique des modèles, pas un avis officiel. Environ 1 cm par mm d’eau : une neige légère donne plus, une neige mouillée moins. Ce n’est pas la neige déjà au sol. Pour une tempête, lis aussi « avis ».',
      sources: `${SOURCE} (HRDPS, puis GDPS)`,
    };
  }

  async function tide(place: Place) {
    const now = clock();
    const port = portNear(place.at);
    if (!port) return { maree: 'aucune ici', note: 'Aucun point de marée connu près de ce lieu. En amont de Portneuf et aux Îles-de-la-Madeleine, la marée n’est pas estimée.' };
    const [name, lon, lat] = PORTS[port] as [string, number, number];
    const when = timeIn(zoneOf([lon, lat]));
    const { turns, sea } = await reads.tide(port);
    const coming = turns?.findIndex(({ t }) => t > now) ?? -1;
    return {
      port: name,
      maree: !turns || coming < 0 ? unknown('marée indisponible') : {
        sens: turns[coming]?.high ? 'monte' : 'baisse',
        prochaines: turns.slice(coming, coming + 4).map(({ t, high, height }, i) => { const before = turns[coming + i - 1]; return { type: high ? 'pleine mer' : 'basse mer', vers: when(Math.round(t / 600) * 600), ecart_m: before ? round(Math.abs(height - before.height)) : null }; }),
      },
      au_large: sea && Math.abs(now - sea.t) < 2 * HOUR ? { prevu_a: when(sea.t), eau_c: round(sea.water), vagues_m: round(sea.waves), glace_pct: sea.ice === null ? null : round(sea.ice * 100, 0) } : null,
      note: 'Heures estimées à environ 30 min près, d’après un modèle. Ne sert pas à la navigation.', sources: SOURCE,
    };
  }

  async function roads(place: Place | null, route: string | undefined) {
    const now = clock();
    const when = timeIn('America/Toronto');
    const sources = await reads.roads();
    const bare = (text: string) => text.replace(/^0+/, '');
    const near = place && roadsAt(sources, place.at, now);
    const all = near ?? { segments: alive(sources.segments, now), events: alive(sources.events, now), works: alive(sources.works, now)?.filter(({ to }) => to === null || to > now) ?? null };
    const on = <T extends { route: string }>(items: T[] | null) => items && (route ? items.filter((item) => bare(item.route) === bare(route)) : items);
    const [segments, events, works] = [on<Segment>(all.segments), on<RoadEvent>(all.events), on<Work>(all.works)];
    const silent = 'Québec 511 ne répond pas';
    const winter = Boolean(sources.segments?.data.length);
    return {
      lu_a: when(sources.segments?.at), ...(place ? { rayon_km: 25 } : {}),
      ...([sources.segments, sources.events, sources.works].some((copy) => copy?.failing) ? { attention: 'ancienne lecture : une fermeture peut manquer' } : {}),
      etat: segments && !winter ? unknown('Québec 511 publie l’état des routes en hiver seulement') : {
        troncons_degages: segments ? segments.filter(isGood).length : null,
        autres_troncons: listed(segments && segments.filter((one) => !isGood(one)), silent, (one) => ({ route: one.route, de: one.from, a: one.to, chaussee: one.surface || 'inconnue', visibilite: one.sight || 'inconnue', lames_de_neige: one.drifts, depuis: when(one.since) })),
      },
      avertissements: listed(events && events.toSorted((a, b) => Number(b.closed) - Number(a.closed)), silent, (one) => ({ route: one.route, fermeture: one.closed, quoi: one.what, ou: one.where, cause: one.cause, detour: one.detour, depuis: when(one.since) })),
      travaux: listed(works, silent, (one) => ({ route: one.route, texte: one.text, du: when(one.from), au: when(one.to) })),
      a_consulter: 'https://www.quebec511.info', sources: 'Québec 511, ministère des Transports et de la Mobilité durable (CC-BY 4.0), données simplifiées',
    };
  }

  async function river(place: Place | null) {
    const now = clock();
    const when = timeIn('America/Toronto');
    const [marine, buoys, stations] = await Promise.all([reads.marine(), reads.buoys(), place ? reads.stations() : null]);
    const zone = place && marine && zoneNear(marine.data, place.at, now);
    const zones = !marine ? null : place ? (zone ? [zone] : []) : zonesOf(marine.data, RIVER, now);
    const live = buoys?.data.filter(({ t }) => now - t < BUOY_FRESH) ?? [];
    const near = (at: Point) => !place || kmBetween(place.at, at) < 150;
    return {
      bulletins_maritimes: !zones || (!place && !zones.length) ? unknown('aucun bulletin maritime récent') : !zones.length ? 'aucune zone maritime près de ce lieu'
        : zones.map(({ name, issued, warnings: names, wind, weather: sky, next }) => ({ zone: name, publie_a: when(issued), avertissements: names ?? unknown('liste absente du bulletin'), vent: wind || null, temps: sky || null, ...(place ? { suite: next } : {}) })),
      bouees: !buoys ? unknown('l’Observatoire ne répond pas') : !live.length ? 'aucune mesure récente : les bouées sont retirées l’hiver'
        : live.filter(({ at }) => near(at)).map((one) => ({ id: one.id, longitude: one.at[0], latitude: one.at[1], mesure_a: when(one.t), vagues_m: round(one.waves), vent_kmh: round(one.wind, 0), rafales_kmh: round(one.gust, 0), eau_c: round(one.water), air_c: round(one.air) })),
      ...(place ? {
        cours_d_eau: !stations ? unknown('Vigilance ne répond pas') : {
          ...late(stations), rayon_km: 25,
          stations: stationsNear(stations.data, place.at, now, 8).map((one) => ({ cours_d_eau: one.name, lieu: one.where, etat: one.label, niveau_m: one.level, debit_m3_s: one.flow, mesure_a: when(one.t), distance_km: round(one.away, 0) })),
        },
      } : { cours_d_eau: 'donne un lieu pour les lire' }),
      note: 'Ne sert pas à la navigation. Ne jamais marcher sur la glace du fleuve d’après ces données.',
      sources: `${SOURCE} ; Pêches et Océans Canada et OGSL ; Vigilance, ministère de la Sécurité publique du Québec (CC-BY 4.0)`,
    };
  }

  const lieu = z.string().min(2).max(80).describe('Ville ou village du Québec, par exemple « Gaspé », ou l’« id » rendu par un appel précédent.');
  const needed = z.object({ lieu });
  type Args = { lieu?: string | undefined; route?: string | undefined };
  /** Cherche le lieu, puis lit. */
  const at = (read: (place: Place) => Promise<object>) => async ({ lieu: asked }: Args) => {
    const found = lookup(asked ?? '');
    return 'answer' in found ? found.answer : { lieu: placeHead(found.place), ...await read(found.place) };
  };
  const TOOLS: [name: string, title: string, description: string, schema: z.ZodObject, read: (args: Args) => Promise<object>][] = [
    ['meteo', 'Météo d’un lieu', 'Temps qu’il fait et prévisions officielles pour un lieu du Québec : température, vent, humidité, pression, visibilité, plafond des nuages, extrêmes de la veille, 24 prochaines heures, prochains jours et qualité de l’air. Pour les tempêtes et les alertes, utilise « avis ».', needed, at(weather)],
    ['avis', 'Avis officiels', 'Avis météo d’Environnement Canada en vigueur dans un lieu du Québec (tempête, verglas, froid, chaleur, smog), interdictions liées aux feux de forêt et foyer d’incendie le plus proche.', needed, at(warnings)],
    ['neige', 'Neige à venir', 'Centimètres de neige prévus dans un lieu du Québec, accumulés depuis maintenant : toutes les 12 heures pendant 3 jours, puis chaque soir jusqu’à 10 jours si la source le permet.', needed, at(snow)],
    ['maree', 'Marée', 'Prochaines pleines et basses mers estimées près d’un lieu, de Portneuf au golfe et au Saguenay, avec l’état de la mer au large.', needed, at(tide)],
    ['routes', 'Routes', 'État des routes, fermetures, avertissements et travaux de Québec 511, près d’un lieu ou pour une route. Donne au moins l’un des deux.',
      z.object({ lieu: lieu.optional(), route: z.string().regex(/^\d{1,3}$/).optional().describe('Numéro de la route ou de l’autoroute, par exemple 20 ou 138.') }),
      (args) => (args.lieu ? at((place) => roads(place, args.route))(args) : args.route ? roads(null, args.route) : Promise.resolve({ erreur: 'Donne un lieu, un numéro de route, ou les deux.' }))],
    ['fleuve', 'Fleuve et cours d’eau', 'Bulletins maritimes du Saint-Laurent, avertissements et bouées. Avec un lieu : la zone la plus proche, et le niveau des cours d’eau à moins de 25 km. Sans lieu : tout le fleuve, d’amont en aval.',
      z.object({ lieu: lieu.optional() }), (args) => (args.lieu ? at(river)(args) : river(null))],
  ];

  return createMcpHandler(() => {
    const server = new McpServer({ name: 'meteosimple', title: 'Météo simple', version: '1.0.0', websiteUrl: origin }, { instructions: INSTRUCTIONS });
    for (const [name, title, description, inputSchema, read] of TOOLS) {
      server.registerTool(name, { title, description, inputSchema, annotations: { readOnlyHint: true, openWorldHint: false } }, async (args) => {
        try {
          return { content: [{ type: 'text', text: JSON.stringify(await read(args as Args)) }] };
        } catch (error) {
          console.error(JSON.stringify({ message: 'outil MCP en échec', outil: name, error: message(error) }));
          return { isError: true, content: [{ type: 'text', text: 'Données indisponibles pour le moment.' }] };
        }
      });
    }
    return server;
  }, { maxSubscriptions: 0, maxRequestBodySize: BODY_LIMIT, onerror: () => {} }); // rien ne change ici : aucun abonnement à garder ouvert
}
