import { useEffect, useState } from "react";

const pad = (n) => `${n}`.padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (iso, days) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return toISO(d);
};
const mondayOf = (iso) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISO(d);
};
const clubToday = () => {
  const d = new Date();
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  return toISO(d);
};

const euros = (value) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(Number(value || 0));
const pct = (value) => `${Math.round(Number(value || 0) * 100)} %`;
const hours = (value) => `${String(Number(value || 0)).replace(".", ",")} h`;
const shortDay = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("es-ES", { weekday: "short", day: "numeric" }).replace(".", "");

// Variación frente a la semana anterior
export const Delta = ({ current, previous, points = false, label = "semana anterior" }) => {
  if (points) {
    const diff = Math.round((current - previous) * 100);
    if (!previous && !current) return null;
    if (diff === 0) return <span className="pw-delta">Igual que {label === "semana anterior" ? "la semana anterior" : `el ${label}`}</span>;
    return <span className={`pw-delta ${diff > 0 ? "is-up" : "is-down"}`}>{diff > 0 ? "▲" : "▼"} {Math.abs(diff)} pts vs. {label}</span>;
  }
  if (!previous) return <span className="pw-delta">Sin datos para comparar</span>;
  const change = Math.round(((current - previous) / previous) * 100);
  if (change === 0) return <span className="pw-delta">Igual que {label === "semana anterior" ? "la semana anterior" : `el ${label}`}</span>;
  return <span className={`pw-delta ${change > 0 ? "is-up" : "is-down"}`}>{change > 0 ? "▲" : "▼"} {Math.abs(change)} % vs. {label}</span>;
};

// Ocupación por día: esta semana frente a la anterior
const WeekChart = ({ days, previous }) => {
  const [hover, setHover] = useState(null);
  const width = 640;
  const height = 190;
  const left = 66;
  const bottom = 24;
  const top = 14;
  const plotW = width - left - 4;
  const plotH = height - bottom - top;
  const slot = plotW / 7;
  const bar = Math.min(26, (slot - 20) / 2);
  const y = (v) => top + plotH - v * plotH;
  const barPath = (x, v) => {
    const h = v * plotH;
    if (h <= 0) return null;
    const r = Math.min(4, h / 2);
    const b = top + plotH;
    return `M${x},${b} V${b - h + r} Q${x},${b - h} ${x + r},${b - h} H${x + bar - r} Q${x + bar},${b - h} ${x + bar},${b - h + r} V${b} Z`;
  };

  return (
    <div className="pw-chart">
      <div className="pw-chart-scroll is-fit">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Ocupación por día, esta semana y la anterior" onMouseLeave={() => setHover(null)}>
          {[0, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={left} x2={width - 4} y1={y(v)} y2={y(v)} className="pw-chart-grid" />
              <text x={left - 6} y={y(v) + 4} className="pw-chart-axis" textAnchor="end">{v * 100} %</text>
            </g>
          ))}
          {days.map((d, i) => {
            const cx = left + slot * i + slot / 2;
            const prev = previous[i]?.occupancy || 0;
            return (
              <g key={d.date} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
                aria-label={`${d.label}: ${pct(d.occupancy)}, semana anterior ${pct(prev)}`}>
                <rect x={left + slot * i} y={top} width={slot} height={plotH} fill="transparent" />
                {barPath(cx - bar - 1, prev) && <path d={barPath(cx - bar - 1, prev)} className="pw-chart-bar is-prev" />}
                {barPath(cx + 1, d.occupancy) && <path d={barPath(cx + 1, d.occupancy)} className={`pw-chart-bar${hover === i ? " is-hover" : ""}`} />}
                <text x={cx} y={height - 6} className="pw-chart-axis" textAnchor="middle">{shortDay(d.date)}</text>
              </g>
            );
          })}
        </svg>
      </div>
      {hover !== null && (
        <div className="pw-chart-tip" style={{ left: `${((left + slot * hover + slot / 2) / width) * 100}%`, top: `${(y(Math.max(days[hover].occupancy, previous[hover]?.occupancy || 0)) / height) * 100}%` }}>
          <strong>{days[hover].label}</strong>
          <span>Esta semana: {pct(days[hover].occupancy)}</span>
          <span>Semana anterior: {pct(previous[hover]?.occupancy)}</span>
        </div>
      )}
      <div className="pw-legend">
        <span><i className="is-current" /> Esta semana</span>
        <span><i className="is-prev" /> Semana anterior</span>
      </div>
    </div>
  );
};

export const WeeklyReport = ({ backendUrl, headers }) => {
  const lastComplete = addDays(mondayOf(clubToday()), -7);
  const [week, setWeek] = useState(lastComplete);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const thisWeek = mondayOf(clubToday());

  useEffect(() => {
    setData(null);
    setError("");
    fetch(`${backendUrl}/api/club/weekly?week=${week}`, { headers })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || json.msg || "No se pudo cargar el informe");
        setData(json);
      })
      .catch((e) => setError(e.message));
  }, [week, backendUrl, headers]);

  const download = async () => {
    setDownloading(true);
    setError("");
    try {
      const response = await fetch(`${backendUrl}/api/club/weekly.pdf?week=${week}`, { headers });
      if (!response.ok) throw new Error("No se pudo generar el PDF");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `informe-semanal-${week}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      setError(e.message);
    } finally {
      setDownloading(false);
    }
  };

  const t = data?.totals;
  const p = data?.previous;

  return (
    <div>
      <div className="pw-toolbar">
        <div className="pw-stepper">
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setWeek(addDays(week, -7))} aria-label="Semana anterior">‹</button>
          <div className="pw-stepper-label">
            <strong>Semana del {data ? data.label : "…"}</strong>
            {data?.in_progress && <span>En curso · comparada con los mismos días de la semana anterior</span>}
          </div>
          <button type="button" className="btn btn-sm btn-outline-secondary" disabled={week >= thisWeek} onClick={() => setWeek(addDays(week, 7))} aria-label="Semana siguiente">›</button>
        </div>
        <button type="button" className="btn pw-btn-accent" onClick={download} disabled={downloading || !data}>
          {downloading ? "Generando PDF…" : "Descargar informe en PDF"}
        </button>
      </div>

      {error && <div className="alert alert-warning">{error}</div>}
      {!data && !error && <p className="text-muted">Cargando…</p>}

      {data && (
        <>
          <div className="pw-kpis">
            <div className="pw-kpi">
              <span className="pw-kpi-label">Ingresos</span>
              <span className="pw-kpi-value">{euros(t.revenue)}</span>
              <Delta current={t.revenue} previous={p.revenue} />
            </div>
            <div className="pw-kpi">
              <span className="pw-kpi-label">Ocupación</span>
              <span className="pw-kpi-value">{pct(t.occupancy)}</span>
              <Delta current={t.occupancy} previous={p.occupancy} points />
            </div>
            <div className="pw-kpi">
              <span className="pw-kpi-label">Reservas pagadas</span>
              <span className="pw-kpi-value">{t.bookings}</span>
              <Delta current={t.bookings} previous={p.bookings} />
            </div>
            <div className="pw-kpi">
              <span className="pw-kpi-label">Horas de pista</span>
              <span className="pw-kpi-value">{hours(t.booked_hours)}</span>
              <span className="pw-delta">de {hours(t.capacity_hours)} disponibles</span>
            </div>
          </div>

          <div className="row g-4 mt-1">
            <div className="col-lg-7">
              <section className="pw-panel h-100">
                <header className="pw-panel-head">
                  <h2>Ocupación por día</h2>
                  <p>Reservas pagadas, esta semana frente a la anterior.</p>
                </header>
                <WeekChart days={data.days} previous={data.previous_days} />
              </section>
            </div>
            <div className="col-lg-5">
              <section className="pw-panel h-100">
                <header className="pw-panel-head">
                  <h2>Lo más importante</h2>
                </header>
                <ul className="pw-facts">
                  {data.best_day && t.bookings > 0 && <li><span>Mejor día</span><strong>{data.best_day.label} · {pct(data.best_day.occupancy)}</strong></li>}
                  {data.worst_day && t.bookings > 0 && <li><span>Día más flojo</span><strong>{data.worst_day.label} · {pct(data.worst_day.occupancy)}</strong></li>}
                  {data.peak && data.peak.average > 0 && <li><span>Franja más llena</span><strong>{data.peak.from}–{data.peak.to} · {String(data.peak.average).replace(".", ",")} de {data.courts} pistas</strong></li>}
                  <li><span>Horas flojas</span><strong>{data.weak_count ? `${data.weak_count} franjas por debajo del 33 %` : "Ninguna"}</strong></li>
                  <li><span>Pendientes de pago</span><strong>{t.pending_payment || "Ninguna"}</strong></li>
                  <li><span>Torneos</span><strong>{data.tournaments.length ? `${data.tournaments.map((x) => x.name).join(", ")}` : "Ninguno esta semana"}</strong></li>
                </ul>
              </section>
            </div>
          </div>

          <section className="pw-panel mt-4">
            <header className="pw-panel-head">
              <h2>Detalle por día</h2>
            </header>
            <div className="table-responsive">
              <table className="table pw-table mb-0">
                <thead>
                  <tr><th>Día</th><th className="text-end"><span className="d-none d-sm-inline">Reservas</span><span className="d-sm-none">Res.</span></th><th className="text-end d-none d-sm-table-cell">Horas</th><th className="text-end"><span className="d-none d-sm-inline">Ocupación</span><span className="d-sm-none">Ocup.</span></th><th className="text-end">Ingresos</th></tr>
                </thead>
                <tbody>
                  {data.days.map((d) => (
                    <tr key={d.date}>
                      <td>
                        <span className="d-none d-sm-inline">{d.label.charAt(0).toUpperCase() + d.label.slice(1)}</span>
                        <span className="d-sm-none">{shortDay(d.date)}</span>
                      </td>
                      <td className="text-end">{d.bookings}</td>
                      <td className="text-end d-none d-sm-table-cell">{hours(d.booked_hours)}</td>
                      <td className="text-end">{pct(d.occupancy)}</td>
                      <td className="text-end">{euros(d.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="pw-table-total">
                    <td>Total{data.in_progress ? " hasta hoy" : ""}</td>
                    <td className="text-end">{t.bookings}</td>
                    <td className="text-end d-none d-sm-table-cell">{hours(t.booked_hours)}</td>
                    <td className="text-end">{pct(t.occupancy)}</td>
                    <td className="text-end">{euros(t.revenue)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="pw-panel-note">El PDF incluye además el mapa de ocupación por media hora, las horas flojas con su promoción y los torneos.</p>
          </section>
        </>
      )}
    </div>
  );
};
