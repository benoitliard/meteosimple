// Recherche, position, favoris. La page est déjà lisible sans ce fichier.
import { find } from './search.js';

const $ = (id) => document.getElementById(id);
const [input, results, state, locate] = ['q', 'results', 'search-state', 'locate'].map($);
let places = null;
let choice = -1;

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
  try { found = find(await readPlaces(), query, 7); } catch { state.textContent = 'La liste des lieux ne se charge pas. Appuie sur Entrée pour chercher.'; return; }
  if (query !== input.value) return; // une lettre de plus est arrivée entre-temps
  state.textContent = found.length ? '' : 'Aucun lieu trouvé.';
  if (!found.length) return close();
  choice = -1;
  input.removeAttribute('aria-activedescendant');
  results.replaceChildren(...found.map(({ slug, name, region }, i) => {
    const item = Object.assign(document.createElement('li'), { id: `r${i}`, role: 'option' });
    const link = Object.assign(document.createElement('a'), { href: `/${slug}`, tabIndex: -1 });
    link.append(name, Object.assign(document.createElement('span'), { className: 'soft', textContent: region }));
    item.setAttribute('aria-selected', 'false');
    item.append(link);
    return item;
  }));
  results.hidden = false;
  input.setAttribute('aria-expanded', 'true');
}
input.addEventListener('focus', () => readPlaces().catch(() => {}), { once: true });
input.addEventListener('input', suggest);
input.addEventListener('keydown', (event) => {
  if (results.hidden) return;
  if (event.key === 'ArrowDown') mark(choice + 1);
  else if (event.key === 'ArrowUp') mark(choice < 0 ? -1 : choice - 1);
  else if (event.key === 'Enter') results.children[Math.max(0, choice)].firstChild.click();
  else if (event.key === 'Escape') close();
  else return;
  event.preventDefault();
});
document.addEventListener('pointerdown', (event) => { if (!event.target.closest('.search')) close(); });

// La position reste ici : seul le nom du lieu trouvé part au serveur.
const LAST = 'ici';
const last = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
const OUTSIDE = 'Ta position est hors du Québec. Cherche un lieu par son nom.';
const position = () => new Promise((resolve, reject) => { navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 15_000, maximumAge: 600_000 }); });
/** Lieu le plus proche de l'appareil, ou null hors du Québec. */
async function nearest() {
  const { coords: { longitude, latitude } } = await position();
  const far = ({ lon, lat }) => Math.hypot((lon - longitude) * Math.cos(latitude * Math.PI / 180), lat - latitude) * 111.2;
  const found = (await readPlaces()).reduce((best, place) => (far(place) < far(best) ? place : best));
  if (far(found) > 150) return null;
  try { localStorage.setItem(LAST, found.slug); } catch { /* cet appareil refuse : la prochaine visite repart de l'estimation */ }
  return found.slug;
}
if (navigator.geolocation) {
  locate.hidden = false;
  locate.addEventListener('click', async () => {
    state.textContent = 'Recherche de ta position…';
    try {
      const slug = await nearest();
      if (slug) location.href = `/${slug}`;
      else state.textContent = OUTSIDE;
    } catch ({ code }) {
      state.textContent = code === 1 ? 'Position refusée. Cherche ta ville par son nom.' : code ? 'Position introuvable. Cherche ta ville par son nom.' : 'La liste des lieux ne se charge pas. Réessaie plus tard.';
    }
  });
}

// Accueil : la météo d'ici. Le serveur estime la ville ; l'appareil la précise s'il en a déjà la permission.
const here = $('here');
if (here) {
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
        if (slug) await show(slug, 'Selon la position de ton appareil.', true);
        else state.textContent = OUTSIDE;
      } catch ({ code }) { state.textContent = code === 1 ? 'Position refusée. Cherche ta ville par son nom.' : 'Position introuvable. Cherche ta ville par son nom.'; }
      button.disabled = false;
    });
  };
  const show = async (slug, text, exact) => {
    if (slug !== here.dataset.slug) {
      const response = await fetch(`/api/ici/${encodeURIComponent(slug)}`);
      if (!response.ok) throw new Error(`réponse ${response.status}`);
      here.innerHTML = await response.json(); // fragment déjà échappé par notre serveur
      here.dataset.slug = slug;
      here.hidden = false;
    }
    if (exact) $('here-exact').hidden = true;
    label(text, exact);
  };
  const allowed = async () => (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted';
  (async () => {
    // Sans permission déjà donnée, rien n'est demandé à l'arrivée.
    if (navigator.geolocation && await allowed().catch(() => false)) {
      const slug = await nearest().catch(() => null);
      if (slug) return show(slug, 'Selon la position de ton appareil.', true);
    }
    const slug = last();
    return slug ? show(slug, 'Ta dernière position connue.', false) : label('', false);
  })().catch((error) => { console.warn('Météo d’ici :', error); label('', false); });
}

const KEY = 'lieux';
const MOST = 12;
function favourites() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((slug) => typeof slug === 'string') : [];
  } catch { return []; }
}
const star = $('star');
if (star) {
  const { slug } = document.querySelector('main').dataset;
  const draw = () => {
    const kept = favourites().includes(slug);
    star.setAttribute('aria-pressed', String(kept));
    star.title = kept ? 'Retirer de tes lieux' : 'Ajouter à tes lieux';
  };
  star.hidden = false;
  star.addEventListener('click', () => {
    const list = favourites();
    const next = list.includes(slug) ? list.filter((other) => other !== slug) : [slug, ...list];
    if (next.length > MOST) { state.textContent = `Tu gardes déjà ${MOST} lieux. Retires-en un d’abord.`; return; }
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { state.textContent = 'Cet appareil refuse de garder tes lieux.'; }
    draw();
  });
  draw();
}

const kept = $('favourites');
if (kept && favourites().length) {
  fetch(`/api/lieux?v=${favourites().join(',')}`).then((response) => (response.ok ? response.json() : Promise.reject(new Error(`réponse ${response.status}`)))).then((rows) => {
    kept.querySelector('ul').innerHTML = rows.join(''); // fragments déjà échappés par notre serveur
    kept.hidden = !rows.length;
    const mine = favourites().map((slug) => `/${slug}`);
    for (const link of document.querySelectorAll('.cities:not(#favourites ul) a')) if (mine.includes(link.getAttribute('href'))) link.parentElement.remove();
  }).catch((error) => console.warn('Favoris :', error));
}

// Le radar se charge seulement quand il approche de l'écran.
const radar = $('radar');
if (radar) {
  new IntersectionObserver((entries, observer) => {
    if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
    observer.disconnect();
    import('./radar.js').then(({ start }) => start(radar)).catch((error) => { console.warn('Radar :', error); radar.textContent = 'Radar indisponible pour le moment.'; });
  }, { rootMargin: '300px' }).observe(radar);
}

// Une page laissée ouverte se relit au retour.
const opened = Date.now();
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - opened > 10 * 60_000 && !input.value) location.reload(); });

// Caméras de Québec 511 : la vidéo joue dans la page, une à la fois. Sans ce fichier, le lien ouvre Québec 511.
let playing = null;
for (const link of document.querySelectorAll('a[data-camera]')) {
  const name = link.textContent;
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'camera', textContent: name });
  const box = document.createElement('div');
  const stop = () => {
    const player = box.querySelector('video');
    if (player) { player.pause(); player.removeAttribute('src'); player.load(); } // arrête aussi le téléchargement
    box.replaceChildren();
    button.setAttribute('aria-expanded', 'false');
    playing = null;
  };
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') === 'true';
    playing?.();
    if (open) return;
    const player = Object.assign(document.createElement('video'), { controls: true, loop: true, playsInline: true, width: 352, height: 240 });
    player.muted = true; // sans cela, le navigateur refuse la lecture automatique
    player.autoplay = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    player.setAttribute('aria-label', `Caméra : ${name}`);
    const state = Object.assign(document.createElement('p'), { className: 'soft' });
    state.setAttribute('role', 'status');
    player.addEventListener('error', () => {
      if (!player.isConnected) return;
      player.hidden = true;
      state.textContent = 'Vidéo indisponible pour le moment.';
    });
    link.textContent = 'Voir chez Québec 511';
    box.append(player, state, link);
    button.setAttribute('aria-expanded', 'true');
    playing = stop;
    player.src = `https://www.quebec511.info/Carte/Fenetres/camera.ashx?id=${link.dataset.camera}&format=mp4`;
  });
  link.replaceWith(button, box);
}
