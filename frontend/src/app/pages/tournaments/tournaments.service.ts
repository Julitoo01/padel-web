import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { Bracket, Player, SetScore, Tournament, TournamentForm } from './tournament.models';

/** Todas las llamadas de torneos en un sitio: los componentes no conocen URLs. */
@Injectable({ providedIn: 'root' })
export class TournamentsService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/tournaments';

  list(): Observable<Tournament[]> {
    return this.http.get<Tournament[]>(this.base);
  }
  create(data: TournamentForm) {
    return this.http.post<Tournament>(this.base, data);
  }
  update(id: number, data: TournamentForm) {
    return this.http.put<Tournament>(`${this.base}/${id}`, data);
  }
  remove(id: number) {
    return this.http.delete(`${this.base}/${id}`);
  }
  close(id: number) {
    return this.http.put<{ tournament: Tournament }>(`${this.base}/${id}/close`, {});
  }
  reopen(id: number) {
    return this.http.put(`${this.base}/${id}/reopen`, {});
  }
  join(id: number, partnerId: number) {
    return this.http.post<{ message?: string }>(`${this.base}/${id}/join`, { partner_id: partnerId });
  }
  leave(id: number) {
    return this.http.delete(`${this.base}/${id}/join`);
  }
  bracket(id: number): Observable<Bracket> {
    return this.http.get<Bracket>(`${this.base}/${id}/bracket`);
  }
  saveScore(id: number, matchId: string, sets: SetScore[]) {
    return this.http.put<{ bracket: Pick<Bracket, 'rounds' | 'champion'> }>(
      `${this.base}/${id}/bracket/matches/${matchId}/winner`,
      { sets },
    );
  }
  players(): Observable<Player[]> {
    return this.http.get<Player[]>('/api/users');
  }
}
