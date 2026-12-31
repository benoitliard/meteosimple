// Recherche, position, favoris. La page est déjà lisible sans ce fichier.
import { openCamera } from './camera.js';
import { buoysUrl } from './buoys.js';
import { CHOICES, base, chosen, lang, locale, shown, tr } from './lang.js';
import { find } from './search.js';

/* Langue : le choix reste sur l'appareil. Seul l'accueil français suit un choix déjà fait dans le menu. */
const CHOICE = 'langue';
const saved = () => { try { return localStorage.getItem(CHOICE); } catch { return null; } };
const choose = (name) => { try { localStorage.setItem(CHOICE, name); } catch { /* cet appareil refuse : l'adresse porte la langue */ } };
const menu = document.getElementById('menu');
// Le menu des autres pages ramène au dernier lieu vu, et à ses sections seulement.
const SEEN = 'dernier-lieu';
const HOME = document.querySelector('.brand').pathname.replace(/\/$/, '');
if (document.querySelector('.place:not(.river)')) addEventListener('pagehide', () => {
  const parts = [...menu.querySelectorAll('li:not([hidden]) > a[href^="#"]')].map((link) => link.hash.slice(1));
  try { sessionStorage.setItem(SEEN, JSON.stringify({ path: location.pathname.slice(HOME.length) || '/', parts })); } catch { /* le menu ramène alors à l'accueil */ }
});
else try {
  const { path, parts } = JSON.parse(sessionStorage.getItem(SEEN)) ?? {};
  if (parts?.length) for (const link of menu.querySelectorAll('[data-part]')) {
    link.pathname = `${HOME}${path}`;
    link.parentElement.hidden = !parts.includes(link.dataset.part);
  }
} catch { /* rien de gardé */ }
// Une section visée peut arriver après la page : on y retourne, sauf si la personne a déjà bougé.
let aimed = decodeURIComponent(location.hash.slice(1));
for (const move of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(move, () => { aimed = ''; }, { once: true, passive: true });
const aim = () => { if (aimed) document.getElementById(aimed)?.scrollIntoView(); };
for (const drop of document.querySelectorAll('.drop')) drop.addEventListener('click', ({ target }) => {
  const link = target.closest('a');
  if (link?.dataset.lang) choose(link.dataset.lang);
  if (link) drop.hidePopover?.();
});
{
  const there = saved() !== chosen && document.querySelector(`[data-lang="${CHOICES.find((name) => name === saved())}"]`);
  if (there && location.pathname === '/') location.replace(there.href);
}

const $ = (id) => document.getElementById(id);
// Installée, l'app n'a pas de barre d'adresse : ce bouton envoie la page lue. L'adresse part sans ses paramètres.
if (navigator.share || navigator.clipboard) {
  const button = $('share');
  const label = button.lastElementChild;
  button.hidden = false;
  button.addEventListener('click', async () => {
    const url = location.origin + location.pathname;
    try {
      if (navigator.share) return await navigator.share({ title: document.title, url });
      await navigator.clipboard.writeText(url);
      label.textContent = tr('Lien copié');
      setTimeout(() => { label.textContent = tr('Partager'); }, 5000);
    } catch (error) { if (error.name !== 'AbortError') console.warn('Partage :', error); } // AbortError : fermé sans choisir
  });
}
const [input, results, state, locate] = ['q', 'results', 'search-state', 'locate'].map($);
let places = null;
let choice = -1;
let stopMap = null;

const readPlaces = () => (places ??= fetch('/places.json').then((response) => {
  if (!response.ok) throw new Error(`réponse ${response.status}`);
  return response.json();
}).then((data) => data.places.map(([slug, name, region, lon, lat]) => ({ slug, name, region, lon, lat })))
  .catch((error) => { places = null; throw error; }));

function close() {
  results.hidden = true;
  choice = -1;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}
function mark(next) {
  const items = [...results.children];
  choice = (next + items.length) % items.length;
  items.forEach((item, i) => item.setAttribute('aria-selected', String(i === choice)));
  items[choice].scrollIntoView({ block: 'nearest' });
  input.setAttribute('aria-activedescendant', items[choice].id);
}
async function suggest() {
  const query = input.value;
  if (!query.trim()) { state.textContent = ''; return close(); }
  let found;
  try { found = find(await readPlaces(), query, 7); } catch { state.textContent = tr('La liste des lieux est indisponible pour le moment. Appuie sur Entrée pour chercher.'); return; }
  if (query !== input.value) return; // une lettre de plus est arrivée entre-temps
  state.textContent = found.length ? '' : tr('Aucun lieu trouvé.');
  if (!found.length) return close();
  choice = -1;
  input.removeAttribute('aria-activedescendant');
  results.replaceChildren(...found.map(({ slug, name, region }, i) => {
    const item = Object.assign(document.createElement('li'), { id: `r${i}`, role: 'option' });
    const link = Object.assign(document.createElement('a'), { href: `${base}/${slug}`, tabIndex: -1 });
    link.append(name, Object.assign(document.createElement('span'), { className: 'soft', textContent: region }));
    item.setAttribute('aria-selected', 'false');
    item.append(link);
    return item;
  }));
  results.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}
input?.addEventListener('focus', () => readPlaces().catch(() => {}), { once: true }); // une page de texte n'a pas de recherche
input?.addEventListener('input', suggest);
input?.addEventListener('keydown', (event) => {
  if (results.hidden) return;
  if (event.key === 'ArrowDown') mark(choice + 1);
  else if (event.key === 'ArrowUp') mark(choice < 0 ? -1 : choice - 1);
  else if (event.key === 'Enter') results.children[Math.max(0, choice)].firstChild.click();
  else if (event.key === 'Escape') close();
  else return;
  event.preventDefault();
});
document.addEventListener('pointerdown', (event) => { if (input && !event.target.closest('.search')) close(); });

// La position reste ici : seul le nom du lieu trouvé part au serveur.
const LAST = 'ici';
const last = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
const OUTSIDE = tr('Ta position est hors du Québec. Cherche un lieu par son nom.');
let granted = false; // l'appareil a déjà répondu à cette page : il peut répondre encore sans rien demander
const position = () => new Promise((resolve, reject) => { navigator.geolocation.getCurrentPosition((found) => { granted = true; resolve(found); }, reject, { timeout: 15_000, maximumAge: 60_000 }); });
const allowed = async () => granted || (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted';
/** Lieu le plus proche de l'appareil, ou null hors du Québec. */
async function nearest() {
  const { coords: { longitude, latitude } } = await position();
  const far = ({ lon, lat }) => Math.hypot((lon - longitude) * Math.cos(latitude * Math.PI / 180), lat - latitude) * 111.2;
  const found = (await readPlaces()).reduce((best, place) => (far(place) < far(best) ? place : best));
  if (far(found) > 150) return null;
  try { localStorage.setItem(LAST, found.slug); } catch { /* cet appareil refuse : la prochaine visite repart de l'estimation */ }
  return found.slug;
}
// Page d'un lieu ouverte comme « ma position » : elle suit l'appareil. Un lieu choisi par son nom ne bouge jamais.
const FOLLOW = 'suivi';
const follow = (slug) => { try { sessionStorage.setItem(FOLLOW, slug); } catch { /* la page garde son lieu */ } };
const followed = () => { try { return sessionStorage.getItem(FOLLOW); } catch { return null; } };
let moveHere = null; // l'accueil change de lieu sur place
let checking = false;
/** Au retour, passe au lieu où l'appareil se trouve maintenant. Ne demande jamais la permission. */
async function catchUp() {
  const { slug } = document.querySelector('main').dataset;
  if (checking || !navigator.geolocation || !(moveHere || (slug && slug === followed()))) return;
  checking = true;
  try {
    if (!await allowed()) return;
    const now = await nearest();
    if (input?.value) return; // une recherche est commencée
    if (moveHere) await moveHere(now);
    else if (now && now !== slug) { follow(now); location.replace(`${base}/${now}`); }
  } catch (error) { console.warn('Position au retour :', error); } finally { checking = false; }
}
if (locate && navigator.geolocation) {
  locate.hidden = false;
  locate.addEventListener('click', async () => {
    state.textContent = tr('Recherche de ta position…');
    try {
      const slug = await nearest();
      if (slug) { follow(slug); location.href = `${base}/${slug}`; }
      else state.textContent = OUTSIDE;
    } catch ({ code }) {
      state.textContent = code === 1 ? tr('Position refusée. Cherche ta ville par son nom.') : code ? tr('Position introuvable. Cherche ta ville par son nom.') : tr('La liste des lieux est indisponible pour le moment. Réessaie plus tard.');
    }
  });
}

/* Page partie sans attendre une source lente : ici, la réponse complète remplace ce qui manquait. */
// En plusieurs fois, avec une limite plus longue à chaque fois : une source bloquée ne retient pas celles qui ont répondu.
const ROUNDS = [2_500, 6_000, 30_000]; // ms d'attente au serveur
const patient = (round) => ({ headers: { 'x-attendre': String(ROUNDS[round]) }, cache: 'reload', signal: AbortSignal.timeout(ROUNDS[round] + 10_000) });
// Ces éléments ne dépendent d'aucune source, ou se remplissent seuls : ils restent en place.
const STAY = '.search, .title, .intro, .whole, h1, h2, #quatorze, #derniers, #soir, #coulee, #printemps, #curieux, #patinoire, #cartes, #ski, #avalanches, #pannes, #metro, #maree, #bouees, #autour, :has(> #carte)';
/** Remplace les enfants de `live` par ceux de `next`, sauf STAY, sans changer l'ordre. Un élément pareil reste en place, ouvert s'il l'était. */
function merge(live, next) {
  const stay = [...live.children].filter((child) => child.matches(STAY));
  const looks = (child) => {
    const copy = child.cloneNode(true);
    for (const added of copy.querySelectorAll('.slide')) added.remove();
    return copy.outerHTML.replaceAll(' open=""', '');
  };
  const before = new Map([...live.children].filter((child) => !stay.includes(child)).map((child) => [looks(child), child]));
  const used = new Set();
  let fresh = [];
  let i = 0;
  for (const child of [...next.children]) {
    if (!child.matches(STAY)) { const same = before.get(looks(child)) ?? child; used.add(same); fresh.push(same); continue; }
    const mark = child.id ? $(child.id) : stay[i];
    i += 1;
    if (mark?.parentElement !== live) continue; // share() l'a mise dans l'autre colonne
    mark.before(...fresh);
    fresh = [];
  }
  live.append(...fresh);
  for (const child of before.values()) if (!used.has(child)) child.remove();
}
let waiting = 0;
/** `read` rend { next, late } : le document, ou null s'il ne sert plus, et s'il y manque encore une source. `boxes` : les boîtes à compléter. En cas d'échec, la page garde ses aveux. */
async function complete(read, boxes) {
  waiting += 1;
  const note = $('late') ?? document.body.appendChild(Object.assign(document.createElement('p'), { id: 'late', role: 'status' }));
  note.textContent = tr('Une source est lente. La suite arrive…');
  for (let round = 0; round < ROUNDS.length; round++) {
    try {
      const { next, late } = await read(round);
      if (!next) break;
      playing?.(); // sa section peut être remplacée
      for (const box of boxes) {
        const fresh = next.querySelectorAll(box);
        document.querySelectorAll(box).forEach((live, i) => { if (fresh[i]) merge(live, fresh[i]); });
      }
      share(true);
      openCameras();
      slideHours();
      for (const link of menu.querySelectorAll('a[href^="#"]')) link.parentElement.hidden = !$(link.hash.slice(1));
      aim();
      if (!late) break;
    } catch (error) { console.warn('Suite de la page :', error); }
  }
  waiting -= 1;
  if (!waiting) note.remove();
}
const fragment = async (response) => {
  if (!response.ok) throw new Error(`réponse ${response.status}`);
  return Object.assign(document.createElement('template'), { innerHTML: `<div class="place">${await response.json()}</div>` }).content;
};
async function completePage() {
  const slug = $('here')?.dataset.slug;
  await complete(async (round) => {
    const response = await fetch(location.href, patient(round));
    if (!response.ok) throw new Error(`réponse ${response.status}`);
    const next = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (slug !== $('here')?.dataset.slug) next.getElementById('here').remove(); // l'accueil montre déjà un autre lieu
    return { next, late: 'late' in next.body.dataset };
  }, ['.place > .whole', '.place > .side', '.elsewhere', '.slopes']);
  listPlaces();
}

/* Favoris : gardés sur l'appareil, dans l'ordre choisi. À l'accueil, la liste passe avant tout le reste. */
const KEY = 'lieux';
const MOST = 12;
function favourites() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((slug) => typeof slug === 'string') : [];
  } catch { return []; }
}

// Accueil : la météo d'ici. L'appareil la précise s'il en a déjà la permission. Sinon : sa dernière position,
// puis le premier lieu gardé. La ville estimée par le serveur ne sert qu'à un visiteur sans lieu gardé.
const here = $('here');
if (here) {
  here.dataset.known = last() ?? ''; // position donnée par l'appareil : elle seule porte « Ici » dans la liste
  const label = (text, exact) => {
    if (text) $('here-how').textContent = text;
    const button = $('here-exact');
    if (!button || exact || !navigator.geolocation) return;
    button.hidden = false;
    button.addEventListener('click', async () => {
      button.disabled = true;
      state.textContent = '';
      try {
        const slug = await nearest();
        if (slug) await show(slug, tr('Selon la position de ton appareil.'), true);
        else state.textContent = OUTSIDE;
      } catch ({ code }) { state.textContent = code === 1 ? tr('Position refusée. Cherche ta ville par son nom.') : tr('Position introuvable. Cherche ta ville par son nom.'); }
      button.disabled = false;
    });
  };
  const show = async (slug, text, exact) => {
    if (exact) here.dataset.known = slug;
    if (slug !== here.dataset.slug) {
      const response = await fetch(`${base}/api/ici/${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`réponse ${response.status}`);
      playing?.();
      here.innerHTML = await response.json(); // fragment déjà échappé par notre serveur
      here.dataset.slug = slug;
      here.hidden = false;
      watchMap();
      watchSections();
      openCameras();
      slideHours();
      for (const link of menu.querySelectorAll('a[href^="#"]')) link.parentElement.hidden = !$(link.hash.slice(1));
      aim();
      if (response.headers.has('x-en-retard')) complete(async (round) => {
        const response = await fetch(`${base}/api/ici/${encodeURIComponent(slug)}`, patient(round));
        const next = await fragment(response);
        return { next: here.dataset.slug === slug ? next : null, late: response.headers.has('x-en-retard') };
      }, ['.place > .whole', '.place > .side']);
    }
    listPlaces();
    if (exact) $('here-exact').hidden = true;
    label(text, exact);
  };
  moveHere = async (slug) => {
    if (!slug) { if (last()) $('here-how').textContent = tr('Ta dernière position connue.'); return; } // hors du Québec
    const moved = slug !== here.dataset.slug;
    await show(slug, tr('Selon la position de ton appareil.'), true);
    if (moved) scrollTo(0, 0); // un autre lieu : son nom doit se voir
  };
  // « Ici » ouvre la page du lieu, qui suit alors l'appareil elle aussi.
  document.addEventListener('click', ({ target }) => {
    const { known } = here.dataset;
    if (known && target.closest?.('a')?.pathname === `${base}/${known}`) follow(known);
  });
  (async () => {
    // Sans permission déjà donnée, rien n'est demandé à l'arrivée.
    if (navigator.geolocation && await allowed().catch(() => false)) {
      const slug = await nearest().catch(() => null);
      if (slug) return show(slug, tr('Selon la position de ton appareil.'), true);
    }
    const slug = last();
    if (slug) return show(slug, tr('Ta dernière position connue.'), false);
    const [first] = favourites();
    return first ? show(first, tr('Le premier de tes lieux.'), false) : label('', false);
  })().catch((error) => { console.warn('Météo d’ici :', error); label('', false); });
}

function keep(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch { state.textContent = tr('Cet appareil refuse de garder tes lieux.'); return false; }
}
const star = $('star');
if (star) {
  const { slug, name } = document.querySelector('main').dataset;
  const draw = () => {
    const kept = favourites().includes(slug);
    star.setAttribute('aria-pressed', String(kept));
    star.querySelector('span').textContent = kept ? tr('Gardé') : tr('Garder');
    star.title = kept ? tr('Retirer de tes lieux') : tr('Ajouter à tes lieux');
  };
  star.hidden = false;
  star.addEventListener('click', () => {
    const list = favourites();
    const had = list.includes(slug);
    if (!had && list.length >= MOST) { state.textContent = tr('Tu gardes déjà {n} lieux. Retires-en un d’abord.', { n: MOST }); return; }
    if (keep(had ? list.filter((other) => other !== slug) : [...list, slug])) state.textContent = had ? tr('{name} n’est plus dans tes lieux.', { name }) : tr('{name} est dans tes lieux. Retrouve-les à l’accueil.', { name });
    draw();
  });
  draw();
}

const kept = $('favourites');
const MAP = 'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0zM15 5.764v15M9 3.236v15';
const drawing = (path) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
let asked = 0;
/** « Ici » d'abord, puis les lieux gardés. Chaque ligne mène à la page du lieu ou à sa carte. */
async function listPlaces(round = -1) {
  if (!kept) return;
  const list = favourites();
  $('hint').hidden = Boolean(list.length);
  kept.hidden = !list.length;
  document.querySelector('.lead').classList.toggle('sr', Boolean(list.length)); // la liste est le titre du retour
  for (const link of document.querySelectorAll('.cities:not(#favourites ul) a')) link.parentElement.hidden = false;
  const mine = ++asked;
  if (!list.length) return;
  const near = here.dataset.known;
  const all = [...(near ? [near] : []), ...list.filter((slug) => slug !== near)];
  const box = kept.querySelector('ul');
  let late = false;
  if (!box.children.length) box.replaceChildren(...all.map(() => document.createElement('li'))); // la place est déjà prise : rien ne saute
  try {
    const response = await fetch(`${base}/api/lieux?v=${all.join(',')}`, round >= 0 ? patient(round) : { signal: AbortSignal.timeout(20_000) });
    late = round + 1 < ROUNDS.length && response.headers.has('x-en-retard');
    if (!response.ok) throw new Error(`réponse ${response.status}`);
    const { rows, sure } = await response.json();
    if (mine !== asked) return;
    kept.querySelector('.unchecked').hidden = sure;
    box.innerHTML = rows.join(''); // fragments déjà échappés par notre serveur
  } catch (error) {
    console.warn('Favoris :', error);
    if (mine === asked && !box.querySelector('a')) box.replaceChildren(Object.assign(document.createElement('li'), { className: 'warn', textContent: tr('Tes lieux sont indisponibles pour le moment.') }));
    return;
  }
  for (const row of box.children) {
    const link = row.querySelector('a');
    const slug = link.dataset.slug;
    const label = link.querySelector('.name');
    const name = label.firstChild.textContent;
    if (slug === near) label.prepend(Object.assign(document.createElement('span'), { className: 'mark', textContent: tr('Ici') }));
    const map = Object.assign(document.createElement('a'), { className: 'to-map', href: `${base}/${slug}#carte`, title: tr('Carte de {name}', { name }), innerHTML: drawing(MAP) });
    map.setAttribute('aria-label', tr('Carte de {name}', { name }));
    row.append(map);
    if (!list.includes(slug)) continue;
    const tool = (path, text, change) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'tool', title: text, innerHTML: drawing(path) });
      button.setAttribute('aria-label', `${text}${lang === 'fr' ? '\u00a0' : ''}: ${name}`);
      button.addEventListener('click', async () => {
        const row = [...box.children].indexOf(button.closest('li'));
        if (!keep(change(favourites()))) return;
        await listPlaces();
        // La liste est refaite : le clavier reste au même outil, ou va à la ligne voisine.
        const same = [...box.querySelectorAll('.tool')].find((other) => other.getAttribute('aria-label') === button.getAttribute('aria-label') && !other.disabled);
        const near = box.children[Math.min(row, box.children.length - 1)]?.querySelector('.tool:not(:disabled)');
        (kept.hidden ? input : same ?? near ?? $('arrange')).focus();
      });
      return button;
    };
    const up = tool('M12 19V5M5 12l7-7 7 7', tr('Monter'), (now) => { const i = now.indexOf(slug); const j = now.findLastIndex((other, k) => k < i && other !== near); return j < 0 ? now : now.with(i, now[j]).with(j, slug); });
    up.disabled = slug === near || list.filter((other) => other !== near)[0] === slug;
    row.append(up, tool('M18 6 6 18M6 6l12 12', tr('Retirer'), (now) => now.filter((other) => other !== slug)));
  }
  for (const link of document.querySelectorAll('.cities:not(#favourites ul) a')) link.parentElement.hidden = all.includes(link.dataset.slug);
  if (late) listPlaces(round + 1); // une température ou un avis manque encore
}
listPlaces();
$('arrange')?.addEventListener('click', ({ currentTarget: button }) => {
  const on = kept.classList.toggle('arranging');
  button.setAttribute('aria-pressed', String(on));
  button.textContent = on ? tr('Terminé') : tr('Modifier');
});

/** Appelle `work` une fois, quand l'élément approche de l'écran. */
function nearScreen(element, work) {
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
    observer.disconnect();
    work();
  }, { rootMargin: '300px' });
  observer.observe(element);
  return () => observer.disconnect();
}
/** À l'accueil, le lieu peut changer : la carte du lieu précédent s'arrête. */
function watchMap() {
  stopMap?.();
  const section = $('carte');
  if (!section) return;
  let over = false;
  const leave = nearScreen(section, () => {
    import('./map.js').then(({ start }) => { if (!over) stopMap = start(section); }).catch((error) => { console.warn('Carte :', error); section.textContent = tr('Carte indisponible pour le moment.'); });
  });
  stopMap = () => { over = true; leave(); };
}
watchMap();

/** Remplit un bloc avec un fragment déjà échappé par notre serveur. Une réponse dépassée est ignorée. */
const turns = new WeakMap();
/** `source` : liste lue ici à la source, puis envoyée au serveur pour sa mise en forme. */
async function fill(box, path, failure, source = null) {
  const mine = (turns.get(box) ?? 0) + 1;
  turns.set(box, mine);
  try {
    const read = source && await fetch(source, { signal: AbortSignal.timeout(20_000) });
    if (read && !read.ok) throw new Error(`source : réponse ${read.status}`);
    const body = await read?.text();
    let response;
    for (let left = 4; ; left--) {
      response = await fetch(`${base}/api/${path}`, { ...(read && { method: 'POST', body }), signal: AbortSignal.timeout(40_000) });
      if (response.ok || !left || !response.headers.has('x-en-retard')) break;
      if (turns.get(box) !== mine) return;
      // La source est lente : le serveur continue de la lire, et la prochaine demande trouvera sa copie.
      if (box.firstElementChild?.matches('p.soft')) box.firstElementChild.textContent = tr('Une source est lente. La suite arrive…');
      await new Promise((resolve) => { setTimeout(resolve, 5000); });
    }
    if (!response.ok) throw new Error(`réponse ${response.status}`);
    const text = await response.json();
    if (turns.get(box) === mine) box.innerHTML = text;
  } catch (error) {
    console.warn(path, error);
    if (turns.get(box) === mine) box.textContent = failure;
  }
}
/** Signes du printemps : une moyenne par demi-mois, lue ici. Rien n'est demandé au serveur. */
async function showSigns(box) {
  try {
    const [{ SIGNS, bestDays, parseSpring, signsAt }, { periodOf }, response] = await Promise.all([import('./spring.js'), import('./birds.js'), fetch('/printemps.json?v=1', { signal: AbortSignal.timeout(20_000) })]);
    if (!response.ok) throw new Error(`réponse ${response.status}`);
    const signs = parseSpring(await response.json());
    const place = [Number(box.dataset.lon), Number(box.dataset.lat)];
    const { now, soon, none } = signsAt(signs, periodOf(new Date()), ...place);
    const days = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: 'long' });
    const list = (title, keys) => {
      if (!keys.length) return [];
      const [head, rows] = [document.createElement('h3'), document.createElement('ul')];
      head.textContent = title;
      rows.className = 'facts';
      rows.append(...keys.map((key) => {
        const [row, name, when] = ['li', 'span', 'span'].map((tag) => document.createElement(tag));
        name.textContent = tr(SIGNS.find(([one]) => one === key)[1]);
        when.className = 'soft';
        when.textContent = shown(tr('surtout {when}', { when: days.formatRange(...bestDays(signs[key], ...place)) }));
        row.append(name, when);
        return row;
      }));
      return [head, rows];
    };
    const note = document.createElement('p');
    note.className = 'soft small';
    note.textContent = `${none.length === SIGNS.length ? `${tr('Trop peu de gens observent la nature ici pour le dire.')} ` : !now.length && !soon.length ? `${tr('Aucun signe attendu ici dans le prochain mois.')} ` : ''}${tr('Moyenne de 2021 à 2026, et non les observations d’aujourd’hui. Regarde sans cueillir : le trille blanc et la sanguinaire sont des espèces vulnérables à la récolte. Source : iNaturalist, publié par GBIF.')}`;
    box.replaceChildren(...list(tr('En ce moment'), now), ...list(tr('Bientôt'), soon), note);
  } catch (error) {
    console.warn('Printemps :', error);
    box.textContent = tr('Cette section est indisponible pour le moment.');
  }
}
/* Grand écran : les dernières sections vont dans la colonne qui a de la place. Au téléphone, il n'y a qu'une colonne. */
const WIDE = matchMedia('(min-width: 1000px)'); // comme dans style.css
/** Hauteur habituelle, en pixels, des sections qui se remplissent plus tard. */
const ROOM = { cartes: 900, quatorze: 600, derniers: 1200, ski: 600, avalanches: 420, pannes: 300, metro: 420, soir: 930, coulee: 540, printemps: 500, curieux: 1130, patinoire: 1300 };
/** Essaie tous les partages et garde le plus égal. `late` : la page est déjà lue, alors rien ne bouge si une de ces sections est à l'écran ou au-dessus. */
function share(late = false) {
  const [left, right] = document.querySelectorAll('.place:not([hidden]) > .side');
  if (!WIDE.matches || !right) return;
  const free = ['soir', 'coulee', 'printemps', 'derniers', 'curieux', 'patinoire'].map($).filter(Boolean);
  if (late && free.some((section) => section.getBoundingClientRect().top < innerHeight)) return;
  const height = (section) => Math.max(ROOM[section.id] ?? 0, section.offsetHeight) + 16;
  const fixed = (side) => [...side.children].filter((child) => !free.includes(child)).reduce((sum, child) => sum + height(child), 0);
  const start = fixed(left) - fixed(right);
  const isRight = (choice, i) => Boolean(choice & (1 << i));
  const gap = (choice) => Math.abs(free.reduce((sum, section, i) => sum + (isRight(choice, i) ? -1 : 1) * height(section), start));
  const best = Array.from({ length: 1 << free.length }, (_, choice) => choice).reduce((a, b) => (gap(b) < gap(a) ? b : a));
  const last = $('autour');
  free.forEach((section, i) => { if (isRight(best, i)) right.insertBefore(section, last?.parentElement === right ? last : null); else left.append(section); });
}
WIDE.addEventListener('change', () => share());
/** Sections lues après la page. À l'accueil, le lieu peut changer : elles repartent avec lui. */
function watchSections() {
  share();
  const later = (id, path, failure) => { const box = $(id); if (box) nearScreen(box, () => fill(box, `${path}/${box.dataset.slug}`, failure)); };
  const fortnight = $('fortnight');
  if (fortnight) nearScreen(fortnight, () => fill(fortnight, `quatorze/${fortnight.dataset.slug}`, tr('La tendance est indisponible pour le moment.')).then(slideHours));
  later('past', 'derniers', tr('Les derniers jours sont indisponibles pour le moment.'));
  later('night', 'soir', tr('Le ciel de cette nuit est indisponible pour le moment.'));
  later('sap', 'coulee', tr('L’estimation de la coulée est indisponible pour le moment.'));
  later('rink', 'patinoire', tr('L’estimation pour la patinoire est indisponible pour le moment.'));
  later('outages', 'pannes', tr('Impossible de vérifier les pannes pour le moment.'));
  later('transit', 'metro', tr('Impossible de vérifier l’état du REM pour le moment.'));
  later('slopes', 'ski', tr('La météo des montagnes est indisponible pour le moment.'));
  later('slides', 'avalanches', tr('Impossible de vérifier le danger d’avalanche pour le moment.'));
  const signs = $('signs');
  if (signs) nearScreen(signs, () => showSigns(signs));
  const curious = $('curious');
  if (curious) nearScreen(curious, () => fill(curious, `curieux/${curious.dataset.slug}`, tr('Cette section est indisponible pour le moment.')));
  watchTide();
}
function watchTide() {
  const [tide, port, surge] = [$('tide'), $('port'), $('surge')];
  if (!tide) return;
  const PORT = 'port';
  const show = () => {
    const name = port?.value ?? tide.dataset.port;
    fill(tide, `maree/${name}`, tr('Marée indisponible pour le moment.'));
    if (surge) fill(surge, `surcote/${name}`, tr('L’onde de tempête est inconnue pour le moment.'));
  };
  // Page du fleuve : le port choisi est gardé sur l'appareil. Une adresse qui nomme un port passe avant.
  if (port) {
    let mine = null;
    try { mine = localStorage.getItem(PORT); } catch { /* cet appareil refuse : le port par défaut sert */ }
    if (!new URLSearchParams(location.search).has('port') && [...port.options].some(({ value }) => value === mine)) port.value = mine;
    port.addEventListener('change', () => {
      try { localStorage.setItem(PORT, port.value); } catch { /* le choix vaut pour cette visite */ }
      tide.textContent = tr('Calcul de la marée…');
      if (surge) surge.textContent = '';
      show();
    });
  }
  nearScreen(tide, show);
}
watchSections();
const copy = $('copy');
const canShare = copy?.dataset.share !== undefined && Boolean(navigator.share);
if (copy && (navigator.clipboard || canShare)) {
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    if (canShare) return navigator.share({ title: document.title, url: copy.dataset.copy }).catch(() => {}); // menu fermé sans choisir
    try { await navigator.clipboard.writeText(copy.dataset.copy); copy.textContent = tr('Copié'); } catch { getSelection().selectAllChildren(copy.previousElementSibling); }
  });
}
const buoys = $('buoys');
if (buoys) nearScreen(buoys, () => fill(buoys, 'bouees', tr('Bouées indisponibles pour le moment.'), buoysUrl(Date.now() / 1000)));

// Une page laissée ouverte se relit au retour. Après une vraie absence, elle repart du haut ; après un court détour, elle garde sa place.
// L'heure de sortie est gardée : un téléphone peut aussi vider la page, puis la relire lui-même.
const LONG = 10 * 60_000; // ms
const LEFT = 'sortie';
const opened = Date.now();
let reading = false; // la page se relit : la quitter ainsi n'est pas une sortie
const memory = (use) => { try { return use(sessionStorage); } catch { return null; } }; // stockage refusé : la page garde sa place
const away = () => { const at = Number(memory((store) => store.getItem(LEFT))); return at > 0 && Date.now() - at > LONG; };
if (away() && performance.getEntriesByType('navigation')[0]?.type === 'reload') {
  history.scrollRestoration = 'manual';
  history.replaceState(history.state, '', location.pathname + location.search); // sans la section visée
  aimed = '';
  scrollTo(0, 0);
  // Vidée par le téléphone, la page a pu être replacée pendant sa lecture.
  let still = true;
  for (const move of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(move, () => { still = false; }, { once: true, passive: true });
  addEventListener('load', () => setTimeout(() => { if (still) scrollTo(0, 0); }));
}
memory((store) => store.removeItem(LEFT));
// Le navigateur replace la page jusqu'à la fin du chargement : son réglage revient après.
addEventListener('load', () => setTimeout(() => { history.scrollRestoration = 'auto'; }, 2000));
document.addEventListener('visibilitychange', () => {
  if (reading) return;
  if (document.hidden) { memory((store) => store.setItem(LEFT, Date.now())); return; }
  if (Date.now() - opened > LONG && !input.value) {
    reading = true;
    if (away()) { history.scrollRestoration = 'manual'; scrollTo(0, 0); }
    location.reload();
  } else {
    memory((store) => store.removeItem(LEFT));
    catchUp();
  }
});
// Page relue après une absence : l'accueil cherche déjà sa position, la page d'un lieu le fait ici.
if (!here && performance.getEntriesByType('navigation')[0]?.type === 'reload') catchUp();

// Caméras de Québec 511 : la vidéo joue dans la page, une à la fois. Sans ce fichier, le lien ouvre Québec 511.
let playing = null;
/** Prochaines heures : deux flèches et le glissement à la souris. Au doigt, la bande défile déjà. */
function slideHours() { document.querySelectorAll('.hours').forEach(slide); }
function slide(hours) {
  if (hours.parentElement.querySelector('.slide')) return;
  const days = Boolean(hours.closest('#quatorze'));
  const COLUMN = 56; // largeur d'une heure, comme .hours li dans style.css
  const tools = Object.assign(document.createElement('div'), { className: 'slide', dir: 'ltr' }); // le temps va de gauche à droite dans toutes les langues
  const [back, next] = [['m15 18-6-6 6-6', tr(days ? 'Jours précédents' : 'Heures précédentes'), -1], ['m9 18 6-6-6-6', tr(days ? 'Jours suivants' : 'Heures suivantes'), 1]].map(([path, text, way]) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', title: text, innerHTML: drawing(path) });
    button.setAttribute('aria-label', text);
    button.addEventListener('click', () => {
      const step = Math.max(1, Math.floor(hours.clientWidth / COLUMN) - 2) * COLUMN; // deux heures restent à l'écran, comme repère
      hours.scrollBy({ left: way * step, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    return button;
  });
  tools.append(back, next);
  const draw = () => {
    const rest = hours.scrollWidth - hours.clientWidth;
    tools.hidden = rest < 2;
    back.setAttribute('aria-disabled', String(hours.scrollLeft < 2));
    next.setAttribute('aria-disabled', String(hours.scrollLeft > rest - 2));
  };
  hours.before(tools);
  hours.addEventListener('scroll', draw, { passive: true });
  new ResizeObserver(draw).observe(hours);
  let from = null;
  hours.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button || event.offsetY > hours.clientHeight) return; // plus bas : la barre de défilement
    from = event.clientX + hours.scrollLeft;
    hours.setPointerCapture(event.pointerId);
  });
  hours.addEventListener('pointermove', (event) => { if (from !== null) hours.scrollLeft = from - event.clientX; });
  for (const end of ['pointerup', 'pointercancel']) hours.addEventListener(end, () => { from = null; });
}
slideHours();
function openCameras() {
  for (const link of document.querySelectorAll('a[data-camera]')) {
    const name = link.textContent;
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'camera' });
    button.append(...link.childNodes, Object.assign(document.createElement('span'), { className: 'soft' }));
    const state = (open) => { button.setAttribute('aria-expanded', String(open)); button.lastChild.textContent = tr(open ? 'Fermer' : 'Voir'); };
    const box = document.createElement('div');
    state(false);
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') === 'true';
      playing?.();
      if (open) return;
      const camera = openCamera(link.dataset.camera, name);
      link.textContent = tr('Voir chez Québec 511');
      box.append(...camera.nodes, link);
      state(true);
      playing = () => { camera.stop(); box.replaceChildren(); state(false); playing = null; };
    });
    link.replaceWith(button, box);
  }
}
openCameras();
if ('late' in document.body.dataset) completePage();
