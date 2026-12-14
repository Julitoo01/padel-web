import { useEffect, useState } from "react";
import { PageHeader } from "../components/PageHeader";
import { Link } from "react-router-dom";
import { api, getUser } from "../session";
import { EmptyState, ErrorState, Loading } from "../components/Status";
import { usePageTitle } from "../hooks/usePageTitle";

export const Ranking = () => {
  usePageTitle("Ranking del club");
  const [ranking, setRanking] = useState([]);
  const [users, setUsers] = useState([]);

  const [matchForm, setMatchForm] = useState({
    team1_drive_id: "",
    team1_left_id: "",
    team2_drive_id: "",
    team2_left_id: "",
    set1_team1: "",
    set1_team2: "",
    set2_team1: "",
    set2_team2: "",
    set3_team1: "",
    set3_team2: "",
  });

  const [loading, setLoading] = useState(true);
  const [usersLoading, setUsersLoading] = useState(false);
  const [showMatchForm, setShowMatchForm] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";

  const loggedUser = getUser();
  const [confirmReset, setConfirmReset] = useState(false);

  const [loadError, setLoadError] = useState("");

  const getRanking = async () => {
    try {
      setLoading(true);
      setError("");

      setLoadError("");
      const data = await api("/api/ranking", { auth: false });
      setRanking(data);
    } catch (error) {
      setLoadError(error.message || "No se pudo cargar el ranking");
    } finally {
      setLoading(false);
    }
  };

  // Lista de jugadores para el formulario de resultado (solo con sesión)
  const getUsers = async () => {
    if (!getUser()) return;
    try {
      setUsersLoading(true);
      setUsers(await api("/api/users"));
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudieron cargar los usuarios");
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    getRanking();
    getUsers();
  }, []);

  const handleMatchFormChange = (event) => {
    const { name, value } = event.target;

    setMatchForm({
      ...matchForm,
      [name]: value,
    });
  };

  const resetMatchForm = () => {
    setMatchForm({
      team1_drive_id: "",
      team1_left_id: "",
      team2_drive_id: "",
      team2_left_id: "",
      set1_team1: "",
      set1_team2: "",
      set2_team1: "",
      set2_team2: "",
      set3_team1: "",
      set3_team2: "",
    });
  };

  const handleSubmitMatchResult = async (event) => {
    event.preventDefault();

    if (!loggedUser) {
      setError("Debes iniciar sesión para subir un resultado");
      return;
    }

    const playerIds = [
      matchForm.team1_drive_id,
      matchForm.team1_left_id,
      matchForm.team2_drive_id,
      matchForm.team2_left_id,
    ];

    if (playerIds.some((id) => !id)) {
      setError("Selecciona los 4 jugadores del partido");
      return;
    }

    if (new Set(playerIds).size !== 4) {
      setError("No puedes repetir jugadores en el mismo partido");
      return;
    }

    if (!playerIds.includes(String(loggedUser.id))) {
      setError("Solo puedes subir resultados de partidos en los que participas");
      return;
    }

    if (
      matchForm.set1_team1 === "" ||
      matchForm.set1_team2 === "" ||
      matchForm.set2_team1 === "" ||
      matchForm.set2_team2 === ""
    ) {
      setError("Rellena los resultados del Set 1 y Set 2");
      return;
    }

    try {
      setError("");
      setMessage("");

      await api("/api/matches/result", {
        method: "POST",
        body: {
          team1_drive_id: Number(matchForm.team1_drive_id),
          team1_left_id: Number(matchForm.team1_left_id),
          team2_drive_id: Number(matchForm.team2_drive_id),
          team2_left_id: Number(matchForm.team2_left_id),
          set1_team1: Number(matchForm.set1_team1),
          set1_team2: Number(matchForm.set1_team2),
          set2_team1: Number(matchForm.set2_team1),
          set2_team2: Number(matchForm.set2_team2),
          set3_team1:
            matchForm.set3_team1 === "" ? null : Number(matchForm.set3_team1),
          set3_team2:
            matchForm.set3_team2 === "" ? null : Number(matchForm.set3_team2),
        },
      });

      setMessage("Resultado subido correctamente");
      resetMatchForm();
      setShowMatchForm(false);
      getRanking();
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudo subir el resultado");
    }
  };

  const handleResetRanking = async () => {
    if (!loggedUser) {
      setError("Debes iniciar sesión");
      return;
    }

    if (loggedUser.role !== "admin") {
      setError("Solo el admin puede resetear el ranking");
      return;
    }

    try {
      setError("");
      setMessage("");
      setConfirmReset(false);

      await api("/api/ranking/reset", { method: "POST", body: {} });

      setMessage("Ranking reseteado correctamente");
      getRanking();
    } catch (error) {
      console.error(error);
      setError(error.message || "No se pudo resetear el ranking");
    }
  };

  let eligiblePosition = 0;

  const rankingWithPositions = ranking.map((player) => {
    if (player.is_eligible) {
      eligiblePosition += 1;

      return {
        ...player,
        position: eligiblePosition,
      };
    }

    return {
      ...player,
      position: null,
    };
  });

  return (
    <div className="pw-page">
      <PageHeader
        eyebrow="Competición"
        title="Ranking"
        actions={
          <>
            {loggedUser && (
              <button
                data-tour="ranking-upload"
                className={showMatchForm ? "btn pw-btn-ghost" : "btn btn-success"}
                onClick={() => {
                  setShowMatchForm(!showMatchForm);
                  setError("");
                  setMessage("");
                }}
              >
                {showMatchForm ? "Cerrar formulario" : "Subir resultado"}
              </button>
            )}
            {loggedUser?.role === "admin" && (
              <button className="btn pw-btn-ghost" onClick={() => setConfirmReset(true)}>
                Resetear ranking
              </button>
            )}
          </>
        }
      >
        Ordenado por porcentaje de victorias. Se entra en la clasificación a partir de 5 partidos.
      </PageHeader>
      <div className="container pw-page-body">
      {!loggedUser && (
        <div className="alert alert-info pw-alert-soft">
          Para subir el resultado de un partido, <Link to="/login">entra</Link> o{" "}
          <Link to="/register">crea una cuenta</Link>.
        </div>
      )}

      {confirmReset && (
        <div className="alert alert-warning d-flex flex-wrap align-items-center gap-2">
          <span className="me-auto">
            ¿Resetear el ranking? Se ponen a cero los partidos, victorias y derrotas de todos los jugadores.
          </span>
          <button className="btn btn-sm btn-danger" onClick={handleResetRanking}>Resetear</button>
          <button className="btn btn-sm btn-outline-secondary" onClick={() => setConfirmReset(false)}>Cancelar</button>
        </div>
      )}

      {message && <div className="alert alert-success">{message}</div>}

      {error && <div className="alert alert-danger">{error}</div>}

      {loggedUser && showMatchForm && (
        <div className="mb-5">
          {(
            <div className="card shadow-sm">
              <div className="card-body">
                <h3 className="fw-bold mb-3">Subir resultado de ranking</h3>

                <p className="text-muted">
                  Solo puedes subir resultados de partidos en los que tú
                  participas. El ranking se calcula por porcentaje de victorias.
                </p>

                <form onSubmit={handleSubmitMatchResult}>
                  <div className="row g-3">
                    <div className="col-12">
                      <h5 className="fw-bold">Equipo 1</h5>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label">Drive player</label>
                      <select
                        className="form-select"
                        name="team1_drive_id"
                        value={matchForm.team1_drive_id}
                        onChange={handleMatchFormChange}
                        required
                        disabled={usersLoading}
                      >
                        <option value="">Selecciona jugador</option>
                        {users.map((user) => (
                          <option key={user.id} value={user.id}>
                            {user.name || user.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label">Left player</label>
                      <select
                        className="form-select"
                        name="team1_left_id"
                        value={matchForm.team1_left_id}
                        onChange={handleMatchFormChange}
                        required
                        disabled={usersLoading}
                      >
                        <option value="">Selecciona jugador</option>
                        {users.map((user) => (
                          <option key={user.id} value={user.id}>
                            {user.name || user.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-12 mt-4">
                      <h5 className="fw-bold">Equipo 2</h5>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label">Drive player</label>
                      <select
                        className="form-select"
                        name="team2_drive_id"
                        value={matchForm.team2_drive_id}
                        onChange={handleMatchFormChange}
                        required
                        disabled={usersLoading}
                      >
                        <option value="">Selecciona jugador</option>
                        {users.map((user) => (
                          <option key={user.id} value={user.id}>
                            {user.name || user.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-6">
                      <label className="form-label">Left player</label>
                      <select
                        className="form-select"
                        name="team2_left_id"
                        value={matchForm.team2_left_id}
                        onChange={handleMatchFormChange}
                        required
                        disabled={usersLoading}
                      >
                        <option value="">Selecciona jugador</option>
                        {users.map((user) => (
                          <option key={user.id} value={user.id}>
                            {user.name || user.email}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-12 mt-4">
                      <h5 className="fw-bold">Resultado</h5>
                    </div>

                    <div className="col-md-4">
                      <label className="form-label">Set 1 - Equipo 1</label>
                      <input
                        type="number"
                        className="form-control"
                        name="set1_team1"
                        min="0"
                        value={matchForm.set1_team1}
                        onChange={handleMatchFormChange}
                        required
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label">Set 1 - Equipo 2</label>
                      <input
                        type="number"
                        className="form-control"
                        name="set1_team2"
                        min="0"
                        value={matchForm.set1_team2}
                        onChange={handleMatchFormChange}
                        required
                      />
                    </div>

                    <div className="col-md-4"></div>

                    <div className="col-md-4">
                      <label className="form-label">Set 2 - Equipo 1</label>
                      <input
                        type="number"
                        className="form-control"
                        name="set2_team1"
                        min="0"
                        value={matchForm.set2_team1}
                        onChange={handleMatchFormChange}
                        required
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label">Set 2 - Equipo 2</label>
                      <input
                        type="number"
                        className="form-control"
                        name="set2_team2"
                        min="0"
                        value={matchForm.set2_team2}
                        onChange={handleMatchFormChange}
                        required
                      />
                    </div>

                    <div className="col-md-4"></div>

                    <div className="col-md-4">
                      <label className="form-label">Set 3 - Equipo 1</label>
                      <input
                        type="number"
                        className="form-control"
                        name="set3_team1"
                        min="0"
                        value={matchForm.set3_team1}
                        onChange={handleMatchFormChange}
                        placeholder="Opcional"
                      />
                    </div>

                    <div className="col-md-4">
                      <label className="form-label">Set 3 - Equipo 2</label>
                      <input
                        type="number"
                        className="form-control"
                        name="set3_team2"
                        min="0"
                        value={matchForm.set3_team2}
                        onChange={handleMatchFormChange}
                        placeholder="Opcional"
                      />
                    </div>
                  </div>

                  <button className="btn btn-success mt-4" type="submit">
                    Confirmar resultado
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {loadError && <ErrorState message={loadError} onRetry={getRanking} />}

      {loading && <Loading text="Cargando ranking…" />}

      {!loading && !loadError && ranking.length === 0 && (
        <EmptyState icon="fa-ranking-star" title="El ranking empieza con el primer partido">
          Sube el resultado de tus partidos y aparecerás en la clasificación del club.
        </EmptyState>
      )}

      {!loading && ranking.length > 0 && (
        <div className="card">
          <div className="table-responsive">
            <table className="table align-middle mb-0 pw-table">
              <thead>
                <tr>
                  <th>Posición</th>
                  <th>Jugador</th>
                  <th className="text-end">Partidos</th>
                  <th className="text-end">Victorias</th>
                  <th className="text-end">Derrotas</th>
                  <th className="text-end">% victorias</th>
                  <th>Estado</th>
                </tr>
              </thead>

              <tbody>
                {rankingWithPositions.map((player) => {
                  const isCurrentUser =
                    loggedUser &&
                    Number(loggedUser.id) === Number(player.user_id);

                  return (
                    <tr
                      key={player.id}
                      className={isCurrentUser ? "pw-row-me" : ""}
                    >
                      <td>
                        {player.is_eligible ? (
                          <>
                            <span className={`pw-pos ${player.position <= 3 ? "pw-pos-top" : ""}`}>
                              {player.position}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted">–</span>
                        )}
                      </td>

                      <td>
                        {player.player}
                        {isCurrentUser && (
                          <span className="pw-tag ms-2">Tú</span>
                        )}
                      </td>

                      <td className="text-end">{player.matches_played}</td>

                      <td className="text-end">{player.wins}</td>

                      <td className="text-end">{player.losses}</td>

                      <td className="text-end fw-semibold">
                        {player.matches_played > 0
                          ? `${player.win_ratio}%`
                          : "0%"}
                      </td>

                      <td>
                        {player.is_eligible ? (
                          <span className="pw-status pw-status-open">Clasificado</span>
                        ) : (
                          <span className="text-muted small">
                            {5 - player.matches_played === 1 ? "Falta 1 partido" : `Faltan ${Math.max(0, 5 - player.matches_played)} partidos`}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
