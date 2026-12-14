import { needsThirdSet, scoreWinner } from './score';

describe('scoreWinner', () => {
  it('da ganadora a la pareja que gana 2 sets', () => {
    expect(scoreWinner([[6, 4], [7, 5]])).toBe(1);
    expect(scoreWinner([[3, 6], [6, 4], [8, 10]])).toBe(2);
  });

  it('devuelve null si el partido no está decidido', () => {
    expect(scoreWinner([[6, 4]])).toBeNull();
    expect(scoreWinner([[6, 4], [4, 6]])).toBeNull();
  });

  it('ignora sets vacíos o empatados', () => {
    expect(scoreWinner([[6, 4], ['', ''], [6, 6]])).toBeNull();
    expect(scoreWinner([['6', '2'], ['6', '3'], ['', '']])).toBe(1);
  });
});

describe('needsThirdSet', () => {
  it('pide tercer set solo con 1-1', () => {
    expect(needsThirdSet([['6', '4'], ['4', '6'], ['', '']])).toBe(true);
    expect(needsThirdSet([['6', '4'], ['6', '2'], ['', '']])).toBe(false);
    expect(needsThirdSet([['6', '4'], ['', ''], ['', '']])).toBe(false);
  });
});
