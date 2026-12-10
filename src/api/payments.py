"""
Pago de las reservas de pista con Stripe Checkout.

Flujo: POST /api/court-reservations crea la reserva en estado "pending_payment",
guarda la pista durante HOLD_MINUTES y devuelve checkout_url. El jugador paga en
Stripe y vuelve a /payment-success; la reserva solo pasa a "confirmed" cuando
Stripe confirma el pago (al volver o por el webhook, lo que llegue antes).
Si no paga, la reserva caduca y la pista vuelve a quedar libre.

Variables de entorno:
    STRIPE_SECRET_KEY       clave secreta de Stripe (sk_test_... o sk_live_...)
    STRIPE_WEBHOOK_SECRET   secreto del webhook (whsec_...), recomendado
    FRONTEND_URL            URL pública de la web (por defecto, la del propio servidor)
    PAYMENTS_DEMO=1         solo para desarrollo sin Stripe: el pago se simula
"""

import os
from datetime import datetime, timedelta

import stripe
from flask import Blueprint, jsonify, request

from api.models import db, CourtReservation

payments_api = Blueprint("payments_api", __name__)

HOLD_MINUTES = 35          # lo que se guarda la pista mientras se paga
CHECKOUT_MINUTES = 30      # Stripe exige un mínimo de 30 minutos
DEMO_PREFIX = "demo_"

DAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MONTH_NAMES = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]


def stripe_enabled():
    return bool(os.getenv("STRIPE_SECRET_KEY"))


def demo_enabled():
    return not stripe_enabled() and os.getenv("PAYMENTS_DEMO") == "1"


def payments_available():
    return stripe_enabled() or demo_enabled()


def release_expired_holds():
    """Borra las reservas sin pagar cuyo plazo ha terminado, para liberar la pista."""
    expired = CourtReservation.query.filter(
        CourtReservation.status == "pending_payment",
        CourtReservation.hold_expires_at.isnot(None),
        CourtReservation.hold_expires_at < datetime.utcnow(),
    ).all()
    for reservation in expired:
        db.session.delete(reservation)
    if expired:
        db.session.commit()


def frontend_url():
    return (os.getenv("FRONTEND_URL") or request.host_url).rstrip("/")


def reservation_label(reservation):
    day = reservation.date
    # Las reservas de madrugada se muestran con su jornada (la noche anterior)
    if reservation.start_time.hour < 4:
        day = day - timedelta(days=1)
    court = reservation.court.name if reservation.court else "Pista"
    return (
        f"{court} · {DAY_NAMES[day.weekday()]} {day.day} de {MONTH_NAMES[day.month - 1]} · "
        f"{reservation.start_time.strftime('%H:%M')}–{reservation.end_time.strftime('%H:%M')}"
    )


def start_checkout(reservation, user):
    """Guarda la pista y devuelve la URL donde el jugador paga."""
    reservation.status = "pending_payment"
    reservation.hold_expires_at = datetime.utcnow() + timedelta(minutes=HOLD_MINUTES)
    db.session.add(reservation)
    db.session.flush()  # para tener reservation.id

    base = frontend_url()

    if demo_enabled():
        reservation.payment_session_id = f"{DEMO_PREFIX}{reservation.id}"
        db.session.commit()
        return f"{base}/payment-success?session_id={reservation.payment_session_id}"

    try:
        session = stripe.checkout.Session.create(
            api_key=os.getenv("STRIPE_SECRET_KEY"),
            mode="payment",
            line_items=[{
                "quantity": 1,
                "price_data": {
                    "currency": "eur",
                    "unit_amount": int(round(reservation.price * 100)),
                    "product_data": {"name": f"Reserva de pista: {reservation_label(reservation)}"},
                },
            }],
            customer_email=user.email if user and user.email else None,
            client_reference_id=str(reservation.id),
            metadata={"court_reservation_id": str(reservation.id)},
            expires_at=int((datetime.utcnow() + timedelta(minutes=CHECKOUT_MINUTES)).timestamp()) + 60,
            success_url=f"{base}/payment-success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{base}/payment-cancel?reservation_id={reservation.id}",
            locale="es",
        )
    except stripe.error.StripeError:
        db.session.rollback()
        raise

    reservation.payment_session_id = session.id
    db.session.commit()
    return session.url


def confirm_reservation(reservation):
    if reservation.status != "confirmed":
        reservation.status = "confirmed"
        reservation.hold_expires_at = None
        db.session.commit()


def confirmed_response(reservation):
    return jsonify({
        "message": "Pago recibido. Tu reserva está confirmada.",
        "reservation": reservation.serialize(),
        "label": reservation_label(reservation),
    }), 200


@payments_api.route("/payments/config", methods=["GET"])
def payments_config():
    """Dice al front si se puede reservar online (hay Stripe o modo demo)."""
    return jsonify({"enabled": payments_available(), "demo": demo_enabled()}), 200


@payments_api.route("/payments/confirm", methods=["POST"])
def confirm_payment():
    data = request.get_json(silent=True) or {}
    session_id = data.get("session_id")

    if not session_id:
        return jsonify({"error": "Falta la sesión de pago"}), 400

    reservation = CourtReservation.query.filter_by(payment_session_id=session_id).first()

    if session_id.startswith(DEMO_PREFIX):
        if not demo_enabled() or reservation is None:
            return jsonify({"error": "Sesión de pago no válida"}), 400
        confirm_reservation(reservation)
        return confirmed_response(reservation)

    if not stripe_enabled():
        return jsonify({"error": "Los pagos no están configurados"}), 503

    try:
        session = stripe.checkout.Session.retrieve(session_id, api_key=os.getenv("STRIPE_SECRET_KEY"))
    except stripe.error.StripeError:
        return jsonify({"error": "No se pudo comprobar el pago con Stripe"}), 502

    if session.payment_status != "paid":
        return jsonify({"error": "El pago no se ha completado. La reserva no está confirmada."}), 402

    if reservation is None:
        # Pagado pero la reserva ya no existe (caducó): hay que devolver el dinero
        print("Pago sin reserva, revisar en Stripe:", session_id)
        return jsonify({
            "error": "El plazo para pagar terminó y la pista se liberó. Llama al club para que te devuelvan el pago."
        }), 409

    confirm_reservation(reservation)
    return confirmed_response(reservation)


@payments_api.route("/payments/cancel", methods=["POST"])
def cancel_payment():
    """El jugador ha vuelto de Stripe sin pagar: liberamos la pista."""
    data = request.get_json(silent=True) or {}
    reservation = CourtReservation.query.get(data.get("reservation_id") or 0)

    if reservation is not None and reservation.status == "pending_payment":
        db.session.delete(reservation)
        db.session.commit()

    return jsonify({"message": "La pista no se ha reservado y no se ha hecho ningún cargo."}), 200


@payments_api.route("/payments/webhook", methods=["POST"])
def stripe_webhook():
    secret = os.getenv("STRIPE_WEBHOOK_SECRET")
    if not secret:
        return jsonify({"error": "Webhook no configurado"}), 503

    try:
        event = stripe.Webhook.construct_event(
            request.get_data(), request.headers.get("Stripe-Signature", ""), secret
        )
    except (ValueError, stripe.error.SignatureVerificationError):
        return jsonify({"error": "Firma no válida"}), 400

    session = event["data"]["object"]
    reservation = CourtReservation.query.filter_by(payment_session_id=session.get("id")).first()

    if event["type"] == "checkout.session.completed" and session.get("payment_status") == "paid":
        if reservation is not None:
            confirm_reservation(reservation)
        else:
            print("Pago sin reserva, revisar en Stripe:", session.get("id"))

    if event["type"] == "checkout.session.expired" and reservation is not None and reservation.status == "pending_payment":
        db.session.delete(reservation)
        db.session.commit()

    return jsonify({"received": True}), 200
