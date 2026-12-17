// Interpreta mensajes en español del tipo "pista mañana a las 19h, 1 hora".
// Funciona sin IA (modo simulado) y también sirve para validar lo que devuelva el modelo.

const pad = (n: number) => `${n}`.padStart(2, '0');

export const toISO = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const addDaysISO = (iso: string, days: number): string => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return toISO(d);
};

// Minutos dentro del "día de club": las horas de madrugada (00:00–03:59) cuentan como 24:00–27:59.
export const clubMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  const total = h * 60 + m;
  return h < 4 ? total + 24 * 60 : total;
};

export const minutesToHHMM = (minutes: number): string => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

// Día de club actual: de madrugada todavía es "la noche de ayer".
export const currentClubDay = (now = new Date()): string => {
  const d = new Date(now);
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  return toISO(d);
};

const normalize = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

const NUMBER_WORDS: Record<string, number> = {
  una: 1,
  uno: 1,
  un: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
};

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const parseDate = (text: string, now: Date): string | null => {
  const today = currentClubDay(now);
  const todayDate = new Date(`${today}T12:00:00`);

  if (/\bpasado manana\b/.test(text)) return addDaysISO(today, 2);
  // "mañana" como día, no "por la mañana" / "de la mañana"
  if (/\bmanana\b/.test(text.replace(/\b(de|por) la manana\b/g, ''))) return addDaysISO(today, 1);
  if (/\b(hoy|esta tarde|esta noche)\b/.test(text)) return today;

  let m = text.match(/\b(\d{1,2})\s*[/-]\s*(\d{1,2})(?:\s*[/-]\s*(\d{2,4}))?\b/);
  if (m) {
    const year = m[3]
      ? m[3].length === 2
        ? 2000 + Number(m[3])
        : Number(m[3])
      : todayDate.getFullYear();
    let d = new Date(year, Number(m[2]) - 1, Number(m[1]), 12);
    if (!m[3] && toISO(d) < today) d = new Date(year + 1, Number(m[2]) - 1, Number(m[1]), 12);
    return toISO(d);
  }

  m = text.match(new RegExp(`\\b(\\d{1,2}) de (${MONTHS.join('|')})\\b`));
  if (m) {
    const month = MONTHS.indexOf(m[2]);
    let d = new Date(todayDate.getFullYear(), month, Number(m[1]), 12);
    if (toISO(d) < today) d = new Date(todayDate.getFullYear() + 1, month, Number(m[1]), 12);
    return toISO(d);
  }

  m = text.match(/\bdia (\d{1,2})\b/);
  if (m) {
    let d = new Date(todayDate.getFullYear(), todayDate.getMonth(), Number(m[1]), 12);
    if (toISO(d) < today)
      d = new Date(todayDate.getFullYear(), todayDate.getMonth() + 1, Number(m[1]), 12);
    return toISO(d);
  }

  m = text.match(new RegExp(`\\b(proximo |este |el )?(${WEEKDAYS.join('|')})( que viene)?\\b`));
  if (m) {
    const target = WEEKDAYS.indexOf(m[2]);
    let diff = (target - todayDate.getDay() + 7) % 7;
    if (diff === 0 && (m[1] === 'proximo ' || m[3])) diff = 7;
    return addDaysISO(today, diff);
  }

  return null;
};

// Devuelve minutos de día de club o null. hourOnly = la hora vino sin "de la tarde/noche".
const toClubTime = (
  hour: number,
  minute: number,
  period?: string | null,
): { minutes: number; outOfHours?: boolean } => {
  let h = hour;
  if (period === 'manana') return { minutes: h * 60 + minute, outOfHours: true };
  if (period === 'tarde' && h < 12) h += 12;
  if (period === 'noche') {
    if (h >= 5 && h < 12) h += 12;
    else if (h === 12) h = 24;
  }
  if (!period) {
    if (h >= 4 && h <= 11) h += 12; // "a las 7" en un club que abre a las 16:00 es por la tarde
  }
  if (h < 4) h += 24; // madrugada
  if (h === 24 && !period) h = 24;
  return { minutes: h * 60 + minute };
};

const TIME_PREFIX =
  '(?:a las?|sobre las?|hacia las?|para las?|tipo|desde las?|despues de las?|a partir de las?|antes de las?|de|entre las?|y las?)';

interface FoundTime {
  prefix: string;
  minutes: number;
  outOfHours?: boolean;
  raw: string;
}

const parseTime = (text: string): FoundTime[] => {
  const re = new RegExp(
    `\\b(${TIME_PREFIX}\\s+)?(\\d{1,2})(?:\\s*(?::|\\.|h)\\s*(\\d{2})|\\s*h(?:rs?)?\\b)?(\\s*y\\s*(media|cuarto))?(\\s*(?:de la|por la)\\s*(tarde|noche|madrugada|manana))?`,
    'g',
  );
  const found: FoundTime[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const prefix = (m[1] || '').trim();
    const hour = Number(m[2]);
    const hasClock =
      m[3] !== undefined || /h/.test(m[0].slice((m[1] || '').length + m[2].length).split('y')[0]);
    const rest = text.slice(m.index + m[0].length);
    // "1 hora", "2 horas", "90 min" son duraciones, no horas
    if (!prefix && !m[3] && /^\s*(hora|horas|min|minutos)\b/.test(rest)) continue;
    if (!prefix && !hasClock && !m[6]) continue;
    if (hour > 24) continue;
    // "1h" suelto sin "a las" es una duración
    if (!prefix && !m[3] && hour <= 2 && !m[6]) continue;
    let minute = m[3] ? Number(m[3]) : 0;
    if (m[5] === 'media') minute = 30;
    if (m[5] === 'cuarto') minute = 15;
    const period = m[7] === 'madrugada' ? 'madrugada' : m[7];
    const t = toClubTime(hour, minute, period === 'madrugada' ? null : period);
    found.push({ prefix, ...t, raw: m[0] });
  }
  return found;
};

const parseDuration = (text: string): number | null => {
  if (/\b(hora y media|1 ?h ?30|1[.,]5 ?h|90 ?min|una hora y media)/.test(text)) return 90;
  if (/\b(1 hora|1 ?h\b|60 ?min|hora sola|solo una hora)/.test(text)) return 60;
  if (/\b2 horas\b/.test(text)) return 120;
  return null;
};

const has = (text: string, words: string): boolean => new RegExp(`\\b(${words})`).test(text);

export type Intent =
  | 'booking'
  | 'cancel'
  | 'classes'
  | 'tournaments'
  | 'prices'
  | 'hours'
  | 'location'
  | 'contact'
  | 'courts'
  | 'thanks'
  | 'greeting'
  | 'unknown';

/** Lo que se entiende de un mensaje (lo devuelve el parser o la IA del servidor). */
export interface Parsed {
  intent: Intent | string;
  date: string | null;
  time: number | null;
  from: number | null;
  to: number | null;
  duration: number | null;
  outOfHours: boolean;
  asksPrice: boolean;
  text: string;
}

export const parseMessage = (input: string, now = new Date()): Parsed => {
  let text = normalize(input);
  // números escritos con letra
  text = text.replace(
    /\b(una|uno|un|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\b(?= (hora|horas|y|de la|por la|h\b)|$)/g,
    (w) => String(NUMBER_WORDS[w]),
  );
  text = text.replace(
    /\b(a las?|sobre las?|hacia las?|para las?|desde las?|antes de las?) (una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)\b/g,
    (_, p: string, w: string) => `${p} ${NUMBER_WORDS[w]}`,
  );

  const date = parseDate(text, now);
  const times = parseTime(text);
  const duration = parseDuration(text);

  let time: number | null = null;
  let from: number | null = null;
  let to: number | null = null;
  let outOfHours = false;

  times.forEach((t) => {
    if (t.outOfHours) outOfHours = true;
    if (/^(desde|despues|a partir)/.test(t.prefix)) from = t.minutes;
    else if (/^antes/.test(t.prefix)) to = t.minutes;
    else if (/^entre/.test(t.prefix)) from = t.minutes;
    else if (/^y las?/.test(t.prefix) && from !== null) to = t.minutes;
    else if (time === null) time = t.minutes;
  });

  if (/\bpor la tarde\b|\besta tarde\b/.test(text) && time === null) {
    from = from ?? 16 * 60;
    to = to ?? 20 * 60 + 30;
  }
  if (/\bpor la noche\b|\besta noche\b/.test(text) && time === null) {
    from = from ?? 20 * 60 + 30;
    to = to ?? 25 * 60;
  }
  if (/\b(por la manana|de la manana|al mediodia|a mediodia)\b/.test(text)) outOfHours = true;

  if (time !== null && (time < 16 * 60 || time > 26 * 60)) outOfHours = true;

  const bookingWords = has(
    text,
    'pista|reserv|jugar|juego|hueco|libre|disponib|partido|partidillo|hay sitio|quedan',
  );
  const hasBookingParams = date !== null || time !== null || from !== null || duration !== null;

  let intent = 'unknown';
  if (has(text, 'cancel|anul|cambiar mi reserva|modificar mi reserva')) intent = 'cancel';
  else if (has(text, 'clase|profe|entrenador|monitor|escuela|aprender')) intent = 'classes';
  else if (has(text, 'torneo|americano|liga|competicion|campeonato')) intent = 'tournaments';
  else if (hasBookingParams) intent = 'booking';
  else if (bookingWords && !has(text, 'precio|cuesta|cuanto|tarifa')) intent = 'booking';
  else if (has(text, 'precio|cuesta|cuanto|tarifa|euros|pagar|vale')) intent = 'prices';
  else if (has(text, 'horario|abr|cierr|a que hora')) intent = 'hours';
  else if (has(text, 'donde|direccion|ubicacion|llegar|parking|aparcar|mapa|esta el club'))
    intent = 'location';
  else if (has(text, 'telefono|llamar|contacto|whatsapp|email|correo')) intent = 'contact';
  else if (has(text, 'cuantas pistas|que pistas|tipo de pista|cristal|cubierta|indoor|exterior'))
    intent = 'courts';
  else if (has(text, 'gracias|genial|perfecto|vale gracias')) intent = 'thanks';
  else if (has(text, 'hola|buenas|buenos dias|hey')) intent = 'greeting';

  // Si pregunta por el precio dentro de una búsqueda, mantenemos la búsqueda
  const asksPrice = has(text, 'precio|cuesta|cuanto');

  return { intent, date, time, from, to, duration, outOfHours, asksPrice, text };
};
