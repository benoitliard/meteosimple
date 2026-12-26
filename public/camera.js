// Vidéo d'une caméra de Québec 511 : elle va de Québec 511 au navigateur, sans passer par notre serveur.
import { tr } from './lang.js';

export const cameraPage = (id) => `https://www.quebec511.info/Carte/Fenetres/FenetreVideo.html?id=${id}`;

/** { nodes, stop } : `stop` arrête aussi le téléchargement. */
export function openCamera(id, name) {
  const player = Object.assign(document.createElement('video'), { controls: true, loop: true, playsInline: true, width: 352, height: 240 });
  player.muted = true; // sans cela, le navigateur refuse la lecture automatique
  player.autoplay = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  player.setAttribute('aria-label', tr('Caméra : {name}', { name }));
  const state = Object.assign(document.createElement('p'), { className: 'soft' });
  state.setAttribute('role', 'status');
  player.addEventListener('error', () => {
    if (!player.isConnected) return;
    player.hidden = true;
    state.textContent = tr('Vidéo indisponible pour le moment.');
  });
  player.src = `https://www.quebec511.info/Carte/Fenetres/camera.ashx?id=${id}&format=mp4`;
  return { nodes: [player, state], stop() { player.pause(); player.removeAttribute('src'); player.load(); } };
}
