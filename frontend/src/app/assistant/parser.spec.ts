import { clubMinutes, minutesToHHMM, parseMessage } from './parser';

// Un martes por la tarde
const now = new Date('2030-01-08T17:00:00');

describe('parser del asistente', () => {
  it('entiende "mañana a las 19h, 1 hora"', () => {
    const p = parseMessage('Pista mañana a las 19h, 1 hora', now);
    expect(p.intent).toBe('booking');
    expect(p.date).toBe('2030-01-09');
    expect(p.time).toBe(19 * 60);
    expect(p.duration).toBe(60);
  });

  it('"a las 8" en un club que abre a las 16 es por la tarde', () => {
    expect(parseMessage('hoy a las 8', now).time).toBe(20 * 60);
  });

  it('entiende hora y media y franjas', () => {
    const p = parseMessage('el viernes por la tarde, hora y media', now);
    expect(p.date).toBe('2030-01-11');
    expect(p.duration).toBe(90);
    expect(p.from).toBe(16 * 60);
  });

  it('detecta horas fuera del horario', () => {
    expect(parseMessage('mañana a las 10 de la mañana', now).outOfHours).toBe(true);
  });

  it('clasifica preguntas informativas', () => {
    expect(parseMessage('¿Cuánto cuesta?', now).intent).toBe('prices');
    expect(parseMessage('hay torneos?', now).intent).toBe('tournaments');
  });

  it('la madrugada cuenta como el mismo día de club', () => {
    expect(clubMinutes('01:30')).toBe(25 * 60 + 30);
    expect(minutesToHHMM(25 * 60 + 30)).toBe('01:30');
  });
});
