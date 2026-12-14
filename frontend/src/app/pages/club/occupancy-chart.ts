import { Component, computed, input, signal } from '@angular/core';
import { OccupancyUnit } from './club.models';
import { roundedBar } from './club-utils';

const W = 640;
const H = 180;
const LEFT = 28;
const BOTTOM = 22;
const TOP = 8;
const PLOT_W = W - LEFT - 4;
const PLOT_H = H - BOTTOM - TOP;

/** Gráfico SVG hecho a mano: pistas ocupadas por media hora. */
@Component({
  selector: 'app-occupancy-chart',
  template: `
    <div class="pw-chart">
      <div class="pw-chart-scroll">
        <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img" aria-label="Pistas ocupadas por media hora" (mouseleave)="hover.set(null)">
          @for (v of ticks(); track v) {
            <g>
              <line [attr.x1]="LEFT" [attr.x2]="W - 4" [attr.y1]="y(v)" [attr.y2]="y(v)" class="pw-chart-grid" />
              <text [attr.x]="LEFT - 6" [attr.y]="y(v) + 4" class="pw-chart-axis" text-anchor="end">{{ v }}</text>
            </g>
          }
          @for (bar of bars(); track bar.time; let i = $index) {
            <g tabindex="0" (mouseenter)="hover.set(i)" (focus)="hover.set(i)" [attr.aria-label]="bar.time + ': ' + bar.booked + ' de ' + courts() + ' pistas'">
              <rect [attr.x]="LEFT + i * slot()" [attr.y]="TOP" [attr.width]="slot()" [attr.height]="PLOT_H" fill="transparent" />
              @if (bar.path) {
                <path class="pw-chart-bar" [class.is-hover]="hover() === i" [attr.d]="bar.path" />
              }
              @if (i % 2 === 0) {
                <text [attr.x]="bar.x + barW() / 2" [attr.y]="H - 6" class="pw-chart-axis" text-anchor="middle">{{ bar.time }}</text>
              }
            </g>
          }
        </svg>
      </div>
      @if (tip(); as t) {
        <div class="pw-chart-tip" [style.left.%]="t.left" [style.top.%]="t.top">
          <strong>{{ t.time }}</strong>
          <span>{{ t.booked }} de {{ courts() }} pistas ocupadas</span>
        </div>
      }
      <details class="pw-chart-table">
        <summary>Ver como tabla</summary>
        <table class="table table-sm mt-2">
          <thead><tr><th>Hora</th><th>Ocupadas</th><th>Libres</th></tr></thead>
          <tbody>
            @for (u of units(); track u.time) {
              <tr><td>{{ u.time }}</td><td>{{ u.booked }}</td><td>{{ u.free }}</td></tr>
            }
          </tbody>
        </table>
      </details>
    </div>
  `,
})
export class OccupancyChart {
  readonly units = input.required<OccupancyUnit[]>();
  readonly courts = input.required<number>();

  protected readonly W = W;
  protected readonly H = H;
  protected readonly LEFT = LEFT;
  protected readonly TOP = TOP;
  protected readonly PLOT_H = PLOT_H;
  protected readonly hover = signal<number | null>(null);

  protected readonly slot = computed(() => PLOT_W / Math.max(1, this.units().length));
  protected readonly barW = computed(() => Math.max(this.slot() - 2, 2));
  protected readonly ticks = computed(() => [...new Set([0, Math.round(this.courts() / 2), this.courts()])]);

  protected readonly bars = computed(() =>
    this.units().map((u, i) => {
      const x = LEFT + i * this.slot() + 1;
      const h = (u.booked / this.courts()) * PLOT_H;
      return { ...u, x, path: roundedBar(x, TOP + PLOT_H, h, this.barW(), 4) };
    }),
  );

  protected readonly tip = computed(() => {
    const i = this.hover();
    if (i === null) return null;
    const u = this.units()[i];
    return {
      ...u,
      left: ((LEFT + i * this.slot() + this.slot() / 2) / W) * 100,
      top: (this.y(u.booked) / H) * 100,
    };
  });

  y(v: number): number {
    return TOP + PLOT_H - (v / this.courts()) * PLOT_H;
  }
}
