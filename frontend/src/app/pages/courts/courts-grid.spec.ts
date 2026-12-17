import { Court, CourtAvailability, buildDayGrid, canStartAt, reservationPrice, shortCourtName, unitState } from './courts-grid';

const court = (id: number): Court => ({ id, name: `Pista ${id}`, price_per_hour: 24 });

const day = '2030-01-10';
const availability: Record<number, CourtAvailability> = {
  1: {
    days: [
      {
        date: day,
        slots: [
          { start_time: '18:00', available: true },
          { start_time: '18:30', available: true },
          { start_time: '19:00', available: false },
          { start_time: '19:30', available: true },
        ],
      },
    ],
  },
};

describe('rejilla de reservas', () => {
  const now = new Date('2030-01-10T12:00:00');
  const grid = buildDayGrid([court(1)], availability, day);

  it('junta las franjas del día en orden', () => {
    expect(grid.times).toEqual(['18:00', '18:30', '19:00', '19:30']);
  });

  it('marca cada media hora como libre, ocupada o pasada', () => {
    expect(unitState(grid, court(1), 0, day, now)).toBe('free');
    expect(unitState(grid, court(1), 2, day, now)).toBe('busy');
    expect(unitState(grid, court(1), 0, day, new Date('2030-01-10T20:00:00'))).toBe('past');
    expect(unitState(grid, court(2), 0, day, now)).toBe('none');
  });

  it('solo deja empezar si caben las medias horas seguidas', () => {
    expect(canStartAt(grid, court(1), 0, 2, day, now)).toBe(true); // 18:00-19:00
    expect(canStartAt(grid, court(1), 0, 3, day, now)).toBe(false); // 19:00 ocupada
    expect(canStartAt(grid, court(1), 3, 2, day, now)).toBe(false); // se sale del día
  });

  it('calcula precio y nombre corto', () => {
    expect(reservationPrice(court(1), 90)).toBe(36);
    expect(shortCourtName('Pista 3')).toBe('P3');
  });
});
