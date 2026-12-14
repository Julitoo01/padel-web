import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { AuthResponse } from './models';
import { SessionService } from './session.service';

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  level: string;
}

/** Login y registro contra Flask (/api/login y /api/register). */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>('/api/login', { email, password })
      .pipe(tap((res) => this.session.setSession(res.token, res.user)));
  }

  register(payload: RegisterPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>('/api/register', payload)
      .pipe(tap((res) => this.session.setSession(res.token, res.user)));
  }
}
