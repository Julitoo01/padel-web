import { Link, NavLink, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";

const navItems = [
  { to: "/courts", label: "Reservar pista" },
  { to: "/classes", label: "Clases" },
  { to: "/tournaments", label: "Torneos" },
  { to: "/ranking", label: "Ranking" },
];

export const Navbar = () => {
  const navigate = useNavigate();

  const clubLocationUrl =
    import.meta.env.VITE_CLUB_LOCATION_URL || "https://www.google.com/maps";

  const [user, setUser] = useState(null);

  useEffect(() => {
    const storedUser = localStorage.getItem("user");

    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    navigate("/login");
  };

  return (
    <nav className="navbar navbar-expand-lg navbar-dark pw-navbar">
      <div className="container">
        <Link className="navbar-brand pw-brand" to="/">
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
            <circle cx="14" cy="14" r="12" fill="var(--pw-accent)" />
            <path
              d="M5 9c5 3 13 3 18 0M5 19c5-3 13-3 18 0"
              stroke="var(--pw-dark)"
              strokeWidth="2"
              fill="none"
            />
          </svg>
          PadelWeb
        </Link>

        <button
          className="navbar-toggler"
          type="button"
          data-bs-toggle="collapse"
          data-bs-target="#navbarNav"
          aria-controls="navbarNav"
          aria-expanded="false"
          aria-label="Abrir menú"
        >
          <span className="navbar-toggler-icon"></span>
        </button>

        <div className="collapse navbar-collapse" id="navbarNav">
          <ul className="navbar-nav me-auto ms-lg-4 gap-1">
            {navItems.map((item) => (
              <li className="nav-item" key={item.to}>
                <NavLink className="nav-link" to={item.to}>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>

          <ul className="navbar-nav gap-2 align-items-lg-center mt-3 mt-lg-0">
            <li className="nav-item">
              <a
                className="nav-link"
                href={clubLocationUrl}
                target="_blank"
                rel="noreferrer"
              >
                <i className="fa-solid fa-location-dot me-1" aria-hidden="true"></i>
                Ubicación
              </a>
            </li>

            {user ? (
              <>
                <li className="nav-item">
                  <NavLink className="nav-link" to="/perfil">
                    <i className="fa-regular fa-user me-1" aria-hidden="true"></i>
                    Hola, {user.name || user.email}
                  </NavLink>
                </li>

                <li className="nav-item">
                  <button
                    className="btn btn-sm pw-btn-ghost"
                    type="button"
                    onClick={handleLogout}
                  >
                    Cerrar sesión
                  </button>
                </li>
              </>
            ) : (
              <>
                <li className="nav-item">
                  <Link className="btn btn-sm pw-btn-ghost" to="/login">
                    Entrar
                  </Link>
                </li>

                <li className="nav-item">
                  <Link className="btn btn-sm btn-success" to="/register">
                    Crear cuenta
                  </Link>
                </li>
              </>
            )}
          </ul>
        </div>
      </div>
    </nav>
  );
};
