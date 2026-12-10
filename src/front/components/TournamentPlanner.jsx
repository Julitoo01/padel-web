import { useState } from "react";
import { Link } from "react-router-dom";

const START_TIMES = ["16:00", "16:30", "17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "20:00", "21:00", "22:00"];
const LEVEL_NAMES = { 1: "Iniciación", 2: "Intermedio", 3: "Avanzado", 4: "Competición" };

const levelText = (level) => {
  if (level === null || level === undefined) return "Sin nivel";
  if (LEVEL_NAMES[level]) return LEVEL_NAMES[level];
  return `Nivel ${String(level).replace(".", ",")}`;
};

const teamText = (team, fallback) => {
  if (!team) return fallback;
  if (team.status === "bye") return "Pasa directo";
  return team.label;
};

// Cuadro por niveles + pista y hora de cada partido, dentro del panel del club
export const TournamentPlanner = ({ tournaments, courts, post }) => {
  const [form, setForm] = useState({
    id: tournaments[0] ? String(tournaments[0].id) : "",
    start_time: "18:00",
    match_minutes: 60,
    rest_minutes: 30,
    court_ids: courts.map((c) => c.id),
  });
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const update = (changes) => {
    setForm({ ...form, ...changes });
    setPlan(null);
    setSaved(false);
    setError("");
  };

  const toggleCourt = (id) =>
    update({ court_ids: form.court_ids.includes(id) ? form.court_ids.filter((c) => c !== id) : [...form.court_ids, id].sort((a, b) => a - b) });

  const request = async (save) => {
    setBusy(save ? "save" : "plan");
    setError("");
    try {
      const result = await post(`/api/club/tournaments/${form.id}/plan`, { ...form, save });
      setPlan(result);
      setSaved(Boolean(result.saved));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  if (tournaments.length === 0) {
    return <p className="mb-0">No hay torneos próximos. <Link to="/tournaments">Crear uno</Link>.</p>;
  }

  const tournament = tournaments.find((t) => String(t.id) === form.id);

  // Nombre de un partido que aún no tiene parejas: "Ganador del partido 2 de cuartos"
  const feederText = (roundIndex, matchIndex, side) => {
    if (roundIndex === 0) return "Por decidir";
    const prev = plan.bracket.rounds[roundIndex - 1];
    return `Ganador del partido ${matchIndex * 2 + side} de ${prev.name.toLowerCase()}`;
  };

  return (
    <div className="pw-planner">
      <div className="pw-planner-form">
        <label className="form-label small mb-1" htmlFor="planner-tournament">Torneo</label>
        <select id="planner-tournament" className="form-select form-select-sm" value={form.id} onChange={(e) => update({ id: e.target.value })}>
          {tournaments.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} · {new Date(`${t.date}T12:00:00`).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" })}
            </option>
          ))}
        </select>

        <div className="pw-planner-row">
          <div>
            <label className="form-label small mb-1" htmlFor="planner-start">Empieza a las</label>
            <select id="planner-start" className="form-select form-select-sm" value={form.start_time} onChange={(e) => update({ start_time: e.target.value })}>
              {START_TIMES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <span className="form-label small mb-1 d-block">Partidos de</span>
            <div className="pw-duration" role="group" aria-label="Duración de cada partido">
              {[60, 90].map((m) => (
                <button key={m} type="button" className={form.match_minutes === m ? "is-active" : ""} aria-pressed={form.match_minutes === m} onClick={() => update({ match_minutes: m })}>
                  {m === 60 ? "1 hora" : "1h 30min"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="form-label small mb-1 d-block">Descanso entre rondas</span>
            <div className="pw-duration" role="group" aria-label="Descanso entre rondas">
              {[0, 30, 60].map((m) => (
                <button key={m} type="button" className={form.rest_minutes === m ? "is-active" : ""} aria-pressed={form.rest_minutes === m} onClick={() => update({ rest_minutes: m })}>
                  {m === 0 ? "Sin descanso" : `${m} min`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <span className="form-label small mb-1 d-block">Pistas para el torneo</span>
        <div className="pw-planner-courts">
          {courts.map((c) => (
            <label key={c.id} className={form.court_ids.includes(c.id) ? "is-on" : ""}>
              <input type="checkbox" checked={form.court_ids.includes(c.id)} onChange={() => toggleCourt(c.id)} />
              {c.name}
            </label>
          ))}
        </div>

        <button type="button" className="btn pw-btn-accent mt-3" disabled={!form.id || form.court_ids.length === 0 || busy !== ""} onClick={() => request(false)}>
          {busy === "plan" ? "Calculando…" : "Proponer cuadro y horarios"}
        </button>
      </div>

      {error && <div className="alert alert-warning mt-3 mb-0">{error}</div>}

      {plan && (
        <div className="pw-planner-result">
          <div className="row g-4">
            <div className="col-lg-4">
              <h3 className="h6">Cabezas de serie</h3>
              <p className="text-muted small">Ordenadas por nivel y, a igual nivel, por ranking. Las mejores no se cruzan hasta el final{plan.bracket.bracket_size > plan.bracket.total_teams ? " y pasan directas si faltan parejas" : ""}.</p>
              <ol className="pw-seeds">
                {plan.bracket.seeds.map((s) => (
                  <li key={s.team_id}>
                    <span>{s.label}</span>
                    <small className="text-muted">{levelText(s.level)}</small>
                  </li>
                ))}
              </ol>
            </div>
            <div className="col-lg-8">
              <h3 className="h6">Horario</h3>
              <p className="text-muted small">
                {tournament?.name}: de {plan.bracket.settings.start_time} a {plan.bracket.schedule_end || "—"}, partidos de {plan.bracket.settings.match_minutes === 60 ? "1 hora" : "1h 30min"}. Se evitan las pistas ya reservadas.
              </p>
              {plan.warnings.length > 0 && (
                <div className="alert alert-warning small">
                  {plan.warnings.map((w) => <div key={w}>{w}</div>)}
                  <div className="mt-1">Prueba a empezar antes, usar más pistas o partidos más cortos.</div>
                </div>
              )}
              <div className="pw-schedule">
                {plan.bracket.rounds.map((round, ri) => {
                  const matches = round.matches.filter((m) => m.schedule);
                  if (matches.length === 0) return null;
                  return (
                    <div key={round.name} className="pw-schedule-round">
                      <div className="pw-schedule-title">{round.name}</div>
                      {round.matches.map((m, mi) =>
                        m.schedule ? (
                          <div key={m.match_id} className="pw-schedule-match">
                            <div className="pw-schedule-when">
                              <strong>{m.schedule.start_time}</strong>
                              <span>{m.schedule.court_name}</span>
                            </div>
                            <div className="pw-schedule-teams">
                              <span>{teamText(m.team_1, feederText(ri, mi, 1))}</span>
                              <span className="text-muted">contra</span>
                              <span>{teamText(m.team_2, feederText(ri, mi, 2))}</span>
                            </div>
                          </div>
                        ) : null
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="d-flex flex-wrap align-items-center gap-2 mt-3">
                {saved ? (
                  <span className="pw-planner-saved">Guardado. Las pistas quedan bloqueadas en la parrilla y el cuadro se ve en Torneos.</span>
                ) : (
                  <>
                    <button type="button" className="btn btn-dark" disabled={busy !== "" || plan.warnings.length > 0} onClick={() => request(true)}>
                      {busy === "save" ? "Guardando…" : "Guardar cuadro y reservar pistas"}
                    </button>
                    <small className="text-muted">Cierra la inscripción. Puedes rehacerlo mientras no haya resultados.</small>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
