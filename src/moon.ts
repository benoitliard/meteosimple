// Phase de la lune, calculée ici : écart de longitude entre la lune et le soleil (Meeus, termes principaux).
const rad = (degrees: number) => degrees * Math.PI / 180;
const NAMES = ['Nouvelle lune', 'Premier croissant', 'Premier quartier', 'Gibbeuse croissante', 'Pleine lune', 'Gibbeuse décroissante', 'Dernier quartier', 'Dernier croissant'];

/** `age` : 0 à 360 degrés, 180 = pleine lune. `lit` : part éclairée, 0 à 1. */
export function moonAt(t: number): { name: string; age: number; lit: number } {
  const c = (t / 86400 + 2440587.5 - 2451545) / 36525;
  const [d, sun, moon, f] = [297.8502 + 445267.1115 * c, 357.5291 + 35999.0503 * c, 134.9634 + 477198.8676 * c, 93.2721 + 483202.0175 * c].map(rad) as [number, number, number, number];
  const shift = 6.289 * Math.sin(moon) + 1.274 * Math.sin(2 * d - moon) + 0.658 * Math.sin(2 * d) + 0.214 * Math.sin(2 * moon)
    - 0.185 * Math.sin(sun) - 0.114 * Math.sin(2 * f) - 1.915 * Math.sin(sun) - 0.02 * Math.sin(2 * sun);
  const age = (((297.8502 + 445267.1115 * c + shift) % 360) + 360) % 360;
  // Les quatre phases principales durent environ une journée (12 degrés) ; le reste du temps, la lune est entre deux.
  const quarter = Math.round(age / 90);
  const name = Math.abs(age - quarter * 90) <= 6.5 ? NAMES[(quarter * 2) % 8] : NAMES[Math.floor(age / 90) * 2 + 1];
  return { name: name as string, age, lit: (1 - Math.cos(rad(age))) / 2 };
}
