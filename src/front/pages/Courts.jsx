import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { PageHeader } from "../components/PageHeader";
import { api, getUser } from "../session";
import { EmptyState, ErrorState, Loading } from "../components/Status";
import { usePageTitle } from "../hooks/usePageTitle";

const pad = (n) => `${n}`.padStart(2, "0");

const formatDate = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const getMonday = (date) => {
  const copiedDate = new Date(date);
  const day = copiedDate.getDay();
  copiedDate.setDate(copiedDate.getDate() - day + (day === 0 ? -6 : 1));
  copiedDate.setHours(0, 0, 0, 0);
  return copiedDate;
};

const addDays = (dateString, days) => {
  const date = new Date(`${dateString}T12:00:00`);
  date.setDate(date.getDate() + days);
  return formatDate(date);
};

const isPastSlot = (date, startTime) => new Date(`${date}T${startTime}:00`) < new Date();

const DURATIONS = [
  { minutes: 90, label: "1h 30min" },
  { minutes: 60, label: "1 hora" },
];

// Precio de la reserva a partir del precio por hora de la pista
const calculateReservationPrice = (court, minutes = 90) =>
  Number(court?.price_per_hour || 0) * (minutes / 60);

const addMinutes = (time, minutes) => {
  const [h, m] = time.split(":").map(Number);
  const total = (h * 60 + m + minutes) % (24 * 60);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
};

const formatPrice = (value) =>
  new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const shortCourtName = (name = "") => {
  const number = name.match(/\d+/);
  return number ? `P${number[0]}` : name.slice(0, 3);
};

export const Courts = () => {
  usePageTitle("Reservar pista");
  const navigate = useNavigate();
  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";

  const today = formatDate(new Date());
  const [courts, setCourts] = useState([]);
  const [weekStart, setWeekStart] = useState(formatDate(getMonday(new Date())));
  const [selectedDate, setSelectedDate] = useState(today);
  const [availability, setAvailability] = useState({});
  const [selection, setSelection] = useState(null);
  const [duration, setDuration] = useState(90);
  const [loading, setLoading] = useState(true);
  const [gridLoading, setGridLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [paying, setPaying] = useState(false);
  // null = comprobando; false = el club aún no ha configurado los pagos online
  const [paymentsEnabled, setPaymentsEnabled] = useState(null);
  const clubPhone = import.meta.env.VITE_CLUB_PHONE || "";
  const [error, setError] = useState("");

  const loggedUser = getUser();

  // "courts" = no cargan las pistas; "grid" = no carga la disponibilidad
  const [loadError, setLoadError] = useState(null);

  const getCourts = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const data = await api("/api/courts", { auth: false });
      setCourts(data.filter((court) => court.is_active !== false));
    } catch (err) {
      setLoadError({ type: "courts", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getCourts();
  }, []);

  const loadWeek = async () => {
    if (courts.length === 0) return;
    try {
      setGridLoading(true);
      setLoadError(null);
      const results = await Promise.all(
        courts.map(async (court) => [
          court.id,
          await api(`/api/courts/${court.id}/availability?date=${weekStart}`, { auth: false }),
        ])
      );
      setAvailability(Object.fromEntries(results));
    } catch (err) {
      setLoadError({ type: "grid", message: err.message });
    } finally {
      setGridLoading(false);
    }
  };

  useEffect(() => {
    fetch(`${backendUrl}/api/payments/config`)
      .then((response) => (response.ok ? response.json() : { enabled: true }))
      .then((data) => setPaymentsEnabled(data.enabled !== false))
      .catch(() => setPaymentsEnabled(true));
  }, []);

  useEffect(() => {
    loadWeek();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courts, weekStart]);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  // Horas del día elegido (unión de todas las pistas) y estado de cada casilla
  // Franjas de 30 min del día elegido (en el orden del servidor: la noche pasa de 23:30 a 00:00)
  const { times, slotAt } = useMemo(() => {
    const map = {};
    const timeList = [];
    courts.forEach((court) => {
      const day = availability[court.id]?.days?.find((d) => d.date === selectedDate);
      (day?.slots || []).forEach((slot) => {
        map[`${court.id}-${slot.start_time}`] = slot;
        if (!timeList.includes(slot.start_time)) timeList.push(slot.start_time);
      });
    });
    return {
      times: timeList,
      slotAt: (courtId, index) => map[`${courtId}-${timeList[index]}`],
    };
  }, [availability, courts, selectedDate]);

  const unitsNeeded = duration / 30;

  const unitState = (court, index) => {
    const slot = slotAt(court.id, index);
    if (!slot) return "none";
    if (isPastSlot(slot.date || selectedDate, slot.start_time)) return "past";
    if (!slot.available) return "busy";
    return "free";
  };

  // ¿Se puede empezar aquí una reserva de la duración elegida?
  const canStartAt = (court, index) => {
    for (let i = index; i < index + unitsNeeded; i += 1) {
      if (i >= times.length || unitState(court, i) !== "free") return false;
    }
    return true;
  };

  const isSelected = (court, index) =>
    selection &&
    selection.court.id === court.id &&
    selection.day === selectedDate &&
    index >= selection.index &&
    index < selection.index + selection.units;

  const cellState = (court, index) => {
    if (isSelected(court, index)) return "selected";
    return unitState(court, index);
  };

  const freeCount = (index) => courts.filter((court) => canStartAt(court, index)).length;

  const pickSlot = (court, index) => {
    setMessage("");
    setError("");

    if (!canStartAt(court, index)) {
      setError(
        `Desde las ${times[index]} no queda ${duration === 90 ? "1h 30min" : "1 hora"} libre en ${court.name}. Prueba otra hora${duration === 90 ? " o reserva 1 hora" : ""}.`
      );
      return;
    }

    const slot = slotAt(court.id, index);
    setSelection({
      court,
      day: selectedDate,
      index,
      units: unitsNeeded,
      date: slot.date || selectedDate,
      start_time: slot.start_time,
      end_time: addMinutes(slot.start_time, duration),
      price: calculateReservationPrice(court, duration),
    });
  };

  const changeWeek = (offset) => {
    const newStart = addDays(weekStart, offset * 7);
    setWeekStart(newStart);
    setSelectedDate(offset > 0 ? newStart : newStart < today ? today : newStart);
    setSelection(null);
  };

  const handleReservationSubmit = async (event) => {
    event.preventDefault();

    if (!loggedUser) {
      navigate("/login");
      return;
    }
    if (!selection) return;

    if (isPastSlot(selection.date, selection.start_time)) {
      setError("No puedes reservar una pista en una fecha u hora pasada");
      return;
    }

    try {
      setError("");
      setMessage("");
      setPaying(true);

      const data = await api("/api/court-reservations", {
        method: "POST",
        body: {
          court_id: selection.court.id,
          date: selection.date,
          start_time: selection.start_time,
          end_time: selection.end_time,
        },
      });

      const checkoutUrl = data.checkout_url;
      if (!checkoutUrl) throw new Error("No se pudo iniciar el pago");
      if (checkoutUrl.startsWith("/")) navigate(checkoutUrl);
      else window.location.assign(checkoutUrl);
    } catch (err) {
      console.error(err);
      setError(err.message || "No se pudo crear la reserva");
      setPaying(false);
    }
  };

  const prices = [...new Set(courts.map((court) => calculateReservationPrice(court, 90)))];
  const pricesFor = (minutes) => [...new Set(courts.map((court) => calculateReservationPrice(court, minutes)))];

  const changeDuration = (minutes) => {
    setDuration(minutes);
    setSelection(null);
    setError("");
  };

  const types = [...new Set(courts.map((court) => court.court_type).filter(Boolean))];
  const disablePreviousWeek = weekStart <= formatDate(getMonday(new Date()));

  const dayLabel = (date, options) =>
    new Date(`${date}T12:00:00`).toLocaleDateString("es-ES", options);

  return (
    <div className="pw-page">
      <PageHeader eyebrow="Reservas" title="Reservar pista">
        {courts.length > 0 && `${courts.length} pistas`}
        {types.length === 1 && ` · ${types[0]}`}
        {prices.length === 1 && ` · ${formatPrice(prices[0])} / 1h 30min`}
        {courts.length > 0 && " · Abierto de 16:00 a 02:30"}
      </PageHeader>
      <div className="container pw-page-body">

      {!loggedUser && (
        <div className="alert alert-info pw-alert-soft">
          Puedes ver qué pistas quedan libres sin cuenta. Para reservar,{" "}
          <Link to="/login">entra</Link> o <Link to="/register">crea una cuenta</Link>.
        </div>
      )}
      {message && <div className="alert alert-success">{message}</div>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {loadError && (
        <ErrorState
          message={loadError.message}
          onRetry={loadError.type === "courts" ? getCourts : loadWeek}
        />
      )}
      {loading && <Loading text="Cargando pistas…" />}
      {!loading && !loadError && courts.length === 0 && (
        <EmptyState icon="fa-table-cells-large" title="Aún no hay pistas disponibles para reservar online">
          {clubPhone ? `Para reservar, llama al club: ${clubPhone}.` : "Para reservar, llama al club."}
        </EmptyState>
      )}

      {courts.length > 0 && (
        <div className="card">
          <div className="card-body p-3 p-md-4">
            <div className="pw-daybar" data-tour="days">
              <button
                className="btn btn-outline-secondary btn-sm"
                onClick={() => changeWeek(-1)}
                disabled={disablePreviousWeek}
                aria-label="Semana anterior"
              >
                <i className="fa-solid fa-chevron-left" aria-hidden="true"></i>
              </button>
              <div className="pw-days">
                {weekDays.map((date) => (
                  <button
                    key={date}
                    type="button"
                    className={`pw-daychip ${date === selectedDate ? "is-active" : ""}`}
                    onClick={() => setSelectedDate(date)}
                    disabled={date < today}
                    aria-pressed={date === selectedDate}
                  >
                    <span>{dayLabel(date, { weekday: "short" })}</span>
                    <strong>{dayLabel(date, { day: "numeric" })}</strong>
                  </button>
                ))}
              </div>
              <button
                className="btn btn-outline-secondary btn-sm"
                onClick={() => changeWeek(1)}
                aria-label="Semana siguiente"
              >
                <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
              </button>
            </div>

            <div className="pw-duration" role="group" aria-label="Duración" data-tour="duration">
              {DURATIONS.map((option) => {
                const optionPrices = pricesFor(option.minutes);
                return (
                  <button
                    key={option.minutes}
                    type="button"
                    className={duration === option.minutes ? "is-active" : ""}
                    aria-pressed={duration === option.minutes}
                    onClick={() => changeDuration(option.minutes)}
                  >
                    {option.label}
                    {optionPrices.length === 1 && <span> · {formatPrice(optionPrices[0])}</span>}
                  </button>
                );
              })}
            </div>

            <div className="pw-legend">
              <span><i className="pw-dot pw-dot-free"></i>Libre</span>
              <span><i className="pw-dot pw-dot-busy"></i>Ocupada</span>
              <span><i className="pw-dot pw-dot-selected"></i>Tu selección</span>
            </div>

            {gridLoading && times.length === 0 ? (
              <Loading text="Cargando horarios…" />
            ) : loadError?.type === "grid" && times.length === 0 ? null : times.length === 0 ? (
              <p className="text-muted mb-0">No hay horarios para este día.</p>
            ) : (
              <div className="pw-grid-wrap" data-tour="grid">
                <table className="pw-grid">
                  <caption className="visually-hidden">
                    Disponibilidad del {dayLabel(selectedDate, { weekday: "long", day: "numeric", month: "long" })}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className="pw-grid-time">Hora</th>
                      {courts.map((court) => (
                        <th scope="col" key={court.id}>
                          <span className="pw-full">{court.name}</span>
                          <span className="pw-short">{shortCourtName(court.name)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {times.map((time, index) => (
                      <tr key={time} className={time.endsWith(":00") ? "pw-row-hour" : "pw-row-half"}>
                        <th scope="row" className="pw-grid-time">
                          {time}
                          <small>{freeCount(index)} {freeCount(index) === 1 ? "libre" : "libres"}</small>
                        </th>
                        {courts.map((court) => {
                          const state = cellState(court, index);
                          const label = {
                            free: "Libre",
                            busy: "Ocupada",
                            selected: "Seleccionada",
                            past: "Pasada",
                            none: "—",
                          }[state];
                          return (
                            <td key={court.id}>
                              <button
                                type="button"
                                className={`pw-cell pw-cell-${state}`}
                                disabled={state !== "free"}
                                onClick={() => pickSlot(court, index)}
                                aria-pressed={state === "selected"}
                                aria-label={`${court.name}, ${time}: ${label}`}
                              ></button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {selection && (
        <form className="pw-booking-bar" onSubmit={handleReservationSubmit}>
          <div className="pw-booking-info">
            <span>
              <strong>{selection.court.name}</strong> ·{" "}
              {dayLabel(selection.date, { weekday: "long", day: "numeric", month: "long" })} ·{" "}
              <span className="pw-nowrap">{selection.start_time}–{selection.end_time}</span>
            </span>
            <small>
              {paymentsEnabled === false
                ? "La reserva online todavía no está activa. Para reservar, llama al club."
                : "La pista solo queda reservada cuando se completa el pago."}
            </small>
          </div>
          {paymentsEnabled === false ? (
            clubPhone ? (
              <a className="btn btn-success" href={`tel:${clubPhone.replace(/\s+/g, "")}`}>
                Llamar al club · {clubPhone}
              </a>
            ) : (
              <button className="btn btn-success" type="button" disabled>
                Reserva en recepción
              </button>
            )
          ) : (
            <button className="btn btn-success" type="submit" disabled={paying || paymentsEnabled === null}>
              {paying
                ? "Abriendo el pago…"
                : loggedUser
                  ? `Pagar y reservar · ${formatPrice(selection.price)}`
                  : `Entrar para reservar · ${formatPrice(selection.price)}`}
            </button>
          )}
        </form>
      )}
      </div>
    </div>
  );
};
