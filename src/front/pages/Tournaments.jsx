import { useEffect, useRef, useState } from "react";
import { PageHeader } from "../components/PageHeader";
import { useNavigate } from "react-router-dom";
import { api, getUser } from "../session";

const tournamentDate = (date, options) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("es-ES", options).replace(".", "");

export const Tournaments = () => {
  const navigate = useNavigate();

  const [tournaments, setTournaments] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedTournament, setSelectedTournament] = useState(null);
  const [selectedBracket, setSelectedBracket] = useState(null);
  const [editingTournament, setEditingTournament] = useState(null);

  const [formData, setFormData] = useState({
    partner_id: "",
  });

  const [createTournamentData, setCreateTournamentData] = useState({
    name: "",
    date: "",
    category: "Mixto",
    level: "Intermedio",
    max_players: 16,
    price: 12,
    description: "",
  });

  const [editTournamentData, setEditTournamentData] = useState({
    name: "",
    date: "",
    category: "Mixto",
    level: "Intermedio",
    max_players: 16,
    price: 12,
    description: "",
    status: "open",
  });

  const [loading, setLoading] = useState(true);
  const [usersLoading, setUsersLoading] = useState(false);
  const [bracketLoading, setBracketLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
  // Confirmación dentro de la tarjeta: { type: "close" | "delete" | "reopen" | "leave", id }
  const [confirming, setConfirming] = useState(null);
  const [working, setWorking] = useState(false);
  const panelRef = useRef(null);

  const getLoggedUser = getUser;

  const getTournaments = async () => {
    try {
      const response = await fetch(`${backendUrl}/api/tournaments`);

      if (!response.ok) {
        throw new Error("Error al cargar torneos");
      }

      const data = await response.json();
      setTournaments(data);
    } catch (error) {
      console.error(error);
      setError("No se pudieron cargar los torneos");
    } finally {
      setLoading(false);
    }
  };

  // La lista de jugadores (para elegir pareja) solo se pide con sesión iniciada
  const getUsers = async () => {
    if (!getLoggedUser()) return;
    try {
      setUsersLoading(true);
      setUsers(await api("/api/users"));
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudieron cargar los jugadores");
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    getTournaments();
    getUsers();
  }, []);

  // Al abrir el cuadro, la inscripción o la edición, se lleva la vista hasta ahí
  useEffect(() => {
    if ((selectedBracket || selectedTournament || editingTournament) && panelRef.current) {
      panelRef.current.scrollIntoView?.({ behavior: "smooth", block: "start" });
    }
  }, [selectedBracket, selectedTournament, editingTournament]);

  const openRegistrationForm = (tournament) => {
    const loggedUser = getLoggedUser();

    if (!loggedUser) {
      setError("Debes iniciar sesión para inscribirte a un torneo");
      navigate("/login");
      return;
    }

    setSelectedTournament(tournament);
    setSelectedBracket(null);
    setEditingTournament(null);
    setMessage("");
    setError("");

    setFormData({
      partner_id: "",
    });
  };

  const closeRegistrationForm = () => {
    setSelectedTournament(null);
    setMessage("");
    setError("");

    setFormData({
      partner_id: "",
    });
  };

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const handleCreateTournamentChange = (event) => {
    const { name, value } = event.target;

    setCreateTournamentData({
      ...createTournamentData,
      [name]: value,
    });
  };

  const handleEditTournamentChange = (event) => {
    const { name, value } = event.target;

    setEditTournamentData({
      ...editTournamentData,
      [name]: value,
    });
  };

  const handleCreateTournament = async (event) => {
    event.preventDefault();

    const loggedUser = getLoggedUser();

    if (!loggedUser) {
      setError("Debes iniciar sesión");
      navigate("/login");
      return;
    }

    if (loggedUser.role !== "admin") {
      setError("Solo el admin puede crear torneos");
      return;
    }

    try {
      setError("");
      setMessage("");

      await api("/api/tournaments", {
        method: "POST",
        body: {
          name: createTournamentData.name,
          date: createTournamentData.date,
          category: createTournamentData.category,
          level: createTournamentData.level,
          max_players: Number(createTournamentData.max_players),
          price: Number(createTournamentData.price),
          description: createTournamentData.description,
        },
      });

      setMessage("Torneo creado correctamente");

      setCreateTournamentData({
        name: "",
        date: "",
        category: "Mixto",
        level: "Intermedio",
        max_players: 16,
        price: 12,
        description: "",
      });

      getTournaments();
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudo crear el torneo");
    }
  };

  const openEditTournamentForm = (tournament) => {
    const loggedUser = getLoggedUser();

    if (!loggedUser || loggedUser.role !== "admin") {
      setError("Solo el admin puede editar torneos");
      return;
    }

    if (tournament.status === "closed") {
      setError("Los torneos cerrados no se pueden editar");
      return;
    }

    setEditingTournament(tournament);
    setSelectedTournament(null);
    setSelectedBracket(null);
    setMessage("");
    setError("");

    setEditTournamentData({
      name: tournament.name || "",
      date: tournament.date || "",
      category: tournament.category || "Mixto",
      level: tournament.level || "Intermedio",
      max_players: tournament.max_players || 16,
      price: tournament.price || 12,
      description: tournament.description || "",
      status: tournament.status || "open",
    });
  };

  const closeEditTournamentForm = () => {
    setEditingTournament(null);

    setEditTournamentData({
      name: "",
      date: "",
      category: "Mixto",
      level: "Intermedio",
      max_players: 16,
      price: 12,
      description: "",
      status: "open",
    });
  };

  const handleUpdateTournament = async (event) => {
    event.preventDefault();

    const loggedUser = getLoggedUser();

    if (!loggedUser || loggedUser.role !== "admin") {
      setError("Solo el admin puede editar torneos");
      return;
    }

    if (!editingTournament) {
      setError("No hay torneo seleccionado para editar");
      return;
    }

    if (editingTournament.status === "closed") {
      setError("Los torneos cerrados no se pueden editar");
      return;
    }

    try {
      setError("");
      setMessage("");

      await api(`/api/tournaments/${editingTournament.id}`, {
        method: "PUT",
        body: {
          name: editTournamentData.name,
          date: editTournamentData.date,
          category: editTournamentData.category,
          level: editTournamentData.level,
          max_players: Number(editTournamentData.max_players),
          price: Number(editTournamentData.price),
          description: editTournamentData.description,
        },
      });

      setMessage("Torneo actualizado correctamente");
      closeEditTournamentForm();
      getTournaments();
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudo actualizar el torneo");
    }
  };

  const handleDeleteTournament = async (tournament) => {
    const loggedUser = getLoggedUser();

    if (!loggedUser || loggedUser.role !== "admin") {
      setError("Solo el admin puede eliminar torneos");
      return;
    }

    try {
      setWorking(true);
      setError("");
      setMessage("");
      setSelectedTournament(null);
      setSelectedBracket(null);
      setEditingTournament(null);

      await api(`/api/tournaments/${tournament.id}`, { method: "DELETE" });

      setMessage("Torneo eliminado");
      getTournaments();
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudo eliminar el torneo");
    } finally {
      setConfirming(null);
      setWorking(false);
    }
  };

  const handleTournamentRegistration = async (event) => {
    event.preventDefault();

    const loggedUser = getLoggedUser();

    if (!loggedUser) {
      setError("Debes iniciar sesión para inscribirte a un torneo");
      navigate("/login");
      return;
    }

    if (!selectedTournament) {
      setError("Selecciona un torneo");
      return;
    }

    if (!formData.partner_id) {
      setError("Selecciona una pareja registrada");
      return;
    }

    if (Number(formData.partner_id) === Number(loggedUser.id)) {
      setError("No puedes seleccionarte a ti mismo como pareja");
      return;
    }

    try {
      setError("");
      setMessage("");

      const data = await api(`/api/tournaments/${selectedTournament.id}/join`, {
        method: "POST",
        body: { partner_id: Number(formData.partner_id) },
      });

      setMessage(data.message || "Pareja inscrita correctamente");
      setSelectedTournament(null);

      setFormData({
        partner_id: "",
      });

      getTournaments();
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudo realizar la inscripción");
    }
  };

  const getTournamentBracket = async (tournament) => {
    try {
      setBracketLoading(true);
      setError("");
      setMessage("");
      setSelectedTournament(null);
      setEditingTournament(null);

      const response = await fetch(
        `${backendUrl}/api/tournaments/${tournament.id}/bracket`
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "No se pudo cargar el cuadro");
      }

      setSelectedBracket(data);
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudo cargar el cuadro");
    } finally {
      setBracketLoading(false);
    }
  };

  const handleSetWinner = async (matchId, winnerTeamId) => {
    const loggedUser = getLoggedUser();

    if (!loggedUser) {
      setError("Debes iniciar sesión");
      navigate("/login");
      return;
    }

    if (loggedUser.role !== "admin") {
      setError("Solo el admin puede introducir resultados del torneo");
      return;
    }

    if (!selectedBracket?.tournament?.id) {
      setError("No hay cuadro seleccionado");
      return;
    }

    try {
      setError("");
      setMessage("");

      const data = await api(
        `/api/tournaments/${selectedBracket.tournament.id}/bracket/matches/${matchId}/winner`,
        { method: "PUT", body: { winner_team_id: winnerTeamId } }
      );

      setMessage("Resultado guardado. El ranking se ha actualizado.");

      setSelectedBracket({
        ...selectedBracket,
        rounds: data.bracket.rounds,
        champion: data.bracket.champion,
      });

      getTournaments();
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudo guardar el resultado");
    }
  };

  const handleCloseTournament = async (tournamentId) => {
    const loggedUser = getLoggedUser();

    if (!loggedUser) {
      setError("Debes iniciar sesión");
      navigate("/login");
      return;
    }

    if (loggedUser.role !== "admin") {
      setError("Solo el admin puede cerrar inscripciones");
      return;
    }

    try {
      setWorking(true);
      setError("");
      setMessage("");
      setSelectedTournament(null);
      setSelectedBracket(null);
      setEditingTournament(null);

      const data = await api(`/api/tournaments/${tournamentId}/close`, { method: "PUT" });

      getTournaments();
      // Se enseña el cuadro recién generado
      await getTournamentBracket(data.tournament);
      setMessage("Inscripciones cerradas. Este es el cuadro del torneo.");
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudieron cerrar las inscripciones");
    } finally {
      setConfirming(null);
      setWorking(false);
    }
  };

  const handleReopenTournament = async (tournament) => {
    try {
      setWorking(true);
      setError("");
      setMessage("");
      setSelectedBracket(null);
      await api(`/api/tournaments/${tournament.id}/reopen`, { method: "PUT" });
      setMessage(`Inscripciones abiertas de nuevo en ${tournament.name}. El cuadro se ha borrado.`);
      getTournaments();
    } catch (error) {
      setError(error.message);
    } finally {
      setConfirming(null);
      setWorking(false);
    }
  };

  const handleLeaveTournament = async (tournament) => {
    try {
      setWorking(true);
      setError("");
      setMessage("");
      await api(`/api/tournaments/${tournament.id}/join`, { method: "DELETE" });
      setMessage(`Inscripción anulada en ${tournament.name}.`);
      getTournaments();
    } catch (error) {
      setError(error.message);
    } finally {
      setConfirming(null);
      setWorking(false);
    }
  };

  const loggedUser = getLoggedUser();

  // No se puede elegir a quien ya está inscrito en ese torneo
  const takenIds = new Set((selectedTournament?.player_ids || []).map(Number));
  const availablePartners = users.filter(
    (user) => loggedUser && Number(user.id) !== Number(loggedUser.id) && !takenIds.has(Number(user.id))
  );

  return (
    <div className="pw-page">
      <PageHeader eyebrow="Competición" title="Torneos">
        Inscribe a tu pareja en los próximos torneos del club.
      </PageHeader>
      <div className="container pw-page-body">

      {!loggedUser && (
        <div className="alert alert-warning">Inicia sesión para inscribirte en un torneo.</div>
      )}

      {loading && <p>Cargando torneos...</p>}

      {message && <div className="alert alert-success">{message}</div>}

      {error && <div className="alert alert-danger">{error}</div>}

      {!loading && tournaments.length === 0 && !error && (
        <div className="alert alert-warning">
          Todavía no hay torneos creados.
        </div>
      )}

      {loggedUser?.role === "admin" && (
        <div className="card shadow-sm mb-5">
          <div className="card-body">
            <h3 className="fw-bold mb-3">Crear nuevo torneo</h3>

            <p className="text-muted">
              Solo el admin puede crear torneos. El torneo se crea abierto para
              inscripciones.
            </p>

            <form onSubmit={handleCreateTournament}>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label">Nombre del torneo</label>
                  <input
                    type="text"
                    className="form-control"
                    name="name"
                    placeholder="Ej: Torneo Americano Viernes"
                    value={createTournamentData.name}
                    onChange={handleCreateTournamentChange}
                    required
                  />
                </div>

                <div className="col-md-3">
                  <label className="form-label">Fecha</label>
                  <input
                    type="date"
                    className="form-control"
                    name="date"
                    value={createTournamentData.date}
                    onChange={handleCreateTournamentChange}
                    required
                  />
                </div>

                <div className="col-md-3">
                  <label className="form-label">Precio</label>
                  <input
                    type="number"
                    className="form-control"
                    name="price"
                    value={createTournamentData.price}
                    onChange={handleCreateTournamentChange}
                    required
                  />
                </div>

                <div className="col-md-4">
                  <label className="form-label">Categoría</label>
                  <select
                    className="form-select"
                    name="category"
                    value={createTournamentData.category}
                    onChange={handleCreateTournamentChange}
                    required
                  >
                    <option value="Mixto">Mixto</option>
                    <option value="Masculino">Masculino</option>
                    <option value="Femenino">Femenino</option>
                  </select>
                </div>

                <div className="col-md-4">
                  <label className="form-label">Nivel</label>
                  <select
                    className="form-select"
                    name="level"
                    value={createTournamentData.level}
                    onChange={handleCreateTournamentChange}
                    required
                  >
                    <option value="Iniciación">Iniciación</option>
                    <option value="Intermedio">Intermedio</option>
                    <option value="Avanzado">Avanzado</option>
                    <option value="Competición">Competición</option>
                  </select>
                </div>

                <div className="col-md-4">
                  <label className="form-label">Máximo jugadores</label>
                  <input
                    type="number"
                    className="form-control"
                    name="max_players"
                    min="4"
                    step="2"
                    value={createTournamentData.max_players}
                    onChange={handleCreateTournamentChange}
                    required
                  />
                </div>

                <div className="col-12">
                  <label className="form-label">Descripción</label>
                  <textarea
                    className="form-control"
                    name="description"
                    rows="3"
                    placeholder="Ej: Torneo americano para jugadores de nivel intermedio."
                    value={createTournamentData.description}
                    onChange={handleCreateTournamentChange}
                  />
                </div>
              </div>

              <button className="btn btn-dark mt-4" type="submit">
                Crear torneo
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="row g-4">
        {tournaments.map((tournament) => {
          const registeredPlayers = tournament.registered_players || 0;
          const maxPlayers = tournament.max_players || 0;
          const availablePlaces = maxPlayers - registeredPlayers;
          const isFull = registeredPlayers >= maxPlayers;
          const hasEnoughPlaces = availablePlaces >= 2;
          const isClosed = tournament.status === "closed";
          const canRegister = !isFull && hasEnoughPlaces && !isClosed;
          const isAdmin = loggedUser?.role === "admin";
          const isRegistered = Boolean(
            loggedUser && (tournament.player_ids || []).map(Number).includes(Number(loggedUser.id))
          );
          const confirmFor = confirming?.id === tournament.id ? confirming.type : null;
          const confirmBox = {
            close: {
              title: "¿Cerrar inscripciones?",
              text: `Se genera el cuadro con las ${Math.floor(registeredPlayers / 2)} parejas inscritas, ordenadas por nivel. Podrás reabrirlas mientras no haya resultados.`,
              action: "Cerrar y generar cuadro",
              run: () => handleCloseTournament(tournament.id),
            },
            reopen: {
              title: "¿Reabrir inscripciones?",
              text: "Se borra el cuadro actual y se liberan las pistas que tenía reservadas.",
              action: "Reabrir",
              run: () => handleReopenTournament(tournament),
            },
            delete: {
              title: `¿Eliminar ${tournament.name}?`,
              text: "Se borran el torneo, sus inscripciones y su cuadro. No se puede deshacer.",
              action: "Eliminar torneo",
              danger: true,
              run: () => handleDeleteTournament(tournament),
            },
            leave: {
              title: "¿Anular tu inscripción?",
              text: "Se borra la inscripción de tu pareja y la tuya.",
              action: "Anular inscripción",
              danger: true,
              run: () => handleLeaveTournament(tournament),
            },
          }[confirmFor];

          return (
            <div className="col-md-4" key={tournament.id}>
              <div className="card h-100">
                <div className="card-body p-4 d-flex flex-column">
                  <div className="d-flex align-items-start gap-3 mb-3">
                    <div className="pw-datetile" aria-hidden="true">
                      <span>{tournamentDate(tournament.date, { weekday: "short" })}</span>
                      <strong>{tournamentDate(tournament.date, { day: "numeric" })}</strong>
                      <span>{tournamentDate(tournament.date, { month: "short" })}</span>
                    </div>
                    <div className="min-w-0 flex-grow-1">
                      <div className="d-flex justify-content-between align-items-start gap-2">
                        <h2 className="h5 fw-bold mb-1">{tournament.name}</h2>
                        {isClosed ? (
                          <span className="pw-status pw-status-closed">Cerrado</span>
                        ) : isFull ? (
                          <span className="pw-status pw-status-full">Completo</span>
                        ) : !hasEnoughPlaces ? (
                          <span className="pw-status pw-status-last">Última plaza</span>
                        ) : (
                          <span className="pw-status pw-status-open">Abierto</span>
                        )}
                      </div>
                      <p className="text-muted small mb-0">
                        <span className="visually-hidden">
                          {tournamentDate(tournament.date, { weekday: "long", day: "numeric", month: "long" })} ·{" "}
                        </span>
                        {[tournament.category, tournament.level && `Nivel ${tournament.level}`]
                          .filter(Boolean)
                          .join(" · ") || "Abierto a todos los niveles"}
                      </p>
                    </div>
                  </div>

                  {tournament.description && (
                    <p className="text-muted small mb-3">{tournament.description}</p>
                  )}

                  <div className="pw-places mb-1">
                    <span>
                      {registeredPlayers}/{maxPlayers} jugadores
                    </span>
                    <strong>
                      {new Intl.NumberFormat("es-ES", {
                        style: "currency",
                        currency: "EUR",
                        minimumFractionDigits: 0,
                      }).format(Number(tournament.price || 0))}
                    </strong>
                  </div>
                  <div className="pw-progress mb-3" aria-hidden="true">
                    <span
                      style={{
                        width: `${maxPlayers ? Math.min(100, (registeredPlayers / maxPlayers) * 100) : 0}%`,
                      }}
                    ></span>
                  </div>

                  <div className="mt-auto"></div>
                  {isRegistered && (
                    <p className="small fw-semibold text-success mb-2">Estás inscrito en este torneo</p>
                  )}

                  {confirmBox ? (
                    <div className="pw-confirm" role="alertdialog" aria-label={confirmBox.title}>
                      <p className="fw-semibold mb-1">{confirmBox.title}</p>
                      <p className="small text-muted mb-2">{confirmBox.text}</p>
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className={`btn btn-sm ${confirmBox.danger ? "btn-danger" : "btn-dark"} flex-grow-1`}
                          disabled={working}
                          onClick={confirmBox.run}
                        >
                          {working ? "Un momento…" : confirmBox.action}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-secondary"
                          disabled={working}
                          onClick={() => setConfirming(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {isClosed ? (
                        <button
                          className="btn btn-outline-dark w-100"
                          onClick={() => getTournamentBracket(tournament)}
                        >
                          Ver cuadro
                        </button>
                      ) : isRegistered ? (
                        <button
                          className="btn btn-outline-secondary w-100"
                          onClick={() => setConfirming({ type: "leave", id: tournament.id })}
                        >
                          Anular inscripción
                        </button>
                      ) : (
                        <button
                          className="btn btn-success w-100"
                          disabled={!canRegister}
                          onClick={() => openRegistrationForm(tournament)}
                        >
                          {isFull
                            ? "Completo"
                            : !hasEnoughPlaces
                            ? "No hay plazas para pareja"
                            : "Inscribir pareja"}
                        </button>
                      )}

                      {isAdmin && !isClosed && (
                        registeredPlayers >= 4 ? (
                          <button
                            className="btn btn-dark w-100 mt-2"
                            onClick={() => setConfirming({ type: "close", id: tournament.id })}
                          >
                            Cerrar inscripciones y generar cuadro
                          </button>
                        ) : (
                          <small className="text-muted mt-2 d-block">
                            Para cerrar inscripciones hacen falta al menos 2 parejas.
                          </small>
                        )
                      )}

                      {isAdmin && (
                        <div className="d-flex gap-2 mt-2">
                          {isClosed ? (
                            <button
                              className="btn btn-outline-secondary btn-sm flex-grow-1"
                              onClick={() => setConfirming({ type: "reopen", id: tournament.id })}
                            >
                              Reabrir inscripciones
                            </button>
                          ) : (
                            <button
                              className="btn btn-outline-secondary btn-sm flex-grow-1"
                              onClick={() => openEditTournamentForm(tournament)}
                            >
                              Editar
                            </button>
                          )}
                          <button
                            className="btn btn-outline-danger btn-sm flex-grow-1"
                            onClick={() => setConfirming({ type: "delete", id: tournament.id })}
                          >
                            Eliminar
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div ref={panelRef} className="pw-scroll-anchor"></div>

      {bracketLoading && <p className="mt-4">Cargando cuadro...</p>}

      {selectedBracket && (
        <div className="card shadow-sm mt-5">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <div>
                <h3 className="fw-bold mb-1">
                  Cuadro de {selectedBracket.tournament.name}
                </h3>

                <p className="text-muted mb-0">
                  Parejas ordenadas por nivel; las mejores no se cruzan hasta el final. Total parejas:{" "}
                  {selectedBracket.total_teams}
                </p>

                {selectedBracket.champion && (
                  <div className="alert alert-success mt-3 mb-0">
                    🏆 Campeones:{" "}
                    <strong>{selectedBracket.champion.label}</strong>
                  </div>
                )}
              </div>

              <button
                className="btn btn-outline-secondary btn-sm"
                onClick={() => setSelectedBracket(null)}
              >
                Cerrar
              </button>
            </div>

            {!selectedBracket.rounds || selectedBracket.rounds.length === 0 ? (
              <div className="alert alert-warning">
                No hay cuadro generado para este torneo.
              </div>
            ) : (
              <div
                className="d-flex gap-4 overflow-auto pb-3"
                style={{ alignItems: "flex-start" }}
              >
                {selectedBracket.rounds.map((round, roundIndex) => (
                  <div key={roundIndex} style={{ minWidth: "260px" }}>
                    <div className="text-center fw-bold mb-3 bg-dark text-white py-2 rounded">
                      {round.name}
                    </div>

                    <div className="d-flex flex-column gap-3">
                      {round.matches.map((match, matchIndex) => (
                        <div
                          key={match.match_id || matchIndex}
                          className="border rounded p-2 bg-light shadow-sm"
                        >
                          <div className="small text-muted mb-2">
                            Partido {matchIndex + 1}
                            {match.schedule && (
                              <strong className="ms-1 text-body">
                                · {match.schedule.court_name}, {match.schedule.start_time}
                              </strong>
                            )}
                          </div>

                          <div
                            className={
                              match.team_1 && match.winner?.team_id === match.team_1.team_id
                                ? "border border-success rounded p-2 mb-2 bg-white"
                                : "border rounded p-2 mb-2 bg-white"
                            }
                          >
                            {match.team_1 ? (
                              match.team_1.status === "bye" ? (
                                <div className="text-muted">BYE</div>
                              ) : (
                                <>
                                  <div>{match.team_1.player_1}</div>
                                  <div>{match.team_1.player_2}</div>

                                  {loggedUser?.role === "admin" &&
                                    match.winner?.team_id !== match.team_1.team_id &&
                                    match.team_2 &&
                                    match.team_2.status !== "bye" && (
                                      <button
                                        type="button"
                                        className="btn btn-success btn-sm mt-2"
                                        onClick={() =>
                                          handleSetWinner(
                                            match.match_id,
                                            match.team_1.team_id
                                          )
                                        }
                                      >
                                        {match.winner ? "Corregir: gana esta" : "Gana esta pareja"}
                                      </button>
                                    )}

                                  {match.winner?.team_id ===
                                    match.team_1.team_id && (
                                    <div className="badge bg-success mt-2">
                                      Ganador
                                    </div>
                                  )}
                                </>
                              )
                            ) : (
                              <div className="text-muted">Pendiente</div>
                            )}
                          </div>

                          <div
                            className={
                              match.team_2 && match.winner?.team_id === match.team_2.team_id
                                ? "border border-success rounded p-2 bg-white"
                                : "border rounded p-2 bg-white"
                            }
                          >
                            {match.team_2 ? (
                              match.team_2.status === "bye" ? (
                                <div className="text-muted">BYE</div>
                              ) : (
                                <>
                                  <div>{match.team_2.player_1}</div>
                                  <div>{match.team_2.player_2}</div>

                                  {loggedUser?.role === "admin" &&
                                    match.winner?.team_id !== match.team_2.team_id &&
                                    match.team_1 &&
                                    match.team_1.status !== "bye" && (
                                      <button
                                        type="button"
                                        className="btn btn-success btn-sm mt-2"
                                        onClick={() =>
                                          handleSetWinner(
                                            match.match_id,
                                            match.team_2.team_id
                                          )
                                        }
                                      >
                                        {match.winner ? "Corregir: gana esta" : "Gana esta pareja"}
                                      </button>
                                    )}

                                  {match.winner?.team_id ===
                                    match.team_2.team_id && (
                                    <div className="badge bg-success mt-2">
                                      Ganador
                                    </div>
                                  )}
                                </>
                              )
                            ) : (
                              <div className="text-muted">Pendiente</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="text-muted small mt-3 mb-0">
              Cada resultado cuenta en el ranking del club. Un resultado se puede corregir
              mientras la siguiente ronda no tenga ganador.
            </p>
          </div>
        </div>
      )}

      {editingTournament && (
        <div className="card shadow-sm mt-5">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <div>
                <h3 className="fw-bold mb-1">
                  Editar torneo: {editingTournament.name}
                </h3>
                <p className="text-muted mb-0">
                  Solo se pueden editar torneos abiertos.
                </p>
              </div>

              <button
                className="btn btn-outline-secondary btn-sm"
                onClick={closeEditTournamentForm}
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleUpdateTournament}>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label">Nombre del torneo</label>
                  <input
                    type="text"
                    className="form-control"
                    name="name"
                    value={editTournamentData.name}
                    onChange={handleEditTournamentChange}
                    required
                  />
                </div>

                <div className="col-md-3">
                  <label className="form-label">Fecha</label>
                  <input
                    type="date"
                    className="form-control"
                    name="date"
                    value={editTournamentData.date}
                    onChange={handleEditTournamentChange}
                    required
                  />
                </div>

                <div className="col-md-3">
                  <label className="form-label">Precio</label>
                  <input
                    type="number"
                    className="form-control"
                    name="price"
                    value={editTournamentData.price}
                    onChange={handleEditTournamentChange}
                    required
                  />
                </div>

                <div className="col-md-4">
                  <label className="form-label">Categoría</label>
                  <select
                    className="form-select"
                    name="category"
                    value={editTournamentData.category}
                    onChange={handleEditTournamentChange}
                    required
                  >
                    <option value="Mixto">Mixto</option>
                    <option value="Masculino">Masculino</option>
                    <option value="Femenino">Femenino</option>
                  </select>
                </div>

                <div className="col-md-4">
                  <label className="form-label">Nivel</label>
                  <select
                    className="form-select"
                    name="level"
                    value={editTournamentData.level}
                    onChange={handleEditTournamentChange}
                    required
                  >
                    <option value="Iniciación">Iniciación</option>
                    <option value="Intermedio">Intermedio</option>
                    <option value="Avanzado">Avanzado</option>
                    <option value="Competición">Competición</option>
                  </select>
                </div>

                <div className="col-md-4">
                  <label className="form-label">Máximo jugadores</label>
                  <input
                    type="number"
                    className="form-control"
                    name="max_players"
                    min="4"
                    step="2"
                    value={editTournamentData.max_players}
                    onChange={handleEditTournamentChange}
                    required
                  />
                </div>

                <div className="col-12">
                  <label className="form-label">Descripción</label>
                  <textarea
                    className="form-control"
                    name="description"
                    rows="3"
                    value={editTournamentData.description}
                    onChange={handleEditTournamentChange}
                  />
                </div>
              </div>

              <button className="btn btn-primary mt-4" type="submit">
                Guardar cambios
              </button>
            </form>
          </div>
        </div>
      )}

      {selectedTournament && (
        <div className="card shadow-sm mt-5">
          <div className="card-body">
            <div className="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
              <div>
                <h3 className="fw-bold mb-1">
                  Inscripción a {selectedTournament.name}
                </h3>

                <p className="text-muted mb-0">
                  Selecciona una pareja que ya esté registrada en la app.
                </p>
              </div>

              <button
                className="btn btn-outline-secondary btn-sm"
                onClick={closeRegistrationForm}
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleTournamentRegistration}>
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label">Jugador 1</label>
                  <input
                    type="text"
                    className="form-control"
                    value={loggedUser?.name || loggedUser?.email || ""}
                    disabled
                  />
                </div>

                <div className="col-md-6">
                  <label className="form-label">Jugador 2 / Pareja</label>
                  <select
                    className="form-select"
                    name="partner_id"
                    value={formData.partner_id}
                    onChange={handleChange}
                    required
                    disabled={usersLoading}
                  >
                    <option value="">
                      {usersLoading
                        ? "Cargando usuarios..."
                        : "Selecciona una pareja registrada"}
                    </option>

                    {availablePartners.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name || user.email}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-md-4">
                  <label className="form-label">Torneo</label>
                  <input
                    type="text"
                    className="form-control"
                    value={selectedTournament.name}
                    disabled
                  />
                </div>

                <div className="col-md-4">
                  <label className="form-label">Fecha</label>
                  <input
                    type="text"
                    className="form-control"
                    value={selectedTournament.date}
                    disabled
                  />
                </div>

                <div className="col-md-4">
                  <label className="form-label">Precio</label>
                  <input
                    type="text"
                    className="form-control"
                    value={`${selectedTournament.price} €`}
                    disabled
                  />
                </div>
              </div>

              <button className="btn btn-success mt-4" type="submit">
                Confirmar inscripción de pareja
              </button>
            </form>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
