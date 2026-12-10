import { Link } from "react-router-dom";

export const Footer = () => {
  const clubLocationUrl =
    import.meta.env.VITE_CLUB_LOCATION_URL ||
    "https://www.google.com/maps/search/?api=1&query=A+Coru%C3%B1a";
  const clubAddress = import.meta.env.VITE_CLUB_ADDRESS || "A Coruña, España";

  return (
    <footer className="pw-footer">
      <div className="container d-flex flex-wrap gap-3 justify-content-between align-items-center">
        <Link to="/" className="pw-brand">
          PadelWeb
        </Link>

        <span>{clubAddress}</span>

        <a href={clubLocationUrl} target="_blank" rel="noreferrer">
          <i className="fa-solid fa-location-dot me-2" aria-hidden="true"></i>
          Cómo llegar
        </a>
      </div>
    </footer>
  );
};
