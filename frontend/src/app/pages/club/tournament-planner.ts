import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { errorMessage } from '../../core/api.interceptor';
import { DayLabelPipe } from '../../shared/pipes';
import { Round, Team, Tournament } from '../tournaments/tournament.models';
import { CourtOption } from './club.models';
import { ClubService } from './club.service';

const START_TIMES = ['16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '21:00', '22:00'];
const LEVEL_NAMES: Record<number, string> = { 1: 'Iniciación', 2: 'Intermedio', 3: 'Avanzado', 4: 'Competición' };

export const levelText = (level: number | null | undefined): string => {
  if (level === null || level === undefined) return 'Sin nivel';
  return LEVEL_NAMES[level] ?? `Nivel ${String(level).replace('.', ',')}`;
};

interface Plan {
  saved?: boolean;
  warnings: string[];
  bracket: {
    bracket_size: number;
    total_teams: number;
    seeds: { team_id: number; label: string; level: number | null }[];
    settings: { start_time: string; match_minutes: number };
    schedule_end?: string;
    rounds: Round[];
  };
}

interface PlannerForm {
  id: number | null;
  start_time: string;
  match_minutes: number;
  rest_minutes: number;
  court_ids: number[];
}

/** Cuadro por niveles + pista y hora de cada partido, dentro del panel del club. */
@Component({
  selector: 'app-tournament-planner',
  imports: [RouterLink, DayLabelPipe],
  templateUrl: './tournament-planner.html',
})
export class TournamentPlanner {
  private readonly api = inject(ClubService);

  readonly tournaments = input.required<Tournament[]>();
  readonly courts = input.required<CourtOption[]>();

  protected readonly startTimes = START_TIMES;
  protected readonly levelText = levelText;
  /**
   * linkedSignal: un signal editable que se REINICIA solo cuando cambian
   * sus dependencias (la lista de torneos o de pistas). En React se
   * conseguía lo mismo forzando un `key` en el componente.
   */
  protected readonly form = linkedSignal<PlannerForm>(() => ({
    id: this.tournaments()[0]?.id ?? null,
    start_time: '18:00',
    match_minutes: 60,
    rest_minutes: 30,
    court_ids: this.courts().map((c) => c.id),
  }));
  protected readonly plan = signal<Plan | null>(null);
  protected readonly busy = signal<'' | 'plan' | 'save'>('');
  protected readonly error = signal('');
  protected readonly saved = signal(false);

  protected readonly tournament = computed(() => this.tournaments().find((t) => t.id === this.form().id));

  /** Filas del horario ya preparadas para pintar. */
  protected readonly schedule = computed(() => {
    const plan = this.plan();
    if (!plan) return [];
    const rounds = plan.bracket.rounds;
    return rounds
      .map((round, ri) => ({
        name: round.name,
        matches: round.matches
          .map((m, mi) => ({ m, mi }))
          .filter(({ m }) => m.schedule)
          .map(({ m, mi }) => ({
            id: m.match_id,
            start: m.schedule!.start_time,
            court: m.schedule!.court_name,
            team1: this.teamText(m.team_1, this.feederText(rounds, ri, mi, 1)),
            team2: this.teamText(m.team_2, this.feederText(rounds, ri, mi, 2)),
          })),
      }))
      .filter((r) => r.matches.length > 0);
  });

  update(changes: Partial<PlannerForm>): void {
    this.form.update((f) => ({ ...f, ...changes }));
    this.plan.set(null);
    this.saved.set(false);
    this.error.set('');
  }

  toggleCourt(id: number): void {
    const ids = this.form().court_ids;
    this.update({ court_ids: ids.includes(id) ? ids.filter((c) => c !== id) : [...ids, id].sort((a, b) => a - b) });
  }

  request(save: boolean): void {
    const id = this.form().id;
    if (!id) return;
    this.busy.set(save ? 'save' : 'plan');
    this.error.set('');
    const body = { ...this.form(), save };
    this.api
      .plan<Plan>(id, body)
      .pipe(finalize(() => this.busy.set('')))
      .subscribe({
        next: (result) => {
          this.plan.set(result);
          this.saved.set(!!result.saved);
        },
        error: (err) => this.error.set(errorMessage(err)),
      });
  }

  private teamText(team: Team | null, fallback: string): string {
    if (!team) return fallback;
    if (team.status === 'bye') return 'Pasa directo';
    return team.label ?? `${team.player_1} / ${team.player_2}`;
  }

  /** Nombre de un partido que aún no tiene parejas: "Ganador del partido 2 de cuartos". */
  private feederText(rounds: Round[], roundIndex: number, matchIndex: number, side: number): string {
    if (roundIndex === 0) return 'Por decidir';
    return `Ganador del partido ${matchIndex * 2 + side} de ${rounds[roundIndex - 1].name.toLowerCase()}`;
  }
}
