import { useEffect, useState } from "react";
import { PageHeader } from "../components/PageHeader";

const getInitials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

export const Classes = () => {
  const [coaches, setCoaches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
  const clubPhone = import.meta.env.VITE_CLUB_PHONE || "";

  useEffect(() => {
    const getCoaches = async () => {
      try {
        const response = await fetch(`${backendUrl}/api/coaches`);

        if (!response.ok) {
          throw new Error("Error al cargar los profesores");
        }

        const data = await response.json();
        setCoaches(data.filter((coach) => coach.is_active !== false));
      } catch (err) {
        console.error(err);
        setError("No se pudieron cargar los profesores");
      } finally {
        setLoading(false);
      }
    };

    getCoaches();
  }, [backendUrl]);

  return (
    <div className="pw-page">
      <PageHeader
        eyebrow="Escuela"
        title="Clases"
        actions={
          <div className="pw-contact">
            <span className="pw-contact-label">Para reservar una clase, llama al club</span>
            {clubPhone ? (
              <a href={`tel:${clubPhone.replace(/\s/g, "")}`} className="btn btn-success">
                <i className="fa-solid fa-phone me-2" aria-hidden="true"></i>
                {clubPhone}
              </a>
            ) : (
              <span className="fw-semibold text-white">Pregunta en recepción</span>
            )}
          </div>
        }
      >
        Clases particulares y grupales con los profesores del club.
      </PageHeader>
      <div className="container pw-page-body">
        <div className="pw-block-head">
          <h2>Profesores</h2>
        </div>

      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <p className="text-muted">Cargando profesores...</p>
      ) : coaches.length === 0 && !error ? (
        <p className="text-muted">Todavía no hay profesores publicados.</p>
      ) : (
        <div className="row g-3">
          {coaches.map((coach) => (
            <div className="col-md-6" key={coach.id}>
              <div className="card h-100">
                <div className="card-body p-4 d-flex gap-3">
                  <span className="pw-avatar" aria-hidden="true">
                    {getInitials(coach.name)}
                  </span>
                  <div className="d-flex flex-column gap-2">
                    <div>
                      <h2 className="h5 mb-1">{coach.name}</h2>
                      {coach.level && <span className="pw-tag">{coach.level}</span>}
                    </div>
                    {coach.bio && <p className="text-muted mb-0">{coach.bio}</p>}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      </div>
    </div>
  );
};
