import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from './session.service';

/** Solo deja pasar con sesión iniciada; si no, manda al login. */
export const authGuard: CanActivateFn = (_route, state) => {
  const session = inject(SessionService);
  if (session.isLoggedIn()) return true;
  session.rememberPage(state.url);
  return inject(Router).createUrlTree(['/login']);
};

/** Solo para el administrador del club (panel del club). */
export const adminGuard: CanActivateFn = (_route, state) => {
  const session = inject(SessionService);
  if (session.isAdmin()) return true;
  if (!session.isLoggedIn()) session.rememberPage(state.url);
  return inject(Router).createUrlTree([session.isLoggedIn() ? '/' : '/login']);
};
