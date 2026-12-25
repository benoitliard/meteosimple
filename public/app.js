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
if (navigator.geolocation) {
  locate.hidden = false;
  locate.addEventListener('click', () => {
    state.textContent = 'Recherche de ta position…';
    navigator.geolocation.getCurrentPosition(async ({ coords: { longitude, latitude } }) => {
      try {
        const far = ({ lon, lat }) => Math.hypot((lon - longitude) * Math.cos(latitude * Math.PI / 180), lat - latitude) * 111.2;
        const nearest = (await readPlaces()).reduce((best, place) => (far(place) < far(best) ? place : best));
        if (far(nearest) > 150) state.textContent = 'Ta position est hors du Québec. Cherche un lieu par son nom.';
        else location.href = `/${nearest.slug}`;
      } catch { state.textContent = 'La liste des lieux ne se charge pas. Réessaie plus tard.'; }
    }, ({ code }) => { state.textContent = code === 1 ? 'Position refusée. Cherche ta ville par son nom.' : 'Position introuvable. Cherche ta ville par son nom.'; }, { timeout: 15_000, maximumAge: 600_000 });
  });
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
