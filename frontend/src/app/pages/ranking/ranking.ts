import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { errorMessage } from '../../core/api.interceptor';
import { SessionService } from '../../core/session.service';
import { PageHeader } from '../../shared/page-header';
import { EmptyState, ErrorState, Loading } from '../../shared/status';
import { Player } from '../tournaments/tournament.models';
import { MatchResultForm, RankingEntry, pendingLabel, validateMatchResult, withPositions } from './ranking.logic';

type Controls = { [K in keyof MatchResultForm]: FormControl<number | null> };

@Component({
  selector: 'app-ranking',
  imports: [PageHeader, ReactiveFormsModule, RouterLink, Loading, EmptyState, ErrorState],
  templateUrl: './ranking.html',
})
export class Ranking {
  private readonly http = inject(HttpClient);
  protected readonly session = inject(SessionService);

  protected readonly ranking = signal<RankingEntry[]>([]);
  protected readonly rows = computed(() => withPositions(this.ranking()));
  protected readonly players = signal<Player[]>([]);
  protected readonly loading = signal(true);
  protected readonly playersLoading = signal(false);
  protected readonly showForm = signal(false);
  protected readonly confirmReset = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly loadError = signal('');
  protected readonly pending = pendingLabel;

  protected readonly teams = [
    { title: 'Equipo 1', drive: 'team1_drive_id', left: 'team1_left_id' },
    { title: 'Equipo 2', drive: 'team2_drive_id', left: 'team2_left_id' },
  ] as const;
  protected readonly setRows = [1, 2, 3] as const;

  protected readonly form = new FormGroup<Controls>({
    team1_drive_id: new FormControl<number | null>(null),
    team1_left_id: new FormControl<number | null>(null),
    team2_drive_id: new FormControl<number | null>(null),
    team2_left_id: new FormControl<number | null>(null),
    set1_team1: new FormControl<number | null>(null),
    set1_team2: new FormControl<number | null>(null),
    set2_team1: new FormControl<number | null>(null),
    set2_team2: new FormControl<number | null>(null),
    set3_team1: new FormControl<number | null>(null),
    set3_team2: new FormControl<number | null>(null),
  });

  constructor() {
    this.loadRanking();
    if (this.session.isLoggedIn()) {
      this.playersLoading.set(true);
      this.http
        .get<Player[]>('/api/users')
        .pipe(finalize(() => this.playersLoading.set(false)))
        .subscribe({
          next: (players) => this.players.set(players),
          error: (err) => this.error.set(errorMessage(err, 'No se pudieron cargar los usuarios')),
        });
    }
  }

  loadRanking(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.http
      .get<RankingEntry[]>('/api/ranking')
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => this.ranking.set(data),
        error: (err) => this.loadError.set(errorMessage(err, 'No se pudo cargar el ranking')),
      });
  }

  toggleForm(): void {
    this.showForm.update((v) => !v);
    this.error.set('');
    this.message.set('');
  }

  isMe(entry: RankingEntry): boolean {
    return Number(this.session.user()?.id) === Number(entry.user_id);
  }

  submit(): void {
    const me = this.session.user();
    if (!me) {
      this.error.set('Debes iniciar sesión para subir un resultado');
      return;
    }
    const value = this.form.getRawValue();
    const invalid = validateMatchResult(value, me.id);
    if (invalid) {
      this.error.set(invalid);
      return;
    }
    this.error.set('');
    this.message.set('');
    this.http.post('/api/matches/result', value).subscribe({
      next: () => {
        this.message.set('Resultado subido correctamente');
        this.form.reset();
        this.showForm.set(false);
        this.loadRanking();
      },
      error: (err) => this.error.set(errorMessage(err, 'No se pudo subir el resultado')),
    });
  }

  reset(): void {
    this.confirmReset.set(false);
    this.error.set('');
    this.message.set('');
    this.http.post('/api/ranking/reset', {}).subscribe({
      next: () => {
        this.message.set('Ranking reseteado correctamente');
        this.loadRanking();
      },
      error: (err) => this.error.set(errorMessage(err, 'No se pudo resetear el ranking')),
    });
  }
}
