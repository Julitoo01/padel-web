import { useEffect, useRef, useState } from "react";
import { PageHeader } from "../components/PageHeader";
import { useNavigate } from "react-router-dom";
import { api, getUser } from "../session";

const formatEuros = (value) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value || 0));

const tournamentDate = (date, options) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("es-ES", options).replace(".", "");

// Ganador según el marcador (igual que el servidor): 1, 2 o null si aún no está decidido
const scoreWinner = (sets) => {
  const won = [0, 0];
  sets.forEach(([a, b]) => {
    if (a === "" || b === "" || Number(a) === Number(b)) return;
    won[Number(a) > Number(b) ? 0 : 1] += 1;
  });
  if (won[0] >= 2) return 1;
  if (won[1] >= 2) return 2;
  return null;
};

const emptySets = () => [["", ""], ["", ""], ["", ""]];

const MatchCard = ({ match, number, canEdit, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [sets, setSets] = useState(emptySets);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const t1 = match.team_1;
  const t2 = match.team_2;
  const hasBye = t1?.status === "bye" || t2?.status === "bye";
  const playable = Boolean(t1 && t2 && !hasBye);
  const score = match.score || [];

  const open = () => {
    const current = emptySets();
    score.forEach(([a, b], i) => { current[i] = [String(a), String(b)]; });
    setSets(current);
    setError("");
    setEditing(true);
  };

  const change = (setIndex, side, value) => {
    const clean = value.replace(/\D/g, "").slice(0, 2);
    setSets((prev) => prev.map((pair, i) => (i === setIndex ? pair.map((v, s) => (s === side ? clean : v)) : pair)));
  };

  const filled = sets.filter(([a, b]) => a !== "" || b !== "");
  const preview = scoreWinner(filled);
  const needsThird = scoreWinner(sets.slice(0, 2)) === null && sets[0][0] !== "" && sets[1][0] !== "";

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await onSave(match.match_id, filled.map(([a, b]) => [Number(a), Number(b)]));
      setEditing(false);
    } catch (err) {
      setError(err.message || "No se pudo guardar el resultado");
    } finally {
      setSaving(false);
    }
  };

  const isWinner = (team) => Boolean(team && match.winner && match.winner.team_id === team.team_id);

  const row = (team, side) => (
    <div className={`pw-match-team${isWinner(team) ? " is-winner" : ""}${match.winner && !isWinner(team) && playable ? " is-loser" : ""}`}>
      <div className="pw-match-names">
        {!team ? (
          <span className="text-muted">Por decidir</span>
        ) : team.status === "bye" ? (
          <span className="text-muted">Sin rival</span>
        ) : (
          <>
            <span>{team.player_1}</span>
            <span>{team.player_2}</span>
          </>
        )}
      </div>
      {score.length > 0 && (
        <div className="pw-match-score" aria-label="Juegos por set">
          {score.map((pair, i) => (
            <span key={i} className={pair[side] > pair[1 - side] ? "is-set-won" : ""}>{pair[side]}</span>
          ))}
        </div>
      )}
      {isWinner(team) && !score.length && hasBye && <span className="pw-match-tag">Pasa directa</span>}
    </div>
  );

  return (
    <div className="pw-match">
      <div className="pw-match-head">
        <span>Partido {number}</span>
        {match.schedule && <strong>{match.schedule.court_name} · {match.schedule.start_time}</strong>}
      </div>

      {row(t1, 0)}
      {row(t2, 1)}

      {editing ? (
        <form className="pw-score-form" onSubmit={save}>
          <div className="pw-score-grid" role="group" aria-label="Juegos de cada set">
            <span></span>
            {[1, 2, 3].map((n) => (
              <span key={n} className="pw-score-label">{n === 3 ? "Set 3" : `Set ${n}`}</span>
            ))}
            {[0, 1].map((side) => (
              <div key={side} className="pw-score-row">
                <span className="pw-score-team">{(side === 0 ? t1 : t2).player_1.split(" ")[0]} / {(side === 0 ? t1 : t2).player_2.split(" ")[0]}</span>
                {sets.map((pair, i) => (
                  <input
                    key={i}
                    className="form-control form-control-sm"
                    inputMode="numeric"
                    aria-label={`Set ${i + 1}, ${side === 0 ? "pareja de arriba" : "pareja de abajo"}`}
                    placeholder={i === 2 && !needsThird ? "–" : ""}
                    value={pair[side]}
                    onChange={(e) => change(i, side, e.target.value)}
                  />
                ))}
              </div>
            ))}
          </div>
          <p className="small mb-2 mt-2">
            {preview
              ? <>Gana <strong>{(preview === 1 ? t1 : t2).label}</strong></>
              : needsThird
              ? "Un set cada pareja: escribe el tercero (puede ser súper tie-break, 10-8)."
              : "Escribe los juegos de cada set, por ejemplo 6-4 y 7-5."}
          </p>
          {error && <div className="alert alert-danger py-1 px-2 small mb-2">{error}</div>}
          <div className="d-flex gap-2">
            <button type="submit" className="btn btn-dark btn-sm flex-grow-1" disabled={saving || !preview}>
              {saving ? "Guardando…" : "Guardar resultado"}
            </button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setEditing(false)} disabled={saving}>
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        canEdit && playable && (
          <button type="button" className={`btn btn-sm w-100 mt-2 ${match.winner ? "btn-outline-secondary" : "btn-success"}`} onClick={open}>
            {match.winner ? "Corregir resultado" : "Poner resultado"}
          </button>
        )
      )}
    </div>
  );
};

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
  // La inscripción se paga online (Stripe) antes de quedar confirmada
  const [paymentsEnabled, setPaymentsEnabled] = useState(null);
  const [paying, setPaying] = useState(false);
  const clubPhone = import.meta.env.VITE_CLUB_PHONE || "";

  useEffect(() => {
    fetch(`${backendUrl}/api/payments/config`)
      .then((response) => (response.ok ? response.json() : { enabled: true }))
      .then((data) => setPaymentsEnabled(data.enabled !== false))
      .catch(() => setPaymentsEnabled(true));
  }, [backendUrl]);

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

      setPaying(true);
      const data = await api(`/api/tournaments/${selectedTournament.id}/join`, {
        method: "POST",
        body: { partner_id: Number(formData.partner_id) },
      });

      // Sin pago no hay plaza: se va a pagar y vuelve a /payment-success
      if (data.checkout_url) {
        if (data.checkout_url.startsWith("/")) navigate(data.checkout_url);
        else window.location.assign(data.checkout_url);
        return;
      }

      setPaying(false);
      setMessage(data.message || "Pareja inscrita correctamente");
      setSelectedTournament(null);

      setFormData({
        partner_id: "",
      });

      getTournaments();
    } catch (error) {
      console.error(error);
      setPaying(false);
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

  // Guarda el marcador; el servidor decide el ganador y lo pasa a la siguiente ronda.
  // Lanza el error para que la tarjeta del partido lo enseñe en su sitio.
  const handleSaveScore = async (matchId, sets) => {
    const data = await api(
      `/api/tournaments/${selectedBracket.tournament.id}/bracket/matches/${matchId}/winner`,
      { method: "PUT", body: { sets } }
    );

    setSelectedBracket((current) => ({
      ...current,
      rounds: data.bracket.rounds,
      champion: data.bracket.champion,
    }));
    setError("");
    setMessage(
      data.bracket.champion
        ? `Final guardada. Campeones: ${data.bracket.champion.label}.`
        : "Resultado guardado. El ganador pasa a la siguiente ronda y cuenta en el ranking."
    );
    getTournaments();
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
  const pairPrice = Number(selectedTournament?.price || 0) * 2;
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
          // Las plazas que alguien está pagando también están ocupadas
          const heldPlayers = registeredPlayers + (tournament.pending_players || 0);
          const availablePlaces = maxPlayers - heldPlayers;
          const isFull = heldPlayers >= maxPlayers;
          const hasEnoughPlaces = availablePlaces >= 2;
          const isClosed = tournament.status === "closed";
          const canRegister = !isFull && hasEnoughPlaces && !isClosed;
          const isAdmin = loggedUser?.role === "admin";
          const isRegistered = Boolean(
            loggedUser && (tournament.player_ids || []).map(Number).includes(Number(loggedUser.id))
          );
          const isPendingPayment = Boolean(
            loggedUser && (tournament.pending_player_ids || []).map(Number).includes(Number(loggedUser.id))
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
              title: isPendingPayment ? "¿Descartar el pago pendiente?" : "¿Anular tu inscripción?",
              text: isPendingPayment
                ? "Se libera la plaza y no se cobra nada. Podéis volver a inscribiros después."
                : "Se borra la inscripción de tu pareja y la tuya.",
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
                      {Number(tournament.price || 0) > 0 && (
                        <small className="fw-normal text-muted"> / jugador</small>
                      )}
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
                  {isPendingPayment ? (
                    <p className="small fw-semibold text-warning-emphasis mb-2">
                      Pago pendiente: la plaza no está confirmada hasta que se pague
                    </p>
                  ) : isRegistered && (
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
                      ) : isPendingPayment ? (
                        <button
                          className="btn btn-outline-secondary w-100"
                          onClick={() => setConfirming({ type: "leave", id: tournament.id })}
                        >
                          Descartar pago pendiente
                        </button>
                      ) : isRegistered ? (
                        isAdmin ? (
                          <button
                            className="btn btn-outline-secondary w-100"
                            onClick={() => setConfirming({ type: "leave", id: tournament.id })}
                          >
                            Anular inscripción
                          </button>
                        ) : (
                          <p className="small text-muted mb-0">
                            Inscripción pagada. Para anularla, llama al club.
                          </p>
                        )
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
                  <div key={roundIndex} style={{ minWidth: "280px" }}>
                    <div className="text-center fw-bold mb-3 bg-dark text-white py-2 rounded">
                      {round.name}
                    </div>

                    <div className="d-flex flex-column gap-3">
                      {round.matches.map((match, matchIndex) => (
                        <MatchCard
                          key={match.match_id || matchIndex}
                          match={match}
                          number={matchIndex + 1}
                          canEdit={
                            loggedUser?.role === "admin" &&
                            !selectedBracket.rounds[roundIndex + 1]?.matches[Math.floor(matchIndex / 2)]?.winner
                          }
                          onSave={handleSaveScore}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <p className="text-muted small mt-3 mb-0">
              Escribe los juegos de cada set y el ganador pasa solo a la siguiente ronda.
              Cada partido cuenta en el ranking. Un resultado se puede corregir mientras
              la siguiente ronda no se haya jugado.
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
                  Selecciona una pareja que ya esté registrada en la app. La plaza solo
                  queda confirmada cuando se paga la inscripción de los dos.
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
                  <label className="form-label">Total pareja</label>
                  <input
                    type="text"
                    className="form-control"
                    value={`${formatEuros(pairPrice)} (${formatEuros(selectedTournament.price)} por jugador)`}
                    disabled
                  />
                </div>
              </div>

              {pairPrice > 0 && loggedUser?.role !== "admin" && paymentsEnabled === false ? (
                <div className="mt-4">
                  <p className="text-muted small mb-2">
                    La inscripción online todavía no está activa. Para inscribiros, llama al club.
                  </p>
                  {clubPhone ? (
                    <a className="btn btn-success" href={`tel:${clubPhone.replace(/\s+/g, "")}`}>
                      Llamar al club · {clubPhone}
                    </a>
                  ) : (
                    <button className="btn btn-success" type="button" disabled>
                      Inscripción en recepción
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <button
                    className="btn btn-success mt-4"
                    type="submit"
                    disabled={paying || (pairPrice > 0 && paymentsEnabled === null)}
                  >
                    {paying
                      ? "Abriendo el pago…"
                      : pairPrice > 0 && loggedUser?.role !== "admin"
                      ? `Pagar e inscribir pareja · ${formatEuros(pairPrice)}`
                      : "Confirmar inscripción de pareja"}
                  </button>
                  {pairPrice > 0 && loggedUser?.role !== "admin" && (
                    <p className="text-muted small mt-2 mb-0">
                      Pagas las dos plazas. Si no completas el pago, la pareja no queda inscrita
                      ni aparece en el cuadro.
                    </p>
                  )}
                  {pairPrice > 0 && loggedUser?.role === "admin" && (
                    <p className="text-muted small mt-2 mb-0">
                      Como club, la pareja queda inscrita directamente y paga en recepción.
                    </p>
                  )}
                </>
              )}
            </form>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
