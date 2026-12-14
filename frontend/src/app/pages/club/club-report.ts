import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, combineLatest, of, switchMap, tap } from 'rxjs';
import { errorMessage } from '../../core/api.interceptor';
import { ClubReportData } from './club.models';
import { ClubService } from './club.service';
import { Period, capital, clubToday, delta, euros, hours, lastComplete, pct, periodStart, shiftPeriod } from './club-utils';
import { RevenueChart } from './revenue-chart';
import { Delta } from './widgets';

/** Informe semanal o mensual con descarga en PDF. */
@Component({
  selector: 'app-club-report',
  imports: [RevenueChart, Delta],
  templateUrl: './club-report.html',
})
export class ClubReport {
  private readonly api = inject(ClubService);

  protected readonly period = signal<Period>('week');
  protected readonly start = signal(lastComplete('week'));
  protected readonly data = signal<ClubReportData | null>(null);
  protected readonly error = signal('');
  protected readonly downloading = signal(false);

  protected readonly month = computed(() => this.period() === 'month');
  protected readonly current = computed(() => periodStart(this.period(), clubToday()));
  protected readonly vs = computed(() => (this.month() ? 'mes anterior' : 'semana anterior'));
  protected readonly bands = computed(() =>
    [...(this.data()?.bands ?? [])]
      .filter((b) => b.occupancy !== null)
      .sort((a, b) => a.occupancy! - b.occupancy! || a.revenue - b.revenue),
  );
  protected readonly revenueDelta = computed(() => {
    const d = this.data();
    return d ? delta(d.totals.revenue, d.previous.revenue, false, this.vs()) : null;
  });

  protected readonly euros = euros;
  protected readonly pct = pct;
  protected readonly hours = hours;
  protected readonly capital = capital;
  protected readonly Math = Math;

  constructor() {
    // Se recarga al cambiar el periodo o la fecha (switchMap descarta la petición anterior)
    combineLatest([toObservable(this.period), toObservable(this.start)])
      .pipe(
        tap(() => {
          this.data.set(null);
          this.error.set('');
        }),
        switchMap(([period, start]) =>
          this.api.report(period, start).pipe(
            catchError((err) => {
              this.error.set(errorMessage(err, 'No se pudo cargar el informe'));
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((data) => this.data.set(data));
  }

  choosePeriod(next: Period): void {
    if (next === this.period()) return;
    this.period.set(next);
    this.start.set(lastComplete(next));
  }

  move(steps: number): void {
    this.start.set(shiftPeriod(this.period(), this.start(), steps));
  }

  download(): void {
    this.downloading.set(true);
    this.error.set('');
    const start = this.start();
    const month = this.month();
    this.api.reportPdf(this.period(), start).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `informe-${month ? 'mensual' : 'semanal'}-${month ? start.slice(0, 7) : start}.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        this.downloading.set(false);
      },
      error: () => {
        this.error.set('No se pudo generar el PDF');
        this.downloading.set(false);
      },
    });
  }
}
