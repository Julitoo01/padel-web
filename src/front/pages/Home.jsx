import { Link } from "react-router-dom";

const modules = [
  {
    to: "/courts",
    icon: "fa-table-cells-large",
    title: "Pistas",
    text: "Calendario semanal con los huecos libres y pago online.",
    cta: "Reservar pista",
  },
  {
    to: "/classes",
    icon: "fa-graduation-cap",
    title: "Clases",
    text: "Clases particulares o grupales con los entrenadores del club.",
    cta: "Ver clases",
  },
  {
    to: "/tournaments",
    icon: "fa-trophy",
    title: "Torneos",
    text: "Americanos, ligas y eliminatorias con inscripción online.",
    cta: "Ver torneos",
  },
  {
    to: "/ranking",
    icon: "fa-ranking-star",
    title: "Ranking",
    text: "Clasificación de jugadores del club por puntos.",
    cta: "Ver ranking",
  },
];

const steps = [
  { title: "Elige pista y día", text: "Mira la semana y los huecos libres." },
  { title: "Escoge la hora", text: "Reservas de 90 minutos." },
  { title: "Paga y juega", text: "Pago seguro online y confirmación al momento." },
];

export const Home = () => {
  const clubLocationUrl =
    import.meta.env.VITE_CLUB_LOCATION_URL || "https://www.google.com/maps";

  return (
    <div>
      <section className="pw-hero">
        <div className="container">
          <div className="row g-5 align-items-center">
            <div className="col-lg-6 d-flex flex-column gap-4">
              <span className="pw-eyebrow">Tu club de pádel</span>
              <h1 className="m-0">Reserva tu pista en segundos.</h1>
              <p className="lead m-0">
                Pistas, clases, torneos y ranking del club en un solo sitio.
                Elige hora, paga online y juega.
              </p>
              <div className="d-flex flex-wrap gap-3">
                <Link to="/courts" className="btn btn-success btn-lg">
                  Reservar pista
                </Link>
                <Link to="/classes" className="btn btn-lg pw-btn-ghost">
                  Ver clases
                </Link>
              </div>
            </div>

            <div className="col-lg-6">
              <div className="pw-panel">
                <h2 className="h5 fw-semibold mb-2">Cómo funciona</h2>
                {steps.map((step, index) => (
                  <div className="pw-step" key={step.title}>
                    <span className="pw-step-num">{index + 1}</span>
                    <div>
                      <div className="fw-semibold">{step.title}</div>
                      <div className="text-muted small">{step.text}</div>
                    </div>
                  </div>
                ))}
                <Link
                  to="/courts"
                  className="d-block text-center fw-semibold pt-3 text-decoration-none"
                >
                  Ver disponibilidad de pistas →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="container pw-modules">
        <div className="row g-3">
          {modules.map((module) => (
            <div className="col-sm-6 col-lg-3" key={module.to}>
              <Link to={module.to} className="pw-module">
                <span className="pw-module-icon">
                  <i className={`fa-solid ${module.icon}`} aria-hidden="true"></i>
                </span>
                <span className="pw-module-title">{module.title}</span>
                <span className="text-muted">{module.text}</span>
                <span className="pw-module-link">{module.cta} →</span>
              </Link>
            </div>
          ))}
        </div>
      </section>

      <section className="container mt-5 pt-4">
        <div className="row g-4">
          <div className="col-lg-7">
            <div className="pw-band h-100 d-flex flex-column gap-3">
              <span className="pw-badge align-self-start">Próximos torneos</span>
              <h2 className="m-0 display-6 fw-bold">Compite en el club</h2>
              <p className="m-0">
                Apúntate a americanos, ligas y eliminatorias y suma puntos para
                el ranking.
              </p>
              <div className="d-flex flex-wrap gap-2 mt-2">
                <Link to="/tournaments" className="btn btn-light">
                  Ver torneos
                </Link>
                <Link to="/ranking" className="btn pw-btn-ghost">
                  Ver ranking
                </Link>
              </div>
            </div>
          </div>

          <div className="col-lg-5">
            <div className="card h-100">
              <div className="card-body p-4 d-flex flex-column gap-3">
                <h2 className="h4 m-0">Ubicación del club</h2>
                <p className="text-muted m-0">
                  Padel Pals, Abhur Al Junoobiyah, Jeddah 23734, Arabia Saudí
                </p>
                <a
                  href={clubLocationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-outline-success align-self-start mt-auto"
                >
                  <i className="fa-solid fa-location-dot me-2" aria-hidden="true"></i>
                  Abrir en Google Maps
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
