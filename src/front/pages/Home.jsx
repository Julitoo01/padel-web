import { Link } from "react-router-dom";
import { clubGallery } from "../clubGallery";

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

const sections = [
  { to: "/courts", icon: "fa-table-cells-large", title: "Pistas", text: "Disponibilidad y reserva online" },
  { to: "/classes", icon: "fa-graduation-cap", title: "Clases", text: "Conoce a los profesores" },
  { to: "/tournaments", icon: "fa-trophy", title: "Torneos", text: "Calendario e inscripciones" },
  { to: "/ranking", icon: "fa-ranking-star", title: "Ranking", text: "Clasificación del club" },
];

export const Home = () => {
  return (
    <div>
      <section className="pw-hero">
        <div className="container">
          <h1 className="m-0">Reserva tu pista de pádel</h1>
          <p className="lead mt-3 mb-4">Pistas, clases y torneos del club en un solo sitio.</p>
          <div className="d-flex flex-wrap gap-2">
            <Link to="/courts" className="btn btn-success btn-lg">
              Reservar pista
            </Link>
            <Link to="/classes" className="btn btn-lg pw-btn-ghost">
              Ver clases
            </Link>
          </div>
        </div>
      </section>

      <section className="container pt-5" aria-label="El club en fotos">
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
