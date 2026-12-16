import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { getUser } from "../session";

// Recorrido guiado: va por las páginas reales de la web, resalta cada parte
// y explica para qué sirve. Se abre al crear la cuenta y desde "Cómo funciona".

const STORAGE_KEY = "pw_tour";
const START_EVENT = "pw-start-tour";

export const startTour = ({ isNew = false } = {}) => {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ step: 0, isNew }));
  window.dispatchEvent(new Event(START_EVENT));
};

const clubPhone = import.meta.env.VITE_CLUB_PHONE || "";

const buildSteps = (user) =>
  [
    {
      route: "/",
      title: "Te enseñamos la web en un minuto",
      text: "Vamos a ver cómo reservar pista, apuntarte a torneos y seguir tu ranking. Puedes salir cuando quieras.",
    },
    {
      route: "/",
      target: "menu",
      title: "Todo está en el menú",
      text: "Reservar pista, Clases, Torneos y Ranking. Lo tienes siempre arriba, en cualquier página.",
    },
    {
      route: "/courts",
      target: "days",
      title: "1. Elige el día",
      text: "Puedes ver esta semana y las siguientes con las flechas.",
    },
    {
      route: "/courts",
      target: "duration",
      title: "2. ¿Una hora o una y media?",
      text: "El precio cambia según lo que elijas.",
    },
    {
      route: "/courts",
      target: "grid",
      title: "3. Toca la hora a la que quieres empezar",
      text: "En verde, las pistas libres; en rojo, las ocupadas. Al tocar una casilla verde, abajo aparece «Pagar y reservar». La pista es tuya en cuanto completas el pago.",
    },
    {
      route: "/courts",
      target: "chat",
      title: "O pídelo por el chat",
      text: "Escribe algo como «mañana a las 20:00, hora y media» y el chat te busca hueco y te deja la reserva lista para pagar. También responde dudas de horarios y precios.",
    },
    {
      route: "/tournaments",
      target: "tournament",
      title: "Torneos del club",
      text: "Aquí ves fecha, nivel, precio y plazas libres. Pulsa «Inscribir pareja» y elige a tu compañero (también necesita cuenta). El cuadro y los resultados salen aquí mismo.",
    },
    {
      route: "/ranking",
      target: user ? "ranking-upload" : null,
      title: "Ranking del club",
      text: "Después de cada partido, uno de los cuatro jugadores sube el resultado. Apareces en la clasificación a partir de 5 partidos. Los torneos también cuentan.",
    },
    {
      route: "/classes",
      target: "classes-phone",
      title: "Clases con los profesores",
      text: clubPhone
        ? `Conoce a cada profesor y su nivel. Las clases se reservan llamando al club: ${clubPhone}.`
        : "Conoce a cada profesor y su nivel. Las clases se reservan llamando al club.",
    },
    user && {
      route: "/",
      target: "perfil",
      title: "Tu perfil",
      text: "Aquí tienes tus próximas reservas, tu nivel, tus torneos y tu posición en el ranking.",
    },
    {
      route: "/",
      title: "¡Listo para jugar!",
      text: "Si te queda alguna duda, pregunta al chat o llama al club. Puedes repetir este recorrido desde «Cómo funciona», en el pie de la página.",
      final: true,
    },
  ].filter(Boolean);

const readState = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
};

const PAD = 8;

export const GuidedTour = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [state, setState] = useState(readState);
  const [rect, setRect] = useState(null);
  const [ready, setReady] = useState(false);
  const cardRef = useRef(null);
  const [cardPos, setCardPos] = useState(null);

  const steps = buildSteps(getUser());
  const index = state ? Math.min(state.step, steps.length - 1) : -1;
  const step = index >= 0 ? steps[index] : null;

  useEffect(() => {
    const onStart = () => setState(readState());
    window.addEventListener(START_EVENT, onStart);
    return () => window.removeEventListener(START_EVENT, onStart);
  }, []);

  const close = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY);
    setState(null);
    setRect(null);
  }, []);

  const goTo = (next) => {
    const nextState = { ...state, step: next };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    setReady(false);
    setState(nextState);
  };

  // Va a la página del paso y espera a que aparezca lo que hay que resaltar
  useEffect(() => {
    if (!step) return undefined;
    if (pathname !== step.route) {
      navigate(step.route);
      return undefined;
    }
    setReady(false);
    setRect(null);
    if (!step.target) {
      setReady(true);
      return undefined;
    }

    let tries = 0;
    let timer;
    const find = () => {
      const element = document.querySelector(`[data-tour="${step.target}"]`);
      if (element && element.getBoundingClientRect().height > 0) {
        element.scrollIntoView({ block: "center", behavior: "smooth" });
        timer = setTimeout(() => {
          setRect(element.getBoundingClientRect());
          setReady(true);
        }, 450);
        return;
      }
      tries += 1;
      // Si no aparece (por ejemplo, no hay torneos), se explica sin resaltar
      if (tries > 30) setReady(true);
      else timer = setTimeout(find, 100);
    };
    timer = setTimeout(find, 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, pathname, state]);

  // Sigue al elemento si la página se mueve o cambia de tamaño
  useEffect(() => {
    if (!step?.target || !ready) return undefined;
    const update = () => {
      const element = document.querySelector(`[data-tour="${step.target}"]`);
      if (element) setRect(element.getBoundingClientRect());
    };
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [step, ready]);

  // Coloca el globo debajo, encima o, si no cabe, abajo de la pantalla
  useLayoutEffect(() => {
    if (!ready || !cardRef.current) return;
    const card = cardRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!rect) {
      setCardPos({ top: Math.max(16, (vh - card.height) / 2), left: (vw - card.width) / 2 });
      return;
    }
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - card.width / 2), vw - card.width - 12);
    const below = rect.bottom + PAD + 12;
    const above = rect.top - PAD - 12 - card.height;
    let top;
    if (below + card.height < vh - 12) top = below;
    else if (above > 12) top = above;
    else top = vh - card.height - 12;
    setCardPos({ top, left });
  }, [rect, ready, index]);

  useEffect(() => {
    if (ready) cardRef.current?.focus();
  }, [ready, index]);

  useEffect(() => {
    if (!step) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, close]);

  if (!step) return null;

  const isFirst = index === 0;
  const total = steps.length;
  const user = getUser();
  const firstName = (user?.name || "").split(" ")[0];
  const title = isFirst && state.isNew ? `Hola${firstName ? `, ${firstName}` : ""}. Tu cuenta está lista` : step.title;

  return (
    <div className="pw-tour" role="presentation">
      {rect ? (
        <div
          className="pw-tour-spot"
          style={{
            top: Math.max(rect.top - PAD, 4),
            left: Math.max(rect.left - PAD, 4),
            width: Math.min(rect.width + PAD * 2, window.innerWidth - 8),
            height: Math.min(rect.bottom + PAD, window.innerHeight - 4) - Math.max(rect.top - PAD, 4),
          }}
        />
      ) : (
        <div className="pw-tour-dim" />
      )}

      {ready && (
        <div
          ref={cardRef}
          className="pw-tour-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pw-tour-title"
          aria-describedby="pw-tour-text"
          tabIndex={-1}
          style={cardPos ? { top: cardPos.top, left: cardPos.left } : { visibility: "hidden" }}
        >
          <div className="pw-tour-top">
            <span className="pw-tour-count">
              {isFirst || step.final ? "Recorrido" : `${index} de ${total - 2}`}
            </span>
            <button type="button" className="pw-tour-close" onClick={close} aria-label="Salir del recorrido">
              <i className="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </div>
          <h2 id="pw-tour-title" className="pw-tour-title">{title}</h2>
          <p id="pw-tour-text" className="pw-tour-text">{step.text}</p>
          <div className="pw-tour-progress" aria-hidden="true">
            {steps.map((_, i) => (
              <span key={i} className={i <= index ? "is-done" : ""} />
            ))}
          </div>
          <div className="pw-tour-actions">
            {isFirst ? (
              <button type="button" className="btn btn-sm pw-tour-skip" onClick={close}>
                Ahora no
              </button>
            ) : !step.final ? (
              <button type="button" className="btn btn-sm pw-tour-skip" onClick={() => goTo(index - 1)}>
                Atrás
              </button>
            ) : (
              <span />
            )}
            {step.final ? (
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={() => {
                  close();
                  navigate("/courts");
                }}
              >
                Reservar mi primera pista
              </button>
            ) : (
              <button type="button" className="btn btn-success btn-sm" onClick={() => goTo(index + 1)}>
                {isFirst ? "Empezar" : "Siguiente"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
