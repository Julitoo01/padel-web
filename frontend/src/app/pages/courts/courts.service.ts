import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { Court, CourtAvailability } from './courts-grid';

export interface ReservationPayload {
  court_id: number;
  date: string;
  start_time: string;
  end_time: string;
}

@Injectable({ providedIn: 'root' })
export class CourtsService {
  private readonly http = inject(HttpClient);

  getActiveCourts(): Observable<Court[]> {
    return this.http.get<Court[]>('/api/courts').pipe(map((courts) => courts.filter((c) => c.is_active !== false)));
  }

  /** Disponibilidad de la semana de TODAS las pistas en paralelo (en React era Promise.all). */
  getWeekAvailability(courts: Court[], weekStart: string): Observable<Record<number, CourtAvailability>> {
    if (courts.length === 0) return of({});
    const requests = courts.map((court) =>
      this.http
        .get<CourtAvailability>(`/api/courts/${court.id}/availability`, { params: { date: weekStart } })
        .pipe(map((data) => [court.id, data] as const)),
    );
    return forkJoin(requests).pipe(map((entries) => Object.fromEntries(entries)));
  }

  /** null mientras se comprueba; false si el club aún no configuró los pagos online. */
  paymentsEnabled(): Observable<boolean> {
    return this.http.get<{ enabled?: boolean }>('/api/payments/config').pipe(
      map((data) => data.enabled !== false),
      catchError(() => of(true)),
    );
  }

  createReservation(payload: ReservationPayload): Observable<{ checkout_url?: string }> {
    return this.http.post<{ checkout_url?: string }>('/api/court-reservations', payload);
  }

  confirmPayment(sessionId: string) {
    return this.http.post<{ label?: string; reservation?: { price?: number } }>('/api/payments/confirm', {
      session_id: sessionId,
    });
  }

  cancelPayment(reservationId: number) {
    return this.http.post('/api/payments/cancel', { reservation_id: reservationId });
  }
}
