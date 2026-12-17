# PadelWeb · Reservas de pádel (Angular + Flask)

Web de un club de pádel de A Coruña: reserva de pistas con pago, torneos con cuadro y marcador,
ranking de jugadores, perfil, panel de gestión del club con informes y un asistente de reservas por chat.

- **Frontend:** Angular 22 (standalone components, signals, reactive forms, RxJS, lazy loading, `@defer`), en [`frontend/`](frontend/).
- **Backend:** API REST en Flask + SQLAlchemy + JWT, pagos con Stripe e informes PDF, en [`src/`](src/).

> El frontend empezó en React y lo migré entero a Angular manteniendo la misma API.
> Abajo explico cómo está organizado y qué cambió en la migración.

![Portada](docs/angular/home.png)

## Funcionalidades

| | |
|---|---|
| **Reservar pista** — parrilla semanal de 6 pistas por medias horas, 1 h o 1 h 30, pago con Stripe | ![Pistas](docs/angular/courts-seleccion.png) |
| **Torneos** — inscripción de parejas, cuadro por niveles, marcador set a set y ganador automático | ![Marcador](docs/angular/marcador.png) |
| **Panel del club** (admin) — ocupación del día, informe semanal/mensual con gráficos SVG y PDF, horas flojas, planificador de torneos | ![Informe](docs/angular/club-informe.png) |
| **Asistente por chat** — "mañana a las 19h, 1 hora" y te ofrece las pistas libres | ![Chat](docs/angular/chat.png) |
| **Perfil** — reservas, torneos y posición en el ranking | ![Perfil](docs/angular/perfil.png) |

## Arquitectura del frontend

```
frontend/src/app/
├── core/                 # Lo transversal: sesión, interceptor HTTP, guards, configuración del club
│   ├── session.service.ts   # Sesión JWT con signals (user, isLoggedIn, isAdmin)
│   ├── api.interceptor.ts   # Añade el token, cierra sesión con 401 y traduce los errores de Flask
│   └── guards.ts            # authGuard (perfil) y adminGuard (panel del club)
├── layout/               # Cabecera y pie
├── shared/               # PageHeader, cargando/vacío/error, campo de contraseña, pipes y formato
├── tour/                 # Recorrido guiado: pasos, servicio con el estado y el globo que los explica
├── assistant/            # Chat: parser + motor en TypeScript puro y el componente
└── pages/                # Una carpeta por página, cargada bajo demanda (loadComponent)
    ├── courts/              # Parrilla de reservas (lógica pura en courts-grid.ts)
    ├── tournaments/         # Contenedor + tarjeta, partido y formulario reutilizable
    ├── system/              # Página 404 y pantalla de error con «Recargar»
    ├── ranking/  profile/  classes/  payments/  auth/  home/
    └── club/                # Panel, informe, gráficos SVG y planificador
```

### Decisiones y conceptos de Angular que uso

- **Signals para el estado** (`signal`, `computed`, `linkedSignal`, `model`): el estado de cada página son signals y lo derivado (filas de la parrilla, posiciones del ranking, vista del perfil) son `computed`, así el template solo pinta.
- **RxJS donde aporta**: `switchMap` para cancelar la petición anterior al cambiar de semana o de periodo, `forkJoin` para pedir la disponibilidad de las 6 pistas en paralelo, `toObservable`/`toSignal` para pasar de un mundo a otro.
- **Interceptor funcional** en lugar de una función `api()` manual: todas las peticiones llevan el JWT y los errores llegan ya como `Error` con el mensaje del servidor.
- **Guards** (`CanActivateFn`) para proteger `/perfil` y `/club`; en React la comprobación estaba dentro de cada página.
- **Reactive forms** con validadores propios (contraseñas iguales) y un único formulario de torneo para crear y editar (en React eran dos casi iguales).
- **Componentes contenedor/presentación**: la página de torneos guarda el estado y habla con la API; la tarjeta, el partido y el formulario reciben `input()` y emiten `output()`.
- **Lógica pura separada de los componentes** (`courts-grid.ts`, `score.ts`, `ranking.logic.ts`, `club-utils.ts`, `assistant/parser.ts`): se testea sin Angular.
- **Rendimiento**: cada página es un chunk aparte (`loadComponent`) y el chat se carga con `@defer (on idle)`.

### Tests

36 tests unitarios con Vitest (el runner por defecto de Angular 22): marcador de pádel, parrilla de reservas,
ranking, parser del asistente, fechas del panel, guards, interceptor, validadores y recorrido guiado.

```sh
cd frontend && npm test -- --watch=false
```

## Puesta en marcha en local

Requisitos: Node 22.22+ (o 24.15+), Python 3.13, Pipenv y una base de datos (PostgreSQL o SQLite).

```sh
# Backend (puerto 3001)
pipenv install
cp .env.example .env            # ajusta DATABASE_URL
pipenv run upgrade              # migraciones
pipenv run flask seed-courts    # crea las 6 pistas
pipenv run start

# Frontend (puerto 3000, /api se redirige a Flask con proxy.conf.json)
cd frontend
npm install
npm start
```

Para hacer administrador a un usuario: `pipenv run flask make-admin correo@ejemplo.com`.

## Despliegue (Render)

`render_build.sh` ejecuta `npm install` (que instala `frontend/`) y `npm run build`, que compila Angular en `dist/`.
Flask sirve `dist/index.html` y los estáticos, y la API en `/api`. El teléfono y la dirección del club
se configuran en `frontend/src/app/core/club.config.ts`.
