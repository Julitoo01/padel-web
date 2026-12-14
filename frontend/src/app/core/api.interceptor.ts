import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_URL } from './club.config';
import { SessionService } from './session.service';

/**
 * Sustituye a la función `api()` de session.js.
 *
 * Un interceptor funcional se ejecuta en TODAS las peticiones de HttpClient:
 *  1. Añade la URL del backend y la cabecera `Authorization: Bearer <token>`.
 *  2. Si el servidor responde 401/422 (token caducado o no válido) cierra la sesión.
 *  3. Convierte el error HTTP en un `Error` con el mensaje que manda Flask
 *     (`{ "error": "..." }`), para que los componentes solo muestren `err.message`.
 */
export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  const session = inject(SessionService);
  const token = session.token();

  const isApi = req.url.startsWith('/api');
  const request = isApi
    ? req.clone({
        url: `${API_URL}${req.url}`,
        setHeaders: token ? { Authorization: `Bearer ${token}` } : {},
      })
    : req;

  return next(request).pipe(
    catchError((err: unknown) => {
      if (!(err instanceof HttpErrorResponse)) return throwError(() => err);

      const body = (err.error ?? {}) as { error?: string; msg?: string };
      if ((err.status === 401 || err.status === 422) && token) {
        session.clear();
        return throwError(
          () => new ApiError(body.error || 'Tu sesión ha caducado. Vuelve a iniciar sesión.', err.status),
        );
      }
      const message =
        body.error || body.msg || (err.status === 0 ? 'No se pudo conectar con el servidor' : 'No se pudo completar la acción');
      return throwError(() => new ApiError(message, err.status));
    }),
  );
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Mensaje legible de cualquier error (para los `catch` de los componentes). */
export function errorMessage(err: unknown, fallback = 'No se pudo completar la acción'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
