import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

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

const CLASS_TYPE_LABELS = {
  private: "Clase particular",
  group: "Clase en grupo",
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

const StatCard = ({ label, value, hint }) => (
  <div className="col-6 col-lg-3">
    <div className="card shadow-sm h-100">
      <div className="card-body">
        <div className="text-muted small fw-semibold mb-1">{label}</div>
        <div className="pw-profile-stat">{value}</div>
        {hint && <div className="text-muted small mt-1">{hint}</div>}
      </div>
    </div>
  </div>
);

export const Profile = () => {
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
        localStorage.setItem("user", JSON.stringify(data.user));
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
    localStorage.removeItem("token");
    localStorage.removeItem("user");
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
      <div className="container my-5 text-center text-muted">
        <div className="spinner-border spinner-border-sm me-2" role="status" />
        Cargando tu perfil…
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="container my-5">
        <div className="alert alert-danger">{error || "No se pudo cargar tu perfil."}</div>
      </div>
    );
  }

  const { user, ranking } = profile;
  const now = new Date();

  const reservations = [
    ...profile.court_reservations.map((item) => ({
      ...item,
      kind: "court",
      title: item.court || "Pista",
      detail: "Reserva de pista",
    })),
    ...profile.class_reservations.map((item) => ({
      ...item,
      kind: "class",
      title: CLASS_TYPE_LABELS[item.class_type] || (item.class_type ? `Clase ${item.class_type}` : "Clase"),
      detail: item.coach ? `Con ${item.coach}` : "Clase",
    })),
  ];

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

  return (
    <div className="container my-5">
      {/* Cabecera */}
      <div className="card shadow-sm mb-4">
        <div className="card-body p-4 d-flex flex-wrap align-items-center gap-3">
          <div className="pw-avatar pw-avatar-lg" aria-hidden="true">
            {getInitials(user)}
          </div>

          <div className="flex-grow-1">
            <h1 className="h2 fw-bold mb-1">{user.name || "Mi perfil"}</h1>
            <div className="text-muted mb-2">{user.email}</div>
            <div className="d-flex flex-wrap gap-2">
              <span className="pw-tag">Nivel: {user.level || "sin indicar"}</span>
              <span className="pw-tag">{ROLE_LABELS[user.role] || capitalize(user.role || "")}</span>
            </div>
          </div>

          <div className="d-flex flex-wrap gap-2">
            <Link className="btn btn-success" to="/courts">
              Reservar pista
            </Link>
            <Link className="btn btn-outline-success" to="/classes">
              Reservar clase
            </Link>
          </div>
        </div>
      </div>

      {/* Ranking */}
      <h2 className="h4 fw-bold mb-3">Tu ranking</h2>
      {ranking ? (
        <div className="row g-3 mb-5">
          <StatCard
            label="Posición"
            value={ranking.position ? `${ranking.position}º` : "—"}
            hint={
              ranking.position
                ? `de ${ranking.total_ranked} clasificados`
                : `Te ${matchesLeft === 1 ? "falta 1 partido" : `faltan ${matchesLeft} partidos`} para entrar`
            }
          />
          <StatCard label="Partidos" value={ranking.matches_played} />
          <StatCard
            label="Victorias"
            value={ranking.wins}
            hint={`${ranking.losses} ${ranking.losses === 1 ? "derrota" : "derrotas"}`}
          />
          <StatCard label="% de victorias" value={`${ranking.win_ratio}%`} />
        </div>
      ) : (
        <div className="card shadow-sm mb-5">
          <div className="card-body text-muted">
            Todavía no apareces en el ranking. Juega un partido y sube el resultado en{" "}
            <Link to="/ranking">Ranking</Link>.
          </div>
        </div>
      )}

      <div className="row g-4">
        {/* Reservas */}
        <div className="col-lg-7">
          <div className="d-flex justify-content-between align-items-baseline mb-3">
            <h2 className="h4 fw-bold mb-0">Próximas reservas</h2>
            {pendingCount > 0 && (
              <span className="text-muted small">
                {pendingCount === 1 ? "1 pendiente de pago" : `${pendingCount} pendientes de pago`}
              </span>
            )}
          </div>

          <div className="card shadow-sm">
            {upcoming.length === 0 ? (
              <div className="card-body text-muted">
                No tienes reservas próximas. <Link to="/courts">Reserva una pista</Link>.
              </div>
            ) : (
              <ul className="list-group list-group-flush">
                {upcoming.map((item) => (
                  <li key={`${item.kind}-${item.id}`} className="list-group-item py-3">
                    <div className="d-flex justify-content-between align-items-start gap-3">
                      <div>
                        <span className="pw-date">{formatDay(item.date, item.start_time)}</span>
                        <div className="fw-semibold">
                          {item.start_time}–{item.end_time} · {item.title}
                        </div>
                        <div className="text-muted small">
                          {item.detail} · {formatPrice(item.price)}
                        </div>
                      </div>
                      <div className="flex-shrink-0">
                        <ReservationStatus item={item} />
                      </div>
                    </div>
                    {item.status === "pending_payment" && (
                      <div className="text-muted small mt-2">
                        {item.hold_expires_at
                          ? `Paga antes de las ${formatHoldTime(item.hold_expires_at)} o la pista se libera sola.`
                          : "Si no se paga a tiempo, la pista se libera sola."}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {past.length > 0 && (
            <div className="mt-3">
              <button
                type="button"
                className="btn btn-link px-0"
                onClick={() => setShowPast((value) => !value)}
              >
                {showPast ? "Ocultar reservas pasadas" : `Ver reservas pasadas (${past.length})`}
              </button>

              {showPast && (
                <div className="card shadow-sm mt-2">
                  <ul className="list-group list-group-flush">
                    {past.slice(0, 20).map((item) => (
                      <li
                        key={`${item.kind}-${item.id}`}
                        className="list-group-item d-flex justify-content-between gap-3 text-muted"
                      >
                        <span>
                          {formatDay(item.date, item.start_time)} · {item.start_time} · {item.title}
                        </span>
                        <span>{formatPrice(item.price)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Torneos */}
        <div className="col-lg-5">
          <h2 className="h4 fw-bold mb-3">Mis torneos</h2>
          <div className="card shadow-sm">
            {profile.tournaments.length === 0 ? (
              <div className="card-body text-muted">
                No estás inscrito en ningún torneo. <Link to="/tournaments">Ver torneos</Link>.
              </div>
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
                      <div className="d-flex justify-content-between align-items-start gap-3">
                        <div>
                          {item.date && <span className="pw-date">{formatDay(item.date)}</span>}
                          <div className="fw-semibold">{item.name}</div>
                          <div className="text-muted small">
                            {[
                              item.category,
                              item.level,
                              item.partner_name && `Pareja: ${item.partner_name}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </div>
                        <span className={`pw-status ${isPast ? "pw-status-closed" : status.className}`}>
                          {isPast ? "Jugado" : status.label}
                        </span>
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
  );
};
