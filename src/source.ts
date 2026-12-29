// Lecture d'Environnement Canada avec copie partagée : la source est lue une fois, puis servie à tous.
const KEEP = 12 * 3600; // s : durée de vie d'une copie, pour tenir pendant une panne
const LIMIT = 4_000_000; // octets
const VERSION = 7; // à augmenter quand la forme des données change

/** Une page n'attend pas ses sources plus loin que `ends` (ms). `late` : au moins une lecture continue après l'envoi. */
export interface Patience { ends: number; late: boolean }
/** Ce qu'une lecture demande à la requête en cours. Sans `patience`, elle attend la source jusqu'au bout. */
export interface Asker { waitUntil(work: Promise<unknown>): void; patience?: Patience }
export const hurried = (ctx: Asker, wait = 1000): Asker & { patience: Patience } => ({ waitUntil: (work) => ctx.waitUntil(work), patience: { ends: Date.now() + wait, late: false } });

/** Pour une lecture qui en contient d'autres : la page peut partir, mais la copie gardée doit être complète. */
export const unhurried = (ctx: Asker): Asker => ({ waitUntil: (work) => ctx.waitUntil(work) });

export interface Copy<T> { data: T; at: number; failing: boolean }
export const seconds = () => Date.now() / 1000;
export const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function download(url: string, type: string, extra: Record<string, string> = {}): Promise<Response> {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'site-meteo/1.0', ...extra } });
  if (!response.ok || !response.headers.get('content-type')?.includes(type) || Number(response.headers.get('content-length')) > LIMIT) {
    await response.body?.cancel();
    throw new Error(`réponse inattendue (${response.status})`);
  }
  return response;
}

/**
 * Copie de moins de `fresh` secondes : servie telle quelle. Un peu plus vieille : servie, puis relue derrière.
 * Trop vieille : relue tout de suite, dans la limite de `ctx.patience`. En cas de panne, l'ancienne copie sert encore, et `failing` le dit.
 */
export async function reuse<T>(ctx: Asker, name: string, read: () => Promise<T>, fresh: number): Promise<Copy<T>> {
  const key = `https://copie.invalid/v${VERSION}/${name}`;
  const found = await caches.default.match(key);
  const copy = found ? await found.json() as { data: T; at: number } : null;
  const age = copy ? seconds() - copy.at : Infinity;
  const refresh = async () => {
    const next = { data: await read(), at: seconds() };
    ctx.waitUntil(caches.default.put(key, Response.json(next, { headers: { 'cache-control': `public, max-age=${KEEP}` } })));
    return next;
  };
  if (copy && age < fresh) return { ...copy, failing: false };
  const failed = (error: unknown) => console.error(JSON.stringify({ message: 'source injoignable', source: name, error: message(error) }));
  if (copy && age < fresh * 2) {
    ctx.waitUntil(refresh().catch(failed));
    return { ...copy, failing: false };
  }
  try {
    const { patience } = ctx;
    if (!patience) return { ...await refresh(), failing: false };
    const reading = refresh();
    ctx.waitUntil(reading.catch(() => {})); // la lecture finit même si la page est partie : la suivante aura la copie
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = await Promise.race([reading, new Promise<null>((resolve) => { timer = setTimeout(resolve, Math.max(0, patience.ends - Date.now()), null); })]).finally(() => clearTimeout(timer ?? null));
    if (next) return { ...next, failing: false };
    patience.late = true;
    throw new Error('source lente');
  } catch (error) {
    failed(error);
    if (copy) return { ...copy, failing: true };
    throw error;
  }
}
export const shared = <T>(ctx: Asker, name: string, url: string, type: string, parse: (body: string) => T, fresh: number) => reuse(ctx, name, async () => parse(await (await download(url, type)).text()), fresh);

/**
 * Réponse gardée telle quelle : image, grille ou fragment, le temps de son `cache-control`.
 * Cloudflare réécrit cet en-tête à 4 heures sur la copie : l'original voyage dans `x-garde`, avec l'heure de fin. Le visiteur reçoit le temps qui reste.
 */
export async function kept(ctx: Asker, name: string, make: () => Promise<Response>): Promise<Response> {
  const key = `https://copie.invalid/v${VERSION}/${name}`;
  const found = await caches.default.match(key);
  const [, end, rule] = /^(\d+) (.+)$/.exec(found?.headers.get('x-garde') ?? '') ?? [];
  const left = Math.floor(Number(end) - seconds());
  if (found && rule && left > 0) {
    const copy = new Response(found.body, found);
    copy.headers.delete('x-garde');
    copy.headers.set('cache-control', rule.replace(/max-age=\d+/, `max-age=${left}`));
    return copy;
  }
  found?.body?.cancel().catch(() => {}); // sans attendre : rien ne doit bloquer la réponse
  const response = await make();
  const control = response.headers.get('cache-control') ?? '';
  const age = /max-age=(\d+)/.exec(control)?.[1];
  if (age) {
    const copy = new Response(response.clone().body, response);
    copy.headers.set('x-garde', `${Math.round(seconds() + Number(age))} ${control}`);
    ctx.waitUntil(caches.default.put(key, copy));
  }
  return response;
}

/** Clé d'un visiteur pour le plafond. En IPv6, un seul abonné a tout un bloc /64 : la fin de l'adresse ne compte pas. */
export function visitorOf(ip: string | null): string {
  if (!ip?.includes(':')) return ip ?? 'inconnu';
  const [start = '', end] = ip.toLowerCase().split('::');
  const [head, tail] = [start, end ?? ''].map((part) => part.split(':').filter(Boolean)) as [string[], string[]];
  const groups = end === undefined ? head : [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':');
}
