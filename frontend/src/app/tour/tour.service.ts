import { Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'pw_tour';

export interface TourState {
  step: number;
  /** true si se abre justo después de crear la cuenta. */
  isNew: boolean;
}

/**
 * Estado del recorrido guiado. Cualquier componente puede abrirlo con start().
 * Se guarda en sessionStorage para seguir en el mismo paso si se recarga la página.
 */
@Injectable({ providedIn: 'root' })
export class TourService {
  private readonly _state = signal<TourState | null>(readState());
  readonly state = this._state.asReadonly();

  start(isNew = false): void {
    this.save({ step: 0, isNew });
  }

  goTo(step: number): void {
    const state = this._state();
    if (state) this.save({ ...state, step });
  }

  close(): void {
    sessionStorage.removeItem(STORAGE_KEY);
    this._state.set(null);
  }

  private save(state: TourState): void {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    this._state.set(state);
  }
}

function readState(): TourState | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
    return saved && Number.isInteger(saved.step) && saved.step >= 0 ? (saved as TourState) : null;
  } catch {
    return null;
  }
}
