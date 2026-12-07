import { Link } from "react-router-dom";

const sections = [
  { to: "/courts", icon: "fa-table-cells-large", title: "Pistas", text: "Disponibilidad y reserva online" },
  { to: "/classes", icon: "fa-graduation-cap", title: "Clases", text: "Particulares y grupales" },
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
