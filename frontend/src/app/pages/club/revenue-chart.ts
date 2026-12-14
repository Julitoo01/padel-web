import { Component, computed, input, signal } from '@angular/core';
import { ReportDay } from './club.models';
import { capital, euros, roundedBar } from './club-utils';

const W = 640;
const H = 200;
const LEFT = 66;
const BOTTOM = 24;
const TOP = 18;
const PLOT_W = W - LEFT - 4;
const PLOT_H = H - BOTTOM - TOP;

/** Ingresos por día: en el semanal, frente a la semana anterior. */
@Component({
  selector: 'app-revenue-chart',
  template: `
    <div class="pw-chart">
      <div class="pw-chart-scroll is-fit">
        <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img" aria-label="Ingresos por día" (mouseleave)="hover.set(null)">
          @for (v of ticks(); track v) {
            <g>
              <line [attr.x1]="LEFT" [attr.x2]="W - 4" [attr.y1]="y(v)" [attr.y2]="y(v)" class="pw-chart-grid" />
              <text [attr.x]="LEFT - 6" [attr.y]="y(v) + 4" class="pw-chart-axis" text-anchor="end">{{ euros(v) }}</text>
            </g>
          }
          @for (b of bars(); track b.date; let i = $index) {
            <g tabindex="0" (mouseenter)="hover.set(i)" (focus)="hover.set(i)" [attr.aria-label]="b.aria">
              <rect [attr.x]="b.hitX" [attr.y]="TOP" [attr.width]="slot()" [attr.height]="PLOT_H" fill="transparent" />
              @if (b.prevPath) {
                <path [attr.d]="b.prevPath" class="pw-chart-bar is-prev" />
              }
              @if (b.path) {
                <path [attr.d]="b.path" class="pw-chart-bar" [class.is-hover]="hover() === i" />
              }
              @if (b.axisLabel) {
                <text [attr.x]="b.axisX" [attr.y]="H - 6" class="pw-chart-axis" text-anchor="middle">{{ b.axisLabel }}</text>
              }
            </g>
          }
        </svg>
      </div>
      @if (tip(); as t) {
        <div class="pw-chart-tip" [style.left.%]="t.left" [style.top.%]="t.top">
          <strong>{{ t.label }}</strong>
          <span>{{ t.revenue }} · {{ t.bookings }} reservas</span>
          @if (!month()) {
            <span>Semana anterior: {{ t.prev }}</span>
          }
        </div>
      }
      @if (!month()) {
        <div class="pw-legend">
          <span><i class="is-current"></i> Esta semana</span>
          <span><i class="is-prev"></i> Semana anterior</span>
        </div>
      }
    </div>
  `,
})
export class RevenueChart {
  readonly days = input.required<ReportDay[]>();
  readonly previous = input<ReportDay[]>([]);
  readonly month = input(false);

  protected readonly W = W;
  protected readonly H = H;
  protected readonly LEFT = LEFT;
  protected readonly TOP = TOP;
  protected readonly PLOT_H = PLOT_H;
  protected readonly euros = euros;
  protected readonly hover = signal<number | null>(null);

  protected readonly slot = computed(() => PLOT_W / (this.month() ? 31 : 7));
  private readonly barW = computed(() => (this.month() ? Math.max(this.slot() - 3, 2) : Math.min(26, (this.slot() - 20) / 2)));
  private readonly step = computed(() => {
    const max = this.max();
    return max <= 1000 ? 250 : max <= 2500 ? 500 : 1000;
  });
  private readonly max = computed(() =>
    Math.max(1, ...this.days().map((d) => d.revenue), ...this.previous().map((d) => d.revenue)),
  );
  private readonly topValue = computed(() => (Math.floor(this.max() / this.step()) + 1) * this.step());
  protected readonly ticks = computed(() => {
    const list: number[] = [];
    for (let v = 0; v <= this.topValue(); v += this.step()) list.push(v);
    return list;
  });

  private xOf(i: number): number {
    return this.month() ? LEFT + i * this.slot() + 1.5 : LEFT + this.slot() * i + this.slot() / 2 + 1;
  }

  private path(x: number, value: number): string | null {
    return roundedBar(x, TOP + PLOT_H, (value / this.topValue()) * PLOT_H, this.barW(), this.month() ? 2 : 4);
  }

  protected readonly bars = computed(() => {
    const month = this.month();
    return this.days().map((d, i) => {
      const day = new Date(`${d.date}T12:00:00`).getDate();
      const prev = this.previous()[i]?.revenue || 0;
      const x = this.xOf(i);
      return {
        date: d.date,
        hitX: month ? LEFT + i * this.slot() : LEFT + this.slot() * i,
        path: this.path(x, d.revenue),
        prevPath: month ? null : this.path(x - this.barW() - 2, prev),
        axisLabel: month ? (day === 1 || day % 5 === 0 ? String(day) : '') : d.short,
        axisX: month ? x + this.barW() / 2 : LEFT + this.slot() * i + this.slot() / 2,
        aria: `${d.label}: ${euros(d.revenue)}${month ? '' : `, semana anterior ${euros(prev)}`}`,
      };
    });
  });

  protected readonly tip = computed(() => {
    const i = this.hover();
    if (i === null) return null;
    const d = this.days()[i];
    const prev = this.previous()[i]?.revenue || 0;
    return {
      label: capital(d.label),
      revenue: euros(d.revenue),
      bookings: d.bookings,
      prev: euros(prev),
      left: ((this.xOf(i) + this.barW() / 2) / W) * 100,
      top: (this.y(Math.max(d.revenue, this.month() ? 0 : prev)) / H) * 100,
    };
  });

  y(v: number): number {
    return TOP + PLOT_H - (v / this.topValue()) * PLOT_H;
  }
}
