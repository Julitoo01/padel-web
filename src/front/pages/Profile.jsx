import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { clearSession, setSession } from "../session";
import { usePageTitle } from "../hooks/usePageTitle";
import { ErrorState, Loading } from "../components/Status";

const DAY_MS = 24 * 60 * 60 * 1000;

const capitalize = (text = "") => text.charAt(0).toUpperCase() + text.slice(1);

// Las reservas de madrugada (antes de las 4:00) se muestran con su jornada, la noche anterior
const displayDay = (date, startTime) => {
  const day = new Date(`${date}T12:00:00`);
  if (startTime && Number(startTime.split(":")[0]) < 4) {
    return new Date(day.getTime() - DAY_MS);
  }
  return day;
};

const formatDay = (date, startTime) =>
  capitalize(
    new Intl.DateTimeFormat("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(displayDay(date, startTime))
  );

const formatPrice = (value) =>
  new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

// El servidor guarda la hora en UTC sin zona; la convertimos a la hora local
const formatHoldTime = (isoString) => {
  if (!isoString) return "";
  const date = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(isoString) ? isoString : `${isoString}Z`);
  return date.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
};

const endsAt = (item) => {
  const end = new Date(`${item.date}T${item.end_time}:00`);
  // Una reserva que acaba "antes" de empezar termina al día siguiente
  if (item.end_time <= item.start_time) return new Date(end.getTime() + DAY_MS);
  return end;
};

const formatDuration = (item) => {
  const [sh, sm] = item.start_time.split(":").map(Number);
  const [eh, em] = item.end_time.split(":").map(Number);
  const minutes = (eh * 60 + em - (sh * 60 + sm) + 24 * 60) % (24 * 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(" ");
};

const getInitials = (user) => {
  const source = (user?.name || user?.email || "?").trim();
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length > 1) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
};

const ROLE_LABELS = {
  admin: "Administrador",
  coach: "Profesor",
  player: "Jugador",
};

const TOURNAMENT_STATUS = {
  open: { label: "Inscripción abierta", className: "pw-status-open" },
  closed: { label: "Cuadro cerrado", className: "pw-status-closed" },
  finished: { label: "Finalizado", className: "pw-status-closed" },
};

const ReservationStatus = ({ item }) => {
  if (item.status === "pending_payment") {
    return (
<span className="pw-status pw-status-last">Pendiente de pago</span>
    );
  }

  if (item.status === "confirmed") {
    return <span className="pw-status pw-status-open">Confirmada</span>;
  }

  return <span className="pw-status pw-status-closed">{capitalize(item.status || "")}</span>;
};

export const Profile = () => {
  usePageTitle("Mi perfil");
  const navigate = useNavigate();
  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
  const token = localStorage.getItem("token");

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [showPast, setShowPast] = useState(false);

  useEffect(() => {
    if (!token) return;

    const loadProfile = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(`${backendUrl}/api/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (response.status === 401 || response.status === 422) {
          setSessionExpired(true);
          return;
        }

        const data = await response.json();
        if (!response.ok) throw new Error(data.error || data.msg);

        setProfile(data);
        // Mantiene el nombre del menú al día con lo que hay en el servidor
        setSession(null, data.user);
      } catch (err) {
        console.error(err);
        setError("No se pudo cargar tu perfil. Inténtalo de nuevo en un momento.");
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, [backendUrl, token]);

  const goToLogin = () => {
    clearSession();
    navigate("/login");
  };

  if (!token || sessionExpired) {
    return (
      <div className="container my-5" style={{ maxWidth: 560 }}>
        <div className="card shadow-sm">
          <div className="card-body p-4 text-center">
            <h1 className="h3 fw-bold mb-2">Mi perfil</h1>
            <p className="text-muted mb-4">
              {sessionExpired
                ? "Tu sesión ha caducado. Vuelve a entrar para ver tu perfil."
                : "Inicia sesión para ver tus reservas, tu nivel y tu posición en el ranking."}
            </p>
            <button type="button" className="btn btn-success" onClick={goToLogin}>
              Iniciar sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <Loading text="Cargando tu perfil…" className="container my-5" />
    );
  }

  if (error || !profile) {
    return (
      <div className="container my-5">
        <ErrorState
          message={error || "No se pudo cargar tu perfil."}
          onRetry={() => window.location.reload()}
        />
      </div>
    );
  }

  const { user, ranking } = profile;
  const now = new Date();

  // Las clases se reservan llamando al club, así que aquí solo salen las pistas
  const reservations = profile.court_reservations.map((item) => ({
    ...item,
    title: item.court || "Pista",
    detail: "Reserva de pista",
  }));

  const upcoming = reservations
    .filter((item) => endsAt(item) >= now)
    .sort((a, b) => `${a.date}${a.start_time}`.localeCompare(`${b.date}${b.start_time}`));

  const past = reservations
    .filter((item) => endsAt(item) < now)
    .sort((a, b) => `${b.date}${b.start_time}`.localeCompare(`${a.date}${a.start_time}`));

  const pendingCount = upcoming.filter((item) => item.status === "pending_payment").length;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const upcomingTournaments = profile.tournaments.filter(
    (item) => !item.date || new Date(`${item.date}T12:00:00`) >= today
  );
  const pastTournaments = profile.tournaments.filter(
    (item) => item.date && new Date(`${item.date}T12:00:00`) < today
  );

  const matchesLeft = ranking
    ? Math.max(ranking.minimum_matches_required - ranking.matches_played, 0)
    : null;

  const rankingHint = ranking?.position
    ? `de ${ranking.total_ranked} jugadores`
    : matchesLeft === 1
      ? "Falta 1 partido para clasificar"
      : `Faltan ${matchesLeft} partidos para clasificar`;

  return (
    <>
      {/* Cabecera */}
      <section className="pw-profile-hero">
        <div className="container d-flex flex-wrap align-items-center gap-4">
          <div className="pw-avatar pw-avatar-lg pw-avatar-accent" aria-hidden="true">
            {getInitials(user)}
          </div>

          <div className="flex-grow-1">
            <div className="pw-eyebrow">Mi perfil</div>
            <h1 className="pw-profile-name">{user.name || user.email}</h1>
            <div className="pw-profile-meta">
              <span>{user.email}</span>
              <span>Nivel {user.level || "sin indicar"}</span>
              <span>{ROLE_LABELS[user.role] || capitalize(user.role || "")}</span>
            </div>
          </div>

          <Link className="btn btn-success" to="/courts">
            Reservar pista
          </Link>
        </div>
      </section>

      <div className="container pw-profile-body">
        {/* Estadísticas */}
        <div className="pw-kpis">
          <div className="pw-kpi">
            <div className="pw-kpi-label">Ranking</div>
            <div className="pw-kpi-value">{ranking?.position ? `${ranking.position}º` : "—"}</div>
            <div className="pw-kpi-hint">{ranking ? rankingHint : "Sin partidos registrados"}</div>
          </div>
          <div className="pw-kpi">
            <div className="pw-kpi-label">Partidos</div>
            <div className="pw-kpi-value">{ranking?.matches_played ?? 0}</div>
            <div className="pw-kpi-hint">
              {ranking ? `${ranking.wins} V · ${ranking.losses} D` : "—"}
            </div>
          </div>
          <div className="pw-kpi">
            <div className="pw-kpi-label">Victorias</div>
            <div className="pw-kpi-value">{ranking?.win_ratio ?? 0}%</div>
            <div className="pw-progress mt-2" aria-hidden="true">
              <span style={{ width: `${ranking?.win_ratio ?? 0}%` }} />
            </div>
          </div>
          <div className="pw-kpi">
            <div className="pw-kpi-label">Próximas reservas</div>
            <div className="pw-kpi-value">{upcoming.length}</div>
            <div className="pw-kpi-hint">
              {pendingCount > 0
                ? `${pendingCount} ${pendingCount === 1 ? "pendiente" : "pendientes"} de pago`
                : "Todas pagadas"}
            </div>
          </div>
        </div>

        <div className="row g-4">
          {/* Reservas */}
          <div className="col-lg-8">
            <div className="pw-block-head">
              <h2>Próximas reservas</h2>
              <Link to="/courts">Reservar pista</Link>
            </div>

            <div className="card shadow-sm">
              {upcoming.length === 0 ? (
                <div className="card-body text-muted">No tienes reservas próximas.</div>
              ) : (
                <ul className="list-group list-group-flush">
                  {upcoming.map((item) => {
                    const day = displayDay(item.date, item.start_time);
                    return (
                      <li key={item.id} className="list-group-item pw-booking">
                        <div className="pw-datetile" aria-hidden="true">
                          <span>{day.toLocaleDateString("es-ES", { weekday: "short" }).replace(".", "")}</span>
                          <strong>{day.getDate()}</strong>
                          <span>{day.toLocaleDateString("es-ES", { month: "short" }).replace(".", "")}</span>
                        </div>
                        <div className="flex-grow-1 min-w-0">
                          <div className="fw-semibold text-truncate">{item.title}</div>
                          <div className="text-muted small">
                            {item.start_time}–{item.end_time} · {formatDuration(item)}
                          </div>
                          {item.status === "pending_payment" && item.hold_expires_at && (
                            <div className="pw-hold">
                              Pagar antes de las {formatHoldTime(item.hold_expires_at)}
                            </div>
                          )}
                        </div>
                        <div className="text-end flex-shrink-0">
                          <div className="fw-semibold mb-1">{formatPrice(item.price)}</div>
                          <ReservationStatus item={item} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {past.length > 0 && (
                <div className="card-footer bg-transparent">
                  <button
                    type="button"
                    className="btn btn-link btn-sm px-0"
                    onClick={() => setShowPast((value) => !value)}
                  >
                    {showPast ? "Ocultar historial" : `Historial (${past.length})`}
                  </button>

                  {showPast && (
                    <ul className="list-unstyled mb-1 small">
                      {past.slice(0, 20).map((item) => (
                        <li key={item.id} className="d-flex justify-content-between gap-3 py-1 text-muted">
                          <span>
                            {formatDay(item.date, item.start_time)} · {item.start_time} · {item.title}
                          </span>
                          <span>{formatPrice(item.price)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Torneos */}
          <div className="col-lg-4">
            <div className="pw-block-head">
              <h2>Torneos</h2>
              <Link to="/tournaments">Ver todos</Link>
            </div>

            <div className="card shadow-sm">
              {profile.tournaments.length === 0 ? (
                <div className="card-body text-muted">No estás inscrito en ningún torneo.</div>
              ) : (
                <ul className="list-group list-group-flush">
                  {[...upcomingTournaments, ...pastTournaments].map((item) => {
                    const status = TOURNAMENT_STATUS[item.tournament_status] || {
                      label: capitalize(item.tournament_status || ""),
                      className: "pw-status-closed",
                    };
                    const isPast = pastTournaments.includes(item);

                    return (
                      <li
                        key={item.registration_id}
                        className={`list-group-item py-3 ${isPast ? "text-muted" : ""}`}
                      >
                        <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
                          <div className="fw-semibold">{item.name}</div>
                          <span className={`pw-status ${isPast ? "pw-status-closed" : status.className}`}>
                            {isPast ? "Jugado" : status.label}
                          </span>
                        </div>
                        <div className="text-muted small">
                          {[
                            item.date && formatDay(item.date),
                            item.level,
                            item.partner_name && `Con ${item.partner_name}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
