import { useEffect, useState } from "react";

const pad = (n) => `${n}`.padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = (iso) => new Date(`${iso}T12:00:00`);
const clubToday = () => {
  const d = new Date();
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  return toISO(d);
};
const periodStart = (period, iso) => {
  const d = fromISO(iso);
  if (period === "month") d.setDate(1);
  else d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISO(d);
};
const shift = (period, iso, steps) => {
  const d = fromISO(iso);
  if (period === "month") d.setMonth(d.getMonth() + steps, 1);
  else d.setDate(d.getDate() + 7 * steps);
  return toISO(d);
};
// Por defecto, el último periodo completo
const lastComplete = (period) => shift(period, periodStart(period, clubToday()), -1);

const euros = (value) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" }).format(Number(value || 0));
const pct = (value) => (value === null || value === undefined ? "—" : `${Math.round(Number(value) * 100)} %`);
const hours = (value) => `${String(Number(value || 0)).replace(".", ",")} h`;
const capital = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : "");

// Variación frente al periodo anterior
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

// Ingresos por día: en el semanal, frente a la semana anterior
const RevenueChart = ({ days, previous, month }) => {
  const [hover, setHover] = useState(null);
  const width = 640;
  const height = 200;
  const left = 66;
  const bottom = 24;
  const top = 18;
  const plotW = width - left - 4;
  const plotH = height - bottom - top;
  const slots = month ? 31 : 7;
  const slot = plotW / slots;
  const bar = month ? Math.max(slot - 3, 2) : Math.min(26, (slot - 20) / 2);
  const max = Math.max(1, ...days.map((d) => d.revenue), ...previous.map((d) => d.revenue));
  const step = max <= 1000 ? 250 : max <= 2500 ? 500 : 1000;
  const topValue = (Math.floor(max / step) + 1) * step;
  const y = (v) => top + plotH - (v / topValue) * plotH;
  const barPath = (x, v) => {
    const h = (v / topValue) * plotH;
    if (h <= 0) return null;
    const r = Math.min(month ? 2 : 4, h / 2, bar / 2);
    const b = top + plotH;
    return `M${x},${b} V${b - h + r} Q${x},${b - h} ${x + r},${b - h} H${x + bar - r} Q${x + bar},${b - h} ${x + bar},${b - h + r} V${b} Z`;
  };
  const ticks = [];
  for (let v = 0; v <= topValue; v += step) ticks.push(v);
  const xOf = (i) => (month ? left + i * slot + 1.5 : left + slot * i + slot / 2 + 1);
  const hoverDay = hover !== null ? days[hover] : null;

  return (
    <div className="pw-chart">
      <div className="pw-chart-scroll is-fit">
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Ingresos por día" onMouseLeave={() => setHover(null)}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={left} x2={width - 4} y1={y(v)} y2={y(v)} className="pw-chart-grid" />
              <text x={left - 6} y={y(v) + 4} className="pw-chart-axis" textAnchor="end">{euros(v)}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const day = fromISO(d.date).getDate();
            const prev = previous[i]?.revenue || 0;
            return (
              <g key={d.date} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
                aria-label={`${d.label}: ${euros(d.revenue)}${month ? "" : `, semana anterior ${euros(prev)}`}`}>
                <rect x={month ? left + i * slot : left + slot * i} y={top} width={slot} height={plotH} fill="transparent" />
                {!month && barPath(xOf(i) - bar - 2, prev) && <path d={barPath(xOf(i) - bar - 2, prev)} className="pw-chart-bar is-prev" />}
                {barPath(xOf(i), d.revenue) && <path d={barPath(xOf(i), d.revenue)} className={`pw-chart-bar${hover === i ? " is-hover" : ""}`} />}
                {month ? (
                  (day === 1 || day % 5 === 0) && <text x={xOf(i) + bar / 2} y={height - 6} className="pw-chart-axis" textAnchor="middle">{day}</text>
                ) : (
                  <text x={left + slot * i + slot / 2} y={height - 6} className="pw-chart-axis" textAnchor="middle">{d.short}</text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      {hoverDay && (
        <div className="pw-chart-tip" style={{ left: `${((xOf(hover) + bar / 2) / width) * 100}%`, top: `${(y(Math.max(hoverDay.revenue, month ? 0 : previous[hover]?.revenue || 0)) / height) * 100}%` }}>
          <strong>{capital(hoverDay.label)}</strong>
          <span>{euros(hoverDay.revenue)} · {hoverDay.bookings} reservas</span>
          {!month && <span>Semana anterior: {euros(previous[hover]?.revenue)}</span>}
        </div>
      )}
      {!month && (
        <div className="pw-legend">
          <span><i className="is-current" /> Esta semana</span>
          <span><i className="is-prev" /> Semana anterior</span>
        </div>
      )}
    </div>
  );
};

export const ClubReport = ({ backendUrl, headers }) => {
  const [period, setPeriod] = useState("week");
  const [start, setStart] = useState(lastComplete("week"));
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const current = periodStart(period, clubToday());
  const month = period === "month";

  const choosePeriod = (next) => {
    if (next === period) return;
    setPeriod(next);
    setStart(lastComplete(next));
  };

  useEffect(() => {
    setData(null);
    setError("");
    fetch(`${backendUrl}/api/club/report?period=${period}&date=${start}`, { headers })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || json.msg || "No se pudo cargar el informe");
        setData(json);
      })
      .catch((e) => setError(e.message));
  }, [period, start, backendUrl, headers]);

  const download = async () => {
    setDownloading(true);
    setError("");
    try {
      const response = await fetch(`${backendUrl}/api/club/report.pdf?period=${period}&date=${start}`, { headers });
      if (!response.ok) throw new Error("No se pudo generar el PDF");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `informe-${month ? "mensual" : "semanal"}-${month ? start.slice(0, 7) : start}.pdf`;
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
  const weak = data?.weakest_band;
  const worst = data?.weakest_slots?.[0];
  const vs = month ? "mes anterior" : "semana anterior";
  const bands = data ? [...data.bands].filter((b) => b.occupancy !== null).sort((a, b) => a.occupancy - b.occupancy || a.revenue - b.revenue) : [];

  return (
    <div>
      <div className="pw-toolbar">
        <div className="pw-toolbar-group">
          <div className="pw-duration" role="group" aria-label="Periodo">
            <button type="button" className={!month ? "is-active" : ""} aria-pressed={!month} onClick={() => choosePeriod("week")}>Semanal</button>
            <button type="button" className={month ? "is-active" : ""} aria-pressed={month} onClick={() => choosePeriod("month")}>Mensual</button>
          </div>
          <div className="pw-stepper">
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setStart(shift(period, start, -1))} aria-label={month ? "Mes anterior" : "Semana anterior"}>‹</button>
            <div className="pw-stepper-label">
              <strong>{data ? (month ? capital(data.label) : `Semana ${data.label}`) : "…"}</strong>
              {data?.in_progress && <span>En curso: {data.days_counted} días, comparados con los mismos del periodo anterior</span>}
            </div>
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={start >= current} onClick={() => setStart(shift(period, start, 1))} aria-label={month ? "Mes siguiente" : "Semana siguiente"}>›</button>
          </div>
        </div>
        <button type="button" className="btn pw-btn-accent" onClick={download} disabled={downloading || !data}>
          {downloading ? "Generando PDF…" : "Descargar PDF"}
        </button>
      </div>

      {error && <div className="alert alert-warning">{error}</div>}
      {!data && !error && <p className="text-muted">Cargando…</p>}

      {data && (
        <>
          <div className="pw-report-hero">
            <section className="pw-report-card is-revenue">
              <span className="pw-report-eyebrow">Has generado</span>
              <span className="pw-report-big">{euros(t.revenue)}</span>
              <Delta current={t.revenue} previous={p.revenue} label={vs} />
              <dl className="pw-report-stats">
                <div><dt>Reservas</dt><dd>{t.bookings}</dd></div>
                <div><dt>Ticket medio</dt><dd>{euros(t.average_ticket)}</dd></div>
                <div><dt>Ocupación</dt><dd>{pct(t.occupancy)}</dd></div>
              </dl>
            </section>
            <section className="pw-report-card is-weak">
              <span className="pw-report-eyebrow">Franja más débil</span>
              {weak && t.bookings > 0 ? (
                <>
                  <span className="pw-report-big">{weak.label}</span>
                  <span className="pw-report-line">{pct(weak.occupancy)} de ocupación · {euros(weak.revenue)} generados</span>
                  <dl className="pw-report-stats">
                    <div><dt>Horas libres</dt><dd>{hours(weak.free_hours)}</dd></div>
                    <div><dt>Podrías ganar</dt><dd>hasta {euros(weak.potential)}</dd></div>
                  </dl>
                  {worst && (
                    <p className="pw-report-worst">
                      Peor momento: <strong>{month ? `los ${worst.day}` : `el ${worst.day}`} de {worst.from} a {worst.to}</strong> ({pct(worst.occupancy)})
                    </p>
                  )}
                </>
              ) : (
                <span className="pw-report-big">Sin datos</span>
              )}
            </section>
          </div>

          <div className="row g-4 mt-1">
            <div className="col-lg-7">
              <section className="pw-panel h-100">
                <header className="pw-panel-head">
                  <h2>Ingresos por día</h2>
                  <p>{month ? "Reservas pagadas de cada día del mes." : "Reservas pagadas, esta semana frente a la anterior."}</p>
                </header>
                {data.by_day.length ? (
                  <RevenueChart days={data.by_day} previous={data.previous_by_day || []} month={month} />
                ) : (
                  <p className="mb-0">Este periodo todavía no ha empezado.</p>
                )}
              </section>
            </div>
            <div className="col-lg-5">
              <section className="pw-panel h-100">
                <header className="pw-panel-head">
                  <h2>Momentos más flojos</h2>
                  <p>{month ? "Día de la semana y franja con menos reservas en el mes." : "Día y franja con menos reservas de la semana."}</p>
                </header>
                <ol className="pw-worst">
                  {data.weakest_slots.map((s) => (
                    <li key={`${s.weekday}-${s.from}`}>
                      <div>
                        <strong>{capital(s.day)}, {s.from}–{s.to}</strong>
                        <span>{s.promo}</span>
                      </div>
                      <em>{pct(s.occupancy)}</em>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>

          <section className="pw-panel mt-4">
            <header className="pw-panel-head">
              <h2>Franjas horarias</h2>
              <p>De la más débil a la más fuerte. "Podrías ganar" son las horas libres a {euros(data.price_per_hour)} la hora: el máximo si se llenaran.</p>
            </header>
            <div className="table-responsive">
              <table className="table pw-table mb-0">
                <thead>
                  <tr>
                    <th>Franja</th>
                    <th>Ocupación</th>
                    <th className="text-end">Generado</th>
                    <th className="text-end d-none d-sm-table-cell">Horas libres</th>
                    <th className="text-end d-none d-sm-table-cell">Podrías ganar</th>
                  </tr>
                </thead>
                <tbody>
                  {bands.map((b) => (
                    <tr key={b.label} className={weak && b.label === weak.label ? "is-weak" : ""}>
                      <td>{b.label}</td>
                      <td>
                        <span className="pw-band-occ">
                          <span className="pw-meter d-none d-sm-inline-block" aria-hidden="true"><span style={{ width: `${Math.max(3, Math.round(b.occupancy * 100))}%` }} /></span>
                          {pct(b.occupancy)}
                        </span>
                      </td>
                      <td className="text-end">{euros(b.revenue)}</td>
                      <td className="text-end d-none d-sm-table-cell">{hours(b.free_hours)}</td>
                      <td className="text-end text-muted d-none d-sm-table-cell">{euros(b.potential)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="pw-panel-note">El PDF añade el mapa de ocupación por día y franja y el detalle {month ? "por día de la semana" : "de cada día"}.</p>
          </section>
        </>
      )}
    </div>
  );
};
