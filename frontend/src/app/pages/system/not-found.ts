import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <div class="container pw-notfound">
      <div class="pw-notfound-code" aria-hidden="true">404</div>
      <h1 class="h2">Esta página no existe</h1>
      <p class="text-muted">Puede que el enlace esté mal escrito o que la página se haya movido.</p>
      <div class="d-flex flex-wrap justify-content-center gap-2 mt-4">
        <a routerLink="/courts" class="btn btn-success">Reservar pista</a>
        <a routerLink="/" class="btn btn-outline-secondary">Ir a la portada</a>
      </div>
    </div>
  `,
})
export class NotFound {}
