import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

const formatEuros = (value) =>
  new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value || 0));

// Vuelta desde el pago: la reserva solo queda confirmada si el servidor comprueba el pago
export const PaymentSuccess = () => {
  const [searchParams] = useSearchParams();
  const [state, setState] = useState({ status: "loading" });
  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const confirmPayment = async () => {
      try {
        const sessionId = searchParams.get("session_id");
        if (!sessionId) throw new Error("No se encontró la sesión de pago");

        const response = await fetch(`${backendUrl}/api/payments/confirm`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: sessionId }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "No se pudo confirmar el pago");

        setState({
          status: "ok",
          kind: data.kind || "court",
          label: data.label,
          players: data.players,
          price: data.kind === "tournament" ? data.amount : data.reservation?.price,
        });
      } catch (error) {
        setState({ status: "error", message: error.message || "No se pudo confirmar el pago" });
      }
    };

    confirmPayment();
  }, [backendUrl, searchParams]);

  return (
    <div className="container my-5" style={{ maxWidth: 560 }}>
      <div className="card">
        <div className="card-body p-4 p-md-5 text-center">
          {state.status === "loading" && (
            <>
              <div className="spinner-border mb-3" role="status" aria-hidden="true" />
              <h1 className="h3">Comprobando el pago…</h1>
              <p className="text-muted mb-0">No cierres esta página.</p>
            </>
          )}

          {state.status === "ok" && state.kind === "tournament" && (
            <>
              <h1 className="h3">Inscripción confirmada</h1>
              {state.label && <p className="fs-5 fw-semibold mb-1">{state.label}</p>}
              {state.players && <p className="mb-1">{state.players}</p>}
              {state.price !== undefined && <p className="text-muted">Pagado: {formatEuros(state.price)}</p>}
              <p className="text-muted">Ya estáis en la lista. El cuadro se publica al cerrar las inscripciones.</p>
            </>
          )}

          {state.status === "ok" && state.kind !== "tournament" && (
            <>
              <h1 className="h3">Reserva confirmada</h1>
              {state.label && <p className="fs-5 fw-semibold mb-1">{state.label}</p>}
              {state.price !== undefined && <p className="text-muted">Pagado: {formatEuros(state.price)}</p>}
              <p className="text-muted">Para cancelar o cambiar la reserva, llama al club.</p>
            </>
          )}

          {state.status === "error" && (
            <>
              <h1 className="h3">El pago no está confirmado</h1>
              <p className="text-muted">{state.message}</p>
            </>
          )}

          {state.status !== "loading" && (
            <div className="d-flex justify-content-center gap-2 mt-4 flex-wrap">
              {state.kind === "tournament" ? (
                <>
                  <Link to="/tournaments" className="btn pw-btn-accent">
                    Ver torneos
                  </Link>
                  <Link to="/courts" className="btn btn-outline-secondary">
                    Reservar pista
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/courts" className="btn pw-btn-accent">
                    {state.status === "ok" ? "Reservar otra pista" : "Volver a reservar"}
                  </Link>
                  <Link to="/tournaments" className="btn btn-outline-secondary">
                    Ver torneos
                  </Link>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
