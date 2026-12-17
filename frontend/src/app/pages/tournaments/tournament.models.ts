export type TournamentStatus = 'open' | 'closed' | string;

export interface Tournament {
  id: number;
  name: string;
  date: string;
  category?: string | null;
  level?: string | null;
  max_players: number;
  price: number;
  description?: string | null;
  status: TournamentStatus;
  registered_players?: number;
  player_ids?: number[];
}

export type TournamentForm = Pick<Tournament, 'name' | 'date' | 'category' | 'level' | 'max_players' | 'price' | 'description'>;

export interface Team {
  team_id?: number;
  status?: 'bye' | string;
  player_1: string;
  player_2: string;
  label?: string;
}

/** Juegos de cada set: [pareja de arriba, pareja de abajo] */
export type SetScore = [number, number];

export interface Match {
  match_id: string;
  team_1: Team | null;
  team_2: Team | null;
  winner?: Team | null;
  score?: SetScore[];
  schedule?: { court_name: string; start_time: string } | null;
}

export interface Round {
  name: string;
  matches: Match[];
}

export interface Bracket {
  tournament: Tournament;
  total_teams: number;
  rounds: Round[];
  champion?: Team | null;
}

export interface Player {
  id: number;
  name?: string;
  email: string;
}

export const CATEGORIES = ['Mixto', 'Masculino', 'Femenino'];
