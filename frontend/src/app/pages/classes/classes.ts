import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { finalize, map } from 'rxjs';
import { CLUB, CLUB_PHONE_HREF } from '../../core/club.config';
import { PageHeader } from '../../shared/page-header';
import { getInitials } from '../../shared/format';
import { EmptyState, ErrorState, Loading } from '../../shared/status';
import { errorMessage } from '../../core/api.interceptor';

interface Coach {
  id: number;
  name: string;
  level?: string | null;
  bio?: string | null;
  is_active?: boolean;
}

@Component({
  selector: 'app-classes',
  imports: [PageHeader, Loading, EmptyState, ErrorState],
  template: `
    <div class="pw-page">
      <app-page-header eyebrow="Escuela" title="Clases">
        Clases particulares y grupales con los profesores del club.
        <div actions class="pw-contact" data-tour="classes-phone">
          <span class="pw-contact-label">Para reservar una clase, llama al club</span>
          @if (phone) {
            <a [href]="phoneHref" class="btn btn-success">
              <i class="fa-solid fa-phone me-2" aria-hidden="true"></i>{{ phone }}
            </a>
          } @else {
            <span class="fw-semibold text-white">Pregunta en recepción</span>
          }
        </div>
      </app-page-header>

      <div class="container pw-page-body">
        <div class="pw-block-head"><h2>Profesores</h2></div>

        @if (loading()) {
          <app-loading text="Cargando profesores…" />
        } @else if (error()) {
          <app-error-state [message]="error()" (retry)="load()" />
        } @else if (coaches().length === 0) {
          <app-empty-state icon="fa-user-group" title="Pronto publicaremos a los profesores">
            Mientras tanto, llama al club y te contamos horarios y niveles de las clases.
          </app-empty-state>
        } @else {
          <div class="row g-3">
            @for (coach of coaches(); track coach.id) {
              <div class="col-md-6">
                <div class="card h-100">
                  <div class="card-body p-4 d-flex gap-3">
                    <span class="pw-avatar" aria-hidden="true">{{ initials(coach.name) }}</span>
                    <div class="d-flex flex-column gap-2">
                      <div>
                        <h2 class="h5 mb-1">{{ coach.name }}</h2>
                        @if (coach.level) {
                          <span class="pw-tag">{{ coach.level }}</span>
                        }
                      </div>
                      @if (coach.bio) {
                        <p class="text-muted mb-0">{{ coach.bio }}</p>
                      }
                    </div>
                  </div>
                </div>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class Classes {
  private readonly http = inject(HttpClient);
  protected readonly phone = CLUB.phone;
  protected readonly phoneHref = CLUB_PHONE_HREF;
  protected readonly initials = getInitials;
  protected readonly coaches = signal<Coach[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.http
      .get<Coach[]>('/api/coaches')
      .pipe(
        map((coaches) => coaches.filter((c) => c.is_active !== false)),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (coaches) => this.coaches.set(coaches),
        error: (err) => this.error.set(errorMessage(err, 'No se pudieron cargar los profesores')),
      });
  }
}
