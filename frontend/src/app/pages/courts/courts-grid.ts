// Lógica pura de la rejilla de reservas (sin Angular): fácil de leer y de testear.

export interface Court {
  id: number;
  name: string;
  court_type?: string | null;
  price_per_hour: number;
  is_active?: boolean;
}

export interface Slot {
  date?: string;
  start_time: string;
  end_time?: string;
  available: boolean;
}

export interface CourtAvailability {
  days: { date: string; slots: Slot[] }[];
}

export type CellState = 'free' | 'busy' | 'past' | 'none' | 'selected';

export interface Selection {
  court: Court;
  day: string;
  index: number;
  units: number;
  date: string;
  start_time: string;
  end_time: string;
  price: number;
}

export const DURATIONS = [
  { minutes: 90, label: '1h 30min' },
  { minutes: 60, label: '1 hora' },
];

/** Precio de la reserva a partir del precio por hora de la pista. */
export const reservationPrice = (court: Court | undefined, minutes = 90): number =>
  Number(court?.price_per_hour || 0) * (minutes / 60);

export const isPastSlot = (date: string, startTime: string, now = new Date()): boolean =>
  new Date(`${date}T${startTime}:00`) < now;

export const shortCourtName = (name = ''): string => {
  const number = name.match(/\d+/);
  return number ? `P${number[0]}` : name.slice(0, 3);
};

/**
 * Junta la disponibilidad de todas las pistas para un día:
 * - `times`: franjas de 30 min en el orden del servidor (la noche pasa de 23:30 a 00:00)
 * - `slotAt(courtId, index)`: la franja de esa pista a esa hora
 */
export function buildDayGrid(
  courts: Court[],
  availability: Record<number, CourtAvailability>,
  selectedDate: string,
) {
  const map = new Map<string, Slot>();
  const times: string[] = [];
  for (const court of courts) {
    const day = availability[court.id]?.days?.find((d) => d.date === selectedDate);
    for (const slot of day?.slots ?? []) {
      map.set(`${court.id}-${slot.start_time}`, slot);
      if (!times.includes(slot.start_time)) times.push(slot.start_time);
    }
  }
  const slotAt = (courtId: number, index: number) => map.get(`${courtId}-${times[index]}`);
  return { times, slotAt };
}

export type DayGrid = ReturnType<typeof buildDayGrid>;

export function unitState(grid: DayGrid, court: Court, index: number, selectedDate: string, now = new Date()): CellState {
  const slot = grid.slotAt(court.id, index);
  if (!slot) return 'none';
  if (isPastSlot(slot.date || selectedDate, slot.start_time, now)) return 'past';
  if (!slot.available) return 'busy';
  return 'free';
}

/** ¿Se puede empezar aquí una reserva de `units` medias horas seguidas? */
export function canStartAt(
  grid: DayGrid,
  court: Court,
  index: number,
  units: number,
  selectedDate: string,
  now = new Date(),
): boolean {
  for (let i = index; i < index + units; i += 1) {
    if (i >= grid.times.length || unitState(grid, court, i, selectedDate, now) !== 'free') return false;
  }
  return true;
}
