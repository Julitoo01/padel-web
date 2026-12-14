import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../core/api.interceptor';
import { EurosPipe } from '../../shared/pipes';
import { CourtsService } from '../courts/courts.service';

type State =
  | { status: 'loading' }
  | { status: 'ok'; label?: string; price?: number }
  | { status: 'error'; message: string };

/** Vuelta desde Stripe: la reserva solo queda confirmada si el servidor comprueba el pago. */
@Component({
  selector: 'app-payment-success',
  imports: [RouterLink, EurosPipe],
  template: `
    <div class="container my-5" style="max-width: 560px">
      <div class="card">
        <div class="card-body p-4 p-md-5 text-center">
          @switch (state().status) {
            @case ('loading') {
              <div class="spinner-border mb-3" role="status" aria-hidden="true"></div>
              <h1 class="h3">Comprobando el pago…</h1>
              <p class="text-muted mb-0">No cierres esta página.</p>
            }
            @case ('ok') {
              @let ok = $any(state());
              <h1 class="h3">Reserva confirmada</h1>
              @if (ok.label) {
                <p class="fs-5 fw-semibold mb-1">{{ ok.label }}</p>
              }
              @if (ok.price !== undefined) {
                <p class="text-muted">Pagado: {{ ok.price | euros }}</p>
              }
              <p class="text-muted">Para cancelar o cambiar la reserva, llama al club.</p>
            }
            @case ('error') {
              <h1 class="h3">La reserva no está confirmada</h1>
              <p class="text-muted">{{ $any(state()).message }}</p>
            }
          }

          @if (state().status !== 'loading') {
            <div class="d-flex justify-content-center gap-2 mt-4 flex-wrap">
              <a routerLink="/courts" class="btn pw-btn-accent">
                {{ state().status === 'ok' ? 'Reservar otra pista' : 'Volver a reservar' }}
              </a>
              <a routerLink="/tournaments" class="btn btn-outline-secondary">Ver torneos</a>
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class PaymentSuccess implements OnInit {
  private readonly api = inject(CourtsService);

  /** Llega de la URL (?session_id=...) gracias a withComponentInputBinding(). */
  readonly session_id = input<string>();
  protected readonly state = signal<State>({ status: 'loading' });

  ngOnInit(): void {
    const sessionId = this.session_id();
    if (!sessionId) {
      this.state.set({ status: 'error', message: 'No se encontró la sesión de pago' });
      return;
    }
    this.api.confirmPayment(sessionId).subscribe({
      next: (data) => this.state.set({ status: 'ok', label: data.label, price: data.reservation?.price }),
      error: (err) => this.state.set({ status: 'error', message: errorMessage(err, 'No se pudo confirmar el pago') }),
    });
  }
}
