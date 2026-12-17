import { Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/api.interceptor';
import { PasswordField, PasswordInput } from '../../shared/password-field';
import { TourService } from '../../tour/tour.service';

export const LEVELS = ['Iniciación', 'Intermedio', 'Avanzado', 'Competición'];

/** Validador de grupo: la contraseña y su confirmación deben coincidir. */
export const passwordsMatch: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const password = group.get('password')?.value;
  const confirm = group.get('confirmPassword')?.value;
  return password && confirm && password !== confirm ? { passwordsMismatch: true } : null;
};

@Component({
  selector: 'app-register',
  imports: [ReactiveFormsModule, RouterLink, PasswordField, PasswordInput],
  templateUrl: './register.html',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly tour = inject(TourService);
  private readonly first = viewChild.required<ElementRef<HTMLInputElement>>('first');
  private readonly router = inject(Router);

  protected readonly levels = LEVELS;
  protected readonly form = inject(NonNullableFormBuilder).group(
    {
      name: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', [Validators.required, Validators.minLength(6)]],
      level: ['Intermedio'],
    },
    { validators: passwordsMatch },
  );
  protected readonly error = signal('');
  protected readonly loading = signal(false);

  constructor() {
    afterNextRender(() => this.first().nativeElement.focus());
  }

  submit(): void {
    if (this.form.hasError('passwordsMismatch')) {
      this.error.set('Las contraseñas no coinciden');
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, email, password, level } = this.form.getRawValue();
    this.loading.set(true);
    this.error.set('');
    this.auth
      .register({ name: name.trim(), email: email.trim(), password, level })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: async () => {
          // La primera vez se le enseña la web con el recorrido guiado
          await this.router.navigateByUrl('/');
          this.tour.start(true);
        },
        error: (err) => this.error.set(errorMessage(err, 'No se pudo crear la cuenta')),
      });
  }
}
