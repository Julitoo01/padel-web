import { useEffect, useState } from "react";
import { PageHeader } from "../components/PageHeader";
import { EmptyState, ErrorState, Loading } from "../components/Status";
import { usePageTitle } from "../hooks/usePageTitle";
import { api } from "../session";

const getInitials = (name = "") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

export const Classes = () => {
  usePageTitle("Clases y profesores");
  const [coaches, setCoaches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const clubPhone = import.meta.env.VITE_CLUB_PHONE || "";

  const getCoaches = async () => {
    try {
      setLoading(true);
      setError("");
      const data = await api("/api/coaches", { auth: false });
      setCoaches(data.filter((coach) => coach.is_active !== false));
    } catch (err) {
      setError(err.message || "No se pudieron cargar los profesores");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getCoaches();
  }, []);

  return (
    <div className="pw-page">
      <PageHeader
        eyebrow="Escuela"
        title="Clases"
        actions={
          <div className="pw-contact" data-tour="classes-phone">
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

      {error && <ErrorState message={error} onRetry={getCoaches} />}

      {loading ? (
        <Loading text="Cargando profesores…" />
      ) : error ? null : coaches.length === 0 ? (
        <EmptyState icon="fa-user-group" title="Pronto publicaremos a los profesores">
          Mientras tanto, llama al club y te contamos horarios y niveles de las clases.
        </EmptyState>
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
