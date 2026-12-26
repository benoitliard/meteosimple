// Libellés courts d'Environnement Canada et de Québec 511 (ciel, jour, état d'une route), de l'anglais vers l'espagnol et l'arabe.
// Les textes complets et les avis ne passent jamais ici : ils restent dans leur version officielle.
type Pair = readonly [es: string, ar: string];

const FIXED: Record<string, Pair> = {
  today: ['hoy', 'اليوم'], tonight: ['esta noche', 'الليلة'],
  monday: ['lunes', 'الاثنين'], tuesday: ['martes', 'الثلاثاء'], wednesday: ['miércoles', 'الأربعاء'], thursday: ['jueves', 'الخميس'], friday: ['viernes', 'الجمعة'], saturday: ['sábado', 'السبت'], sunday: ['domingo', 'الأحد'],
  sunny: ['soleado', 'مشمس'], 'mainly sunny': ['mayormente soleado', 'مشمس غالبًا'], 'a mix of sun and cloud': ['sol y nubes', 'شمس وغيوم'],
  clear: ['despejado', 'صافٍ'], 'mainly clear': ['mayormente despejado', 'صافٍ غالبًا'], clearing: ['despejándose', 'انقشاع الغيوم'],
  'a few clouds': ['algunas nubes', 'بعض الغيوم'], 'partly cloudy': ['parcialmente nublado', 'غائم جزئيًا'], 'cloudy periods': ['intervalos nubosos', 'فترات غائمة'],
  'mainly cloudy': ['mayormente nublado', 'غائم غالبًا'], 'mostly cloudy': ['mayormente nublado', 'غائم غالبًا'], cloudy: ['nublado', 'غائم'], overcast: ['cubierto', 'ملبد بالغيوم'],
  'sunny with cloudy periods': ['soleado con intervalos nubosos', 'مشمس مع فترات غائمة'], 'cloudy with sunny periods': ['nublado con intervalos soleados', 'غائم مع فترات مشمسة'],
  'increasing cloudiness': ['nubosidad en aumento', 'تزايد الغيوم'], windy: ['ventoso', 'عاصف'],
  rising: ['en alza', 'في ارتفاع'], falling: ['en baja', 'في انخفاض'], steady: ['estable', 'مستقر'],
  low: ['bajo', 'منخفض'], moderate: ['moderado', 'متوسط'], high: ['alto', 'مرتفع'], 'very high': ['muy alto', 'مرتفع جدًا'], extreme: ['extremo', 'شديد للغاية'],
  yellow: ['amarillo', 'أصفر'], orange: ['naranja', 'برتقالي'], red: ['rojo', 'أحمر'],
  'bare and dry': ['despejada y seca', 'سالكة وجافة'], 'bare and wet': ['despejada y mojada', 'سالكة ومبتلة'],
  'partly snow covered': ['parcialmente nevada', 'مغطاة جزئيًا بالثلج'], 'snow covered': ['cubierta de nieve', 'مغطاة بالثلج'],
  'partly ice covered': ['parcialmente helada', 'مغطاة جزئيًا بالجليد'], 'ice covered': ['cubierta de hielo', 'مغطاة بالجليد'],
  'partly snow packed': ['con nieve compactada en partes', 'ثلج مرصوص على أجزاء منها'], 'snow packed': ['con nieve compactada', 'مغطاة بثلج مرصوص'],
  good: ['buena', 'جيدة'], fair: ['reducida', 'محدودة'], poor: ['mala', 'ضعيفة'], nil: ['nula', 'معدومة'],
};

/** Précipitations. `many` : pluriel en espagnol ; `she` : féminin en arabe. */
const WET: Record<string, { es: string; ar: string; many?: true; she?: true }> = {
  snow: { es: 'nieve', ar: 'ثلج' }, rain: { es: 'lluvia', ar: 'مطر' }, drizzle: { es: 'llovizna', ar: 'رذاذ' }, hail: { es: 'granizo', ar: 'بَرَد' },
  flurries: { es: 'chubascos de nieve', ar: 'زخات ثلج', many: true, she: true }, snowshower: { es: 'chubascos de nieve', ar: 'زخات ثلج', many: true, she: true },
  showers: { es: 'chubascos', ar: 'زخات مطر', many: true, she: true }, rainshower: { es: 'chubascos', ar: 'زخات مطر', many: true, she: true }, 'rain showers': { es: 'chubascos de lluvia', ar: 'زخات مطر', many: true, she: true },
  'rain shower': { es: 'chubascos de lluvia', ar: 'زخات مطر', many: true, she: true }, thundershowers: { es: 'chubascos tormentosos', ar: 'زخات رعدية', many: true, she: true },
  precipitation: { es: 'precipitaciones', ar: 'هطول' }, squalls: { es: 'turbonadas', ar: 'هبات عاصفة', many: true, she: true }, 'local snow squalls': { es: 'turbonadas de nieve locales', ar: 'هبات ثلجية محلية', many: true, she: true },
  tornado: { es: 'tornado', ar: 'إعصار' }, 'funnel cloud': { es: 'nube embudo', ar: 'سحابة قمعية', she: true }, waterspout: { es: 'tromba marina', ar: 'شاهقة مائية', she: true },
  'near blizzard': { es: 'casi ventisca', ar: 'شبه عاصفة ثلجية', she: true }, 'ice fog': { es: 'niebla de hielo', ar: 'ضباب جليدي' }, 'shallow fog': { es: 'niebla baja', ar: 'ضباب منخفض' }, 'blowing dust': { es: 'polvo en suspensión', ar: 'غبار متطاير' },
  'wet snow': { es: 'nieve húmeda', ar: 'ثلج رطب' }, 'wet flurries': { es: 'chubascos de nieve húmeda', ar: 'زخات ثلج رطب', many: true, she: true },
  'freezing rain': { es: 'lluvia helada', ar: 'مطر متجمد' }, 'freezing drizzle': { es: 'llovizna helada', ar: 'رذاذ متجمد' }, 'ice pellets': { es: 'gránulos de hielo', ar: 'حبيبات جليدية', many: true, she: true },
  'snow pellets': { es: 'nieve granulada', ar: 'حبيبات ثلجية', she: true }, 'snow grains': { es: 'cinarra', ar: 'حبيبات ثلجية دقيقة', she: true }, 'ice crystals': { es: 'cristales de hielo', ar: 'بلورات جليدية', many: true, she: true },
  'blowing snow': { es: 'nieve levantada por el viento', ar: 'ثلج متطاير' }, 'drifting snow': { es: 'nieve arrastrada por el viento', ar: 'ثلج منجرف' }, blizzard: { es: 'ventisca', ar: 'عاصفة ثلجية', she: true },
  thunderstorms: { es: 'tormentas', ar: 'عواصف رعدية', many: true, she: true }, thunderstorm: { es: 'tormenta', ar: 'عاصفة رعدية', she: true }, 'snow squalls': { es: 'turbonadas de nieve', ar: 'هبات ثلجية', many: true, she: true },
  mist: { es: 'neblina', ar: 'ضباب خفيف' }, fog: { es: 'niebla', ar: 'ضباب' }, 'freezing fog': { es: 'niebla helada', ar: 'ضباب متجمد' }, 'fog patches': { es: 'bancos de niebla', ar: 'رقع ضباب', many: true, she: true }, haze: { es: 'calima', ar: 'سديم' }, smoke: { es: 'humo', ar: 'دخان' },
};

/** Le ciel se compose de quelques mots : « chance of flurries or rain showers ». Un seul mot inconnu, et rien n'est traduit. */
function build(text: string, lang: 'es' | 'ar'): string | null {
  const [es, at] = [lang === 'es', lang === 'es' ? 0 : 1];
  const fixed = FIXED[text]?.[at];
  if (fixed) return fixed;
  const one = WET[text];
  if (one) return one[lang];
  const night = /^(\w+day) night$/.exec(text)?.[1];
  if (night) { const day = build(night, lang); return day && (es ? `${day} por la noche` : `ليل ${day}`); }
  const risk = /^(.+)\. risk of (.+)$/.exec(text);
  if (risk) {
    const [first, second] = [build(risk[1] as string, lang), build(risk[2] as string, lang)];
    return first && second && (es ? `${first}. Riesgo de ${second}` : `${first}. خطر ${second}`);
  }
  const lead = /^(chance of|periods of|a few|risk of) (.+)$/.exec(text);
  if (lead) {
    const rest = build(lead[2] as string, lang);
    const words = { 'chance of': ['posibilidad de', 'احتمال'], 'periods of': ['períodos de', 'فترات من'], 'a few': ['algunos', 'بعض'], 'risk of': ['riesgo de', 'خطر'] }[lead[1] as string] as string[];
    return rest && `${words[at]} ${rest}`;
  }
  for (const [word, spanish, arabic] of [[' or ', ' o ', ' أو '], [' mixed with ', ' mezclada con ', ' مع '], [' with ', ' con ', ' مع '], [' and ', ' y ', ' و']] as const) {
    const cut = text.indexOf(word);
    if (cut < 0) continue;
    const [first, second] = [build(text.slice(0, cut), lang), build(text.slice(cut + word.length), lang)];
    return first && second && `${first}${es ? spanish : arabic}${second}`;
  }
  const strong = /^(?:(light|heavy) (.+)|(.+) (at times heavy))$/.exec(text);
  const base = strong && WET[strong[2] ?? strong[3] ?? ''];
  if (!strong || !base) return null;
  const many = base.many && es;
  if (strong[4]) return es ? `${base.es}, a veces ${many ? 'fuertes' : 'fuerte'}` : `${base.ar} ${base.she ? 'غزيرة' : 'غزير'} أحيانًا`;
  const light = strong[1] === 'light';
  return es ? `${base.es} ${light ? 'débil' : 'fuerte'}${many ? 'es'.slice(light ? 0 : 1) : ''}` : `${base.ar} ${light ? 'خفيف' : 'غزير'}${base.she ? 'ة' : ''}`;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Un libellé inconnu rend null : l'appelant montre alors l'anglais. La majuscule du début est gardée. */
export function labelIn(lang: 'es' | 'ar', text: string): string | null {
  const found = build(text.toLowerCase().trim(), lang);
  return found && (/^\p{Lu}/u.test(text) ? capital(found) : found);
}
