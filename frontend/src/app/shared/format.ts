// Utilidades de formato y fechas compartidas por varias páginas.

export const pad = (n: number): string => `${n}`.padStart(2, '0');

/** Date -> 'YYYY-MM-DD' (en hora local, no UTC). */
export const formatDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const getMonday = (date: Date): Date => {
  const copy = new Date(date);
  const day = copy.getDay();
  copy.setDate(copy.getDate() - day + (day === 0 ? -6 : 1));
  copy.setHours(0, 0, 0, 0);
  return copy;
};

export const addDays = (dateString: string, days: number): string => {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + days);
  return formatDate(date);
};

/** '18:30' + 90 -> '20:00' (pasa de medianoche: '23:30' + 60 -> '00:30'). */
export const addMinutes = (time: string, minutes: number): string => {
  const [h, m] = time.split(':').map(Number);
  const total = (h * 60 + m + minutes) % (24 * 60);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};

const euros = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
export const formatPrice = (value: number | string | null | undefined): string => euros.format(Number(value || 0));

export const dayLabel = (date: string, options: Intl.DateTimeFormatOptions): string =>
  new Date(`${date}T12:00:00`).toLocaleDateString('es-ES', options);

export const getInitials = (name = ''): string =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

export const capitalize = (text = ''): string => (text ? text[0].toUpperCase() + text.slice(1) : '');
