import { Component, input } from '@angular/core';

/**
 * Cabecera común de las páginas interiores.
 * En React recibía `children` y `actions` como props; en Angular se usa
 * proyección de contenido: <ng-content> para el texto y
 * <ng-content select="[actions]"> para los botones de la derecha.
 */
@Component({
  selector: 'app-page-header',
  template: `
    <header class="pw-pagehead">
      <div class="container pw-pagehead-inner">
        <div class="pw-pagehead-main">
          @if (eyebrow()) {
            <div class="pw-eyebrow">{{ eyebrow() }}</div>
          }
          <h1 class="pw-pagehead-title">{{ title() }}</h1>
          <div class="pw-pagehead-text"><ng-content /></div>
        </div>
        <div class="pw-pagehead-actions"><ng-content select="[actions]" /></div>
      </div>
    </header>
  `,
  styles: `
    .pw-pagehead-text:empty,
    .pw-pagehead-actions:empty {
      display: none;
    }
  `,
})
export class PageHeader {
  readonly eyebrow = input<string>();
  readonly title = input.required<string>();
}
