import { Component, input, output } from '@angular/core';

// Estados comunes de las páginas: cargando, vacío y error con reintento.

@Component({
  selector: 'app-loading',
  template: `
    <div class="pw-loading" role="status" aria-live="polite">
      <span class="spinner-border spinner-border-sm" aria-hidden="true"></span>
      <span>{{ text() }}</span>
    </div>
  `,
})
export class Loading {
  readonly text = input('Cargando…');
}

@Component({
  selector: 'app-empty-state',
  template: `
    <div class="pw-empty">
      <i class="fa-solid pw-empty-icon" [class]="icon()" aria-hidden="true"></i>
      <p class="pw-empty-title">{{ title() }}</p>
      <p class="pw-empty-text"><ng-content /></p>
    </div>
  `,
})
export class EmptyState {
  readonly icon = input('fa-circle-info');
  readonly title = input.required<string>();
}

@Component({
  selector: 'app-error-state',
  template: `
    <div class="alert alert-danger d-flex flex-wrap align-items-center gap-2" role="alert">
      <span class="me-auto">
        <i class="fa-solid fa-triangle-exclamation me-2" aria-hidden="true"></i>{{ message() }}
      </span>
      <button type="button" class="btn btn-sm btn-outline-danger" (click)="retry.emit()">Reintentar</button>
    </div>
  `,
})
export class ErrorState {
  readonly message = input.required<string>();
  readonly retry = output<void>();
}
