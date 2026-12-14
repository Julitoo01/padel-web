import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { Tournament } from '../tournaments/tournament.models';
import { ClubReportData, ClubSummary, CourtOption, GeneratedResult } from './club.models';
import { Period, clubToday } from './club-utils';

/** Llamadas del panel del club (todas llevan el JWT gracias al interceptor). */
@Injectable({ providedIn: 'root' })
export class ClubService {
  private readonly http = inject(HttpClient);

  summary(date: string) {
    return this.http.get<ClubSummary>('/api/club/summary', { params: { date } });
  }

  report(period: Period, date: string) {
    return this.http.get<ClubReportData>('/api/club/report', { params: { period, date } });
  }

  reportPdf(period: Period, date: string) {
    return this.http.get('/api/club/report.pdf', { params: { period, date }, responseType: 'blob' });
  }

  upcomingTournaments() {
    const today = clubToday();
    return this.http
      .get<Tournament[]>('/api/tournaments')
      .pipe(map((list) => list.filter((t) => t.date >= today).sort((a, b) => a.date.localeCompare(b.date))));
  }

  courts() {
    return this.http
      .get<{ id: number; name: string; is_active?: boolean }[]>('/api/courts')
      .pipe(map((list) => list.filter((c) => c.is_active !== false).map((c): CourtOption => ({ id: c.id, name: c.name }))));
  }

  /** Textos redactados (con IA si está activada en el servidor). */
  generate(path: 'summary' | 'promo' | 'tournament', body: unknown) {
    return this.http.post<GeneratedResult>(`/api/club/ai/${path}`, body);
  }

  plan<T>(tournamentId: number, body: unknown) {
    return this.http.post<T>(`/api/club/tournaments/${tournamentId}/plan`, body);
  }
}
