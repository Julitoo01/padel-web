import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { respond, SUGGESTIONS, dayLabel, durationLabel, formatEuros } from "../assistant/engine.js";
import { clubMinutes, minutesToHHMM } from "../assistant/parser.js";
import "../assistant/assistant.css";

const STORAGE_KEY = "pw-assistant";
const HOLD_MINUTES = 30;

const WELCOME = {
  from: "bot",
  text: "Hola. Dime qué día y a qué hora quieres jugar y te enseño las pistas libres. Por ejemplo: \"mañana a las 19h, 1 hora\".",
  actions: SUGGESTIONS,
};

const loadState = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    if (saved && Array.isArray(saved.messages)) return saved;
  } catch (e) {
    /* estado corrupto: empezamos de cero */
  }
  return { messages: [WELCOME], context: {}, open: false };
};

// Búsqueda anterior con horas legibles para la IA
const readableQuery = (q) =>
  q
    ? {
        date: q.date,
        time: q.time != null ? minutesToHHMM(q.time) : null,
        from: q.from != null ? minutesToHHMM(q.from) : null,
        to: q.to != null ? minutesToHHMM(q.to) : null,
        duration: q.duration,
      }
    : null;

// Fecha y hora locales del jugador, sin pasar a UTC
const localNow = () => {
  const d = new Date();
  const p = (n) => `${n}`.padStart(2, "0");
  const days = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  return `${days[d.getDay()]} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const getLoggedUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch (e) {
    return null;
  }
};

// Convierte la interpretación que devuelve el servidor (IA) al formato del motor
const fromServer = (p, text) => ({
  intent: p.intent || "unknown",
  date: p.date || null,
  time: p.time ? clubMinutes(p.time) : null,
  from: p.from ? clubMinutes(p.from) : null,
  to: p.to ? clubMinutes(p.to) : null,
  duration: p.duration === 60 || p.duration === 90 ? p.duration : null,
  outOfHours: Boolean(p.out_of_hours),
  asksPrice: false,
  text: (text || "").toLowerCase(),
});

export const ClubAssistant = () => {
  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
  const navigate = useNavigate();
  const location = useLocation();

  const initial = useRef(loadState()).current;
  const [open, setOpen] = useState(initial.open);
  const [messages, setMessages] = useState(initial.messages);
  const [context, setContext] = useState(initial.context);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiMode, setAiMode] = useState(false);

  // Otras páginas (por ejemplo la guía de bienvenida) pueden abrir el chat
  useEffect(() => {
    const openChat = () => setOpen(true);
    window.addEventListener("pw-open-assistant", openChat);
    return () => window.removeEventListener("pw-open-assistant", openChat);
  }, []);

  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ messages: messages.slice(-40), context, open }));
  }, [messages, context, open]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, busy, open]);

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus();
  }, [open]);

  // ¿Hay un proveedor de IA configurado en el servidor? Si no, modo simulado.
  useEffect(() => {
    fetch(`${backendUrl}/api/assistant/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setAiMode(Boolean(data?.ai_enabled)))
      .catch(() => setAiMode(false));
  }, [backendUrl]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const fetchJSON = async (path) => {
    const response = await fetch(`${backendUrl}${path}`);
    if (!response.ok) throw new Error(`Error ${response.status}`);
    return response.json();
  };

  const push = (...items) => setMessages((prev) => [...prev, ...items]);

  const interpretWithAI = async (text) => {
    const history = messages
      .filter((m) => m.text)
      .slice(-8)
      .map((m) => ({ role: m.from === "user" ? "user" : "assistant", content: m.text }));
    const response = await fetch(`${backendUrl}/api/assistant/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: text,
        history,
        now: localNow(),
        last_query: readableQuery(context?.lastQuery),
      }),
    });
    if (!response.ok) throw new Error("IA no disponible");
    return response.json();
  };

  const send = async (raw) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;
    setInput("");
    push({ from: "user", text });
    setBusy(true);
    try {
      let reply = null;
      if (aiMode) {
        try {
          const ai = await interpretWithAI(text);
          if (ai.intent !== "booking" && ai.answer) {
            const extra = await respond(text, context, fetchJSON, new Date(), fromServer(ai, text));
            reply = { text: ai.answer, actions: extra.actions, context };
          } else {
            reply = await respond(text, context, fetchJSON, new Date(), fromServer(ai, text));
          }
        } catch (e) {
          reply = null; // si falla la IA seguimos con el modo simulado
        }
      }
      if (!reply) reply = await respond(text, context, fetchJSON, new Date());
      if (reply.context) setContext(reply.context);
      push({ from: "bot", text: reply.text, slots: reply.slots, actions: reply.actions });
    } finally {
      setBusy(false);
    }
  };

  const chooseSlot = (slot) => {
    push({ from: "user", text: `${slot.court_name}, ${slot.start_time}–${slot.end_time}` });
    push({ from: "bot", confirm: slot });
  };

  const confirmBooking = async (slot, index) => {
    const user = getLoggedUser();
    if (!user) {
      push({
        from: "bot",
        text: "Para reservar y pagar necesitas iniciar sesión. Tu conversación se queda guardada: vuelve aquí cuando entres.",
        actions: [
          { type: "navigate", label: "Iniciar sesión", to: "/login" },
          { type: "navigate", label: "Crear cuenta", to: "/register" },
        ],
      });
      return;
    }
    setBusy(true);
    try {
      const token = localStorage.getItem("token");
      const response = await fetch(`${backendUrl}/api/court-reservations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          court_id: slot.court_id,
          date: slot.date,
          start_time: slot.start_time,
          end_time: slot.end_time,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "No se pudo iniciar la reserva");
      if (!data.checkout_url) throw new Error("No se pudo iniciar el pago");
      setMessages((prev) => prev.map((m, i) => (i === index ? { ...m, done: true } : m)));
      push({
        from: "bot",
        text: `Te guardo la ${slot.court_name} ${HOLD_MINUTES} minutos mientras pagas. La reserva se confirma cuando se completa el pago.`,
      });
      goToCheckout(data.checkout_url);
    } catch (e) {
      push({
        from: "bot",
        text: `${e.message.replace(/\.$/, "")}. Si alguien acaba de cogerla, te busco otra hora.`,
        actions: [{ type: "say", label: "Buscar otra", text: `¿Y a otra hora?` }],
      });
    } finally {
      setBusy(false);
    }
  };

  // Stripe es otra web; en local o en la vista previa la URL es de esta misma web
  const goToCheckout = (url) => {
    setOpen(false); // al volver del pago se ve la página de confirmación sin el chat encima
    const origin = window.location.origin;
    if (url.startsWith("/") || url.startsWith(origin)) {
      navigate(url.startsWith(origin) ? url.slice(origin.length) : url);
    } else {
      window.location.assign(url);
    }
  };

  const runAction = (action) => {
    if (action.type === "say") send(action.text);
    if (action.type === "navigate") {
      navigate(action.to);
      if (window.matchMedia("(max-width: 575px)").matches) setOpen(false);
    }
    if (action.type === "link") window.open(action.href, action.href.startsWith("tel:") ? "_self" : "_blank", "noopener");
  };

  const raised = location.pathname.startsWith("/courts");

  return (
    <div className={`pw-assistant${raised ? " is-raised" : ""}`}>
      {open && (
        <section className="pw-assistant-panel" role="dialog" aria-label="Asistente de reservas">
          <header className="pw-assistant-header">
            <div>
              <strong>Asistente del club</strong>
              <small>Reservas de pista y dudas</small>
            </div>
            <button type="button" className="pw-assistant-close" onClick={() => setOpen(false)} aria-label="Cerrar asistente">
              ×
            </button>
          </header>

          <div className="pw-assistant-messages" ref={listRef} aria-live="polite">
            {messages.map((m, i) => (
              <div key={i} className={`pw-msg pw-msg-${m.from}`}>
                {m.text && <p>{m.text}</p>}

                {m.slots?.length > 0 && (
                  <ul className="pw-slots">
                    {m.slots.map((s) => (
                      <li key={`${s.court_id}-${s.date}-${s.start_time}`}>
                        <button type="button" onClick={() => chooseSlot(s)} disabled={busy}>
                          <span className="pw-slot-time">{s.start_time}–{s.end_time}</span>
                          <span className="pw-slot-meta">
                            {s.court_name}
                            {s.courts_free > 1 ? ` · ${s.courts_free} libres` : ""}
                          </span>
                          <span className="pw-slot-price">{formatEuros(s.price)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                {m.confirm && (
                  <div className="pw-confirm">
                    <div className="pw-confirm-title">{m.confirm.court_name}</div>
                    <div>{dayLabel(m.confirm.club_day || m.confirm.date)}</div>
                    <div>
                      {m.confirm.start_time}–{m.confirm.end_time} · {durationLabel(m.confirm.duration)}
                    </div>
                    {m.done ? (
                      <div className="pw-confirm-done">Pendiente de pago</div>
                    ) : (
                      <>
                        <button type="button" className="btn pw-btn-accent w-100 mt-2" disabled={busy} onClick={() => confirmBooking(m.confirm, i)}>
                          Pagar y reservar · {formatEuros(m.confirm.price)}
                        </button>
                        <div className="pw-confirm-note">La pista solo queda reservada cuando se completa el pago.</div>
                      </>
                    )}
                  </div>
                )}

                {m.actions?.length > 0 && i === messages.length - 1 && (
                  <div className="pw-chips">
                    {m.actions.map((a) => (
                      <button type="button" key={a.label} onClick={() => runAction(a)} disabled={busy}>
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <div className="pw-msg pw-msg-bot pw-typing" aria-label="Buscando">
                <span /><span /><span />
              </div>
            )}
          </div>

          <form
            className="pw-assistant-input"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ej.: viernes a las 20h, hora y media"
              aria-label="Escribe tu mensaje"
              maxLength={300}
            />
            <button type="submit" disabled={busy || !input.trim()} aria-label="Enviar">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 11.5 20.5 3 13 21l-2.5-7.5L3 11.5Z" fill="currentColor" />
              </svg>
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="pw-assistant-launcher"
        data-tour="chat"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? "Cerrar asistente" : "Abrir asistente de reservas"}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5v-9Z"
            fill="currentColor"
          />
        </svg>
        <span className="pw-assistant-launcher-label">{open ? "Cerrar" : "Reserva por chat"}</span>
      </button>
    </div>
  );
};
