import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError, NETWORK_ERROR, SERVER_ERROR, apiInterceptor } from './api.interceptor';
import { SessionService } from './session.service';

describe('apiInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let session: SessionService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([apiInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionService);
  });

  afterEach(() => backend.verify());

  it('añade el token JWT a las peticiones de la API', () => {
    session.setSession('abc', { id: 1, email: 'a@b.c', name: 'Ana', role: 'player' });
    http.get('/api/me').subscribe();
    const req = backend.expectOne('/api/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer abc');
    req.flush({});
  });

  it('convierte el error de Flask en un Error con su mensaje', () => {
    let error: unknown;
    http.post('/api/login', {}).subscribe({ error: (e) => (error = e) });
    backend.expectOne('/api/login').flush({ error: 'Credenciales incorrectas' }, { status: 400, statusText: 'Bad Request' });
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe('Credenciales incorrectas');
  });

  it('avisa si no hay conexión', () => {
    let error: unknown;
    http.get('/api/courts').subscribe({ error: (e) => (error = e) });
    backend.expectOne('/api/courts').error(new ProgressEvent('error'));
    expect((error as ApiError).message).toBe(NETWORK_ERROR);
  });

  it('avisa si el servidor está caído, aunque responda con HTML', () => {
    let error: unknown;
    http.get('/api/courts').subscribe({ error: (e) => (error = e) });
    backend.expectOne('/api/courts').flush('<h1>Bad Gateway</h1>', { status: 502, statusText: 'Bad Gateway' });
    expect((error as ApiError).message).toBe(SERVER_ERROR);
  });

  it('cierra la sesión si el token ha caducado', () => {
    session.setSession('viejo', { id: 1, email: 'a@b.c', name: 'Ana', role: 'player' });
    http.get('/api/me').subscribe({ error: () => {} });
    backend.expectOne('/api/me').flush({ msg: 'Token has expired' }, { status: 401, statusText: 'Unauthorized' });
    expect(session.isLoggedIn()).toBe(false);
  });
});
