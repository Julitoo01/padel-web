import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CLUB } from '../core/club.config';
import { TourService } from '../tour/tour.service';
import { NAV_ITEMS } from './navbar';

@Component({
  selector: 'app-footer',
  imports: [RouterLink],
  template: `
    <footer class="pw-footer">
      <div class="container">
        <div class="pw-footer-grid">
          <div>
            <a routerLink="/" class="pw-brand">PadelWeb</a>
            <p class="pw-footer-text">Reservas de pista, torneos y ranking del club.</p>
          </div>

          <div>
            <h2 class="pw-footer-title">Club</h2>
            <ul class="pw-footer-list">
              <li>{{ club.address || club.city + ', España' }}</li>
              <li>Todos los días, de {{ club.openTime }} a {{ club.closeTime }}</li>
              @if (club.phone) {
                <li><a [href]="'tel:' + phoneHref">{{ club.phone }}</a></li>
              }
              <li><a [href]="club.locationUrl" target="_blank" rel="noreferrer">Cómo llegar</a></li>
            </ul>
          </div>

          <nav aria-label="Enlaces del pie">
            <h2 class="pw-footer-title">Web</h2>
            <ul class="pw-footer-list">
              @for (link of links; track link.to) {
                <li><a [routerLink]="link.to">{{ link.label }}</a></li>
              }
              <li><button type="button" class="pw-footer-linkbtn" (click)="tour.start()">Cómo funciona</button></li>
            </ul>
          </nav>
        </div>

        <div class="pw-footer-bottom">© {{ year }} PadelWeb</div>
      </div>
    </footer>
  `,
})
export class Footer {
  protected readonly tour = inject(TourService);
  protected readonly club = CLUB;
  protected readonly links = NAV_ITEMS;
  protected readonly year = new Date().getFullYear();
  protected readonly phoneHref = CLUB.phone.replace(/\s/g, '');
}
