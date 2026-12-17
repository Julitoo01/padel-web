import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ApiError, errorMessage } from '../../core/api.interceptor';
import { SessionService } from '../../core/session.service';
import { capitalize } from '../../shared/format';
import { EurosPipe } from '../../shared/pipes';
import { ErrorState, Loading } from '../../shared/status';
import { Profile as ProfileData, ROLE_LABELS, buildProfileView, userInitials } from './profile.logic';

/** /perfil: protegida con authGuard en las rutas (solo se entra con sesión). */
@Component({
  selector: 'app-profile',
  imports: [RouterLink, EurosPipe, Loading, ErrorState],
  templateUrl: './profile.html',
})
export class Profile {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);

  protected readonly profile = signal<ProfileData | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly sessionExpired = signal(false);
  protected readonly showPast = signal(false);

  protected readonly view = computed(() => {
    const p = this.profile();
    return p ? buildProfileView(p) : null;
  });
  protected readonly initials = computed(() => userInitials(this.profile()?.user ?? null));
  protected readonly roleLabel = computed(() => {
    const role = this.profile()?.user.role ?? '';
    return ROLE_LABELS[role] || capitalize(role);
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.http
      .get<ProfileData>('/api/me')
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (data) => {
          this.profile.set(data);
          // Mantiene el nombre del menú al día con lo que hay en el servidor
          this.session.updateUser(data.user);
        },
        error: (err) => {
          if (err instanceof ApiError && (err.status === 401 || err.status === 422)) this.sessionExpired.set(true);
          else this.error.set(errorMessage(err, 'No se pudo cargar tu perfil.'));
        },
      });
  }

  goToLogin(): void {
    this.session.clear();
    this.router.navigate(['/login']);
  }
}
