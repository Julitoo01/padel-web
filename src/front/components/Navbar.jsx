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
    <nav className="pw-navbar">
      <div className="container pw-nav-inner">
        <Link className="pw-brand" to="/">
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

        <ul className="pw-nav-links">
          {navItems.map((item) => (
            <li key={item.to}>
              <NavLink className="pw-nav-link" to={item.to}>
                {item.label}
              </NavLink>
            </li>
          ))}
          {user?.role === "admin" && (
            <li>
              <NavLink className="pw-nav-link" to="/club">
                Panel del club
              </NavLink>
            </li>
          )}
        </ul>

        <div className="pw-nav-actions">

          {user ? (
            <>
              <NavLink className="pw-nav-link" to="/perfil">
                <i className="fa-regular fa-user me-1" aria-hidden="true"></i>
                Hola, {user.name || user.email}
              </NavLink>
              <button
                className="btn btn-sm pw-btn-ghost"
                type="button"
                onClick={handleLogout}
              >
                Cerrar sesión
              </button>
            </>
          ) : (
            <>
              <Link className="btn btn-sm pw-btn-ghost" to="/login">
                Entrar
              </Link>
              <Link className="btn btn-sm btn-success" to="/register">
                Crear cuenta
              </Link>
            </>
          )}
        </div>
      </div>
    </nav>
  );
};
