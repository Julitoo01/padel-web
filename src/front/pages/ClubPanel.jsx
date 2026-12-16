import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { TournamentPlanner } from "../components/TournamentPlanner";
import { ClubReport, Delta } from "../components/ClubReport";
import "../assistant/club-panel.css";
import { usePageTitle } from "../hooks/usePageTitle";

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
  usePageTitle("Panel del club");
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
  const [tab, setTab] = useState("hoy");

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

  const dayLabel = new Date(`${day}T12:00:00`).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  const TABS = [
    { id: "hoy", label: "Día" },
    { id: "informe", label: "Informe" },
    { id: "promos", label: "Horas flojas" },
    { id: "torneos", label: "Torneos" },
  ];

  return (
    <div className="pw-club">
      <div className="pw-club-head">
        <div className="container">
          <div className="pw-club-title">
            <div>
              <span className="pw-eyebrow">Gestión del club</span>
              <h1>Panel del club</h1>
            </div>
            <span className="pw-club-meta">{courts.length || 6} pistas · A Coruña · {user?.name || "Administrador"}</span>
          </div>
          <nav className="pw-tabs" role="tablist" aria-label="Secciones del panel">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "is-active" : ""} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="container py-4 py-lg-5">
        {error && <div className="alert alert-warning">{error}</div>}

        {tab === "informe" && <ClubReport backendUrl={backendUrl} headers={authHeaders} />}

        {tab === "hoy" && (
          <>
            <div className="pw-toolbar">
              <div className="pw-stepper">
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setDay(addDays(day, -1))} aria-label="Día anterior">‹</button>
                <div className="pw-stepper-label">
                  <strong>{dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1)}</strong>
                  <span>{day === clubToday() ? "Hoy" : "Jornada de 16:00 a 02:30"}</span>
                </div>
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setDay(addDays(day, 1))} aria-label="Día siguiente">›</button>
              </div>
              <div className="pw-club-day">
                <input type="date" className="form-control form-control-sm" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Elegir día" />
                {day !== clubToday() && (
                  <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setDay(clubToday())}>Hoy</button>
                )}
              </div>
            </div>
            {!data && !error && <p className="text-muted">Cargando…</p>}
            {today && (
              <>
                <div className="pw-kpis">
                  <div className="pw-kpi">
                    <span className="pw-kpi-label">Ocupación</span>
                    <span className="pw-kpi-value">{pct(today.occupancy)}</span>
                    {last && last.bookings > 0 ? (
                      <Delta current={today.occupancy} previous={last.occupancy} points label={`${last.label.split(" ")[0]} pasado`} />
                    ) : (
                      <span className="pw-delta">{today.booked_hours} de {today.capacity_hours} h de pista</span>
                    )}
                  </div>
                  <div className="pw-kpi">
                    <span className="pw-kpi-label">Reservas pagadas</span>
                    <span className="pw-kpi-value">{today.bookings}</span>
                    {last && <Delta current={today.bookings} previous={last.bookings} label={`${last.label.split(" ")[0]} pasado`} />}
                  </div>
                  <div className="pw-kpi">
                    <span className="pw-kpi-label">Ingresos</span>
                    <span className="pw-kpi-value">{euros(today.revenue)}</span>
                    {last && <Delta current={today.revenue} previous={last.revenue} label={`${last.label.split(" ")[0]} pasado`} />}
                  </div>
                  <div className="pw-kpi">
                    <span className="pw-kpi-label">Pendientes de pago</span>
                    <span className="pw-kpi-value">{today.pending_payment}</span>
                    <span className="pw-delta">Pistas guardadas 35 min mientras pagan</span>
                  </div>
                </div>

                <div className="row g-4 mt-1">
                  <div className="col-lg-7">
                    <section className="pw-panel h-100">
                      <header className="pw-panel-head">
                        <h2>Pistas ocupadas por media hora</h2>
                        <p>Reservas pagadas · {today.courts} pistas</p>
                      </header>
                      <OccupancyChart units={today.by_unit} courts={today.courts} />
                    </section>
                  </div>
                  <div className="col-lg-5">
                    <section className="pw-panel h-100">
                      <header className="pw-panel-head">
                        <h2>Resumen del día</h2>
                        <p>Un párrafo para el encargado con lo importante y qué hacer.</p>
                      </header>
                      {!summary && (
                        <button type="button" className="btn pw-btn-accent" disabled={busy === "summary"} onClick={() => run("summary", async () => setSummary(await post("/api/club/ai/summary", data)))}>
                          {busy === "summary" ? "Redactando…" : "Generar resumen"}
                        </button>
                      )}
                      <GeneratedText result={summary} onChange={(text) => setSummary({ ...summary, text })} />
                    </section>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {tab === "promos" && weak && (
          <section className="pw-panel">
            <header className="pw-panel-head">
              <h2>Horas flojas</h2>
              <p>
                {weak.mode === "pattern"
                  ? "Franjas con 2 pistas ocupadas o menos de media en las últimas 4 semanas, con una promoción sugerida."
                  : "Todavía no hay historial: estas son las franjas con más pistas libres en los próximos 7 días."}
              </p>
            </header>
            {weak.blocks.length === 0 && <p className="mb-0">No hay franjas flojas.</p>}
            {weak.blocks.length > 0 && (
              <div className="pw-weak-head" aria-hidden="true">
                <span>Franja</span><span>Ocupación</span><span>Promoción sugerida</span><span />
              </div>
            )}
            <ul className="pw-weak">
              {weak.blocks.map((b, i) => (
                <li key={`${b.when}-${b.from}`}>
                  <div className="pw-weak-row">
                    <strong>{b.when} de {b.from} a {b.to}</strong>
                    <span className="pw-weak-occ">
                      <span className="pw-meter" aria-hidden="true"><span style={{ width: `${Math.max(2, Math.round(b.occupancy * 100))}%` }} /></span>
                      {pct(b.occupancy)}
                    </span>
                    <span><b>{b.promo.title}</b> · {b.promo.offer}</span>
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setPromo({ index: promo.index === i ? null : i, channel: promo.channel, result: null })}>
                      {promo.index === i ? "Cerrar" : "Redactar anuncio"}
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
            <p className="pw-panel-note">Las promociones son propuestas para anunciar; no cambian los precios de la web.</p>
          </section>
        )}

        {tab === "torneos" && (
          <>
            <section className="pw-panel">
              <header className="pw-panel-head">
                <h2>Cuadro y horarios</h2>
                <p>Cruces por nivel, con pista y hora para cada partido según las pistas libres ese día.</p>
              </header>
              {courts.length > 0 && <TournamentPlanner key={tournaments.map((t) => t.id).join("-")} tournaments={tournaments} courts={courts} post={post} />}
            </section>

            <section className="pw-panel mt-4">
              <header className="pw-panel-head">
                <h2>Anunciar un torneo</h2>
                <p>Redacta el anuncio con los datos del torneo para publicarlo donde quieras.</p>
              </header>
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
            </section>
          </>
        )}
      </div>
    </div>
  );
};
