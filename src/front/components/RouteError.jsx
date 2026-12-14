import { Link, isRouteErrorResponse, useRouteError } from "react-router-dom";
import { NotFound } from "../pages/NotFound";

// Se muestra si una página falla al cargar (por ejemplo, tras publicar una versión nueva)
export const RouteError = () => {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFound />;
  console.error(error);

  return (
    <div className="container pw-notfound">
      <h1 className="h2">Algo no ha ido bien</h1>
      <p className="text-muted">
        No hemos podido mostrar esta página. Recarga para intentarlo de nuevo.
      </p>
      <div className="d-flex flex-wrap justify-content-center gap-2 mt-4">
        <button type="button" className="btn btn-success" onClick={() => window.location.reload()}>
          Recargar
        </button>
        <Link to="/" className="btn btn-outline-secondary" reloadDocument>
          Ir a la portada
        </Link>
      </div>
    </div>
  );
};
