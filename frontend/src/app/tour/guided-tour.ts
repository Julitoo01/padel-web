import { Component, ElementRef, afterRenderEffect, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { CLUB } from '../core/club.config';
import { SessionService } from '../core/session.service';
import { TourService } from './tour.service';
import { buildSteps } from './tour.steps';

const PAD = 8;
const SCROLL_MS = 450;
const RETRY_MS = 100;
const MAX_TRIES = 30;

const findTarget = (target: string) => document.querySelector<HTMLElement>(`[data-tour="${target}"]`);

/**
 * Recorrido guiado: va por las páginas reales de la web, resalta cada parte
 * (atributo data-tour) y explica para qué sirve. Se abre al crear la cuenta
 * y desde «Cómo funciona», en el pie.
 */
@Component({
  selector: 'app-guided-tour',
  templateUrl: './guided-tour.html',
  host: { '(window:keydown.escape)': 'close()', '(window:resize)': 'follow()' },
})
export class GuidedTour {
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly tour = inject(TourService);

  /** URL actual de la web. */
  readonly url = input.required<string>();
  private readonly path = computed(() => this.url().split(/[?#]/)[0]);

  protected readonly steps = computed(() => buildSteps(this.session.isLoggedIn(), CLUB.phone));
  protected readonly index = computed(() => {
    const state = this.tour.state();
    return state ? Math.min(state.step, this.steps().length - 1) : -1;
  });
  protected readonly step = computed(() => this.steps()[this.index()] ?? null);
  protected readonly title = computed(() => {
    if (this.index() === 0 && this.tour.state()?.isNew) {
      const firstName = (this.session.user()?.name || '').split(' ')[0];
      return `Hola${firstName ? `, ${firstName}` : ''}. Tu cuenta está lista`;
    }
    return this.step()?.title ?? '';
  });

  protected readonly ready = signal(false);
  private readonly rect = signal<DOMRect | null>(null);
  protected readonly cardPos = signal<{ top: number; left: number } | null>(null);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');

  /** Hueco iluminado alrededor del elemento, sin salirse de la pantalla. */
  protected readonly spot = computed(() => {
    const rect = this.rect();
    if (!rect) return null;
    const top = Math.max(rect.top - PAD, 4);
    return {
      top,
      left: Math.max(rect.left - PAD, 4),
      width: Math.min(rect.width + PAD * 2, window.innerWidth - 8),
      height: Math.max(Math.min(rect.bottom + PAD, window.innerHeight - 4) - top, 0),
    };
  });

  constructor() {
    // Va a la página del paso y espera a que aparezca lo que hay que resaltar
    effect((onCleanup) => {
      const step = this.step();
      const path = this.path();
      this.ready.set(false);
      this.rect.set(null);
      this.cardPos.set(null);
      if (!step) return;
      if (path !== step.route) {
        this.router.navigateByUrl(step.route);
        return;
      }
      const target = step.target;
      if (!target) {
        this.ready.set(true);
        return;
      }

      let tries = 0;
      let timer: ReturnType<typeof setTimeout>;
      const find = () => {
        const element = findTarget(target);
        if (element && element.getBoundingClientRect().height > 0) {
          element.scrollIntoView({ block: 'center', behavior: 'smooth' });
          timer = setTimeout(() => {
            this.rect.set(element.getBoundingClientRect());
            this.ready.set(true);
          }, SCROLL_MS);
          return;
        }
        // Si no aparece (por ejemplo, no hay torneos), se explica sin resaltar
        if (++tries > MAX_TRIES) this.ready.set(true);
        else timer = setTimeout(find, RETRY_MS);
      };
      timer = setTimeout(find, RETRY_MS);
      onCleanup(() => clearTimeout(timer));
    });

    // Sigue al elemento si se desliza la página (con capture para oír cualquier scroll)
    effect((onCleanup) => {
      if (!this.ready()) return;
      const follow = () => this.follow();
      window.addEventListener('scroll', follow, true);
      onCleanup(() => window.removeEventListener('scroll', follow, true));
    });

    // Coloca el globo debajo, encima o, si no cabe, abajo de la pantalla
    afterRenderEffect(() => {
      const card = this.card()?.nativeElement;
      const rect = this.rect();
      if (!card || !this.ready()) return;
      const { offsetWidth: width, offsetHeight: height } = card;
      const { innerWidth: vw, innerHeight: vh } = window;
      if (!rect) {
        this.cardPos.set({ top: Math.max(16, (vh - height) / 2), left: (vw - width) / 2 });
        return;
      }
      const left = Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), vw - width - 12);
      const below = rect.bottom + PAD + 12;
      const above = rect.top - PAD - 12 - height;
      const top = below + height < vh - 12 ? below : above > 12 ? above : vh - height - 12;
      this.cardPos.set({ top, left });
    });

    // En cada paso, el foco pasa al globo para poder seguir con el teclado
    const placed = computed(() => this.cardPos() !== null);
    afterRenderEffect(() => {
      if (placed()) this.card()?.nativeElement.focus({ preventScroll: true });
    });
  }

  protected follow(): void {
    const target = this.step()?.target;
    if (!target || !this.ready()) return;
    const element = findTarget(target);
    if (element) this.rect.set(element.getBoundingClientRect());
  }

  protected move(offset: number): void {
    this.tour.goTo(this.index() + offset);
  }

  protected close(): void {
    if (this.step()) this.tour.close();
  }

  protected finish(): void {
    this.tour.close();
    this.router.navigateByUrl('/courts');
  }
}
