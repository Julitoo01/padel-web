import { Component, computed, inject, input, output } from '@angular/core';
import { SessionService } from '../../core/session.service';
import { DayLabelPipe, EurosPipe } from '../../shared/pipes';
import { Tournament } from './tournament.models';

export type ConfirmType = 'close' | 'reopen' | 'delete' | 'leave';

/** Tarjeta de un torneo: estado, plazas y botones según quién mira (jugador o admin). */
@Component({
  selector: 'app-tournament-card',
  imports: [DayLabelPipe, EurosPipe],
  templateUrl: './tournament-card.html',
})
export class TournamentCard {
  protected readonly session = inject(SessionService);

  readonly tournament = input.required<Tournament>();
  /** Confirmación abierta en esta tarjeta (la controla la página). */
  readonly confirming = input<ConfirmType | null>(null);
  readonly working = input(false);

  readonly askConfirm = output<ConfirmType | null>();
  readonly confirmed = output<ConfirmType>();
  readonly register = output<void>();
  readonly edit = output<void>();
  readonly viewBracket = output<void>();

  protected readonly registered = computed(() => this.tournament().registered_players || 0);
  protected readonly max = computed(() => this.tournament().max_players || 0);
  protected readonly isFull = computed(() => this.registered() >= this.max());
  protected readonly hasEnoughPlaces = computed(() => this.max() - this.registered() >= 2);
  protected readonly isClosed = computed(() => this.tournament().status === 'closed');
  protected readonly canRegister = computed(() => !this.isFull() && this.hasEnoughPlaces() && !this.isClosed());
  protected readonly progress = computed(() => (this.max() ? Math.min(100, (this.registered() / this.max()) * 100) : 0));
  protected readonly isRegistered = computed(() => {
    const user = this.session.user();
    return !!user && (this.tournament().player_ids || []).map(Number).includes(Number(user.id));
  });
  protected readonly subtitle = computed(() => {
    const t = this.tournament();
    return [t.category, t.level && `Nivel ${t.level}`].filter(Boolean).join(' · ') || 'Abierto a todos los niveles';
  });

  protected readonly confirmBox = computed(() => {
    const t = this.tournament();
    switch (this.confirming()) {
      case 'close':
        return {
          title: '¿Cerrar inscripciones?',
          text: `Se genera el cuadro con las ${Math.floor(this.registered() / 2)} parejas inscritas, ordenadas por nivel. Podrás reabrirlas mientras no haya resultados.`,
          action: 'Cerrar y generar cuadro',
          danger: false,
        };
      case 'reopen':
        return {
          title: '¿Reabrir inscripciones?',
          text: 'Se borra el cuadro actual y se liberan las pistas que tenía reservadas.',
          action: 'Reabrir',
          danger: false,
        };
      case 'delete':
        return {
          title: `¿Eliminar ${t.name}?`,
          text: 'Se borran el torneo, sus inscripciones y su cuadro. No se puede deshacer.',
          action: 'Eliminar torneo',
          danger: true,
        };
      case 'leave':
        return {
          title: '¿Anular tu inscripción?',
          text: 'Se borra la inscripción de tu pareja y la tuya.',
          action: 'Anular inscripción',
          danger: true,
        };
      default:
        return null;
    }
  });
}
