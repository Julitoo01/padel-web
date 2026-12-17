import { Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/api.interceptor';
import { SessionService } from '../../core/session.service';
import { PasswordField, PasswordInput } from '../../shared/password-field';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, PasswordField, PasswordInput],
  template: `
    <div class="container pw-auth">
      <div class="card shadow-sm">
        <div class="card-body p-4 p-md-5">
          <h1 class="h3 fw-bold mb-2 text-center">Entrar</h1>
          <p class="text-muted text-center mb-4">Accede para reservar pista y apuntarte a torneos.</p>

          @if (error()) {
            <div class="alert alert-danger" role="alert">{{ error() }}</div>
          }

          <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
            <div class="mb-3">
              <label class="form-label" for="login-email">Email</label>
              <input #first id="login-email" type="email" class="form-control" formControlName="email"
                autocomplete="email" inputmode="email" aria-describedby="login-email-error"
                [class.is-invalid]="form.controls.email.touched && form.controls.email.invalid" />
              <div id="login-email-error" class="invalid-feedback">Escribe un email válido.</div>
            </div>
            <div class="mb-4">
              <label class="form-label" for="login-password">Contraseña</label>
              <app-password-field>
                <input appPassword id="login-password" class="form-control" formControlName="password"
                  autocomplete="current-password" aria-describedby="login-password-error" />
              </app-password-field>
              <div id="login-password-error">
                @if (form.controls.password.touched && form.controls.password.invalid) {
                  <div class="invalid-feedback d-block">Escribe tu contraseña.</div>
                }
              </div>
            </div>
            <button class="btn btn-success w-100" type="submit" [disabled]="loading()">
              {{ loading() ? 'Entrando…' : 'Entrar' }}
            </button>
          </form>

          <p class="text-center mt-4 mb-0">
            ¿No tienes cuenta? <a routerLink="/register" class="fw-semibold">Crear cuenta</a>
          </p>
          <p class="text-center text-muted small mt-2 mb-0">
            ¿Has olvidado la contraseña? Llama al club y te ayudamos.
          </p>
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

  private readonly first = viewChild.required<ElementRef<HTMLInputElement>>('first');

  constructor() {
    afterNextRender(() => this.first().nativeElement.focus());
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set('');
    this.auth
      .login(email.trim(), password)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => this.router.navigateByUrl(this.session.returnUrl()),
        error: (err) => this.error.set(errorMessage(err, 'No se pudo iniciar sesión')),
      });
  }
}
