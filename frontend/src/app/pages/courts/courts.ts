import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, filter, finalize, switchMap, tap } from 'rxjs';
import { CLUB } from '../../core/club.config';
import { errorMessage } from '../../core/api.interceptor';
import { SessionService } from '../../core/session.service';
import { PageHeader } from '../../shared/page-header';
import { DayLabelPipe, EurosPipe } from '../../shared/pipes';
import { EmptyState, ErrorState, Loading } from '../../shared/status';
import { addDays, addMinutes, formatDate, formatPrice, getMonday } from '../../shared/format';
import {
  CellState,
  Court,
  CourtAvailability,
  DURATIONS,
  Selection,
  buildDayGrid,
  canStartAt,
  isPastSlot,
  reservationPrice,
  shortCourtName,
  unitState,
} from './courts-grid';
import { CourtsService } from './courts.service';

const CELL_LABELS: Record<CellState, string> = {
  free: 'Libre',
  busy: 'Ocupada',
  selected: 'Seleccionada',
  past: 'Pasada',
  none: '—',
};

@Component({
  selector: 'app-courts',
  imports: [RouterLink, PageHeader, EurosPipe, DayLabelPipe, Loading, EmptyState, ErrorState],
  templateUrl: './courts.html',
})
export class Courts {
  private readonly api = inject(CourtsService);
  private readonly router = inject(Router);
  protected readonly session = inject(SessionService);

  protected readonly durations = DURATIONS;
  protected readonly clubPhone = CLUB.phone;
  protected readonly shortName = shortCourtName;
  protected readonly today = formatDate(new Date());
  private readonly currentMonday = formatDate(getMonday(new Date()));

  // --- Estado (signals) ---
  protected readonly courts = signal<Court[]>([]);
  protected readonly weekStart = signal(this.currentMonday);
  protected readonly selectedDate = signal(this.today);
  protected readonly availability = signal<Record<number, CourtAvailability>>({});
  protected readonly selection = signal<Selection | null>(null);
  protected readonly duration = signal(90);
  protected readonly loading = signal(true);
  protected readonly gridLoading = signal(false);
  protected readonly paying = signal(false);
  protected readonly paymentsEnabled = signal<boolean | null>(null);
  protected readonly error = signal('');
  /** 'courts' = no cargan las pistas; 'week' = no carga la disponibilidad. */
  protected readonly loadError = signal<{ type: 'courts' | 'week'; message: string } | null>(null);
  private readonly weekReload = signal(0);

  // --- Estado derivado (computed): se recalcula solo cuando cambia lo que usa ---
  protected readonly weekDays = computed(() => Array.from({ length: 7 }, (_, i) => addDays(this.weekStart(), i)));
  protected readonly disablePreviousWeek = computed(() => this.weekStart() <= this.currentMonday);
  private readonly grid = computed(() => buildDayGrid(this.courts(), this.availability(), this.selectedDate()));
  protected readonly times = computed(() => this.grid().times);
  private readonly units = computed(() => this.duration() / 30);

  /** Filas de la tabla ya calculadas: el template solo pinta. */
  protected readonly rows = computed(() => {
    const grid = this.grid();
    const date = this.selectedDate();
    const units = this.units();
    const now = new Date();
    return grid.times.map((time, index) => ({
      time,
      index,
      free: this.courts().filter((court) => canStartAt(grid, court, index, units, date, now)).length,
      cells: this.courts().map((court) => {
        const state: CellState = this.isSelected(court, index) ? 'selected' : unitState(grid, court, index, date, now);
        return { court, state, label: `${court.name}, ${time}: ${CELL_LABELS[state]}` };
      }),
    }));
  });

  protected readonly summary = computed(() => {
    const courts = this.courts();
    if (courts.length === 0) return '';
    const types = [...new Set(courts.map((c) => c.court_type).filter(Boolean))];
    const prices = this.pricesFor(90);
    return [
      `${courts.length} pistas`,
      types.length === 1 ? types[0] : null,
      prices.length === 1 ? `${formatPrice(prices[0])} / 1h 30min` : null,
      'Abierto de 16:00 a 02:30',
    ]
      .filter(Boolean)
      .join(' · ');
  });

  constructor() {
    this.loadCourts();

    this.api
      .paymentsEnabled()
      .pipe(takeUntilDestroyed())
      .subscribe((enabled) => this.paymentsEnabled.set(enabled));

    // Cada vez que cambian las pistas o la semana (o se pulsa Reintentar) se pide la disponibilidad.
    // switchMap cancela la petición anterior si el usuario cambia de semana rápido
    // (en React esto era un useEffect con [courts, weekStart]).
    const weekQuery = computed(() => ({ courts: this.courts(), weekStart: this.weekStart(), reload: this.weekReload() }));
    toObservable(weekQuery)
      .pipe(
        filter(({ courts }) => courts.length > 0),
        tap(() => {
          this.gridLoading.set(true);
          this.loadError.set(null);
        }),
        switchMap(({ courts, weekStart }) =>
          this.api.getWeekAvailability(courts, weekStart).pipe(
            catchError((err) => {
              this.loadError.set({ type: 'week', message: errorMessage(err, 'No se pudo cargar la disponibilidad') });
              return EMPTY;
            }),
            finalize(() => this.gridLoading.set(false)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((availability) => this.availability.set(availability));
  }

  loadCourts(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.api
      .getActiveCourts()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (courts) => this.courts.set(courts),
        error: (err) =>
          this.loadError.set({ type: 'courts', message: errorMessage(err, 'No se pudieron cargar las pistas') }),
      });
  }

  reloadWeek(): void {
    this.weekReload.update((n) => n + 1);
  }

  pricesFor(minutes: number): number[] {
    return [...new Set(this.courts().map((court) => reservationPrice(court, minutes)))];
  }

  private isSelected(court: Court, index: number): boolean {
    const sel = this.selection();
    return (
      !!sel &&
      sel.court.id === court.id &&
      sel.day === this.selectedDate() &&
      index >= sel.index &&
      index < sel.index + sel.units
    );
  }

  pickSlot(court: Court, index: number): void {
    this.error.set('');
    const grid = this.grid();
    const duration = this.duration();
    if (!canStartAt(grid, court, index, this.units(), this.selectedDate())) {
      const label = duration === 90 ? '1h 30min' : '1 hora';
      this.error.set(
        `Desde las ${grid.times[index]} no queda ${label} libre en ${court.name}. Prueba otra hora${duration === 90 ? ' o reserva 1 hora' : ''}.`,
      );
      return;
    }
    const slot = grid.slotAt(court.id, index)!;
    this.selection.set({
      court,
      day: this.selectedDate(),
      index,
      units: this.units(),
      date: slot.date || this.selectedDate(),
      start_time: slot.start_time,
      end_time: addMinutes(slot.start_time, duration),
      price: reservationPrice(court, duration),
    });
  }

  changeWeek(offset: number): void {
    const newStart = addDays(this.weekStart(), offset * 7);
    this.weekStart.set(newStart);
    this.selectedDate.set(offset > 0 ? newStart : newStart < this.today ? this.today : newStart);
    this.selection.set(null);
  }

  changeDuration(minutes: number): void {
    this.duration.set(minutes);
    this.selection.set(null);
    this.error.set('');
  }

  reserve(event: Event): void {
    event.preventDefault();
    const sel = this.selection();
    if (!this.session.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    if (!sel) return;
    if (isPastSlot(sel.date, sel.start_time)) {
      this.error.set('No puedes reservar una pista en una fecha u hora pasada');
      return;
    }
    this.error.set('');
    this.paying.set(true);
    this.api
      .createReservation({ court_id: sel.court.id, date: sel.date, start_time: sel.start_time, end_time: sel.end_time })
      .subscribe({
        next: ({ checkout_url }) => {
          if (!checkout_url) {
            this.error.set('No se pudo iniciar el pago');
            this.paying.set(false);
          } else if (checkout_url.startsWith('/')) {
            this.router.navigateByUrl(checkout_url);
          } else {
            window.location.assign(checkout_url); // Stripe Checkout
          }
        },
        error: (err) => {
          this.error.set(errorMessage(err, 'No se pudo crear la reserva'));
          this.paying.set(false);
        },
      });
  }

  protected phoneHref(phone: string): string {
    return 'tel:' + phone.replace(/\s+/g, '');
  }
}
