import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, map } from 'rxjs';
import { CLUB, CLUB_PHONE_HREF } from '../../core/club.config';
import { PageHeader } from '../../shared/page-header';
import { getInitials } from '../../shared/format';

interface Coach {
  id: number;
  name: string;
  level?: string | null;
  bio?: string | null;
  is_active?: boolean;
}

@Component({
  selector: 'app-classes',
  imports: [PageHeader],
  template: `
    <div class="pw-page">
      <app-page-header eyebrow="Escuela" title="Clases">
        Clases particulares y grupales con los profesores del club.
        <div actions class="pw-contact">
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

        @if (error()) {
          <div class="alert alert-danger">{{ error() }}</div>
        }
        @if (loading()) {
          <p class="text-muted">Cargando profesores...</p>
        } @else if (coaches().length === 0 && !error()) {
          <p class="text-muted">Todavía no hay profesores publicados.</p>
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
  protected readonly phone = CLUB.phone;
  protected readonly phoneHref = CLUB_PHONE_HREF;
  protected readonly initials = getInitials;
  protected readonly coaches = signal<Coach[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal('');

  constructor() {
    inject(HttpClient)
      .get<Coach[]>('/api/coaches')
      .pipe(
        map((coaches) => coaches.filter((c) => c.is_active !== false)),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(),
      )
      .subscribe({
        next: (coaches) => this.coaches.set(coaches),
        error: () => this.error.set('No se pudieron cargar los profesores'),
      });
  }
}
