// Recherche de lieux, partagée par la page et par le Worker.
/** @param {string} text */
export const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/œ/gi, 'oe').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\bste\b/g, 'sainte').replace(/\bst\b/g, 'saint');

/**
 * Le début du nom d'abord, puis le début d'un mot, puis le reste. À égalité, le nom le plus court.
 * @template {{ name: string }} T
 * @param {T[]} places @param {string} query @param {number} most @returns {T[]}
 */
export function find(places, query, most) {
  const wanted = plain(query);
  if (!wanted) return [];
  const rank = (/** @type {string} */ name) => (name === wanted ? 0 : name.startsWith(wanted) ? 1 : ` ${name}`.includes(` ${wanted}`) ? 2 : name.includes(wanted) ? 3 : 4);
  return places.map((place) => ({ place, name: plain(place.name) })).map((entry) => ({ ...entry, rank: rank(entry.name) }))
    .filter((entry) => entry.rank < 4).sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, most).map(({ place }) => place);
}
