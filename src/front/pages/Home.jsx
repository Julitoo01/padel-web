import { Link } from "react-router-dom";
import { clubGallery } from "../clubGallery";
import { usePageTitle } from "../hooks/usePageTitle";

const CourtArt = () => (
  <svg className="pw-photo-art" viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect x="10" y="10" width="180" height="80" fill="none" stroke="currentColor" strokeWidth="1.2" />
    <line x1="100" y1="6" x2="100" y2="94" stroke="currentColor" strokeWidth="2" />
    <line x1="40" y1="10" x2="40" y2="90" stroke="currentColor" strokeWidth="1" />
    <line x1="160" y1="10" x2="160" y2="90" stroke="currentColor" strokeWidth="1" />
    <line x1="40" y1="50" x2="160" y2="50" stroke="currentColor" strokeWidth="1" />
    <circle cx="128" cy="34" r="3.2" fill="var(--pw-accent)" stroke="none" />
  </svg>
);

const clubFacts = [
  { value: "6", label: "Pistas de cristal cubiertas" },
  { value: "16:00 – 02:30", label: "Abierto todos los días" },
  { value: "24 €/h", label: "Precio por pista" },
  { value: "1h o 1h 30", label: "Duración de la reserva" },
];

const sections = [
  { to: "/courts", icon: "fa-table-cells-large", title: "Pistas", text: "Disponibilidad y reserva online" },
  { to: "/classes", icon: "fa-graduation-cap", title: "Clases", text: "Conoce a los profesores" },
  { to: "/tournaments", icon: "fa-trophy", title: "Torneos", text: "Calendario e inscripciones" },
  { to: "/ranking", icon: "fa-ranking-star", title: "Ranking", text: "Clasificación del club" },
];

export const Home = () => {
  usePageTitle();
  return (
    <div>
      <section className="pw-hero">
        <div className="container">
          <div className="pw-eyebrow">Club de pádel · A Coruña</div>
          <h1 className="m-0">Reserva tu pista de pádel</h1>
          <p className="lead mt-3 mb-4">
            Consulta la disponibilidad en tiempo real y reserva en un minuto. Torneos, ranking y escuela
            del club en un solo sitio.
          </p>
          <div className="d-flex flex-wrap gap-2">
            <Link to="/courts" className="btn btn-success btn-lg">
              Reservar pista
            </Link>
            <Link to="/tournaments" className="btn btn-lg pw-btn-ghost">
              Ver torneos
            </Link>
          </div>

          <dl className="pw-hero-facts">
            {clubFacts.map((fact) => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="container pt-5" aria-label="El club en fotos">
        <div className="pw-block-head">
          <h2>El club</h2>
        </div>
        <div className="pw-gallery">
          {clubGallery.map((photo, index) => (
            <figure className={`pw-photo ${index === 0 ? "pw-photo-main" : ""}`} key={photo.title}>
              {photo.src ? (
                <img src={photo.src} alt={photo.title} loading="lazy" />
              ) : (
                <div className="pw-photo-placeholder">
                  <CourtArt />
                </div>
              )}
              <figcaption>
                <strong>{photo.title}</strong>
                {photo.text && <span>{photo.text}</span>}
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="container py-5">
        <div className="pw-block-head">
          <h2>Todo lo que ofrece la web</h2>
        </div>
        <div className="pw-sections">
          {sections.map((section) => (
            <Link to={section.to} className="pw-section" key={section.to}>
              <i className={`fa-solid ${section.icon} pw-section-icon`} aria-hidden="true"></i>
              <span>
                <span className="pw-section-title">{section.title}</span>
                <span className="pw-section-text">{section.text}</span>
              </span>
              <i className="fa-solid fa-arrow-right pw-section-arrow" aria-hidden="true"></i>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
};
