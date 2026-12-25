// Lecture d'Environnement Canada avec copie partagée : la source est lue une fois, puis servie à tous.
const KEEP = 12 * 3600; // s : durée de vie d'une copie, pour tenir pendant une panne
const LIMIT = 4_000_000; // octets
const VERSION = 2; // à augmenter quand la forme des données change

export interface Copy<T> { data: T; at: number; failing: boolean }
export const seconds = () => Date.now() / 1000;
export const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function download(url: string, type: string): Promise<Response> {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { 'User-Agent': 'meteo-sans-pub/0.1' } });
  if (!response.ok || !response.headers.get('content-type')?.includes(type) || Number(response.headers.get('content-length')) > LIMIT) {
    await response.body?.cancel();
    throw new Error(`réponse inattendue (${response.status})`);
  }
  return response;
}

/**
 * Copie de moins de `fresh` secondes : servie telle quelle. Un peu plus vieille : servie, puis relue derrière.
 * Trop vieille : relue tout de suite. En cas de panne, l'ancienne copie sert encore, et `failing` le dit.
 */
export async function shared<T>(ctx: ExecutionContext, name: string, url: string, type: string, parse: (body: string) => T, fresh: number): Promise<Copy<T>> {
  const key = `https://copie.invalid/v${VERSION}/${name}`;
  const found = await caches.default.match(key);
  const copy = found ? await found.json() as { data: T; at: number } : null;
  const age = copy ? seconds() - copy.at : Infinity;
  const refresh = async () => {
    const next = { data: parse(await (await download(url, type)).text()), at: seconds() };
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
    return { ...await refresh(), failing: false };
  } catch (error) {
    failed(error);
    if (copy) return { ...copy, failing: true };
    throw error;
  }
}
