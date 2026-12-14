import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { adminGuard, authGuard } from './guards';
import { SessionService } from './session.service';

describe('guards de rutas', () => {
  const run = (guard: typeof authGuard) =>
    TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, { url: '/perfil' } as RouterStateSnapshot),
    );

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it('sin sesión manda al login', () => {
    const result = run(authGuard) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toBe('/login');
  });

  it('con sesión deja pasar al perfil pero no al panel del club', () => {
    TestBed.inject(SessionService).setSession('token', { id: 1, email: 'a@b.c', name: 'Ana', role: 'player' });
    expect(run(authGuard)).toBe(true);
    expect(TestBed.inject(Router).serializeUrl(run(adminGuard) as UrlTree)).toBe('/');
  });

  it('el admin entra en el panel del club', () => {
    TestBed.inject(SessionService).setSession('token', { id: 1, email: 'a@b.c', name: 'Admin', role: 'admin' });
    expect(run(adminGuard)).toBe(true);
  });
});
