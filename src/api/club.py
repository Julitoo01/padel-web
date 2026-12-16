"""
Panel del club (solo administradores).

- Resumen del día: ocupación, ingresos, reservas y ocupación por media hora.
- Horas flojas: franjas con poca ocupación (patrón de las últimas 4 semanas o,
  si aún no hay historial, los próximos 7 días) con una promoción sugerida.
- Textos con IA (Claude): resumen del día, anuncio de promoción y anuncio de torneo.
  Sin ANTHROPIC_API_KEY se generan con plantillas ("modo simulado").
"""

import os
from datetime import date, datetime, time, timedelta

import anthropic
from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

from api.assistant import DEFAULT_MODEL, ai_enabled, get_client
from api.models import Court, CourtReservation, Tournament, User

try:
    from zoneinfo import ZoneInfo
    CLUB_TZ = ZoneInfo("Europe/Madrid")
except Exception:  # sin base de datos de zonas horarias
    CLUB_TZ = None

club_api = Blueprint("club_api", __name__)

OPENING = time(16, 0)
UNIT_MINUTES = 30
UNITS_PER_DAY = 21           # 16:00 → 02:30
WEAK_THRESHOLD = 1 / 3       # 2 de 6 pistas o menos
HISTORY_DAYS = 28
CLUB_CITY = "A Coruña"

DAY_NAMES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
DAY_PLURALS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábados", "domingos"]
MONTH_NAMES = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]


# ---------- Utilidades ----------

def club_now():
    now = datetime.now(CLUB_TZ) if CLUB_TZ else datetime.now()
    return now.replace(tzinfo=None)


def club_today():
    now = club_now()
    # De madrugada sigue siendo la jornada de ayer
    return (now - timedelta(days=1)).date() if now.hour < 4 else now.date()


def unit_start(club_day, index):
    return datetime.combine(club_day, OPENING) + timedelta(minutes=UNIT_MINUTES * index)


def unit_label(index):
    return unit_start(date(2000, 1, 1), index).strftime("%H:%M")


def day_text(d):
    return f"{DAY_NAMES[d.weekday()]} {d.day} de {MONTH_NAMES[d.month - 1]}"


def euros(value):
    value = round(float(value or 0), 2)
    text = f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return (text[:-3] if text.endswith(",00") else text) + " €"


def reservation_bounds(reservation):
    start = datetime.combine(reservation.date, reservation.start_time)
    end = datetime.combine(reservation.date, reservation.end_time)
    if end <= start:
        end += timedelta(days=1)
    return start, end


def reservations_between(first_day, last_day):
    """Reservas que caen en las jornadas first_day..last_day (incluida la madrugada)."""
    return CourtReservation.query.filter(
        CourtReservation.date >= first_day,
        CourtReservation.date <= last_day + timedelta(days=1),
    ).all()


def is_active_hold(reservation, now):
    return reservation.status == "pending_payment" and (
        reservation.hold_expires_at is None or reservation.hold_expires_at >= datetime.utcnow()
    )


def occupancy_grid(club_day, reservations, statuses=("confirmed",)):
    """Número de pistas ocupadas en cada media hora de la jornada."""
    counts = [0] * UNITS_PER_DAY
    for reservation in reservations:
        if reservation.status not in statuses:
            continue
        start, end = reservation_bounds(reservation)
        for index in range(UNITS_PER_DAY):
            u_start = unit_start(club_day, index)
            if u_start < end and u_start + timedelta(minutes=UNIT_MINUTES) > start:
                counts[index] += 1
    return counts


def belongs_to_day(reservation, club_day):
    start, _ = reservation_bounds(reservation)
    day_start = datetime.combine(club_day, OPENING)
    return day_start <= start < day_start + timedelta(minutes=UNIT_MINUTES * UNITS_PER_DAY)


def require_admin():
    user = User.query.get(int(get_jwt_identity()))
    if user is None or user.role != "admin":
        return jsonify({"error": "Solo para administradores del club"}), 403
    return None


# ---------- Estadísticas ----------

def day_stats(club_day, courts_count):
    reservations = [r for r in reservations_between(club_day, club_day) if belongs_to_day(r, club_day)]
    confirmed = [r for r in reservations if r.status == "confirmed"]
    pending = [r for r in reservations if is_active_hold(r, club_now())]
    counts = occupancy_grid(club_day, confirmed)
    capacity = courts_count * UNITS_PER_DAY
    booked_units = sum(counts)

    return {
        "date": club_day.isoformat(),
        "label": day_text(club_day),
        "courts": courts_count,
        "bookings": len(confirmed),
        "pending_payment": len(pending),
        "revenue": round(sum(r.price or 0 for r in confirmed), 2),
        "booked_hours": booked_units / 2,
        "capacity_hours": capacity / 2,
        "occupancy": round(booked_units / capacity, 3) if capacity else 0,
        "by_unit": [
            {"time": unit_label(i), "booked": c, "free": max(courts_count - c, 0)}
            for i, c in enumerate(counts)
        ],
    }


def weak_blocks(ratios):
    """Agrupa medias horas seguidas por debajo del umbral en bloques de 1 hora o más."""
    blocks, start = [], None
    for index, ratio in enumerate(ratios + [1]):
        if ratio is not None and ratio <= WEAK_THRESHOLD:
            start = index if start is None else start
        else:
            if start is not None and index - start >= 2:
                chunk = ratios[start:index]
                blocks.append({
                    "from": unit_label(start),
                    "to": unit_label(index),
                    "occupancy": round(sum(chunk) / len(chunk), 3),
                })
            start = None
    return blocks


def suggest_promo(block):
    start = int(block["from"][:2])
    late = start < 4 or start >= 23
    if 16 <= start < 19:
        return {"title": "Tarde tranquila", "offer": "20 € la hora en lugar de 24 €", "discount": 17}
    if late:
        return {"title": "Pádel de noche", "offer": "1h 30min por 30 € en lugar de 36 €", "discount": 17}
    return {"title": "Hora valle", "offer": "10 % de descuento reservando online", "discount": 10}


def weak_hours(courts_count):
    today = club_today()
    first = today - timedelta(days=HISTORY_DAYS)
    history = [r for r in reservations_between(first, today - timedelta(days=1)) if r.status == "confirmed"]

    results = []
    if history:
        # Patrón: ocupación media por día de la semana y media hora en las últimas 4 semanas
        for weekday in range(7):
            days = [first + timedelta(days=i) for i in range(HISTORY_DAYS) if (first + timedelta(days=i)).weekday() == weekday]
            totals = [0] * UNITS_PER_DAY
            for d in days:
                grid = occupancy_grid(d, [r for r in history if belongs_to_day(r, d)])
                totals = [a + b for a, b in zip(totals, grid)]
            ratios = [t / (courts_count * len(days)) if days else None for t in totals]
            for block in weak_blocks(ratios):
                results.append({
                    "kind": "pattern",
                    "when": f"Los {DAY_PLURALS[weekday]}",
                    "weekday": weekday,
                    **block,
                    "promo": suggest_promo(block),
                })
        mode = "pattern"
    else:
        # Sin historial: lo que queda libre en los próximos 7 días
        upcoming = reservations_between(today, today + timedelta(days=7))
        for offset in range(7):
            d = today + timedelta(days=offset)
            grid = occupancy_grid(d, [r for r in upcoming if belongs_to_day(r, d)], ("confirmed", "pending_payment"))
            ratios = [c / courts_count for c in grid]
            if offset == 0:
                # Las horas que ya han pasado no cuentan
                now = club_now()
                ratios = [None if unit_start(d, i) < now else r for i, r in enumerate(ratios)]
            for block in weak_blocks(ratios):
                results.append({
                    "kind": "upcoming",
                    "when": ("Hoy" if offset == 0 else "Mañana" if offset == 1 else day_text(d).capitalize()),
                    "date": d.isoformat(),
                    **block,
                    "promo": suggest_promo(block),
                })
        mode = "upcoming"

    results.sort(key=lambda b: b["occupancy"])
    return {"mode": mode, "blocks": results[:8]}


# ---------- Textos con IA ----------

def write_with_claude(instructions, facts, max_tokens=700):
    response = get_client().messages.create(
        model=os.getenv("ASSISTANT_MODEL") or DEFAULT_MODEL,
        max_tokens=max_tokens,
        system=(
            "Escribes textos para un club de pádel de A Coruña: 6 pistas indoor de cristal, abierto de 16:00 a 02:30, "
            "24 € la hora y 36 € la hora y media. Español de España, tono profesional y cercano, sin relleno ni "
            "exageraciones. Usa solo los datos que te dan; no inventes premios, horarios ni precios. "
            "Devuelve solo el texto final, sin títulos ni comentarios."
        ),
        messages=[{"role": "user", "content": f"{instructions}\n\nDatos:\n{facts}"}],
        output_config={"effort": "low"},
    )
    if response.stop_reason == "refusal":
        raise ValueError("refusal")
    return "".join(b.text for b in response.content if b.type == "text").strip()


def text_response(build_prompt, template):
    """Intenta con Claude y, si no hay clave o falla, usa la plantilla."""
    if ai_enabled():
        try:
            instructions, facts = build_prompt()
            text = write_with_claude(instructions, facts)
            if text:
                return jsonify({"text": text, "mode": "ia"}), 200
        except (anthropic.APIError, ValueError) as error:
            print("Club AI error:", error)
    return jsonify({"text": template(), "mode": "simulado"}), 200


def pct(value):
    return f"{round(value * 100)} %"


def summary_template(stats, previous, weak):
    lines = [
        f"{stats['label'].capitalize()}: {stats['bookings']} reservas confirmadas, "
        f"{pct(stats['occupancy'])} de ocupación y {euros(stats['revenue'])} ingresados."
    ]
    if previous and previous["bookings"]:
        diff = stats["occupancy"] - previous["occupancy"]
        trend = "más" if diff > 0 else "menos"
        if abs(diff) >= 0.01:
            lines.append(f"Son {round(abs(diff) * 100)} puntos {trend} que el {previous['label']}.")
    busiest = max(stats["by_unit"], key=lambda u: u["booked"]) if stats["by_unit"] else None
    if busiest and busiest["booked"]:
        lines.append(f"La hora más llena es a las {busiest['time']} ({busiest['booked']} de {stats['courts']} pistas).")
    if stats["pending_payment"]:
        n = stats["pending_payment"]
        lines.append(f"Hay {n} reserva esperando el pago." if n == 1 else f"Hay {n} reservas esperando el pago.")
    if weak["blocks"]:
        b = weak["blocks"][0]
        lines.append(f"Franja más floja: {b['when'].lower()} de {b['from']} a {b['to']} ({pct(b['occupancy'])}). "
                     f"Propuesta: {b['promo']['title'].lower()}, {b['promo']['offer']}.")
    return " ".join(lines)


def promo_template(block, channel):
    when = f"{block['when']} de {block['from']} a {block['to']}"
    offer = block["promo"]["offer"]
    if channel == "instagram":
        return (f"🎾 {block['promo']['title']} en el club\n\n{when}: {offer}.\n"
                f"6 pistas indoor de cristal en {CLUB_CITY}. Reserva en la web y paga online.\n\n#padel #padelcoruña")
    if channel == "email":
        return (f"Asunto: {block['promo']['title']}: {offer}\n\nHola:\n\n{when} tienes pista con descuento: {offer}. "
                f"Reserva en la web; la pista se confirma al pagar.\n\nNos vemos en la pista.")
    return f"{block['promo']['title']} 🎾 {when}: {offer}. Reserva en la web y paga online."


def tournament_template(t, channel):
    d = t.date
    free = max((t.max_players or 0) - len(t.paid_registrations()), 0)
    details = [f"el {day_text(d)}"]
    if t.category:
        details.append(f"categoría {t.category.lower()}")
    if t.level:
        details.append(f"nivel {t.level}")
    line = ", ".join(details)
    price = f"Inscripción: {euros(t.price)} por jugador." if t.price else "Inscripción gratuita."
    places = f"Quedan {free} plazas." if free else "Plazas completas: apúntate a la lista de espera llamando al club."
    desc = f" {t.description.strip()}" if t.description else ""
    if channel == "instagram":
        return f"🏆 {t.name}\n\n{line[0].upper() + line[1:]}.{desc}\n{price} {places}\n\nInscripciones en la web del club.\n\n#padel #torneopadel #padelcoruña"
    if channel == "email":
        return f"Asunto: {t.name}: inscripciones abiertas\n\nHola:\n\nOrganizamos el {t.name}: {line}.{desc}\n\n{price} {places}\n\nTe puedes inscribir en la web del club.\n\nUn saludo."
    return f"🏆 {t.name}: {line}.{desc} {price} {places} Inscripciones en la web del club."


CHANNEL_HINTS = {
    "whatsapp": "Mensaje para el grupo de WhatsApp de socios: 2 o 3 frases, como mucho 1 emoji.",
    "instagram": "Publicación de Instagram: 3 a 5 líneas, 1 o 2 emojis y 3 hashtags al final.",
    "email": "Email a los socios: empieza con 'Asunto: ...', después un saludo breve y 1 o 2 párrafos cortos.",
}


# ---------- Rutas ----------

@club_api.route("/club/summary", methods=["GET"])
@jwt_required()
def club_summary():
    denied = require_admin()
    if denied:
        return denied

    try:
        club_day = date.fromisoformat(request.args.get("date")) if request.args.get("date") else club_today()
    except ValueError:
        return jsonify({"error": "Fecha no válida"}), 400

    courts_count = Court.query.filter_by(is_active=True).count() or 6
    stats = day_stats(club_day, courts_count)
    previous = day_stats(club_day - timedelta(days=7), courts_count)

    return jsonify({
        "today": stats,
        "same_day_last_week": previous,
        "weak_hours": weak_hours(courts_count),
        "ai_enabled": ai_enabled(),
    }), 200


@club_api.route("/club/ai/summary", methods=["POST"])
@jwt_required()
def club_ai_summary():
    denied = require_admin()
    if denied:
        return denied

    data = request.get_json(silent=True) or {}
    stats, previous, weak = data.get("today"), data.get("same_day_last_week"), data.get("weak_hours") or {"blocks": []}
    if not isinstance(stats, dict) or "by_unit" not in stats:
        return jsonify({"error": "Faltan los datos del día"}), 400

    def prompt():
        busy = ", ".join(f"{u['time']} {u['booked']}/{stats['courts']}" for u in stats["by_unit"])
        weak_text = "; ".join(f"{b['when']} {b['from']}-{b['to']} ({pct(b['occupancy'])}), propuesta {b['promo']['offer']}" for b in weak["blocks"][:3])
        facts = (
            f"Jornada: {stats['label']}. Reservas confirmadas: {stats['bookings']}. Pendientes de pago: {stats['pending_payment']}. "
            f"Ocupación: {pct(stats['occupancy'])} ({stats['booked_hours']} de {stats['capacity_hours']} horas de pista). "
            f"Ingresos: {euros(stats['revenue'])}. Mismo día de la semana pasada: "
            f"{pct(previous['occupancy']) if previous else 'sin datos'}, {previous['bookings'] if previous else 0} reservas. "
            f"Pistas ocupadas por media hora: {busy}. Franjas flojas: {weak_text or 'ninguna'}."
        )
        return ("Escribe el resumen del día para el encargado del club en 3 o 4 frases: cómo ha ido, "
                "la hora punta, la comparación con la semana pasada y una acción concreta para las horas flojas.", facts)

    return text_response(prompt, lambda: summary_template(stats, previous, weak))


@club_api.route("/club/ai/promo", methods=["POST"])
@jwt_required()
def club_ai_promo():
    denied = require_admin()
    if denied:
        return denied

    data = request.get_json(silent=True) or {}
    block = data.get("block")
    channel = data.get("channel") if data.get("channel") in CHANNEL_HINTS else "whatsapp"
    if not isinstance(block, dict) or "promo" not in block:
        return jsonify({"error": "Falta la franja"}), 400

    def prompt():
        facts = (f"Franja: {block['when']} de {block['from']} a {block['to']}. Ocupación habitual: {pct(block['occupancy'])}. "
                 f"Oferta: {block['promo']['title']}, {block['promo']['offer']}. La reserva se hace y se paga en la web del club.")
        return (f"Escribe el anuncio de esta promoción. {CHANNEL_HINTS[channel]}", facts)

    return text_response(prompt, lambda: promo_template(block, channel))


@club_api.route("/club/ai/tournament", methods=["POST"])
@jwt_required()
def club_ai_tournament():
    denied = require_admin()
    if denied:
        return denied

    data = request.get_json(silent=True) or {}
    tournament = Tournament.query.get(data.get("tournament_id") or 0)
    channel = data.get("channel") if data.get("channel") in CHANNEL_HINTS else "whatsapp"
    if tournament is None:
        return jsonify({"error": "Torneo no encontrado"}), 404

    def prompt():
        registered = len(tournament.paid_registrations())
        facts = (
            f"Torneo: {tournament.name}. Fecha: {day_text(tournament.date)}. Categoría: {tournament.category or 'sin indicar'}. "
            f"Nivel: {tournament.level or 'sin indicar'}. Precio por jugador: {euros(tournament.price)}. "
            f"Plazas: {tournament.max_players}, inscritos {registered}. Descripción: {tournament.description or 'sin descripción'}. "
            "Inscripción en la web del club."
        )
        return (f"Escribe el anuncio de este torneo. {CHANNEL_HINTS[channel]}", facts)

    return text_response(prompt, lambda: tournament_template(tournament, channel))


# ---------- Cuadro y horarios de torneo ----------

@club_api.route("/club/tournaments/<int:tournament_id>/plan", methods=["POST"])
@jwt_required()
def plan_tournament(tournament_id):
    """Propone (o guarda, con save=true) el cuadro por niveles y el horario de cada partido."""
    denied = require_admin()
    if denied:
        return denied

    # Importes aquí para no crear dependencias circulares al arrancar
    from sqlalchemy.orm.attributes import flag_modified
    from api.models import db, Ranking
    from api.routes import build_tournament_teams
    from api.tournament_planner import level_value, schedule_bracket, seeded_bracket

    tournament = Tournament.query.get(tournament_id)
    if tournament is None:
        return jsonify({"error": "Torneo no encontrado"}), 404

    data = request.get_json(silent=True) or {}
    try:
        start_clock = datetime.strptime(data.get("start_time") or "16:00", "%H:%M").time()
    except ValueError:
        return jsonify({"error": "Hora de inicio no válida"}), 400
    match_minutes = int(data.get("match_minutes") or 60)
    rest_minutes = int(data.get("rest_minutes") or 0)
    if match_minutes not in (60, 90) or rest_minutes not in (0, 30, 60):
        return jsonify({"error": "Duración o descanso no válidos"}), 400

    active_courts = Court.query.filter_by(is_active=True).order_by(Court.id).all()
    wanted = set(data.get("court_ids") or [c.id for c in active_courts])
    courts = [{"id": c.id, "name": c.name} for c in active_courts if c.id in wanted]
    if not courts:
        return jsonify({"error": "Elige al menos una pista"}), 400

    teams = build_tournament_teams(tournament.id)
    if len(teams) < 2:
        return jsonify({"error": "Hacen falta al menos 2 parejas completas para hacer el cuadro"}), 400

    players = {pid for t in teams for pid in (t["player_1_id"], t["player_2_id"])}
    levels = {u.id: level_value(u.level) for u in User.query.filter(User.id.in_(players)).all()}
    points = {r.user_id: r.points for r in Ranking.query.filter(Ranking.user_id.in_(players)).all()}

    bracket = seeded_bracket(teams, levels, points)

    # Jornada del torneo: de la hora de inicio al cierre (02:30 del día siguiente)
    start_day = tournament.date + timedelta(days=1) if start_clock.hour < 4 else tournament.date
    start = datetime.combine(start_day, start_clock)
    close = datetime.combine(tournament.date + timedelta(days=1), time(2, 30))

    own_ids = set((tournament.bracket or {}).get("reservation_ids") or [])
    busy = {}
    for reservation in reservations_between(tournament.date, tournament.date):
        if reservation.id in own_ids:
            continue
        if reservation.status == "pending_payment" and not is_active_hold(reservation, club_now()):
            continue
        busy.setdefault(reservation.court_id, []).append(reservation_bounds(reservation))

    scheduled, warnings = schedule_bracket(bracket, courts, busy, start, close, match_minutes, rest_minutes)
    bracket["settings"] = {
        "start_time": start_clock.strftime("%H:%M"),
        "match_minutes": match_minutes,
        "rest_minutes": rest_minutes,
        "court_ids": [c["id"] for c in courts],
    }

    if not data.get("save"):
        return jsonify({"bracket": bracket, "schedule": scheduled, "warnings": warnings, "saved": False}), 200

    # Guardar: solo si todavía no hay resultados
    current = tournament.bracket or {}
    has_results = any(
        m.get("winner") and m.get("team_1", {}) and m.get("team_2", {})
        and "bye" not in (m["team_1"].get("status"), m["team_2"].get("status"))
        for r in current.get("rounds", []) for m in r.get("matches", [])
    )
    if has_results:
        return jsonify({"error": "El torneo ya tiene resultados; no se puede rehacer el cuadro"}), 409
    if warnings:
        return jsonify({"error": "Hay partidos que no caben. Empieza antes, usa más pistas o partidos más cortos."}), 400

    admin_id = int(get_jwt_identity())
    for reservation_id in own_ids:
        old = CourtReservation.query.get(reservation_id)
        if old is not None and old.status == "tournament":
            db.session.delete(old)

    new_ids = []
    for item in scheduled:
        begin, finish = datetime.fromisoformat(item["start"]), datetime.fromisoformat(item["end"])
        reservation = CourtReservation(
            user_id=admin_id, court_id=item["court_id"], date=begin.date(),
            start_time=begin.time(), end_time=finish.time(), price=0, status="tournament",
        )
        db.session.add(reservation)
        db.session.flush()
        new_ids.append(reservation.id)

    bracket["reservation_ids"] = new_ids
    tournament.bracket = bracket
    tournament.bracket_generated_at = datetime.now()
    tournament.status = "closed"
    flag_modified(tournament, "bracket")
    db.session.commit()

    return jsonify({"bracket": bracket, "schedule": scheduled, "warnings": [], "saved": True}), 200


# ---------- Informe semanal o mensual ----------

def report_params():
    """period=week|month y date=AAAA-MM-DD (cualquier día del periodo). Por defecto, el último periodo completo."""
    period = request.args.get("period", "week")
    if period not in ("week", "month"):
        raise ValueError("period")
    raw = request.args.get("date")
    if raw:
        return period, date.fromisoformat(raw)
    today = club_today()
    if period == "month":
        return period, today.replace(day=1) - timedelta(days=1)
    return period, today - timedelta(days=today.weekday() + 7)


def build_report():
    from api.club_report import period_report

    period, day = report_params()
    courts = Court.query.filter_by(is_active=True).all()
    prices = [c.price_per_hour for c in courts if c.price_per_hour]
    return period_report(period, day, len(courts) or 6, round(sum(prices) / len(prices), 2) if prices else 24)


@club_api.route("/club/report", methods=["GET"])
@jwt_required()
def club_report():
    denied = require_admin()
    if denied:
        return denied
    try:
        return jsonify(build_report()), 200
    except ValueError:
        return jsonify({"error": "Periodo o fecha no válidos"}), 400


@club_api.route("/club/report.pdf", methods=["GET"])
@jwt_required()
def club_report_pdf():
    denied = require_admin()
    if denied:
        return denied
    from flask import Response
    from api.club_report import report_pdf

    try:
        data = build_report()
    except ValueError:
        return jsonify({"error": "Periodo o fecha no válidos"}), 400
    pdf = report_pdf(data, os.getenv("CLUB_NAME") or "Club de pádel")
    kind = "mensual" if data["period"] == "month" else "semanal"
    filename = f"informe-{kind}-{data['start'][:7] if data['period'] == 'month' else data['start']}.pdf"
    return Response(pdf, mimetype="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})
