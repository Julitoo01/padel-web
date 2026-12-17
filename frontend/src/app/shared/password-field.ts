import { Component, Directive, contentChild, signal } from '@angular/core';

/** Marca el <input> de contraseña que va dentro de <app-password-field>. */
@Directive({
  selector: 'input[appPassword]',
  host: { '[type]': "visible() ? 'text' : 'password'" },
})
export class PasswordInput {
  readonly visible = signal(false);
}

/**
 * Campo de contraseña con botón para ver lo que se ha escrito (útil en el móvil).
 * El <input> se proyecta, así conserva su formControlName y sus atributos:
 *   <app-password-field><input appPassword formControlName="password" /></app-password-field>
 */
@Component({
  selector: 'app-password-field',
  template: `
    <div class="pw-password">
      <ng-content />
      <button
        type="button"
        class="pw-password-toggle"
        (click)="toggle()"
        [attr.aria-label]="input().visible() ? 'Ocultar contraseña' : 'Mostrar contraseña'"
      >
        <i class="fa-regular" [class]="input().visible() ? 'fa-eye-slash' : 'fa-eye'" aria-hidden="true"></i>
      </button>
    </div>
  `,
})
export class PasswordField {
  protected readonly input = contentChild.required(PasswordInput);

  protected toggle(): void {
    this.input().visible.update((v) => !v);
  }
}
