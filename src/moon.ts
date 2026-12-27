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

const DAY = 86400;
const sin = (degrees: number) => Math.sin(rad(degrees));
const cos = (degrees: number) => Math.cos(rad(degrees));

/** Hauteur du bord supérieur de la lune en degrés, réfraction et parallaxe comprises : 0 au lever et au coucher. Repris du projet acurite. */
export function moonAltitude(t: number, [longitude, latitude]: [number, number]): number {
  const days = (t - 946728000) / DAY;
  const c = days / 36525;
  const [d, m, n, f] = [297.8502 + 445267.1115 * c, 357.5291 + 35999.0503 * c, 134.9634 + 477198.8676 * c, 93.2721 + 483202.0175 * c] as [number, number, number, number];
  const sun = 280.4665 + 36000.7698 * c + 1.915 * sin(m) + 0.020 * sin(2 * m);
  const angle = d + 6.289 * sin(n) + 1.274 * sin(2 * d - n) + 0.658 * sin(2 * d) + 0.214 * sin(2 * n) - 0.186 * sin(m) - 0.114 * sin(2 * f)
    + 0.059 * sin(2 * d - 2 * n) + 0.057 * sin(2 * d - m - n) + 0.053 * sin(2 * d + n) + 0.046 * sin(2 * d - m) - 0.041 * sin(m - n)
    - 0.035 * sin(d) - 0.030 * sin(m + n) - 1.915 * sin(m) - 0.020 * sin(2 * m);
  const along = angle + sun; // longitude et latitude sur l'écliptique
  const beta = 5.128 * sin(f) + 0.281 * sin(n + f) + 0.278 * sin(n - f) + 0.173 * sin(2 * d - f) + 0.055 * sin(2 * d - n + f)
    + 0.046 * sin(2 * d - n - f) + 0.033 * sin(2 * d + f) + 0.017 * sin(2 * n + f);
  const parallax = 0.9508 + 0.0518 * cos(n) + 0.0095 * cos(2 * d - n) + 0.0078 * cos(2 * d) + 0.0028 * cos(2 * n);
  const tilt = 23.4393 - 0.0130 * c;
  const ascension = Math.atan2(sin(along) * cos(tilt) * cos(beta) - sin(beta) * sin(tilt), cos(along) * cos(beta)) * 180 / Math.PI;
  const rise = sin(beta) * cos(tilt) + cos(beta) * sin(tilt) * sin(along); // sinus de la déclinaison
  const hour = 280.46062 + 360.98564737 * days + longitude - ascension;
  return Math.asin(sin(latitude) * rise + cos(latitude) * Math.sqrt(1 - rise * rise) * cos(hour)) * 180 / Math.PI + 0.5667 - 0.7275 * parallax;
}

/** Prochain lever et prochain coucher, dans l'ordre. Dans le Nord, l'un des deux peut manquer. */
export function moonEvents(now: number, at: [number, number]): { t: number; rises: boolean }[] {
  const up = (t: number) => moonAltitude(t, at) > 0;
  const events: { t: number; rises: boolean }[] = [];
  for (let from = now; events.length < 2 && from < now + 2 * DAY; from += 600) {
    const rises = up(from + 600);
    if (up(from) === rises || events.some((event) => event.rises === rises)) continue;
    let [low, high] = [from, from + 600];
    while (high - low > 5) {
      const middle = (low + high) / 2;
      if (up(middle) === rises) high = middle; else low = middle;
    }
    events.push({ t: high, rises });
  }
  return events;
}

/** Heure de la prochaine lune de cet âge, à quelques heures près : 0, nouvelle ; 180, pleine. */
function nextAge(t: number, age: number): number {
  const month = 29.530589 * DAY;
  let next = t + (age - moonAt(t).age + 360) % 360 / 360 * month;
  for (let i = 0; i < 6; i++) next += ((age - moonAt(next).age + 540) % 360 - 180) / 360 * month;
  return next;
}
export const nextFull = (t: number) => nextAge(t, 180);
export const nextNew = (t: number) => nextAge(t, 0);
