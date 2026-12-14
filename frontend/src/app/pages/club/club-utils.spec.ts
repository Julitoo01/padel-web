import { clubToday, delta, lastComplete, periodStart, shiftPeriod } from './club-utils';

describe('utilidades del panel del club', () => {
  it('de madrugada sigue siendo el día anterior', () => {
    expect(clubToday(new Date('2030-01-10T02:00:00'))).toBe('2030-01-09');
    expect(clubToday(new Date('2030-01-10T18:00:00'))).toBe('2030-01-10');
  });

  it('calcula inicios de semana y de mes', () => {
    expect(periodStart('week', '2030-01-10')).toBe('2030-01-07'); // lunes
    expect(periodStart('month', '2030-01-10')).toBe('2030-01-01');
    expect(shiftPeriod('month', '2030-01-01', -1)).toBe('2029-12-01');
    expect(lastComplete('week', '2030-01-10')).toBe('2029-12-31');
  });

  it('describe la variación frente al periodo anterior', () => {
    expect(delta(120, 100)).toEqual({ text: '▲ 20 % vs. semana anterior', trend: 'is-up' });
    expect(delta(80, 100, false, 'mes anterior')?.trend).toBe('is-down');
    expect(delta(0.5, 0.4, true)?.text).toBe('▲ 10 pts vs. semana anterior');
    expect(delta(10, 0)?.text).toBe('Sin datos para comparar');
  });
});
