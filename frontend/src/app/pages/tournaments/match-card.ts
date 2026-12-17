import { Component, computed, inject, input, output, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { errorMessage } from '../../core/api.interceptor';
import { SetInput, needsThirdSet, scoreWinner } from './score';
import { Bracket, Match, SetScore, Team } from './tournament.models';
import { TournamentsService } from './tournaments.service';

const emptySets = (): SetInput[] => [
  ['', ''],
  ['', ''],
  ['', ''],
];

/** Tarjeta de un partido del cuadro; el admin escribe aquí el marcador. */
@Component({
  selector: 'app-match-card',
  templateUrl: './match-card.html',
})
export class MatchCard {
  private readonly api = inject(TournamentsService);

  readonly match = input.required<Match>();
  readonly number = input.required<number>();
  readonly tournamentId = input.required<number>();
  readonly canEdit = input(false);
  /** Avisa al cuadro con las rondas actualizadas por el servidor. */
  readonly saved = output<Pick<Bracket, 'rounds' | 'champion'>>();

  protected readonly editing = signal(false);
  protected readonly sets = signal<SetInput[]>(emptySets());
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected readonly hasBye = computed(() => this.match().team_1?.status === 'bye' || this.match().team_2?.status === 'bye');
  protected readonly playable = computed(() => !!(this.match().team_1 && this.match().team_2 && !this.hasBye()));
  protected readonly score = computed(() => this.match().score ?? []);
  private readonly filled = computed(() => this.sets().filter(([a, b]) => a !== '' || b !== ''));
  protected readonly preview = computed(() => scoreWinner(this.filled()));
  protected readonly needsThird = computed(() => needsThirdSet(this.sets()));
  protected readonly sides = computed(() => [this.match().team_1!, this.match().team_2!]);

  isWinner(team: Team | null): boolean {
    const winner = this.match().winner;
    return !!(team && winner && winner.team_id === team.team_id);
  }

  shortNames(team: Team): string {
    return `${team.player_1.split(' ')[0]} / ${team.player_2.split(' ')[0]}`;
  }

  open(): void {
    const current = emptySets();
    this.score().forEach(([a, b], i) => (current[i] = [String(a), String(b)]));
    this.sets.set(current);
    this.error.set('');
    this.editing.set(true);
  }

  change(setIndex: number, side: 0 | 1, value: string): void {
    const clean = value.replace(/\D/g, '').slice(0, 2);
    // Inmutable: se crea un array nuevo para que la signal detecte el cambio
    this.sets.update((prev) =>
      prev.map((pair, i) => (i === setIndex ? (pair.map((v, s) => (s === side ? clean : v)) as SetInput) : pair)),
    );
  }

  save(event: Event): void {
    event.preventDefault();
    const sets = this.filled().map(([a, b]) => [Number(a), Number(b)] as SetScore);
    this.saving.set(true);
    this.error.set('');
    this.api
      .saveScore(this.tournamentId(), this.match().match_id, sets)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (data) => {
          this.editing.set(false);
          this.saved.emit(data.bracket);
        },
        error: (err) => this.error.set(errorMessage(err, 'No se pudo guardar el resultado')),
      });
  }
}
