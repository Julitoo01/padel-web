import { Component, OnInit, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CourtsService } from '../courts/courts.service';

/** El jugador ha salido del pago sin pagar: se libera la pista que tenía guardada. */
@Component({
  selector: 'app-payment-cancel',
  imports: [RouterLink],
  template: `
    <div class="container my-5" style="max-width: 560px">
      <div class="card">
        <div class="card-body p-4 p-md-5 text-center">
          <h1 class="h3">Pago cancelado</h1>
          <p class="text-muted">No se ha hecho ningún cargo y la pista no se ha reservado.</p>
          <a routerLink="/courts" class="btn pw-btn-accent mt-2">Volver a reservar</a>
        </div>
      </div>
    </div>
  `,
})
export class PaymentCancel implements OnInit {
  private readonly api = inject(CourtsService);
  readonly reservation_id = input<string>();

  ngOnInit(): void {
    const id = Number(this.reservation_id());
    if (id) this.api.cancelPayment(id).subscribe({ error: () => {} });
  }
}
