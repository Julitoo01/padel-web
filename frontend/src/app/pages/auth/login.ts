import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/api.interceptor';
import { SessionService } from '../../core/session.service';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="container my-5">
      <div class="row justify-content-center">
        <div class="col-md-6 col-lg-5">
          <div class="card shadow-sm">
            <div class="card-body p-4">
              <h1 class="fw-bold mb-3 text-center">Iniciar sesión</h1>
              <p class="text-muted text-center">Accede a tu cuenta para gestionar tus reservas.</p>

              @if (error()) {
                <div class="alert alert-danger">{{ error() }}</div>
              }

              <form [formGroup]="form" (ngSubmit)="submit()">
                <div class="mb-3">
                  <label class="form-label" for="email">Email</label>
                  <input id="email" type="email" class="form-control" formControlName="email" autocomplete="email" />
                </div>
                <div class="mb-3">
                  <label class="form-label" for="password">Contraseña</label>
                  <input id="password" type="password" class="form-control" formControlName="password" autocomplete="current-password" />
                </div>
                <button class="btn btn-success w-100" type="submit" [disabled]="loading() || form.invalid">
                  {{ loading() ? 'Entrando...' : 'Entrar' }}
                </button>
              </form>

              <p class="text-center mt-3 mb-0">
                ¿No tienes cuenta? <a routerLink="/register" class="text-success fw-bold">Regístrate</a>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly error = signal('');
  protected readonly loading = signal(false);

  submit(): void {
    if (this.form.invalid) return;
    const { email, password } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set('');
    this.auth
      .login(email, password)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => this.router.navigateByUrl(this.session.returnUrl()),
        error: (err) => this.error.set(errorMessage(err, 'No se pudo iniciar sesión')),
      });
  }
}
