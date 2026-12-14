import { capitalize } from '../../shared/format';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CourtReservation {
  id: number;
  court?: string;
  date: string;
  start_time: string;
  end_time: string;
  price: number;
  status: 'pending_payment' | 'confirmed' | string;
  hold_expires_at?: string | null;
}

export interface ProfileTournament {
  registration_id: number;
  name: string;
  date?: string | null;
  level?: string | null;
  partner_name?: string | null;
  tournament_status?: string;
}

export interface ProfileRanking {
  position?: number | null;
  total_ranked?: number;
  matches_played: number;
  wins: number;
  losses: number;
  win_ratio: number;
  minimum_matches_required: number;
}

export interface Profile {
  user: { id: number; name: string; email: string; role: string; level?: string | null };
  ranking: ProfileRanking | null;
  court_reservations: CourtReservation[];
  tournaments: ProfileTournament[];
}

/** Las reservas de madrugada (antes de las 4:00) se muestran con su jornada, la noche anterior. */
export function displayDay(date: string, startTime?: string): Date {
  const day = new Date(`${date}T12:00:00`);
  if (startTime && Number(startTime.split(':')[0]) < 4) return new Date(day.getTime() - DAY_MS);
  return day;
}

export const formatDay = (date: string, startTime?: string): string =>
  capitalize(new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).format(displayDay(date, startTime)));

/** El servidor guarda la hora en UTC sin zona; se convierte a la hora local. */
export function formatHoldTime(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  return date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export function endsAt(item: Pick<CourtReservation, 'date' | 'start_time' | 'end_time'>): Date {
  const end = new Date(`${item.date}T${item.end_time}:00`);
  // Una reserva que acaba "antes" de empezar termina al día siguiente
  return item.end_time <= item.start_time ? new Date(end.getTime() + DAY_MS) : end;
}

export function formatDuration(item: Pick<CourtReservation, 'start_time' | 'end_time'>): string {
  const [sh, sm] = item.start_time.split(':').map(Number);
  const [eh, em] = item.end_time.split(':').map(Number);
  const minutes = (eh * 60 + em - (sh * 60 + sm) + 24 * 60) % (24 * 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}

export function userInitials(user: { name?: string; email?: string } | null): string {
  const source = (user?.name || user?.email || '?').trim();
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length > 1) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export const ROLE_LABELS: Record<string, string> = { admin: 'Administrador', coach: 'Profesor', player: 'Jugador' };

export const TOURNAMENT_STATUS: Record<string, { label: string; className: string }> = {
  open: { label: 'Inscripción abierta', className: 'pw-status-open' },
  closed: { label: 'Cuadro cerrado', className: 'pw-status-closed' },
  finished: { label: 'Finalizado', className: 'pw-status-closed' },
};

const shortDate = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString('es-ES', opts).replace('.', '');

/** Prepara todo lo que pinta el perfil a partir de la respuesta de /api/me. */
export function buildProfileView(profile: Profile, now = new Date()) {
  const reservations = profile.court_reservations.map((item) => {
    const day = displayDay(item.date, item.start_time);
    return {
      ...item,
      title: item.court || 'Pista',
      dayShort: shortDate(day, { weekday: 'short' }),
      dayNumber: day.getDate(),
      monthShort: shortDate(day, { month: 'short' }),
      duration: formatDuration(item),
      holdUntil: formatHoldTime(item.hold_expires_at),
      longDay: formatDay(item.date, item.start_time),
    };
  });
  const upcoming = reservations
    .filter((r) => endsAt(r) >= now)
    .sort((a, b) => `${a.date}${a.start_time}`.localeCompare(`${b.date}${b.start_time}`));
  const past = reservations
    .filter((r) => endsAt(r) < now)
    .sort((a, b) => `${b.date}${b.start_time}`.localeCompare(`${a.date}${a.start_time}`));
  const pendingCount = upcoming.filter((r) => r.status === 'pending_payment').length;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const isPastTournament = (t: ProfileTournament) => !!t.date && new Date(`${t.date}T12:00:00`) < today;
  const tournaments = [
    ...profile.tournaments.filter((t) => !isPastTournament(t)),
    ...profile.tournaments.filter(isPastTournament),
  ].map((t) => {
    const isPast = isPastTournament(t);
    const status = TOURNAMENT_STATUS[t.tournament_status ?? ''] ?? {
      label: capitalize(t.tournament_status || ''),
      className: 'pw-status-closed',
    };
    return {
      ...t,
      isPast,
      statusLabel: isPast ? 'Jugado' : status.label,
      statusClass: isPast ? 'pw-status-closed' : status.className,
      details: [t.date && formatDay(t.date), t.level, t.partner_name && `Con ${t.partner_name}`].filter(Boolean).join(' · '),
    };
  });

  const ranking = profile.ranking;
  const matchesLeft = ranking ? Math.max(ranking.minimum_matches_required - ranking.matches_played, 0) : null;
  const rankingHint = !ranking
    ? 'Sin partidos registrados'
    : ranking.position
      ? `de ${ranking.total_ranked} jugadores`
      : matchesLeft === 1
        ? 'Falta 1 partido para clasificar'
        : `Faltan ${matchesLeft} partidos para clasificar`;

  return { upcoming, past, pendingCount, tournaments, rankingHint };
}
