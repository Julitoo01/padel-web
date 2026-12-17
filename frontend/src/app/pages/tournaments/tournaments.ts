import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import { errorMessage } from '../../core/api.interceptor';
import { SessionService } from '../../core/session.service';
import { PageHeader } from '../../shared/page-header';
import { EmptyState, ErrorState, Loading } from '../../shared/status';
import { MatchCard } from './match-card';
import { ConfirmType, TournamentCard } from './tournament-card';
import { TournamentFormComponent } from './tournament-form';
import { Bracket, Player, Tournament, TournamentForm } from './tournament.models';
import { TournamentsService } from './tournaments.service';

/**
 * Página de torneos. Es el componente "contenedor": guarda el estado y habla
 * con la API. Las piezas visuales (tarjeta, partido, formulario) son
 * componentes "presentacionales" que reciben inputs y emiten outputs.
 */
@Component({
  selector: 'app-tournaments',
  imports: [PageHeader, FormsModule, TournamentCard, TournamentFormComponent, MatchCard, RouterLink, Loading, EmptyState, ErrorState],
  templateUrl: './tournaments.html',
})
export class Tournaments {
  private readonly api = inject(TournamentsService);
  private readonly router = inject(Router);
  protected readonly session = inject(SessionService);

  protected readonly tournaments = signal<Tournament[]>([]);
  protected readonly players = signal<Player[]>([]);
  protected readonly loading = signal(true);
  protected readonly playersLoading = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly loadError = signal('');

  // Solo uno de los tres paneles está abierto a la vez
  protected readonly joining = signal<Tournament | null>(null);
  protected readonly editing = signal<Tournament | null>(null);
  protected readonly bracket = signal<Bracket | null>(null);
  protected readonly bracketLoading = signal(false);

  protected readonly confirming = signal<{ type: ConfirmType; id: number } | null>(null);
  protected readonly working = signal(false);
  protected readonly partnerId = signal<number | null>(null);

  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly createForm = viewChild(TournamentFormComponent);

  /** No se puede elegir a uno mismo ni a quien ya está inscrito en ese torneo. */
  protected readonly availablePartners = computed(() => {
    const me = this.session.user();
    const taken = new Set((this.joining()?.player_ids || []).map(Number));
    return this.players().filter((p) => me && Number(p.id) !== Number(me.id) && !taken.has(Number(p.id)));
  });

  constructor() {
    this.loadTournaments();
    // La lista de jugadores (para elegir pareja) solo se pide con sesión iniciada
    if (this.session.isLoggedIn()) {
      this.playersLoading.set(true);
      this.api
        .players()
        .pipe(finalize(() => this.playersLoading.set(false)))
        .subscribe({
          next: (players) => this.players.set(players),
          error: (err) => this.error.set(errorMessage(err, 'No se pudieron cargar los jugadores')),
        });
    }

    // Al abrir el cuadro, la inscripción o la edición, se lleva la vista hasta ahí
    effect(() => {
      if (this.bracket() || this.joining() || this.editing()) {
        queueMicrotask(() => this.panel()?.nativeElement.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
      }
    });
  }

  retry(): void {
    this.loading.set(true);
    this.loadTournaments();
  }

  loadTournaments(): void {
    this.loadError.set('');
    this.api
      .list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (list) => this.tournaments.set(list),
        error: (err) => this.loadError.set(errorMessage(err, 'No se pudieron cargar los torneos')),
      });
  }

  private closePanels(): void {
    this.joining.set(null);
    this.editing.set(null);
    this.bracket.set(null);
  }

  private resetAlerts(): void {
    this.message.set('');
    this.error.set('');
  }

  /** Ejecuta una acción de la API con los avisos de éxito/error comunes. */
  private run<T>(request: Observable<T>, fallbackError: string, onSuccess: (data: T) => void): void {
    this.resetAlerts();
    this.working.set(true);
    request
      .pipe(
        finalize(() => {
          this.working.set(false);
          this.confirming.set(null);
        }),
      )
      .subscribe({
        next: (data) => {
          onSuccess(data);
          this.loadTournaments();
        },
        error: (err) => this.error.set(errorMessage(err, fallbackError)),
      });
  }

  // --- Admin: crear / editar ---
  create(data: TournamentForm): void {
    this.run(this.api.create(data), 'No se pudo crear el torneo', () => {
      this.message.set('Torneo creado correctamente');
      this.createForm()?.reset();
    });
  }

  openEdit(t: Tournament): void {
    if (t.status === 'closed') {
      this.error.set('Los torneos cerrados no se pueden editar');
      return;
    }
    this.closePanels();
    this.resetAlerts();
    this.editing.set(t);
  }

  update(data: TournamentForm): void {
    const t = this.editing();
    if (!t) return;
    this.run(this.api.update(t.id, data), 'No se pudo actualizar el torneo', () => {
      this.message.set('Torneo actualizado correctamente');
      this.editing.set(null);
    });
  }

  // --- Confirmaciones de la tarjeta ---
  onConfirmed(t: Tournament, type: ConfirmType): void {
    switch (type) {
      case 'delete':
        this.closePanels();
        this.run(this.api.remove(t.id), 'No se pudo eliminar el torneo', () => this.message.set('Torneo eliminado'));
        break;
      case 'close':
        this.closePanels();
        this.run(this.api.close(t.id), 'No se pudieron cerrar las inscripciones', (data) =>
          // Se enseña el cuadro recién generado
          this.showBracket(data.tournament, 'Inscripciones cerradas. Este es el cuadro del torneo.'),
        );
        break;
      case 'reopen':
        this.bracket.set(null);
        this.run(this.api.reopen(t.id), 'No se pudieron reabrir las inscripciones', () =>
          this.message.set(`Inscripciones abiertas de nuevo en ${t.name}. El cuadro se ha borrado.`),
        );
        break;
      case 'leave':
        this.run(this.api.leave(t.id), 'No se pudo anular la inscripción', () =>
          this.message.set(`Inscripción anulada en ${t.name}.`),
        );
        break;
    }
  }

  // --- Inscripción ---
  openJoin(t: Tournament): void {
    if (!this.session.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    this.closePanels();
    this.resetAlerts();
    this.partnerId.set(null);
    this.joining.set(t);
  }

  join(event: Event): void {
    event.preventDefault();
    const t = this.joining();
    const me = this.session.user();
    const partner = this.partnerId();
    if (!t || !me) return;
    if (!partner) {
      this.error.set('Selecciona una pareja registrada');
      return;
    }
    if (Number(partner) === Number(me.id)) {
      this.error.set('No puedes seleccionarte a ti mismo como pareja');
      return;
    }
    this.run(this.api.join(t.id, Number(partner)), 'No se pudo realizar la inscripción', (data) => {
      this.message.set(data.message || 'Pareja inscrita correctamente');
      this.joining.set(null);
    });
  }

  // --- Cuadro ---
  showBracket(t: Tournament, successMessage = ''): void {
    this.closePanels();
    this.error.set('');
    this.bracketLoading.set(true);
    this.api
      .bracket(t.id)
      .pipe(finalize(() => this.bracketLoading.set(false)))
      .subscribe({
        next: (b) => {
          this.bracket.set(b);
          this.message.set(successMessage);
        },
        error: (err) => this.error.set(errorMessage(err, 'No se pudo cargar el cuadro')),
      });
  }

  /** Un partido se puede editar mientras el siguiente de su rama no tenga ganador. */
  canEditMatch(roundIndex: number, matchIndex: number): boolean {
    const rounds = this.bracket()?.rounds ?? [];
    return this.session.isAdmin() && !rounds[roundIndex + 1]?.matches[Math.floor(matchIndex / 2)]?.winner;
  }

  onScoreSaved(update: Pick<Bracket, 'rounds' | 'champion'>): void {
    this.bracket.update((b) => (b ? { ...b, rounds: update.rounds, champion: update.champion } : b));
    this.error.set('');
    this.message.set(
      update.champion
        ? `Final guardada. Campeones: ${update.champion.label}.`
        : 'Resultado guardado. El ganador pasa a la siguiente ronda y cuenta en el ranking.',
    );
    this.loadTournaments();
  }
}
