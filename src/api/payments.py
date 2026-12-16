"""
Pago de las reservas de pista con Stripe Checkout.

Flujo: POST /api/court-reservations crea la reserva en estado "pending_payment",
guarda la pista durante HOLD_MINUTES y devuelve checkout_url. El jugador paga en
Stripe y vuelve a /payment-success; la reserva solo pasa a "confirmed" cuando
Stripe confirma el pago (al volver o por el webhook, lo que llegue antes).
Si no paga, la reserva caduca y la pista vuelve a quedar libre.

Las inscripciones a torneos siguen el mismo camino: POST /api/tournaments/<id>/join
crea las dos inscripciones de la pareja en "pending_payment" (guardan la plaza
HOLD_MINUTES pero no salen en el cuadro) y devuelve checkout_url. Quien inscribe
paga las dos plazas; al confirmarse el pago pasan a "registered".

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

from api.models import db, CourtReservation, TournamentRegistration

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
    expired_registrations = TournamentRegistration.query.filter(
        TournamentRegistration.status == "pending_payment",
        TournamentRegistration.hold_expires_at.isnot(None),
        TournamentRegistration.hold_expires_at < datetime.utcnow(),
    ).all()
    for item in expired + expired_registrations:
        db.session.delete(item)
    if expired or expired_registrations:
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


def create_checkout_session(amount, product_name, user, metadata, client_reference_id, cancel_query):
    """Abre el pago en Stripe Checkout y devuelve la sesión."""
    base = frontend_url()
    return stripe.checkout.Session.create(
        api_key=os.getenv("STRIPE_SECRET_KEY"),
        mode="payment",
        line_items=[{
            "quantity": 1,
            "price_data": {
                "currency": "eur",
                "unit_amount": int(round(amount * 100)),
                "product_data": {"name": product_name},
            },
        }],
        customer_email=user.email if user and user.email else None,
        client_reference_id=client_reference_id,
        metadata=metadata,
        expires_at=int((datetime.utcnow() + timedelta(minutes=CHECKOUT_MINUTES)).timestamp()) + 60,
        success_url=f"{base}/payment-success?session_id={{CHECKOUT_SESSION_ID}}",
        cancel_url=f"{base}/payment-cancel?{cancel_query}",
        locale="es",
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
        session = create_checkout_session(
            amount=reservation.price,
            product_name=f"Reserva de pista: {reservation_label(reservation)}",
            user=user,
            metadata={"court_reservation_id": str(reservation.id)},
            client_reference_id=str(reservation.id),
            cancel_query=f"reservation_id={reservation.id}",
        )
    except stripe.error.StripeError:
        db.session.rollback()
        raise

    reservation.payment_session_id = session.id
    db.session.commit()
    return session.url


def tournament_label(tournament):
    day = tournament.date
    text = tournament.name
    if day:
        text += f" · {DAY_NAMES[day.weekday()]} {day.day} de {MONTH_NAMES[day.month - 1]}"
    return text


def start_tournament_checkout(registrations, tournament, user, amount):
    """Guarda las dos plazas de la pareja y devuelve la URL donde se paga."""
    hold_until = datetime.utcnow() + timedelta(minutes=HOLD_MINUTES)
    for registration in registrations:
        registration.status = "pending_payment"
        registration.hold_expires_at = hold_until
        db.session.add(registration)
    db.session.flush()

    first = registrations[0]
    base = frontend_url()

    if demo_enabled():
        session_id = f"{DEMO_PREFIX}t{first.id}"
        for registration in registrations:
            registration.payment_session_id = session_id
        db.session.commit()
        return f"{base}/payment-success?session_id={session_id}"

    names = " / ".join(r.user.name or r.user.email for r in registrations if r.user)
    try:
        session = create_checkout_session(
            amount=amount,
            product_name=f"Inscripción al torneo {tournament_label(tournament)} ({names})",
            user=user,
            metadata={
                "tournament_id": str(tournament.id),
                "tournament_registration_ids": ",".join(str(r.id) for r in registrations),
            },
            client_reference_id=f"torneo-{first.id}",
            cancel_query=f"registration_id={first.id}",
        )
    except stripe.error.StripeError:
        db.session.rollback()
        raise

    for registration in registrations:
        registration.payment_session_id = session.id
    db.session.commit()
    return session.url


def expire_checkout(session_id):
    """Cierra un pago a medias en Stripe para que ya no se pueda pagar (si falla, no pasa nada)."""
    if not session_id or session_id.startswith(DEMO_PREFIX) or not stripe_enabled():
        return
    try:
        stripe.checkout.Session.expire(session_id, api_key=os.getenv("STRIPE_SECRET_KEY"))
    except stripe.error.StripeError:
        pass


def registrations_for_session(session_id):
    return TournamentRegistration.query.filter_by(payment_session_id=session_id).all() if session_id else []


def confirm_registrations(registrations, amount_paid=None):
    for registration in registrations:
        if registration.status == "pending_payment":
            registration.status = "registered"
            registration.hold_expires_at = None
            if amount_paid is not None:
                registration.amount_paid = round(amount_paid / len(registrations), 2)
    db.session.commit()


def registrations_response(registrations, amount_paid=None):
    tournament = registrations[0].tournament
    players = " / ".join(r.user.name or r.user.email for r in registrations if r.user)
    return jsonify({
        "kind": "tournament",
        "message": "Pago recibido. Vuestra inscripción está confirmada.",
        "label": tournament_label(tournament) if tournament else "Torneo",
        "players": players,
        "amount": amount_paid if amount_paid is not None else sum(r.amount_paid or 0 for r in registrations),
        "tournament_id": tournament.id if tournament else None,
    }), 200


def confirm_reservation(reservation):
    if reservation.status != "confirmed":
        reservation.status = "confirmed"
        reservation.hold_expires_at = None
        db.session.commit()


def confirmed_response(reservation):
    return jsonify({
        "kind": "court",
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
    registrations = registrations_for_session(session_id)

    if session_id.startswith(DEMO_PREFIX):
        if not demo_enabled() or (reservation is None and not registrations):
            return jsonify({"error": "Sesión de pago no válida"}), 400
        if registrations:
            tournament = registrations[0].tournament
            amount = (tournament.price or 0) * len(registrations) if tournament else 0
            confirm_registrations(registrations, amount)
            return registrations_response(registrations, amount)
        confirm_reservation(reservation)
        return confirmed_response(reservation)

    if not stripe_enabled():
        return jsonify({"error": "Los pagos no están configurados"}), 503

    try:
        session = stripe.checkout.Session.retrieve(session_id, api_key=os.getenv("STRIPE_SECRET_KEY"))
    except stripe.error.StripeError:
        return jsonify({"error": "No se pudo comprobar el pago con Stripe"}), 502

    is_tournament = bool(registrations) or bool((session.get("metadata") or {}).get("tournament_id"))

    if session.payment_status != "paid":
        what = "La inscripción" if is_tournament else "La reserva"
        return jsonify({"error": f"El pago no se ha completado. {what} no está confirmada."}), 402

    if is_tournament:
        if not registrations:
            print("Pago de torneo sin inscripción, revisar en Stripe:", session_id)
            return jsonify({
                "error": "El plazo para pagar terminó y la plaza se liberó. Llama al club para que te devuelvan el pago."
            }), 409
        amount = (session.get("amount_total") or 0) / 100
        confirm_registrations(registrations, amount)
        return registrations_response(registrations, amount)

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
    """El jugador ha vuelto de Stripe sin pagar: liberamos la pista o las plazas del torneo."""
    data = request.get_json(silent=True) or {}

    if data.get("registration_id"):
        registration = TournamentRegistration.query.get(data.get("registration_id") or 0)
        if registration is not None and registration.status == "pending_payment":
            for item in registrations_for_session(registration.payment_session_id) or [registration]:
                if item.status == "pending_payment":
                    db.session.delete(item)
            db.session.commit()
        return jsonify({"message": "No se ha hecho ningún cargo y la pareja no se ha inscrito."}), 200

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
    registrations = registrations_for_session(session.get("id"))

    if registrations or (session.get("metadata") or {}).get("tournament_id"):
        if event["type"] == "checkout.session.completed" and session.get("payment_status") == "paid":
            if registrations:
                confirm_registrations(registrations, (session.get("amount_total") or 0) / 100)
            else:
                print("Pago de torneo sin inscripción, revisar en Stripe:", session.get("id"))
        if event["type"] == "checkout.session.expired":
            for item in registrations:
                if item.status == "pending_payment":
                    db.session.delete(item)
            db.session.commit()
        return jsonify({"received": True}), 200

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
