// Serveur MCP public, en lecture seule : un assistant (Claude, etc.) y lit les mêmes données que le site. Repris du projet acurite.
// Sans session ni compte. Chaque outil rend du JSON court, avec des heures locales et l'âge des mesures.
import { easeOf, nightAt, planetsOf, towardsOf } from './night.ts';
import type { NightSky } from './night.ts';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { find } from '../public/search.js';
import { isInside, kmBetween } from '../public/smoke.js';
import { RIVALS, groundAt, kpNeeded, nightsOf, recordsAt, risen } from './curious.ts';
import type { Curious } from './curious.ts';
import type { Gas, Site } from './energy.ts';
import type { Ban, Fire } from './fire.ts';
import { SPANS, dayOf, latelyAt } from './history.ts';
import type { Measured, Past, Recent } from './history.ts';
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
import { NO_TIDE, PORTS, RIVER, portNear, stationsNear, zoneNear, zonesOf } from './water.ts';
import type { Station, Turn, Zone } from './water.ts';
import { airRisk, iqaLevel, alertsAt, currentAt, isRecent } from './weather.ts';
import type { Quality, Alert, City } from './weather.ts';

const BODY_LIMIT = 64_000; // octets : les demandes n'ont presque pas d'arguments
const MOST = 30; // éléments par liste
const HOUR = 3600;
const LATE = 6 * HOUR; // s : une copie plus vieille ne dit plus rien

/** Lectures du site. `null` : la source ne répond pas. */
export interface Reads {
  city: (place: Place) => Promise<Copy<City> | null>;
  observed: (place: Place) => Promise<Observed>;
  air: (place: Place) => Promise<Quality | null>;
  alerts: () => Promise<Copy<Alert[]> | null>;
  fires: () => Promise<{ fires: Copy<Fire[]> | null; bans: (Copy<Ban[]> | null)[] }>;
  tide: (port: string) => Promise<{ turns: Turn[] | null; sea: { t: number; water: number | null; waves: number | null; ice: number | null } | null }>;
  roads: () => Promise<Sources>;
  marine: () => Promise<Copy<Zone[]> | null>;
  buoys: () => Promise<Copy<Buoy[]> | null>;
  stations: () => Promise<Copy<Station[]> | null>;
  snow: (place: Place) => Promise<{ from: number; fineUntil: number; steps: [number, number][] } | null>;
  energy: () => Promise<{ date: string | null; gas: Gas[] | null; sites: Site[] | null } | null>;
  curious: (place: Place) => Promise<Curious>;
  night: (place: Place) => Promise<NightSky>;
  past: (place: Place, from: string, to: string, hourly: boolean) => Promise<Copy<Past> | null>;
  recent: () => Promise<Copy<Recent[]> | null>;
}

const INSTRUCTIONS = `Météo, neige, avis, marées, routes, essence, bornes, planètes, aurores, records, fleuve et mesures passées pour tout le Québec, lus par Météo simple.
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
    const [city, observed, quality] = await Promise.all([reads.city(place), reads.observed(place), reads.air(place)]);
    const current = city && currentAt(city.data, place.at, now);
    const recent = city && isRecent(city.data, now) ? city.data : null;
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
      qualite_de_l_air: quality?.kind === 'forecast' ? { cote_air_sante: quality.value, risque: airRisk(quality.value), station: quality.station, note: 'prévision' }
        : quality?.kind === 'measured' ? { indice_iqa: quality.value, niveau: iqaLevel(quality.value).toLowerCase(), station: quality.station, distance_km: round(quality.away, 0), mesure_a: when(quality.t), note: 'mesure ; bon jusqu’à 25, acceptable jusqu’à 50, mauvais au-delà', source: 'Ministère de l’Environnement du Québec (RSQAQ), CC-BY 4.0' }
        : unknown(quality?.kind === 'none' ? 'aucune station à moins de 40 km' : 'la source ne répond pas'),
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

  async function energy(place: Place) {
    const known = await reads.energy();
    const near = <T extends Gas | Site>(list: T[]) => list.map((one) => ({ one, away: kmBetween(place.at, [one[0], one[1]]) })).filter(({ away }) => away < 30).sort((a, b) => a.away - b.away);
    const gas = known?.gas && near(known.gas).filter(({ one }) => one[4] !== null).sort((a, b) => (a.one[4] as number) - (b.one[4] as number) || a.away - b.away);
    return {
      rayon_km: 30,
      essence: !gas ? unknown('les prix ne se chargent pas') : { prix_du: `${known?.date} 07:00`, unite: 'cents le litre', stations: gas.length,
        moins_cheres: gas.slice(0, 10).map(({ one, away }) => ({ banniere: one[2] || null, adresse: one[3], ordinaire: one[4], super: one[5], diesel: one[6], distance_km: round(away) })) },
      bornes: !known?.sites ? unknown('les bornes ne se chargent pas') : near(known.sites).slice(0, 10).map(({ one, away }) => ({ nom: one[2], adresse: one[3], rapides: one[4], niveau_2: one[5], puissance_max_kw: one[6], distance_km: round(away) })),
      note: 'Prix relevés une fois par jour, à 7 h : ils ont pu changer. Bornes du Circuit électrique seulement, sans dire si elles sont libres.',
      sources: 'Régie de l’énergie ; Circuit électrique (CC-BY 4.0), données simplifiées',
    };
  }

  async function curious(place: Place) {
    const now = clock();
    const when = timeIn(zoneOf(place.at));
    const [known, sky] = await Promise.all([reads.curious(place), reads.night(place)]);
    const night = nightAt(now, place.at);
    const planets = night ? planetsOf(night, place.at) : { seen: [], gone: [], hidden: [] };
    const [record, ground] = [recordsAt(known, place.at), groundAt(known, place.at)];
    const mark = (one: { value: number; year: number } | null | undefined) => (one ? { valeur: one.value, annee: one.year } : null);
    return {
      records_du_jour: !known.records ? unknown('les records ne se chargent pas') : record ? { station: record.name, distance_km: round(record.away, 0), depuis: record.since, max_c: mark(record.high), min_c: mark(record.low), neige_cm: mark(record.snow) } : 'aucune station proche',
      neige_au_sol: !known.ground ? unknown('la hauteur de neige ne se charge pas') : { ici: ground ? { cm: round(ground.cm, 0), changement_24_h_cm: round(ground.change, 0), distance_km: round(ground.away, 0) } : 'aucune station proche', plus_fortes_hausses_24_h: risen(known.ground).map(({ name, change }) => ({ pres_de: name, cm: round(change, 0) })) },
      planetes_cette_nuit: { visibles: planets.seen.map((one) => ({ nom: one.name, de: when(one.from), a: when(one.to), au_plus_haut: when(one.best), hauteur_degres: round(one.height, 0), direction: towardsOf(one.towards), facilite: easeOf(one) })), vues_plus_tot: planets.gone, pas_visibles: planets.hidden, note: 'Calcul, à l’œil nu et par ciel dégagé.' },
      aurores: !sky.kp ? unknown('la prévision des aurores ne se charge pas') : { kp_necessaire_ici: kpNeeded(place.at), nuits: nightsOf(sky.kp, place.at, now).map(({ t, kp, chance }, i) => ({ vers: when(t), kp: round(kp), aurores: chance, nuages_pct: round(sky.auroraClouds[i], 0) })) },
      modeles: known.models.length < 2 ? unknown('la comparaison ne se charge pas') : { heures: known.days.map(when), temperature_c: Object.fromEntries(known.models.map(({ rival, temps }) => [RIVALS[rival].name, temps])), precipitations_mm: Object.fromEntries(known.models.flatMap(({ rival, rains }) => (rains ? [[RIVALS[rival].name, rains]] : []))), note: 'GEML est un modèle d’intelligence artificielle. null : hors de portée du modèle.' },
      sources: `${SOURCE} ; NOAA (indice Kp)`,
    };
  }

  /** Ce qui est vraiment tombé depuis 24 et 48 heures : les mêmes chiffres que la page. */
  async function lately(place: Place) {
    const copy = await reads.recent();
    const found = copy && latelyAt(place.at, copy.data, clock());
    if (!found) return unknown(copy ? 'aucune mesure récente à moins de 40 km' : 'l’historique ne répond pas');
    const when = timeIn(zoneOf(place.at));
    const { snow, water } = found;
    const show = <T>(one: Measured<T> | null, value: (v: T) => unknown, more: object = {}) => (one ? { ...Object.fromEntries(SPANS.map((span, i) => { const v = one.values[i]; return [`sur_${span}_h`, v === null || v === undefined ? null : value(v)]; })), ...more, station: one.name, distance_km: round(one.away, 0) } : unknown('aucune station proche ne le mesure'));
    return {
      jusqu_a: when(found.end),
      neige_au_sol_changement_cm: show(snow, (v) => round(v, 0), snow ? { hauteur_presente_cm: round(snow.left, 0), plus_haut_en_48_h: { cm: round(snow.top.v, 0), a: when(snow.top.t) } } : {}),
      eau_tombee_mm: show(water, (v) => round(v), water?.mostly ? { surtout: `${{ snow: 'neige', rain: 'pluie', mix: 'neige et pluie' }[water.mostly]}, d’après la température` } : {}),
      plus_forte_rafale_kmh: show(found.gust, (v) => round(v, 0)),
      temperature_c: show(found.temp, ({ low, high }) => ({ min: round(low), max: round(high) })),
      note: 'Mesuré, et non prévu. L’eau tombée comprend la neige fondue. Mesures approximatives : le vent déplace la neige, elle se tasse, et les appareils en captent moins. Le changement au sol n’est pas exactement la neige tombée.',
    };
  }

  async function history(place: Place, { du, au, detail = 'jour' }: Args) {
    const now = clock();
    const when = timeIn(zoneOf(place.at));
    const hourly = detail === 'heure';
    const [today, longest] = [dayOf(now), hourly ? 7 : 366];
    const shift = (day: string, by: number) => new Date(Date.parse(`${day}T12:00:00Z`) + by * 24 * HOUR * 1000).toISOString().slice(0, 10);
    const to = au && au < today ? au : today;
    const from = du ?? shift(to, hourly ? -1 : -7);
    if ([from, to].some((day) => Number.isNaN(Date.parse(day)))) return { erreur: 'Date impossible.' };
    if (from > to) return { erreur: 'La date « du » vient après la date « au », ou elle est à venir.' };
    if (shift(from, longest) <= to) return { erreur: `Période trop longue : ${longest} jours au plus avec detail « ${detail} ».` };
    const [known, last] = await Promise.all([reads.past(place, from, to, hourly), du || au ? null : lately(place)]);
    const past = known?.data;
    const days = past?.days ?? [];
    const [hot, cold, blown] = [days.toSorted((a, b) => b.high - a.high)[0], days.toSorted((a, b) => a.low - b.low)[0], days.filter(({ gust }) => gust !== null).toSorted((a, b) => (b.gust as number) - (a.gust as number))[0]];
    const wet = days.map(({ rain }) => rain).filter((v) => v !== null);
    return {
      ...(last ? { dernieres_heures: last } : {}),
      periode: { du: from, au: to }, historique_depuis: when(past?.since),
      ...(!past ? { mesures: unknown('l’historique ne répond pas') } : !past.station ? { mesures: unknown('aucune mesure gardée à moins de 40 km pour cette période') } : {
        station: { nom: past.station.name, distance_km: round(past.station.away, 0) },
        ...(hourly ? { colonnes: ['heure', 'temperature_c', 'humidite_pct', 'vent_kmh', 'rafale_max_kmh', 'pression_kpa', 'precipitations_mm', 'neige_au_sol_cm'],
          mesures: past.hours.map((one) => [when(one.t), round(one.temp), round(one.humidity, 0), round(one.wind, 0), round(one.gust, 0), one.pressure === null ? null : round(one.pressure / 10), round(one.rain), round(one.snow, 0)]) } : {
          bilan: { jours_mesures: past.days.length, plus_chaud: hot && { jour: hot.day, c: round(hot.high) }, plus_froid: cold && { jour: cold.day, c: round(cold.low) }, plus_forte_rafale: blown && { jour: blown.day, kmh: round(blown.gust, 0) },
            precipitations_mm: wet.length ? { total: round(wet.reduce((sum, v) => sum + v, 0)), jours_complets: wet.length } : null },
          colonnes: ['jour', 'max_c', 'min_c', 'rafale_max_kmh', 'precipitations_mm', 'neige_au_sol_cm'],
          mesures: past.days.map((one) => [one.day, round(one.high), round(one.low), round(one.gust, 0), round(one.rain), round(one.snow, 0)]),
        }),
      }),
      note: `null : non mesuré. Une journée va de 1 h à 1 h, heure normale de l’Est.${hourly ? '' : ' La journée en cours n’y est pas : utilise detail « heure ».'} Mesures automatiques, non révisées. Pour les années passées : https://climat.meteo.gc.ca`,
      sources: SOURCE,
    };
  }

  async function tide(place: Place) {
    const now = clock();
    const port = portNear(place.at);
    if (!port) return { maree: 'aucune ici', note: 'Aucun point de marée connu près de ce lieu. En amont de Portneuf et au Nunavik, la marée n’est pas estimée.' };
    const [name, lon, lat] = PORTS[port] as [string, number, number];
    const when = timeIn(zoneOf([lon, lat]));
    const { turns, sea } = await reads.tide(port);
    const coming = turns?.findIndex(({ t }) => t > now) ?? -1;
    return {
      port: name,
      maree: NO_TIDE.has(port) ? unknown('l’estimation se trompe parfois d’une heure aux Îles : voir https://www.marees.gc.ca') : !turns || coming < 0 ? unknown('marée indisponible') : {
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
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
  type Args = { lieu?: string | undefined; route?: string | undefined; du?: string | undefined; au?: string | undefined; detail?: 'jour' | 'heure' | undefined };
  /** Cherche le lieu, puis lit. */
  const at = (read: (place: Place, args: Args) => Promise<object>) => async (args: Args) => {
    const found = lookup(args.lieu ?? '');
    return 'answer' in found ? found.answer : { lieu: placeHead(found.place), ...await read(found.place, args) };
  };
  const TOOLS: [name: string, title: string, description: string, schema: z.ZodObject, read: (args: Args) => Promise<object>][] = [
    ['meteo', 'Météo d’un lieu', 'Temps qu’il fait et prévisions officielles pour un lieu du Québec : température, vent, humidité, pression, visibilité, plafond des nuages, extrêmes de la veille, 24 prochaines heures, prochains jours et qualité de l’air. Pour les tempêtes et les alertes, utilise « avis ».', needed, at(weather)],
    ['avis', 'Avis officiels', 'Avis météo d’Environnement Canada en vigueur dans un lieu du Québec (tempête, verglas, froid, chaleur, smog), interdictions liées aux feux de forêt et foyer d’incendie le plus proche.', needed, at(warnings)],
    ['neige', 'Neige à venir', 'Pour la neige déjà tombée, utilise « historique ». Centimètres de neige prévus dans un lieu du Québec, accumulés depuis maintenant : toutes les 12 heures pendant 3 jours, puis chaque soir jusqu’à 10 jours si la source le permet.', needed, at(snow)],
    ['essence', 'Essence et bornes', 'Prix de l’essence relevés à 7 h dans les stations à moins de 30 km d’un lieu du Québec, de la moins chère à la plus chère, et bornes de recharge du Circuit électrique les plus proches.', needed, at(energy)],
    ['curiosites', 'Records, planètes, aurores et modèles', 'Pour un lieu du Québec : records de température et de neige du jour, neige au sol, planètes visibles à l’œil nu cette nuit, chances d’aurores boréales des trois prochaines nuits, et température de l’après-midi selon quatre modèles.', needed, at(curious)],
    ['historique', 'Mesures passées', 'Mesures passées près d’un lieu du Québec. Sans date : ce qui est vraiment tombé depuis 24 et 48 heures (neige au sol, eau, plus forte rafale, température), puis les 7 derniers jours. Aussi : maximum, minimum, rafale, précipitations et neige au sol par jour (jusqu’à un an), ou mesures à l’heure (7 jours au plus). L’historique commence à la date « historique_depuis ».',
      z.object({ lieu, du: day.describe('Premier jour, AAAA-MM-JJ.'), au: day.describe('Dernier jour, AAAA-MM-JJ. Sans lui : aujourd’hui.'), detail: z.enum(['jour', 'heure']).default('jour') }), at(history)],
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
