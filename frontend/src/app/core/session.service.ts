import { Injectable, computed, signal } from '@angular/core';
import { User } from './models';

const TOKEN_KEY = 'token';
const USER_KEY = 'user';
const RETURN_KEY = 'pw_return_to';

/**
 * Sesión del jugador (token JWT + datos básicos).
 *
 * En React esto eran funciones sueltas + un evento "pw-session" para que la
 * Navbar se enterase de los cambios. En Angular basta con un servicio singleton
 * con signals: cualquier componente que lea `user()` se actualiza solo.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly _token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  private readonly _user = signal<User | null>(readUser());

  readonly token = this._token.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._token() !== null && this._user() !== null);
  readonly isAdmin = computed(() => this._user()?.role === 'admin');

  constructor() {
    // Entrar o salir en otra pestaña también actualiza esta
    window.addEventListener('storage', (event) => {
      if (event.key === TOKEN_KEY || event.key === USER_KEY || event.key === null) {
        this._token.set(localStorage.getItem(TOKEN_KEY));
        this._user.set(readUser());
      }
    });
  }

  setSession(token: string | null, user: User | null): void {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    if (token) this._token.set(token);
    if (user) this._user.set(user);
  }

  updateUser(user: User): void {
    this.setSession(null, user);
  }

  clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this._token.set(null);
    this._user.set(null);
  }

  /** Página a la que volver después de entrar o crear la cuenta. */
  rememberPage(url: string): void {
    sessionStorage.setItem(RETURN_KEY, url);
  }

  returnUrl(): string {
    return sessionStorage.getItem(RETURN_KEY) || '/';
  }
}

function readUser(): User | null {
  try {
    const stored = localStorage.getItem(USER_KEY);
    return stored ? (JSON.parse(stored) as User) : null;
  } catch {
    return null;
  }
}
