import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { SessionService } from '../core/session.service';

export const NAV_ITEMS = [
  { to: '/courts', label: 'Reservar pista' },
  { to: '/classes', label: 'Clases' },
  { to: '/tournaments', label: 'Torneos' },
  { to: '/ranking', label: 'Ranking' },
];

@Component({
  selector: 'app-navbar',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav class="pw-navbar">
      <div class="container pw-nav-inner">
        <a class="pw-brand" routerLink="/">
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
            <circle cx="14" cy="14" r="12" fill="var(--pw-accent)" />
            <path d="M5 9c5 3 13 3 18 0M5 19c5-3 13-3 18 0" stroke="var(--pw-dark)" stroke-width="2" fill="none" />
          </svg>
          PadelWeb
        </a>

        <ul class="pw-nav-links" data-tour="menu">
          @for (item of items; track item.to) {
            <li>
              <a class="pw-nav-link" [routerLink]="item.to" routerLinkActive="active">{{ item.label }}</a>
            </li>
          }
          @if (session.isAdmin()) {
            <li><a class="pw-nav-link" routerLink="/club" routerLinkActive="active">Panel del club</a></li>
          }
        </ul>

        <div class="pw-nav-actions">
          @if (session.user(); as user) {
            <a class="pw-nav-link" routerLink="/perfil" routerLinkActive="active" data-tour="perfil">
              <i class="fa-regular fa-user me-1" aria-hidden="true"></i>
              Hola, {{ user.name || user.email }}
            </a>
            <button class="btn btn-sm pw-btn-ghost" type="button" (click)="logout()">Cerrar sesión</button>
          } @else {
            <a class="btn btn-sm pw-btn-ghost" routerLink="/login">Entrar</a>
            <a class="btn btn-sm btn-success" routerLink="/register">Crear cuenta</a>
          }
        </div>
      </div>
    </nav>
  `,
})
export class Navbar {
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly items = NAV_ITEMS;

  logout(): void {
    this.session.clear();
    this.router.navigate(['/login']);
  }
}
