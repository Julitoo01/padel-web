import { Routes } from '@angular/router';
import { Home } from './pages/home/home';
import { NotFound } from './pages/system/not-found';
import { RouteError } from './pages/system/route-error';
import { adminGuard, authGuard } from './core/guards';

// Cada página se carga bajo demanda (lazy loading con loadComponent):
// el bundle inicial solo lleva la portada y la cabecera.
export const routes: Routes = [
  { path: '', component: Home, title: 'PadelWeb · Reserva de pistas de pádel en A Coruña' },
  { path: 'courts', loadComponent: () => import('./pages/courts/courts').then((m) => m.Courts), title: 'Reservar pista · PadelWeb' },
  { path: 'classes', loadComponent: () => import('./pages/classes/classes').then((m) => m.Classes), title: 'Clases y profesores · PadelWeb' },
  { path: 'tournaments', loadComponent: () => import('./pages/tournaments/tournaments').then((m) => m.Tournaments), title: 'Torneos · PadelWeb' },
  { path: 'ranking', loadComponent: () => import('./pages/ranking/ranking').then((m) => m.Ranking), title: 'Ranking del club · PadelWeb' },
  { path: 'perfil', canActivate: [authGuard], loadComponent: () => import('./pages/profile/profile').then((m) => m.Profile), title: 'Mi perfil · PadelWeb' },
  { path: 'club', canActivate: [adminGuard], loadComponent: () => import('./pages/club/club-panel').then((m) => m.ClubPanel), title: 'Panel del club · PadelWeb' },
  { path: 'login', loadComponent: () => import('./pages/auth/login').then((m) => m.Login), title: 'Entrar · PadelWeb' },
  { path: 'register', loadComponent: () => import('./pages/auth/register').then((m) => m.Register), title: 'Crear cuenta · PadelWeb' },
  { path: 'payment-success', loadComponent: () => import('./pages/payments/payment-success').then((m) => m.PaymentSuccess), title: 'Pago de la reserva · PadelWeb' },
  { path: 'payment-cancel', loadComponent: () => import('./pages/payments/payment-cancel').then((m) => m.PaymentCancel), title: 'Pago cancelado · PadelWeb' },
  { path: 'error', component: RouteError, title: 'Algo no ha ido bien · PadelWeb' },
  { path: '**', component: NotFound, title: 'Página no encontrada · PadelWeb' },
];
