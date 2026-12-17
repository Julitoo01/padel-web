// Motor del asistente: entiende el mensaje, busca huecos reales y prepara la respuesta.
// Es TypeScript puro (sin Angular): el mismo código que tenía la versión React, ahora tipado.
// Recibe `fetchJSON` como parámetro (inyección de dependencias "a mano"), así se puede
// testear sin servidor y el componente decide cómo se hacen las peticiones.
import { CLUB } from '../core/club.config';
import {
  Parsed,
  parseMessage,
  addDaysISO,
  clubMinutes,
  currentClubDay,
  minutesToHHMM,
} from './parser.js';

const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTH_NAMES = [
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

export const formatEuros = (value: number | string | null | undefined): string =>
  new Intl.NumberFormat('es-ES', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

export const durationLabel = (minutes: number): string => (minutes === 60 ? '1 hora' : '1h 30min');

export const dayLabel = (iso: string, now = new Date()): string => {
  const today = currentClubDay(now);
  const d = new Date(`${iso}T12:00:00`);
  const long = `${DAY_NAMES[d.getDay()]} ${d.getDate()} de ${MONTH_NAMES[d.getMonth()]}`;
  if (iso === today) return `hoy, ${long}`;
  if (iso === addDaysISO(today, 1)) return `mañana, ${long}`;
  return long;
};

export type FetchJSON = <T = any>(path: string) => Promise<T>;

export type Action =
  | { type: 'say'; label: string; text: string }
  | { type: 'navigate'; label: string; to: string }
  | { type: 'link'; label: string; href: string };

export interface Candidate {
  court_id: number;
  court_name: string;
  date: string;
  club_day: string;
  start_time: string;
  end_time: string;
  start: number;
  duration: number;
  price: number;
  courts_free?: number;
}

export interface Query {
  date: string | null;
  time: number | null;
  from: number | null;
  to: number | null;
  duration: number | null;
}

export interface Context {
  lastQuery?: Query;
}

export interface Reply {
  text: string;
  slots?: Candidate[];
  actions?: Action[];
  context?: Context;
  query?: Query;
}

interface ApiCourt {
  id: number;
  name: string;
  price_per_hour?: number;
  is_active?: boolean;
}
interface ApiSlot {
  date?: string;
  start_time: string;
  available: boolean;
}
interface ApiTournament {
  name: string;
  date: string;
  status: string;
  price: number;
  max_players?: number;
  registered_players?: number;
}

const listJoin = (items: string[]): string =>
  items.length <= 1
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;

// ---------- Disponibilidad ----------

// Busca todos los inicios posibles para la duración pedida en un día de club.
export const findCandidates = async (
  { date, duration }: { date: string; duration: number },
  fetchJSON: FetchJSON,
  now = new Date(),
): Promise<Candidate[]> => {
  const courts = (await fetchJSON<ApiCourt[]>('/api/courts')).filter((c) => c.is_active !== false);
  const units = duration / 30;

  const perCourt = await Promise.all(
    courts.map(async (court) => {
      const week = await fetchJSON<{ days?: { date: string; slots: ApiSlot[] }[] }>(
        `/api/courts/${court.id}/availability?date=${date}`,
      );
      const day = (week.days || []).find((d) => d.date === date);
      return { court, slots: day?.slots || [] };
    }),
  );

  const candidates: Candidate[] = [];
  perCourt.forEach(({ court, slots }) => {
    for (let i = 0; i + units <= slots.length; i += 1) {
      const block = slots.slice(i, i + units);
      if (!block.every((s) => s.available)) continue;
      // las medias horas tienen que ser consecutivas
      const contiguous = block.every(
        (s, k) =>
          k === 0 || clubMinutes(s.start_time) === clubMinutes(block[k - 1].start_time) + 30,
      );
      if (!contiguous) continue;
      const first = block[0];
      const slotDate = first.date || date;
      if (new Date(`${slotDate}T${first.start_time}:00`) < now) continue;
      const start = clubMinutes(first.start_time);
      candidates.push({
        court_id: court.id,
        court_name: court.name,
        date: slotDate,
        club_day: date,
        start_time: first.start_time,
        end_time: minutesToHHMM(start + duration),
        start,
        duration,
        price: Number(court.price_per_hour || CLUB.prices[60]) * (duration / 60),
      });
    }
  });
  return candidates.sort((a, b) => a.start - b.start || a.court_id - b.court_id);
};

// Un hueco por hora de inicio (la primera pista libre), para no repetir horas.
const distinctTimes = (candidates: Candidate[]): Candidate[] => {
  const seen = new Map<number, Candidate>();
  candidates.forEach((c) => {
    if (!seen.has(c.start)) seen.set(c.start, { ...c, courts_free: 0 });
    seen.get(c.start)!.courts_free! += 1;
  });
  return [...seen.values()];
};

const searchReply = async (
  query: Query,
  fetchJSON: FetchJSON,
  now: Date,
): Promise<Reply & { query: Query }> => {
  const duration = query.duration || 90;
  const date = query.date || currentClubDay(now);
  const when = dayLabel(date, now);
  const actions: Action[] = [];

  const candidates = await findCandidates({ date, duration }, fetchJSON, now);
  const durationNote = query.duration
    ? ''
    : ` Busco ${durationLabel(duration)} (${formatEuros(CLUB.prices[duration])}); si prefieres 1 hora, dímelo.`;

  if (query.duration !== 60) actions.push({ type: 'say', label: 'Mejor 1 hora', text: '1 hora' });
  if (query.duration === 60)
    actions.push({ type: 'say', label: 'Mejor 1h 30min', text: 'hora y media' });

  if (candidates.length === 0) {
    const next = new Date(`${addDaysISO(date, 1)}T12:00:00`);
    actions.unshift({
      type: 'say',
      label: 'Ver el día siguiente',
      text: `¿Y el ${next.getDate()}/${next.getMonth() + 1}?`,
    });
    return {
      text: `No queda ningún hueco de ${durationLabel(duration)} para ${when}.${duration === 90 ? ' Puedo mirar 1 hora o probar otro día.' : ' Prueba otro día.'}`,
      slots: [],
      actions,
      query: { ...query, date, duration },
    };
  }

  // Hora concreta
  if (query.time !== null && query.time !== undefined) {
    const qt = query.time;
    const exact = candidates.filter((c) => c.start === qt);
    if (exact.length > 0) {
      const names = exact.map((c) => c.court_name);
      const text =
        exact.length === 1
          ? `${capitalize(when)}, a las ${minutesToHHMM(qt)} está libre la ${names[0]} (${durationLabel(duration)}, ${formatEuros(exact[0].price)}).`
          : `${capitalize(when)}, a las ${minutesToHHMM(qt)} hay ${exact.length} pistas libres: ${listJoin(names)}. ${durationLabel(duration)}, ${formatEuros(exact[0].price)}.`;
      return {
        text: text + durationNote,
        slots: exact.slice(0, 3),
        actions,
        query: { ...query, date, duration },
      };
    }
    const alternatives = distinctTimes(candidates)
      .sort((a, b) => Math.abs(a.start - qt) - Math.abs(b.start - qt) || a.start - b.start)
      .slice(0, 4)
      .sort((a, b) => a.start - b.start);
    let text = `A las ${minutesToHHMM(qt)} no queda ninguna pista libre ${when.startsWith('hoy') || when.startsWith('mañana') ? when.split(',')[0] : `el ${when}`} para ${durationLabel(duration)}. Lo más cercano:`;
    if (duration === 90) {
      const shorter = await findCandidates({ date, duration: 60 }, fetchJSON, now);
      if (shorter.some((c) => c.start === qt)) {
        text = `A las ${minutesToHHMM(qt)} no cabe 1h 30min, pero sí 1 hora (${formatEuros(CLUB.prices[60])}). Si te vale, dime "1 hora". Otras horas con 1h 30min:`;
      }
    }
    return { text, slots: alternatives, actions, query: { ...query, date, duration } };
  }

  // Franja ("por la tarde", "a partir de las 21") o día completo
  const from = query.from ?? 0;
  const to = query.to ?? 99 * 60;
  const inRange = distinctTimes(candidates.filter((c) => c.start >= from && c.start <= to));
  if (inRange.length === 0) {
    const any = distinctTimes(candidates).slice(0, 4);
    return {
      text: `En esa franja no queda nada ${when.startsWith('hoy') || when.startsWith('mañana') ? when.split(',')[0] : `el ${when}`}. Otras horas libres ese día:`,
      slots: any,
      actions,
      query: { ...query, date, duration },
    };
  }
  const shown = spread(inRange, 4);
  const more = inRange.length - shown.length;
  return {
    text: `${capitalize(when)}, quedan pistas libres a estas horas.${more > 0 ? ` Hay ${more} horarios más; dime una hora concreta si buscas otra.` : ''}${durationNote}`,
    slots: shown,
    actions,
    query: { ...query, date, duration },
  };
};

// Elige n horas repartidas a lo largo de la lista
const spread = <T>(list: T[], n: number): T[] => {
  if (list.length <= n) return list;
  const step = (list.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => list[Math.round(i * step)]);
};

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- Respuestas informativas ----------

const callClub = () => (CLUB.phone ? `Llama al club al ${CLUB.phone}` : 'Llama al club');

const infoReply = async (intent: string, fetchJSON: FetchJSON, now: Date): Promise<Reply> => {
  switch (intent) {
    case 'hours':
      return {
        text: `Abrimos todos los días de ${CLUB.openTime} a ${CLUB.closeTime}. Las reservas son de 1 hora o 1h 30min y empiezan en punto o a y media.`,
        actions: [{ type: 'say', label: 'Pista para hoy', text: 'pista hoy' }],
      };
    case 'prices':
      return {
        text: `La pista cuesta ${formatEuros(CLUB.prices[60])} la hora: ${formatEuros(CLUB.prices[60])} por 1 hora y ${formatEuros(CLUB.prices[90])} por 1h 30min, por pista completa.`,
        actions: [{ type: 'say', label: 'Buscar pista', text: 'pista hoy' }],
      };
    case 'location': {
      const where = CLUB.address
        ? `Estamos en ${CLUB.address}.`
        : `El club está en ${CLUB.city}. ${CLUB.phone ? `Si necesitas indicaciones, llama al ${CLUB.phone}.` : ''}`.trim();
      const actions: Action[] = [
        {
          type: 'link',
          label: 'Abrir en Google Maps',
          href: CLUB.locationUrl || 'https://www.google.com/maps',
        },
      ];
      return { text: where, actions };
    }
    case 'contact':
      return {
        text: CLUB.phone
          ? `Puedes llamar al club al ${CLUB.phone}.`
          : 'Puedes contactar con el club por teléfono; lo tienes en la página de Clases.',
        actions: CLUB.phone
          ? [{ type: 'link', label: 'Llamar', href: `tel:${CLUB.phone.replace(/\s/g, '')}` }]
          : [],
      };
    case 'courts':
      return {
        text: `Tenemos ${CLUB.courts} pistas ${CLUB.courtType}, así que se juega igual llueva o haga frío.`,
        actions: [{ type: 'say', label: 'Pista para hoy', text: 'pista hoy' }],
      };
    case 'classes':
      return {
        text: `Las clases no se reservan en la web. En la página de Clases tienes a los entrenadores, su experiencia y nivel. ${callClub()} para apuntarte.`,
        actions: [
          { type: 'navigate', label: 'Ver entrenadores', to: '/classes' },
          ...(CLUB.phone
            ? [
                {
                  type: 'link' as const,
                  label: 'Llamar',
                  href: `tel:${CLUB.phone.replace(/\s/g, '')}`,
                },
              ]
            : []),
        ],
      };
    case 'tournaments': {
      let list: ApiTournament[] = [];
      try {
        const data = await fetchJSON<ApiTournament[]>('/api/tournaments');
        const today = currentClubDay(now);
        list = data
          .filter((t) => t.status === 'open' && t.date >= today)
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(0, 3);
      } catch (e) {
        list = [];
      }
      if (list.length === 0) {
        return {
          text: 'Ahora mismo no hay torneos con inscripción abierta.',
          actions: [{ type: 'navigate', label: 'Ver torneos', to: '/tournaments' }],
        };
      }
      const lines = list.map((t) => {
        const free =
          t.max_players && t.registered_players !== undefined
            ? `, ${t.max_players - t.registered_players} plazas libres`
            : '';
        return `• ${t.name}: ${dayLabel(t.date, now)}, ${formatEuros(t.price)}${free}`;
      });
      return {
        text: `Torneos con inscripción abierta:\n${lines.join('\n')}`,
        actions: [{ type: 'navigate', label: 'Inscribirme', to: '/tournaments' }],
      };
    }
    case 'cancel':
      return {
        text: `Para cancelar o cambiar una reserva, ${callClub().toLowerCase()}. Así liberamos la pista para otros jugadores.`,
        actions: CLUB.phone
          ? [{ type: 'link', label: 'Llamar', href: `tel:${CLUB.phone.replace(/\s/g, '')}` }]
          : [],
      };
    case 'thanks':
      return { text: 'A ti. Si necesitas otra pista, aquí estoy.' };
    case 'greeting':
      return {
        text: 'Hola. Dime qué día y a qué hora quieres jugar y te enseño las pistas libres. También resuelvo dudas de horarios, precios y torneos.',
        actions: SUGGESTIONS,
      };
    default:
      return {
        text: `No tengo ese dato. Puedo buscarte pista (por ejemplo "mañana a las 19h, 1 hora") o contarte horarios, precios y torneos. Para otras consultas, ${callClub().toLowerCase()}.`,
        actions: SUGGESTIONS,
      };
  }
};

export const SUGGESTIONS: Action[] = [
  { type: 'say', label: 'Pista mañana a las 19h', text: 'Pista mañana a las 19h, 1 hora' },
  { type: 'say', label: '¿Qué queda hoy?', text: '¿Qué pistas quedan libres hoy?' },
  { type: 'say', label: 'Precios', text: '¿Cuánto cuesta la pista?' },
  { type: 'say', label: 'Torneos', text: '¿Hay torneos abiertos?' },
];

// ---------- Entrada principal ----------

// context: { lastQuery } de la conversación. parsed: resultado del parser o de la IA.
export const respond = async (
  message: string,
  context: Context,
  fetchJSON: FetchJSON,
  now = new Date(),
  parsed: Parsed | null = null,
): Promise<Reply> => {
  const p = parsed || parseMessage(message, now);
  const last = context?.lastQuery;

  if (p.outOfHours) {
    return {
      text: `El club abre de ${CLUB.openTime} a ${CLUB.closeTime}, así que esa hora no se puede reservar. ¿Te busco algo a partir de las 16:00?`,
      actions: [{ type: 'say', label: 'A partir de las 16:00', text: 'pista a partir de las 16' }],
      context,
    };
  }

  // Seguimiento: "¿y a las 20?", "1 hora", "¿y el viernes?" usan la búsqueda anterior
  const isFollowUp = !!last && p.intent === 'booking' && !/pista|reserv|jugar/.test(p.text);

  if (p.intent === 'booking') {
    const base: Partial<Query> = isFollowUp ? last! : {};
    const changedTime = p.time !== null || p.from !== null || p.to !== null;
    const query: Query = {
      date: p.date ?? base.date ?? null,
      time: changedTime ? p.time : (base.time ?? null),
      from: changedTime ? p.from : (base.from ?? null),
      to: changedTime ? p.to : (base.to ?? null),
      duration: p.duration ?? base.duration ?? null,
    };
    try {
      const result = await searchReply(query, fetchJSON, now);
      if (p.asksPrice) result.text += ` La pista cuesta ${formatEuros(CLUB.prices[60])} la hora.`;
      return { ...result, context: { lastQuery: result.query } };
    } catch (e) {
      return {
        text: 'No he podido consultar la disponibilidad ahora mismo. Puedes verla en la parrilla de reservas.',
        actions: [{ type: 'navigate', label: 'Abrir reservas', to: '/courts' }],
        context,
      };
    }
  }

  const info = await infoReply(p.intent, fetchJSON, now);
  return { ...info, context };
};
