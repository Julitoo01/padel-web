import { Link } from "react-router-dom";

export const Footer = () => {
  const clubLocationUrl =
    import.meta.env.VITE_CLUB_LOCATION_URL || "https://www.google.com/maps";

  return (
    <footer className="pw-footer">
      <div className="container d-flex flex-wrap gap-3 justify-content-between align-items-center">
        <Link to="/" className="pw-brand">
          PadelWeb
        </Link>

        <span>Padel Pals, Abhur Al Junoobiyah, Jeddah 23734, Arabia Saudí</span>

        <a href={clubLocationUrl} target="_blank" rel="noreferrer">
          <i className="fa-solid fa-location-dot me-2" aria-hidden="true"></i>
          Cómo llegar
        </a>
      </div>
    </footer>
  );
};
