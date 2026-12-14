import { Component, input, model, output, signal } from '@angular/core';
import { DeltaView } from './club-utils';
import { GeneratedResult } from './club.models';

/** Flecha de subida/bajada frente al periodo anterior. */
@Component({
  selector: 'app-delta',
  template: `@if (value(); as d) {
    <span class="pw-delta" [class]="'pw-delta ' + d.trend">{{ d.text }}</span>
  }`,
})
export class Delta {
  readonly value = input<DeltaView | null>(null);
}

export const CHANNELS = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'email', label: 'Email' },
];

/**
 * Selector de canal. Usa model(): un input con "two-way binding",
 * se usa como [(channel)]="miSignal".
 */
@Component({
  selector: 'app-channel-picker',
  template: `
    <div class="pw-duration" role="group" aria-label="Canal">
      @for (c of channels; track c.id) {
        <button type="button" [class.is-active]="channel() === c.id" [attr.aria-pressed]="channel() === c.id" (click)="channel.set(c.id)">
          {{ c.label }}
        </button>
      }
    </div>
  `,
})
export class ChannelPicker {
  readonly channel = model.required<string>();
  protected readonly channels = CHANNELS;
}

/** Texto generado (resumen o anuncio), editable y con botón de copiar. */
@Component({
  selector: 'app-generated-text',
  template: `
    @if (result(); as r) {
      <div class="pw-generated">
        <textarea class="form-control" [rows]="rows(r.text)" [value]="r.text" (input)="textChange.emit($any($event.target).value)"></textarea>
        <div class="d-flex align-items-center gap-2 mt-2">
          <button type="button" class="btn btn-sm btn-outline-secondary" (click)="copy(r.text)">{{ copied() ? 'Copiado' : 'Copiar' }}</button>
          <small class="text-muted">
            {{ r.mode === 'ia' ? 'Redactado con IA. Revísalo antes de publicarlo.' : 'Plantilla automática (IA sin activar).' }}
          </small>
        </div>
      </div>
    }
  `,
})
export class GeneratedText {
  readonly result = input<GeneratedResult | null>(null);
  readonly textChange = output<string>();
  protected readonly copied = signal(false);

  rows(text: string): number {
    return Math.min(12, Math.max(4, text.split('\n').length + Math.ceil(text.length / 70)));
  }

  async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    } catch {
      this.copied.set(false);
    }
  }
}
