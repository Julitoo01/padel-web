import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, finalize, of, switchMap, tap } from 'rxjs';
import { errorMessage } from '../../core/api.interceptor';
import { SessionService } from '../../core/session.service';
import { DayLabelPipe } from '../../shared/pipes';
import { addDays } from '../../shared/format';
import { Tournament } from '../tournaments/tournament.models';
import { ClubReport } from './club-report';
import { ClubSummary, CourtOption, GeneratedResult, WeakBlock } from './club.models';
import { ClubService } from './club.service';
import { capital, clubToday, delta, euros, pct } from './club-utils';
import { OccupancyChart } from './occupancy-chart';
import { TournamentPlanner } from './tournament-planner';
import { ChannelPicker, Delta, GeneratedText } from './widgets';

type Tab = 'hoy' | 'informe' | 'promos' | 'torneos';

/** /club: solo para el admin (adminGuard en las rutas). */
@Component({
  selector: 'app-club-panel',
  imports: [RouterLink, DayLabelPipe, ClubReport, OccupancyChart, TournamentPlanner, ChannelPicker, Delta, GeneratedText],
  templateUrl: './club-panel.html',
})
export class ClubPanel {
  private readonly api = inject(ClubService);
  protected readonly session = inject(SessionService);

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'hoy', label: 'Día' },
    { id: 'informe', label: 'Informe' },
    { id: 'promos', label: 'Horas flojas' },
    { id: 'torneos', label: 'Torneos' },
  ];
  protected readonly tab = signal<Tab>('hoy');
  protected readonly today = clubToday();
  protected readonly day = signal(this.today);
  protected readonly data = signal<ClubSummary | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal('');
  protected readonly summary = signal<GeneratedResult | null>(null);
  protected readonly courts = signal<CourtOption[]>([]);
  protected readonly tournaments = signal<Tournament[]>([]);

  // Anuncio de una promoción (horas flojas)
  protected readonly promoIndex = signal<number | null>(null);
  protected readonly promoChannel = signal('whatsapp');
  protected readonly promoResult = signal<GeneratedResult | null>(null);

  // Anuncio de un torneo
  protected readonly announceId = signal<number | null>(null);
  protected readonly announceChannel = signal('whatsapp');
  protected readonly announceResult = signal<GeneratedResult | null>(null);

  protected readonly euros = euros;
  protected readonly pct = pct;
  protected readonly capital = capital;

  /** Etiqueta "lunes pasado" para comparar con el mismo día de la semana anterior. */
  private readonly lastLabel = computed(() => `${this.data()?.same_day_last_week?.label.split(' ')[0] ?? ''} pasado`);
  protected readonly deltas = computed(() => {
    const today = this.data()?.today;
    const last = this.data()?.same_day_last_week;
    if (!today || !last) return null;
    const label = this.lastLabel();
    return {
      occupancy: last.bookings > 0 ? delta(today.occupancy, last.occupancy, true, label) : null,
      bookings: delta(today.bookings, last.bookings, false, label),
      revenue: delta(today.revenue, last.revenue, false, label),
    };
  });

  constructor() {
    // Resumen del día: se recarga al cambiar de día
    toObservable(this.day)
      .pipe(
        tap(() => {
          this.data.set(null);
          this.summary.set(null);
          this.error.set('');
        }),
        switchMap((day) =>
          this.api.summary(day).pipe(
            catchError((err) => {
              this.error.set(errorMessage(err, 'No se pudo cargar el resumen'));
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((data) => this.data.set(data));

    this.api.upcomingTournaments().subscribe({
      next: (list) => {
        this.tournaments.set(list);
        if (list[0]) this.announceId.set(list[0].id);
      },
      error: () => this.tournaments.set([]),
    });
    this.api.courts().subscribe({ next: (list) => this.courts.set(list), error: () => this.courts.set([]) });
  }

  changeDay(offset: number): void {
    this.day.set(addDays(this.day(), offset));
  }

  pickDay(value: string): void {
    if (value) this.day.set(value);
  }

  /** Pide un texto al servidor y lo guarda en `target`. */
  private generate(key: string, path: 'summary' | 'promo' | 'tournament', body: unknown, target: (r: GeneratedResult) => void): void {
    this.busy.set(key);
    this.api
      .generate(path, body)
      .pipe(finalize(() => this.busy.set('')))
      .subscribe({
        next: target,
        error: (err) => this.error.set(errorMessage(err, 'No se pudo generar el texto')),
      });
  }

  generateSummary(): void {
    this.generate('summary', 'summary', this.data(), (r) => this.summary.set(r));
  }

  togglePromo(i: number): void {
    this.promoIndex.set(this.promoIndex() === i ? null : i);
    this.promoResult.set(null);
  }

  setPromoChannel(channel: string): void {
    this.promoChannel.set(channel);
    this.promoResult.set(null);
  }

  generatePromo(block: WeakBlock): void {
    this.generate('promo', 'promo', { block, channel: this.promoChannel() }, (r) => this.promoResult.set(r));
  }

  setAnnounce(id: number | null, channel = this.announceChannel()): void {
    this.announceId.set(id);
    this.announceChannel.set(channel);
    this.announceResult.set(null);
  }

  generateAnnounce(): void {
    this.generate('tournament', 'tournament', { tournament_id: this.announceId(), channel: this.announceChannel() }, (r) =>
      this.announceResult.set(r),
    );
  }

  /** Edición del texto generado (el textarea es editable). */
  edit(target: 'summary' | 'promo' | 'announce', text: string): void {
    const sig = { summary: this.summary, promo: this.promoResult, announce: this.announceResult }[target];
    sig.update((r) => (r ? { ...r, text } : r));
  }
}
