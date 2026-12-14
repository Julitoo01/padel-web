// Lógica pura del ranking (testeada en ranking.logic.spec.ts).

export interface RankingEntry {
  id: number;
  user_id: number;
  player: string;
  matches_played: number;
  wins: number;
  losses: number;
  win_ratio: number;
  is_eligible: boolean;
}

export const MIN_MATCHES = 5;

/** Añade la posición solo a los clasificados (5+ partidos); el resto queda sin número. */
export function withPositions(ranking: RankingEntry[]): (RankingEntry & { position: number | null })[] {
  let position = 0;
  return ranking.map((p) => ({ ...p, position: p.is_eligible ? ++position : null }));
}

export function pendingLabel(matchesPlayed: number): string {
  const left = Math.max(0, MIN_MATCHES - matchesPlayed);
  return left === 1 ? 'Falta 1 partido' : `Faltan ${left} partidos`;
}

export interface MatchResultForm {
  team1_drive_id: number | null;
  team1_left_id: number | null;
  team2_drive_id: number | null;
  team2_left_id: number | null;
  set1_team1: number | null;
  set1_team2: number | null;
  set2_team1: number | null;
  set2_team2: number | null;
  set3_team1: number | null;
  set3_team2: number | null;
}

/** Las mismas reglas que comprobaba el formulario de React. Devuelve el error o null. */
export function validateMatchResult(form: MatchResultForm, currentUserId: number): string | null {
  const ids = [form.team1_drive_id, form.team1_left_id, form.team2_drive_id, form.team2_left_id];
  if (ids.some((id) => id === null)) return 'Selecciona los 4 jugadores del partido';
  if (new Set(ids.map(Number)).size !== 4) return 'No puedes repetir jugadores en el mismo partido';
  if (!ids.map(Number).includes(Number(currentUserId))) return 'Solo puedes subir resultados de partidos en los que participas';
  const firstSets = [form.set1_team1, form.set1_team2, form.set2_team1, form.set2_team2];
  if (firstSets.some((v) => v === null || (v as unknown) === '')) return 'Rellena los resultados del Set 1 y Set 2';
  return null;
}
