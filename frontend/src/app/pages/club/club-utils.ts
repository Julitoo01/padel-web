import { addDays, formatDate } from '../../shared/format';

/** De madrugada (antes de las 4:00) sigue siendo la jornada del día anterior. */
export function clubToday(now = new Date()): string {
  const d = new Date(now);
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  return formatDate(d);
}

export type Period = 'week' | 'month';

const fromISO = (iso: string) => new Date(`${iso}T12:00:00`);

/** Lunes de la semana o día 1 del mes de `iso`. */
export function periodStart(period: Period, iso: string): string {
  const d = fromISO(iso);
  if (period === 'month') d.setDate(1);
  else d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return formatDate(d);
}

export function shiftPeriod(period: Period, iso: string, steps: number): string {
  if (period === 'week') return addDays(iso, 7 * steps);
  const d = fromISO(iso);
  d.setMonth(d.getMonth() + steps, 1);
  return formatDate(d);
}

/** Por defecto, el último periodo completo. */
export const lastComplete = (period: Period, today = clubToday()): string =>
  shiftPeriod(period, periodStart(period, today), -1);

const euros0 = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
  useGrouping: 'always' as unknown as boolean,
});
export const euros = (value: number | null | undefined): string => euros0.format(Number(value || 0));
export const pct = (value: number | null | undefined): string =>
  value === null || value === undefined ? '—' : `${Math.round(Number(value) * 100)} %`;
export const hours = (value: number | null | undefined): string => `${String(Number(value || 0)).replace('.', ',')} h`;
export const capital = (text?: string | null): string => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '');

export interface DeltaView {
  text: string;
  trend: '' | 'is-up' | 'is-down';
}

/**
 * Variación frente al periodo anterior.
 * `points`: la diferencia va en puntos porcentuales (para ocupación).
 */
export function delta(current: number, previous: number, points = false, label = 'semana anterior'): DeltaView | null {
  const same = `Igual que ${label === 'semana anterior' ? 'la semana anterior' : `el ${label}`}`;
  if (points) {
    if (!previous && !current) return null;
    const diff = Math.round((current - previous) * 100);
    if (diff === 0) return { text: same, trend: '' };
    return { text: `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)} pts vs. ${label}`, trend: diff > 0 ? 'is-up' : 'is-down' };
  }
  if (!previous) return { text: 'Sin datos para comparar', trend: '' };
  const change = Math.round(((current - previous) / previous) * 100);
  if (change === 0) return { text: same, trend: '' };
  return { text: `${change > 0 ? '▲' : '▼'} ${Math.abs(change)} % vs. ${label}`, trend: change > 0 ? 'is-up' : 'is-down' };
}

/** Barra con esquinas superiores redondeadas (path SVG). */
export function roundedBar(x: number, bottom: number, height: number, width: number, maxRadius: number): string | null {
  if (height <= 0) return null;
  const r = Math.min(maxRadius, height / 2, width / 2);
  const t = bottom - height;
  return `M${x},${bottom} V${t + r} Q${x},${t} ${x + r},${t} H${x + width - r} Q${x + width},${t} ${x + width},${t + r} V${bottom} Z`;
}
