import { Component, inject } from '@angular/core';
import { NavigationError, RedirectCommand, Router } from '@angular/router';

export const ERROR_PATH = '/error';

/**
 * Se ejecuta si una página falla al abrirse (por ejemplo, si tras publicar una
 * versión nueva ya no existe el archivo que se iba a descargar).
 * Enseña la pantalla de error sin cambiar la dirección del navegador.
 */
export function handleNavigationError(error: NavigationError): RedirectCommand {
  console.error(error.error);
  return new RedirectCommand(inject(Router).parseUrl(ERROR_PATH), {
    skipLocationChange: true,
    state: { failedUrl: error.url },
  });
}

@Component({
  selector: 'app-route-error',
  template: `
    <div class="container pw-notfound">
      <h1 class="h2">Algo no ha ido bien</h1>
      <p class="text-muted">No hemos podido mostrar esta página. Recarga para intentarlo de nuevo.</p>
      <div class="d-flex flex-wrap justify-content-center gap-2 mt-4">
        <button type="button" class="btn btn-success" (click)="reload()">Recargar</button>
        <!-- Enlace normal (sin routerLink): vuelve a descargar la web entera -->
        <a href="/" class="btn btn-outline-secondary">Ir a la portada</a>
      </div>
    </div>
  `,
})
export class RouteError {
  private readonly failedUrl: string =
    (inject(Router).currentNavigation()?.extras.state?.['failedUrl'] as string | undefined) ?? '/';

  /** Pide de nuevo al servidor la página que se quería abrir. */
  protected reload(): void {
    window.location.assign(this.failedUrl);
  }
}
