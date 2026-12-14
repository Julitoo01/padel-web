// Ganador según el marcador (igual que el servidor): 1, 2 o null si aún no está decidido.
// Gana quien se lleva 2 sets. Los sets vacíos o empatados no cuentan.
export type SetInput = [string | number, string | number];

export function scoreWinner(sets: SetInput[]): 1 | 2 | null {
  const won = [0, 0];
  for (const [a, b] of sets) {
    if (a === '' || b === '' || Number(a) === Number(b)) continue;
    won[Number(a) > Number(b) ? 0 : 1] += 1;
  }
  if (won[0] >= 2) return 1;
  if (won[1] >= 2) return 2;
  return null;
}

/** ¿Hace falta tercer set? (los dos primeros están escritos y van 1-1) */
export function needsThirdSet(sets: SetInput[]): boolean {
  return scoreWinner(sets.slice(0, 2)) === null && sets[0][0] !== '' && sets[1][0] !== '';
}
