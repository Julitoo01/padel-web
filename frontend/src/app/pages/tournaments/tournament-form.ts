import { Component, effect, inject, input, output } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LEVELS } from '../auth/register';
import { CATEGORIES, Tournament, TournamentForm as TournamentFormValue } from './tournament.models';

interface FormValue {
  name: string;
  date: string;
  category: string;
  level: string;
  max_players: number;
  price: number;
  description: string;
}

const DEFAULTS: FormValue = {
  name: '',
  date: '',
  category: 'Mixto',
  level: 'Intermedio',
  max_players: 16,
  price: 12,
  description: '',
};

/**
 * Formulario de torneo reutilizable: en React había dos formularios casi
 * idénticos (crear y editar). Aquí es un solo componente con un input
 * `tournament` (si llega, es edición) y un output `submitted`.
 */
@Component({
  selector: 'app-tournament-form',
  imports: [ReactiveFormsModule],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()">
      <div class="row g-3">
        <div class="col-md-6">
          <label class="form-label" [for]="id + 'name'">Nombre del torneo</label>
          <input [id]="id + 'name'" type="text" class="form-control" formControlName="name" placeholder="Ej: Torneo Americano Viernes" />
        </div>
        <div class="col-md-3">
          <label class="form-label" [for]="id + 'date'">Fecha</label>
          <input [id]="id + 'date'" type="date" class="form-control" formControlName="date" />
        </div>
        <div class="col-md-3">
          <label class="form-label" [for]="id + 'price'">Precio</label>
          <input [id]="id + 'price'" type="number" class="form-control" formControlName="price" min="0" />
        </div>
        <div class="col-md-4">
          <label class="form-label" [for]="id + 'category'">Categoría</label>
          <select [id]="id + 'category'" class="form-select" formControlName="category">
            @for (c of categories; track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
        </div>
        <div class="col-md-4">
          <label class="form-label" [for]="id + 'level'">Nivel</label>
          <select [id]="id + 'level'" class="form-select" formControlName="level">
            @for (l of levels; track l) {
              <option [value]="l">{{ l }}</option>
            }
          </select>
        </div>
        <div class="col-md-4">
          <label class="form-label" [for]="id + 'max'">Máximo jugadores</label>
          <input [id]="id + 'max'" type="number" class="form-control" formControlName="max_players" min="4" step="2" />
        </div>
        <div class="col-12">
          <label class="form-label" [for]="id + 'desc'">Descripción</label>
          <textarea [id]="id + 'desc'" class="form-control" rows="3" formControlName="description"
            placeholder="Ej: Torneo americano para jugadores de nivel intermedio."></textarea>
        </div>
      </div>
      <button class="btn mt-4" [class]="tournament() ? 'btn-primary' : 'btn-dark'" type="submit" [disabled]="form.invalid || busy()">
        {{ tournament() ? 'Guardar cambios' : 'Crear torneo' }}
      </button>
    </form>
  `,
})
export class TournamentFormComponent {
  readonly tournament = input<Tournament | null>(null);
  readonly busy = input(false);
  readonly submitted = output<TournamentFormValue>();

  protected readonly categories = CATEGORIES;
  protected readonly levels = LEVELS;
  protected readonly id = `tf-${Math.random().toString(36).slice(2, 7)}-`;

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [DEFAULTS.name, Validators.required],
    date: [DEFAULTS.date, Validators.required],
    category: [DEFAULTS.category],
    level: [DEFAULTS.level],
    max_players: [DEFAULTS.max_players, [Validators.required, Validators.min(4)]],
    price: [DEFAULTS.price, [Validators.required, Validators.min(0)]],
    description: [DEFAULTS.description],
  });

  constructor() {
    // Al elegir otro torneo para editar se rellenan los campos
    effect(() => {
      const t = this.tournament();
      this.form.reset(
        t
          ? {
              name: t.name || '',
              date: t.date || '',
              category: t.category || 'Mixto',
              level: t.level || 'Intermedio',
              max_players: t.max_players || 16,
              price: t.price || 12,
              description: t.description || '',
            }
          : DEFAULTS,
      );
    });
  }

  submit(): void {
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    this.submitted.emit({ ...value, max_players: Number(value.max_players), price: Number(value.price) });
  }

  /** Lo llama el padre tras crear para dejar el formulario vacío. */
  reset(): void {
    this.form.reset(DEFAULTS);
  }
}
