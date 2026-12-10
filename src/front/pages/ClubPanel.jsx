import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { TournamentPlanner } from "../components/TournamentPlanner";
import "../assistant/club-panel.css";

const pad = (n) => `${n}`.padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (iso, days) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return toISO(d);
};
// De madrugada sigue siendo la jornada del día anterior
const clubToday = () => {
  const d = new Date();
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  return toISO(d);
};

const euros = (value) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Number(value || 0));
const pct = (value) => `${Math.round(Number(value || 0) * 100)} %`;

const CHANNELS = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "instagram", label: "Instagram" },
  { id: "email", label: "Email" },
];

const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch (e) {
    return null;
  }
};

// ---------- Gráfico: pistas ocupadas por media hora ----------

const OccupancyChart = ({ units, courts }) => {
  const [hover, setHover] = useState(null);
  const width = 640;
  const height = 180;
  const left = 28;
  const bottom = 22;
  const top = 8;
  const plotW = width - left - 4;
  const plotH = height - bottom - top;
  const slot = plotW / units.length;
  const barW = Math.max(slot - 2, 2); // 2px de separación entre barras
  const y = (v) => top + plotH - (v / courts) * plotH;

  return (
    <div className="pw-chart">
      <div className="pw-chart-scroll">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Pistas ocupadas por media hora" onMouseLeave={() => setHover(null)}>
        {[0, Math.round(courts / 2), courts].map((v) => (
          <g key={v}>
            <line x1={left} x2={width - 4} y1={y(v)} y2={y(v)} className="pw-chart-grid" />
            <text x={left - 6} y={y(v) + 4} className="pw-chart-axis" textAnchor="end">{v}</text>
          </g>
        ))}
        {units.map((u, i) => {
          const x = left + i * slot + 1;
          const h = (u.booked / courts) * plotH;
          const r = Math.min(4, h / 2, barW / 2);
          return (
            <g key={u.time} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${u.time}: ${u.booked} de ${courts} pistas`}>
              {/* zona de hover más grande que la barra */}
              <rect x={left + i * slot} y={top} width={slot} height={plotH} fill="transparent" />
              {h > 0 && (
                <path
                  className={`pw-chart-bar${hover === i ? " is-hover" : ""}`}
                  d={`M${x},${top + plotH} V${top + plotH - h + r} Q${x},${top + plotH - h} ${x + r},${top + plotH - h} H${x + barW - r} Q${x + barW},${top + plotH - h} ${x + barW},${top + plotH - h + r} V${top + plotH} Z`}
                />
              )}
              {i % 2 === 0 && (
                <text x={x + barW / 2} y={height - 6} className="pw-chart-axis" textAnchor="middle">{u.time}</text>
              )}
            </g>
          );
        })}
      </svg>
      </div>
      {hover !== null && (
        <div
          className="pw-chart-tip"
          style={{
            left: `${((left + hover * slot + slot / 2) / width) * 100}%`,
            top: `${(y(units[hover].booked) / height) * 100}%`,
          }}
        >
          <strong>{units[hover].time}</strong>
          <span>{units[hover].booked} de {courts} pistas ocupadas</span>
        </div>
      )}
      <details className="pw-chart-table">
        <summary>Ver como tabla</summary>
        <table className="table table-sm mt-2">
          <thead><tr><th>Hora</th><th>Ocupadas</th><th>Libres</th></tr></thead>
          <tbody>
            {units.map((u) => (
              <tr key={u.time}><td>{u.time}</td><td>{u.booked}</td><td>{u.free}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
};

// ---------- Texto generado (resumen o anuncio) ----------

const GeneratedText = ({ result, onChange }) => {
  const [copied, setCopied] = useState(false);
  if (!result) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(result.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      setCopied(false);
    }
  };
  return (
    <div className="pw-generated">
      <textarea className="form-control" rows={Math.min(12, Math.max(4, result.text.split("\n").length + Math.ceil(result.text.length / 70)))} value={result.text} onChange={(e) => onChange(e.target.value)} />
      <div className="d-flex align-items-center gap-2 mt-2">
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={copy}>{copied ? "Copiado" : "Copiar"}</button>
        <small className="text-muted">{result.mode === "ia" ? "Redactado con IA. Revísalo antes de publicarlo." : "Plantilla automática (IA sin activar)."}</small>
      </div>
    </div>
  );
};

const ChannelPicker = ({ value, onChange }) => (
  <div className="pw-duration" role="group" aria-label="Canal">
    {CHANNELS.map((c) => (
      <button key={c.id} type="button" className={value === c.id ? "is-active" : ""} aria-pressed={value === c.id} onClick={() => onChange(c.id)}>
        {c.label}
      </button>
    ))}
  </div>
);

// ---------- Página ----------

export const ClubPanel = () => {
  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
  const user = getUser();
  const isAdmin = user?.role === "admin";

  const [day, setDay] = useState(clubToday());
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState("");
  const [promo, setPromo] = useState({ index: null, channel: "whatsapp", result: null });
  const [tournaments, setTournaments] = useState([]);
  const [announce, setAnnounce] = useState({ id: "", channel: "whatsapp", result: null });
  const [courts, setCourts] = useState([]);

  const authHeaders = useMemo(() => {
    const token = localStorage.getItem("token");
    return { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  }, []);

  const post = async (path, body) => {
    const response = await fetch(`${backendUrl}${path}`, { method: "POST", headers: authHeaders, body: JSON.stringify(body) });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.error || json.msg || "No se pudo generar el texto");
    return json;
  };

  useEffect(() => {
    if (!isAdmin) return;
    setData(null);
    setSummary(null);
    setError("");
    fetch(`${backendUrl}/api/club/summary?date=${day}`, { headers: authHeaders })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || json.msg || "No se pudo cargar el resumen");
        setData(json);
      })
      .catch((e) => setError(e.message));
  }, [day, isAdmin, backendUrl, authHeaders]);

  useEffect(() => {
    if (!isAdmin) return;
    fetch(`${backendUrl}/api/tournaments`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        const upcoming = list.filter((t) => t.date >= clubToday()).sort((a, b) => a.date.localeCompare(b.date));
        setTournaments(upcoming);
        if (upcoming[0]) setAnnounce((a) => ({ ...a, id: String(upcoming[0].id) }));
      })
      .catch(() => setTournaments([]));
  }, [isAdmin, backendUrl]);

  useEffect(() => {
    if (!isAdmin) return;
    fetch(`${backendUrl}/api/courts`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setCourts(list.filter((c) => c.is_active !== false).map((c) => ({ id: c.id, name: c.name }))))
      .catch(() => setCourts([]));
  }, [isAdmin, backendUrl]);

  if (!isAdmin) {
    return (
      <div className="container my-5" style={{ maxWidth: 560 }}>
        <div className="card"><div className="card-body p-4 text-center">
          <h1 className="h4">Panel del club</h1>
          <p className="text-muted">Esta página es solo para el personal del club.</p>
          <Link to="/login" className="btn pw-btn-accent">Entrar como administrador</Link>
        </div></div>
      </div>
    );
  }

  const today = data?.today;
  const last = data?.same_day_last_week;
  const weak = data?.weak_hours;
  const diff = today && last ? Math.round((today.occupancy - last.occupancy) * 100) : null;

  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="container my-5 pw-club">
      <div className="pw-page-head">
        <div>
          <h1 className="fw-bold mb-2">Panel del club</h1>
          <p className="text-muted mb-0">Ocupación, horas flojas y anuncios.</p>
        </div>
        <div className="pw-club-day">
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setDay(addDays(day, -1))} aria-label="Día anterior">‹</button>
          <input type="date" className="form-control form-control-sm" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setDay(addDays(day, 1))} aria-label="Día siguiente">›</button>
          {day !== clubToday() && (
            <button type="button" className="btn btn-sm btn-link" onClick={() => setDay(clubToday())}>Hoy</button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-warning">{error}</div>}
      {!data && !error && <p className="text-muted">Cargando…</p>}

      {today && (
        <>
          <div className="pw-kpis">
            <div className="pw-kpi">
              <span className="pw-kpi-label">Ocupación</span>
              <span className="pw-kpi-value">{pct(today.occupancy)}</span>
              <span className="pw-kpi-note">
                {today.booked_hours} de {today.capacity_hours} h de pista
                {diff !== null && last.bookings > 0 && ` · ${diff >= 0 ? "+" : "−"}${Math.abs(diff)} pts vs. ${last.label.split(" ")[0]} pasado`}
              </span>
            </div>
            <div className="pw-kpi">
              <span className="pw-kpi-label">Reservas pagadas</span>
              <span className="pw-kpi-value">{today.bookings}</span>
              <span className="pw-kpi-note">{last ? `${last.bookings} la semana pasada` : ""}</span>
            </div>
            <div className="pw-kpi">
              <span className="pw-kpi-label">Ingresos</span>
              <span className="pw-kpi-value">{euros(today.revenue)}</span>
              <span className="pw-kpi-note">{last ? `${euros(last.revenue)} la semana pasada` : ""}</span>
            </div>
            <div className="pw-kpi">
              <span className="pw-kpi-label">Pendientes de pago</span>
              <span className="pw-kpi-value">{today.pending_payment}</span>
              <span className="pw-kpi-note">Pistas guardadas mientras pagan</span>
            </div>
          </div>

          <div className="row g-4 mt-1">
            <div className="col-lg-7">
              <section className="card h-100"><div className="card-body">
                <h2 className="h5 mb-1">Pistas ocupadas por media hora</h2>
                <p className="text-muted small mb-3">{today.label.charAt(0).toUpperCase() + today.label.slice(1)} · reservas pagadas · {today.courts} pistas</p>
                <OccupancyChart units={today.by_unit} courts={today.courts} />
              </div></section>
            </div>

            <div className="col-lg-5">
              <section className="card h-100"><div className="card-body">
                <h2 className="h5 mb-1">Resumen del día</h2>
                <p className="text-muted small">Un párrafo para el encargado con lo importante y qué hacer.</p>
                {!summary && (
                  <button type="button" className="btn pw-btn-accent" disabled={busy === "summary"} onClick={() => run("summary", async () => setSummary(await post("/api/club/ai/summary", data)))}>
                    {busy === "summary" ? "Redactando…" : "Generar resumen"}
                  </button>
                )}
                <GeneratedText result={summary} onChange={(text) => setSummary({ ...summary, text })} />
              </div></section>
            </div>
          </div>

          <section className="card mt-4"><div className="card-body">
            <h2 className="h5 mb-1">Horas flojas</h2>
            <p className="text-muted small mb-3">
              {weak.mode === "pattern"
                ? "Franjas con 2 pistas ocupadas o menos de media en las últimas 4 semanas, con una promoción sugerida."
                : "Todavía no hay historial: estas son las franjas con más pistas libres en los próximos 7 días."}
            </p>
            {weak.blocks.length === 0 && <p className="mb-0">No hay franjas flojas. Buen trabajo.</p>}
            <ul className="pw-weak">
              {weak.blocks.map((b, i) => (
                <li key={`${b.when}-${b.from}`}>
                  <div className="pw-weak-row">
                    <div>
                      <strong>{b.when} de {b.from} a {b.to}</strong>
                      <span className="text-muted"> · {pct(b.occupancy)} de ocupación</span>
                      <div className="small">{b.promo.title}: {b.promo.offer}</div>
                    </div>
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setPromo({ index: i, channel: promo.channel, result: null })}>
                      Redactar anuncio
                    </button>
                  </div>
                  {promo.index === i && (
                    <div className="pw-weak-editor">
                      <ChannelPicker value={promo.channel} onChange={(channel) => setPromo({ ...promo, channel, result: null })} />
                      <button type="button" className="btn btn-sm pw-btn-accent ms-2" disabled={busy === "promo"} onClick={() => run("promo", async () => setPromo({ ...promo, result: await post("/api/club/ai/promo", { block: b, channel: promo.channel }) }))}>
                        {busy === "promo" ? "Redactando…" : "Redactar"}
                      </button>
                      <GeneratedText result={promo.result} onChange={(text) => setPromo({ ...promo, result: { ...promo.result, text } })} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <p className="text-muted small mb-0">Las promociones son propuestas para anunciar; no cambian los precios de la web.</p>
          </div></section>

          <section className="card mt-4"><div className="card-body">
            <h2 className="h5 mb-1">Anunciar un torneo</h2>
            <p className="text-muted small">Redacta el anuncio con los datos del torneo para publicarlo donde quieras.</p>
            {tournaments.length === 0 ? (
              <p className="mb-0">No hay torneos próximos. <Link to="/tournaments">Crear uno</Link>.</p>
            ) : (
              <div className="d-flex flex-wrap align-items-center gap-2">
                <select className="form-select form-select-sm w-auto" value={announce.id} onChange={(e) => setAnnounce({ ...announce, id: e.target.value, result: null })} aria-label="Torneo">
                  {tournaments.map((t) => (
                    <option key={t.id} value={t.id}>{t.name} · {new Date(`${t.date}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}</option>
                  ))}
                </select>
                <ChannelPicker value={announce.channel} onChange={(channel) => setAnnounce({ ...announce, channel, result: null })} />
                <button type="button" className="btn btn-sm pw-btn-accent" disabled={busy === "tournament"} onClick={() => run("tournament", async () => setAnnounce({ ...announce, result: await post("/api/club/ai/tournament", { tournament_id: Number(announce.id), channel: announce.channel }) }))}>
                  {busy === "tournament" ? "Redactando…" : "Redactar anuncio"}
                </button>
              </div>
            )}
            <GeneratedText result={announce.result} onChange={(text) => setAnnounce({ ...announce, result: { ...announce.result, text } })} />
          </div></section>

          <section className="card mt-4"><div className="card-body">
            <h2 className="h5 mb-1">Cuadro y horarios de torneo</h2>
            <p className="text-muted small">Cruces por nivel y pista y hora para cada partido, según las pistas libres ese día.</p>
            {courts.length > 0 && <TournamentPlanner key={tournaments.map((t) => t.id).join("-")} tournaments={tournaments} courts={courts} post={post} />}
          </div></section>
        </>
      )}
    </div>
  );
};
