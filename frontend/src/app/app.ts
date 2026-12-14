import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { SessionService } from './core/session.service';
import { Footer } from './layout/footer';
import { Navbar } from './layout/navbar';
import { ClubAssistant } from './assistant/club-assistant';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Navbar, Footer, ClubAssistant],
  template: `
    <app-navbar />
    <main>
      <router-outlet />
    </main>
    <app-footer />
    <!-- El chat de reservas es para jugadores: no se muestra en el panel del club -->
    <!-- @defer: el código del chat se descarga aparte, cuando el navegador está libre -->
    @if (!url().startsWith('/club')) {
      @defer (on idle) {
        <app-club-assistant />
      }
    }
  `,
})
export class App {
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);

  /** URL actual como signal (para decidir qué se muestra en cada página). */
  protected readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  constructor() {
    // Página a la que volver después de entrar o crear la cuenta
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => {
      const path = e.urlAfterRedirects;
      if (!['/login', '/register'].includes(path) && !path.startsWith('/payment')) {
        this.session.rememberPage(path);
      }
    });
  }
}
