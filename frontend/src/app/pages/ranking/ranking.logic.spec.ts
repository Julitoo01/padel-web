import { MatchResultForm, RankingEntry, pendingLabel, validateMatchResult, withPositions } from './ranking.logic';

const entry = (id: number, eligible: boolean): RankingEntry => ({
  id,
  user_id: id,
  player: `J${id}`,
  matches_played: eligible ? 5 : 2,
  wins: 0,
  losses: 0,
  win_ratio: 0,
  is_eligible: eligible,
});

describe('ranking', () => {
  it('numera solo a los clasificados', () => {
    const rows = withPositions([entry(1, true), entry(2, false), entry(3, true)]);
    expect(rows.map((r) => r.position)).toEqual([1, null, 2]);
  });

  it('dice cuántos partidos faltan', () => {
    expect(pendingLabel(4)).toBe('Falta 1 partido');
    expect(pendingLabel(2)).toBe('Faltan 3 partidos');
  });

  describe('validateMatchResult', () => {
    const base: MatchResultForm = {
      team1_drive_id: 1,
      team1_left_id: 2,
      team2_drive_id: 3,
      team2_left_id: 4,
      set1_team1: 6,
      set1_team2: 4,
      set2_team1: 6,
      set2_team2: 3,
      set3_team1: null,
      set3_team2: null,
    };

    it('acepta un resultado correcto', () => {
      expect(validateMatchResult(base, 1)).toBeNull();
    });
    it('exige 4 jugadores distintos', () => {
      expect(validateMatchResult({ ...base, team2_left_id: null }, 1)).toMatch(/4 jugadores/);
      expect(validateMatchResult({ ...base, team2_left_id: 1 }, 1)).toMatch(/repetir/);
    });
    it('solo deja subir partidos propios', () => {
      expect(validateMatchResult(base, 99)).toMatch(/participas/);
    });
    it('exige los dos primeros sets', () => {
      expect(validateMatchResult({ ...base, set2_team2: null }, 1)).toMatch(/Set 1 y Set 2/);
    });
  });
});
