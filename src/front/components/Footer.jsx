import { Link } from "react-router-dom";
import { startTour } from "./GuidedTour";

const links = [
  { to: "/courts", label: "Reservar pista" },
  { to: "/classes", label: "Clases" },
  { to: "/tournaments", label: "Torneos" },
  { to: "/ranking", label: "Ranking" },
];

export const Footer = () => {
  const clubLocationUrl =
    import.meta.env.VITE_CLUB_LOCATION_URL ||
    "https://www.google.com/maps/search/?api=1&query=A+Coru%C3%B1a";
  const clubAddress = import.meta.env.VITE_CLUB_ADDRESS || "A Coruña, España";
  const clubPhone = import.meta.env.VITE_CLUB_PHONE || "";

  return (
    <footer className="pw-footer">
      <div className="container">
        <div className="pw-footer-grid">
          <div>
            <Link to="/" className="pw-brand">
              PadelWeb
            </Link>
            <p className="pw-footer-text">Reservas de pista, torneos y ranking del club.</p>
          </div>

          <div>
            <h2 className="pw-footer-title">Club</h2>
            <ul className="pw-footer-list">
              <li>{clubAddress}</li>
              <li>Todos los días, de 16:00 a 02:30</li>
              {clubPhone && (
                <li>
                  <a href={`tel:${clubPhone.replace(/\s/g, "")}`}>{clubPhone}</a>
                </li>
              )}
              <li>
                <a href={clubLocationUrl} target="_blank" rel="noreferrer">
                  Cómo llegar
                </a>
              </li>
            </ul>
          </div>

          <nav aria-label="Enlaces del pie">
            <h2 className="pw-footer-title">Web</h2>
            <ul className="pw-footer-list">
              {links.map((link) => (
                <li key={link.to}>
                  <Link to={link.to}>{link.label}</Link>
                </li>
              ))}
              <li>
                <button type="button" className="pw-footer-linkbtn" onClick={() => startTour()}>
                  Cómo funciona
                </button>
              </li>
            </ul>
          </nav>
        </div>

        <div className="pw-footer-bottom">© {new Date().getFullYear()} PadelWeb</div>
      </div>
    </footer>
  );
};
