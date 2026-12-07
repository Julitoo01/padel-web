import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

const getMonday = (date) => {
  const copiedDate = new Date(date);
  const day = copiedDate.getDay();
  const diff = copiedDate.getDate() - day + (day === 0 ? -6 : 1);
  copiedDate.setDate(diff);
  copiedDate.setHours(0, 0, 0, 0);
  return copiedDate;
};

const formatDate = (date) => {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatHeaderDay = (dateString) => {
  const date = new Date(`${dateString}T12:00:00`);
  return date.toLocaleDateString("es-ES", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
};

const isPastSlot = (dayDate, startTime) => {
  const slotDateTime = new Date(`${dayDate}T${startTime}:00`);
  return slotDateTime < new Date();
};

const calculateReservationPrice = (court) => {
  const pricePerHour = Number(court?.price_per_hour || 0);
  return pricePerHour * 1.5;
};

export const Courts = () => {
  const navigate = useNavigate();

  const [courts, setCourts] = useState([]);
  const [selectedCourt, setSelectedCourt] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [loading, setLoading] = useState(true);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [weekStart, setWeekStart] = useState(formatDate(getMonday(new Date())));

  const [formData, setFormData] = useState({
    date: "",
    start_time: "",
    end_time: "",
    price: "",
  });

  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";

  const getLoggedUser = () => {
    const storedUser = localStorage.getItem("user");
    if (!storedUser) return null;
    return JSON.parse(storedUser);
  };

  const getCourts = async () => {
    try {
      const response = await fetch(`${backendUrl}/api/courts`);

      if (!response.ok) {
        throw new Error("Error al cargar las pistas");
      }

      const data = await response.json();
      setCourts(data);
    } catch (err) {
      console.error(err);
      setError("No se pudieron cargar las pistas");
    } finally {
      setLoading(false);
    }
  };

  const getAvailability = async (courtId, selectedWeekStart) => {
    try {
      setAvailabilityLoading(true);
      setError("");

      const response = await fetch(
        `${backendUrl}/api/courts/${courtId}/availability?date=${selectedWeekStart}`
      );

      if (!response.ok) {
        throw new Error("Error al cargar disponibilidad");
      }

      const data = await response.json();
      setAvailability(data);
    } catch (err) {
      console.error(err);
      setError("No se pudo cargar la disponibilidad de la pista");
    } finally {
      setAvailabilityLoading(false);
    }
  };

  useEffect(() => {
    getCourts();
  }, []);

  useEffect(() => {
    if (selectedCourt) {
      getAvailability(selectedCourt.id, weekStart);
    }
  }, [selectedCourt, weekStart]);

  const openReservationForm = (court) => {
    const loggedUser = getLoggedUser();

    if (!loggedUser) {
      setError("Debes iniciar sesión para reservar una pista");
      navigate("/login");
      return;
    }

    setSelectedCourt(court);
    setAvailability(null);
    setMessage("");
    setError("");

    setFormData({
      date: "",
      start_time: "",
      end_time: "",
      price: calculateReservationPrice(court),
    });
  };

  const closeReservationForm = () => {
    setSelectedCourt(null);
    setAvailability(null);
    setMessage("");
    setError("");

    setFormData({
      date: "",
      start_time: "",
      end_time: "",
      price: "",
    });
  };

  const goToPreviousWeek = () => {
    const current = new Date(`${weekStart}T12:00:00`);
    current.setDate(current.getDate() - 7);
    setWeekStart(formatDate(current));
  };

  const goToNextWeek = () => {
    const current = new Date(`${weekStart}T12:00:00`);
    current.setDate(current.getDate() + 7);
    setWeekStart(formatDate(current));
  };

  const handleSlotClick = (day, slot) => {
    const slotDate = slot.date || day.date;
    const pastSlot = isPastSlot(slotDate, slot.start_time);

    if (!slot.available || pastSlot) return;

    setFormData({
      date: slotDate,
      start_time: slot.start_time,
      end_time: slot.end_time,
      price: calculateReservationPrice(selectedCourt),
    });

    setMessage("");
    setError("");
  };

  const handleReservationSubmit = async (event) => {
    event.preventDefault();

    const loggedUser = getLoggedUser();

    if (!loggedUser) {
      setError("Debes iniciar sesión para reservar una pista");
      navigate("/login");
      return;
    }

    if (!selectedCourt) {
      setError("Selecciona una pista");
      return;
    }

    if (!formData.date || !formData.start_time || !formData.end_time) {
      setError("Selecciona primero un bloque libre del calendario");
      return;
    }

    const selectedDateTime = new Date(
      `${formData.date}T${formData.start_time}:00`
    );

    if (selectedDateTime < new Date()) {
      setError("No puedes reservar una pista en una fecha u hora pasada");
      return;
    }

    try {
      setError("");
      setMessage("");

      const response = await fetch(`${backendUrl}/api/court-reservations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          user_id: loggedUser.id,
          court_id: selectedCourt.id,
          date: formData.date,
          start_time: formData.start_time,
          end_time: formData.end_time,
          price: Number(formData.price),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Error al crear la reserva");
      }

      setMessage("Reserva creada correctamente");

      setFormData({
        date: "",
        start_time: "",
        end_time: "",
        price: calculateReservationPrice(selectedCourt),
      });

      getAvailability(selectedCourt.id, weekStart);
    } catch (err) {
      console.error(err);
      setError(err.message || "No se pudo crear la reserva");
    }
  };

  const loggedUser = getLoggedUser();
  const currentWeekStart = formatDate(getMonday(new Date()));
  const disablePreviousWeek = weekStart <= currentWeekStart;

  const formatPrice = (value) =>
    new Intl.NumberFormat("es-ES", {
      style: "currency",
      currency: "EUR",
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    }).format(Number(value || 0));

  const slotState = (slotDate, slot) => {
    if (isPastSlot(slotDate, slot.start_time)) return "past";
    if (!slot.available) return "busy";
    if (formData.date === slotDate && formData.start_time === slot.start_time) {
      return "selected";
    }
    return "free";
  };

  const slotLabel = { free: "Libre", busy: "Ocupado", selected: "Seleccionado", past: "Pasado" };

  const selectedDayLabel = formData.date
    ? new Date(`${formData.date}T12:00:00`).toLocaleDateString("es-ES", {
        weekday: "long",
        day: "numeric",
        month: "long",
      })
    : "";

  return (
    <div className="container my-5">
      <div className="pw-page-head">
        <div>
          <h1 className="fw-bold mb-2">Reservar pista</h1>
          <p className="text-muted mb-0">Elige pista y hora. Reservas de 90 minutos.</p>
        </div>
      </div>

      {!loggedUser && (
        <div className="alert alert-warning">
          Inicia sesión para reservar una pista.
        </div>
      )}

      {loading && <p className="text-muted">Cargando pistas...</p>}

      {message && <div className="alert alert-success">{message}</div>}

      {error && <div className="alert alert-danger">{error}</div>}

      {!loading && courts.length === 0 && !error && (
        <div className="alert alert-warning">Todavía no hay pistas creadas.</div>
      )}

      <div className="row g-3">
        {courts.map((court) => {
          const isSelected = selectedCourt?.id === court.id;
          return (
            <div className="col-6 col-lg-4" key={court.id}>
              <button
                type="button"
                className={`pw-court ${isSelected ? "is-selected" : ""}`}
                disabled={!court.is_active}
                onClick={() => openReservationForm(court)}
                aria-pressed={isSelected}
              >
                <span className="pw-court-name">{court.name}</span>
                <span className="pw-court-type">{court.court_type || "Pista"}</span>
                <span className="pw-court-price">
                  {formatPrice(calculateReservationPrice(court))}
                  <small> / 90 min</small>
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {selectedCourt && (
        <div className="card mt-4">
          <div className="card-body p-4">
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-3">
              <h2 className="h4 fw-bold mb-0">{selectedCourt.name}</h2>

              <div className="d-flex align-items-center gap-2">
                <button
                  className="btn btn-outline-secondary btn-sm"
                  onClick={goToPreviousWeek}
                  disabled={disablePreviousWeek}
                  aria-label="Semana anterior"
                >
                  <i className="fa-solid fa-chevron-left" aria-hidden="true"></i>
                </button>
                <span className="fw-semibold small">
                  Semana del {new Date(`${weekStart}T12:00:00`).toLocaleDateString("es-ES", { day: "numeric", month: "long" })}
                </span>
                <button
                  className="btn btn-outline-secondary btn-sm"
                  onClick={goToNextWeek}
                  aria-label="Semana siguiente"
                >
                  <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
                </button>
                <button
                  className="btn btn-outline-secondary btn-sm"
                  onClick={closeReservationForm}
                  aria-label="Cerrar"
                >
                  <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                </button>
              </div>
            </div>

            <div className="pw-legend">
              <span><i className="pw-dot pw-dot-free"></i>Libre</span>
              <span><i className="pw-dot pw-dot-busy"></i>Ocupado</span>
              <span><i className="pw-dot pw-dot-selected"></i>Seleccionado</span>
            </div>

            {availabilityLoading && <p className="text-muted">Cargando disponibilidad...</p>}

            {availability && (
              <div className="pw-week">
                {availability.days.map((day) => (
                  <div className="pw-day" key={day.date}>
                    <div className="pw-day-head">{formatHeaderDay(day.date)}</div>
                    {day.slots.map((slot) => {
                      const slotDate = slot.date || day.date;
                      const state = slotState(slotDate, slot);
                      return (
                        <button
                          key={`${slotDate}-${slot.start_time}-${slot.end_time}`}
                          type="button"
                          className={`pw-slot pw-slot-${state}`}
                          onClick={() => handleSlotClick(day, slot)}
                          disabled={state === "busy" || state === "past"}
                          aria-pressed={state === "selected"}
                          title={slotLabel[state]}
                        >
                          {slot.start_time}
                          <span className="visually-hidden"> {slotLabel[state]}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            {formData.date && (
              <form className="pw-booking-bar" onSubmit={handleReservationSubmit}>
                <span>
                  <strong>{selectedCourt.name}</strong> · {selectedDayLabel} ·{" "}
                  {formData.start_time}–{formData.end_time}
                </span>
                <button className="btn btn-success" type="submit">
                  Reservar · {formatPrice(formData.price)}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
