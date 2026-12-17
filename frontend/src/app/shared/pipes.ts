import { Pipe, PipeTransform } from '@angular/core';
import { dayLabel, formatPrice } from './format';

/** {{ 24 | euros }} -> "24 €" */
@Pipe({ name: 'euros' })
export class EurosPipe implements PipeTransform {
  transform(value: number | string | null | undefined): string {
    return formatPrice(value);
  }
}

/** {{ '2026-12-14' | dayLabel: { weekday: 'long' } }} -> "lunes" */
@Pipe({ name: 'dayLabel' })
export class DayLabelPipe implements PipeTransform {
  transform(date: string | null | undefined, options: Intl.DateTimeFormatOptions): string {
    return date ? dayLabel(date, options) : '';
  }
}
