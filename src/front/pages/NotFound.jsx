import { Link } from "react-router-dom";
import { usePageTitle } from "../hooks/usePageTitle";

export const NotFound = () => {
  usePageTitle("Página no encontrada");

  return (
    <div className="container pw-notfound">
      <div className="pw-notfound-code" aria-hidden="true">404</div>
      <h1 className="h2">Esta página no existe</h1>
      <p className="text-muted">
        Puede que el enlace esté mal escrito o que la página se haya movido.
      </p>
      <div className="d-flex flex-wrap justify-content-center gap-2 mt-4">
        <Link to="/courts" className="btn btn-success">
          Reservar pista
        </Link>
        <Link to="/" className="btn btn-outline-secondary">
          Ir a la portada
        </Link>
      </div>
    </div>
  );
};
