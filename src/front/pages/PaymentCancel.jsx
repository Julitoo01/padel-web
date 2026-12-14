import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { usePageTitle } from "../hooks/usePageTitle";

// El jugador ha salido del pago sin pagar: se libera la pista que tenía guardada
export const PaymentCancel = () => {
  usePageTitle("Pago cancelado");
  const [searchParams] = useSearchParams();
  const backendUrl = import.meta.env.VITE_BACKEND_URL || "";
  const done = useRef(false);

  useEffect(() => {
    const reservationId = searchParams.get("reservation_id");
    if (done.current || !reservationId) return;
    done.current = true;
    fetch(`${backendUrl}/api/payments/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reservation_id: Number(reservationId) }),
    }).catch(() => {});
  }, [backendUrl, searchParams]);

  return (
    <div className="container my-5" style={{ maxWidth: 560 }}>
      <div className="card">
        <div className="card-body p-4 p-md-5 text-center">
          <h1 className="h3">Pago cancelado</h1>
          <p className="text-muted">No se ha hecho ningún cargo y la pista no se ha reservado.</p>
          <Link to="/courts" className="btn pw-btn-accent mt-2">
            Volver a reservar
          </Link>
        </div>
      </div>
    </div>
  );
};
