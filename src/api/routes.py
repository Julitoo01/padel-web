import os
import random
from functools import wraps
from flask import Blueprint, request, jsonify, g
from datetime import datetime, time, timedelta
from werkzeug.security import generate_password_hash, check_password_hash
from flask_jwt_extended import (
    create_access_token,
    get_jwt_identity,
    jwt_required,
    verify_jwt_in_request,
)
import stripe
from sqlalchemy.orm.attributes import flag_modified

from api.models import (
    db,
    User,
    Court,
    CourtReservation,
    Coach,
    ClassReservation,
    Tournament,
    TournamentRegistration,
    Ranking,
)
from api.payments import (
    release_expired_holds, start_checkout, payments_available,
    start_tournament_checkout, expire_checkout,
)

api = Blueprint("api", __name__)


# -------------------------
# SESIÓN Y PERMISOS
# -------------------------
# El usuario siempre sale del token (JWT), nunca de un id que mande el navegador.

def session_user():
    """Usuario activo del token, o None."""
    try:
        user = User.query.get(int(get_jwt_identity()))
    except (TypeError, ValueError):
        return None
    if user is None or user.is_active is False:
        return None
    return user


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        verify_jwt_in_request()
        user = session_user()
        if user is None:
            return jsonify({"error": "Tu sesión ha caducado. Vuelve a iniciar sesión."}), 401
        g.user = user
        return fn(*args, **kwargs)
    return wrapper


def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        verify_jwt_in_request()
        user = session_user()
        if user is None:
            return jsonify({"error": "Tu sesión ha caducado. Vuelve a iniciar sesión."}), 401
        if user.role != "admin":
            return jsonify({"error": "Solo para administradores del club"}), 403
        g.user = user
        return fn(*args, **kwargs)
    return wrapper


def admin_emails():
    """Correos que son admin del club (variable ADMIN_EMAILS, separados por comas)."""
    return {e.strip().lower() for e in (os.getenv("ADMIN_EMAILS") or "").split(",") if e.strip()}


def apply_admin_emails(user):
    if user.email and user.email.lower() in admin_emails() and user.role != "admin":
        user.role = "admin"
        db.session.commit()

CLASS_PRICE = 360


def parse_date(date_string):
    return datetime.strptime(date_string, "%Y-%m-%d").date()


def parse_time(time_string):
    return datetime.strptime(time_string, "%H:%M").time()


def time_to_minutes(time_value):
    return time_value.hour * 60 + time_value.minute


def normalize_time_range(start_time, end_time):
    start_minutes = time_to_minutes(start_time)
    end_minutes = time_to_minutes(end_time)

    if end_minutes <= start_minutes:
        end_minutes += 24 * 60

    return start_minutes, end_minutes


def time_ranges_overlap(start_a, end_a, start_b, end_b):
    start_a_minutes, end_a_minutes = normalize_time_range(start_a, end_a)
    start_b_minutes, end_b_minutes = normalize_time_range(start_b, end_b)

    return start_a_minutes < end_b_minutes and end_a_minutes > start_b_minutes


def get_or_create_ranking(user_id):
    ranking_player = Ranking.query.filter_by(user_id=user_id).first()

    if not ranking_player:
        ranking_player = Ranking(
            user_id=user_id,
            points=0,
            matches_played=0,
            wins=0,
            losses=0,
        )
        db.session.add(ranking_player)
        db.session.flush()

    return ranking_player


def build_tournament_teams(tournament_id):
    """Parejas inscritas en el torneo, en orden de inscripción.

    Se emparejan por partner_id. Las inscripciones antiguas (sin partner_id)
    se emparejan por nombre y, si no, con la inscripción creada justo después,
    que es como se guardan las dos de cada pareja.
    """
    # Solo las parejas que han pagado entran en el cuadro
    registrations = (
        TournamentRegistration.query.filter_by(tournament_id=tournament_id)
        .filter(TournamentRegistration.status != "pending_payment")
        .order_by(TournamentRegistration.id)
        .all()
    )
    users = {
        u.id: u for u in User.query.filter(
            User.id.in_([r.user_id for r in registrations] or [0])
        ).all()
    }
    by_user = {r.user_id: r for r in registrations}

    def display_name(user):
        return user.name or user.email

    used = set()
    teams = []

    for index, registration in enumerate(registrations):
        if registration.user_id in used or registration.user_id not in users:
            continue

        partner = None
        if registration.partner_id and registration.partner_id in by_user:
            partner = by_user[registration.partner_id]
        else:
            player_name = display_name(users[registration.user_id])
            for other in registrations:
                if other.user_id in used or other.user_id == registration.user_id:
                    continue
                other_user = users.get(other.user_id)
                if other_user and registration.partner_name == display_name(other_user) \
                        and other.partner_name == player_name:
                    partner = other
                    break
            if partner is None and index + 1 < len(registrations):
                following = registrations[index + 1]
                if following.user_id not in used and following.partner_id in (None, registration.user_id):
                    partner = following

        if partner is None or partner.user_id in used or partner.user_id not in users:
            continue

        player_1 = users[registration.user_id]
        player_2 = users[partner.user_id]
        player_1_name = display_name(player_1)
        player_2_name = display_name(player_2)

        teams.append({
            "team_id": f"{player_1.id}-{player_2.id}",
            "player_1_id": player_1.id,
            "player_1": player_1_name,
            "player_2_id": player_2.id,
            "player_2": player_2_name,
            "label": f"{player_1_name} / {player_2_name}",
            "status": registration.status,
        })
        used.add(player_1.id)
        used.add(player_2.id)

    return teams


def seeded_tournament_bracket(teams):
    """Cuadro con cabezas de serie por nivel y ranking (el mismo que usa el panel del club)."""
    from api.tournament_planner import level_value, seeded_bracket

    players = {pid for team in teams for pid in (team["player_1_id"], team["player_2_id"])}
    levels = {u.id: level_value(u.level) for u in User.query.filter(User.id.in_(players)).all()}
    points = {
        r.user_id: (r.wins or 0) * 3 + (r.matches_played or 0)
        for r in Ranking.query.filter(Ranking.user_id.in_(players)).all()
    }
    return seeded_bracket(teams, levels, points)


def team_player_ids(team):
    team = team or {}
    return [pid for pid in (team.get("player_1_id"), team.get("player_2_id")) if pid]


def check_set(games_1, games_2, number):
    """Error si el set no es posible. Un set acaba 6-0 … 6-4, 7-5 o 7-6; el tercero
    también puede ser un súper tie-break (10-8, 12-10…)."""
    high, low = max(games_1, games_2), min(games_1, games_2)
    normal_set = (high == 6 and low <= 4) or (high == 7 and low in (5, 6))
    super_tiebreak = number == 3 and high >= 10 and high - low >= 2 and (high == 10 or high - low == 2)
    if low < 0 or not (normal_set or super_tiebreak):
        return f"El set {number} no es válido ({games_1}-{games_2}). Un set acaba 6-4, 7-5 o 7-6."
    return None


def winner_from_sets(raw_sets):
    """[[6, 4], [3, 6], [10, 8]] (juegos de la pareja 1 y de la 2) -> (1 o 2, sets limpios, error)."""
    try:
        sets = [
            [int(a), int(b)] for a, b in (raw_sets or [])
            if not (a in (None, "") and b in (None, ""))
        ]
    except (TypeError, ValueError):
        return None, None, "Escribe los juegos de cada set con números"

    if len(sets) < 2:
        return None, None, "Escribe al menos los dos primeros sets"
    if len(sets) > 3:
        return None, None, "Un partido tiene como mucho 3 sets"

    won = [0, 0]
    for number, (a, b) in enumerate(sets, start=1):
        error = check_set(a, b, number)
        if error:
            return None, None, error
        if number == 3 and won[0] != won[1]:
            return None, None, "Sobra el tercer set: el partido ya estaba decidido"
        won[0 if a > b else 1] += 1

    if won[0] == won[1]:
        return None, None, "Cada pareja ha ganado un set: falta el tercero"
    return (1 if won[0] > won[1] else 2), sets, None


def apply_match_to_ranking(winner, loser, sign):
    """Suma (sign=1) o resta (sign=-1) un partido de torneo al ranking de los 4 jugadores."""
    for user_id in team_player_ids(winner):
        entry = get_or_create_ranking(user_id)
        entry.matches_played = max((entry.matches_played or 0) + sign, 0)
        entry.wins = max((entry.wins or 0) + sign, 0)
    for user_id in team_player_ids(loser):
        entry = get_or_create_ranking(user_id)
        entry.matches_played = max((entry.matches_played or 0) + sign, 0)
        entry.losses = max((entry.losses or 0) + sign, 0)


def free_tournament_courts(tournament):
    for reservation_id in (tournament.bracket or {}).get("reservation_ids") or []:
        reservation = CourtReservation.query.get(reservation_id)
        if reservation is not None and reservation.status == "tournament":
            db.session.delete(reservation)


def next_power_of_two(number):
    power = 1

    while power < number:
        power *= 2

    return power


def get_round_name(teams_in_round):
    if teams_in_round == 2:
        return "Final"

    return f"1/{teams_in_round // 2}"


def advance_bye_winners(bracket):
    rounds = bracket.get("rounds", [])

    for round_index, round_data in enumerate(rounds):
        is_final_round = round_index == len(rounds) - 1

        for match_index, match in enumerate(round_data.get("matches", [])):
            winner = match.get("winner")

            if not winner:
                continue

            if is_final_round:
                bracket["champion"] = winner
                continue

            next_round_index = round_index + 1
            next_match_index = match_index // 2

            next_match = rounds[next_round_index]["matches"][next_match_index]

            if match_index % 2 == 0:
                if next_match.get("team_1") is None:
                    next_match["team_1"] = winner
            else:
                if next_match.get("team_2") is None:
                    next_match["team_2"] = winner


def generate_bracket(teams):
    shuffled_teams = teams[:]
    random.shuffle(shuffled_teams)

    original_team_count = len(shuffled_teams)
    bracket_size = next_power_of_two(original_team_count)

    while len(shuffled_teams) < bracket_size:
        shuffled_teams.append({
            "team_id": f"bye-{len(shuffled_teams)}",
            "player_1_id": None,
            "player_1": "BYE",
            "player_2_id": None,
            "player_2": "",
            "label": "BYE",
            "status": "bye",
        })

    rounds = []

    first_round_matches = []
    match_number = 1

    for index in range(0, len(shuffled_teams), 2):
        team_1 = shuffled_teams[index]
        team_2 = shuffled_teams[index + 1]

        winner = None

        if team_1.get("status") != "bye" and team_2.get("status") == "bye":
            winner = team_1

        if team_1.get("status") == "bye" and team_2.get("status") != "bye":
            winner = team_2

        first_round_matches.append({
            "match_id": f"R1-M{match_number}",
            "team_1": team_1,
            "team_2": team_2,
            "winner": winner,
        })

        match_number += 1

    rounds.append({
        "name": get_round_name(bracket_size),
        "matches": first_round_matches,
    })

    teams_in_round = bracket_size // 2
    round_index = 2

    while teams_in_round >= 2:
        matches = []

        for match_index in range(teams_in_round // 2):
            matches.append({
                "match_id": f"R{round_index}-M{match_index + 1}",
                "team_1": None,
                "team_2": None,
                "winner": None,
            })

        rounds.append({
            "name": get_round_name(teams_in_round),
            "matches": matches,
        })

        teams_in_round //= 2
        round_index += 1

    bracket = {
        "total_teams": original_team_count,
        "bracket_size": bracket_size,
        "rounds": rounds,
        "champion": None,
    }

    advance_bye_winners(bracket)

    return bracket


@api.route("/hello", methods=["GET"])
def handle_hello():
    return jsonify({"message": "Padel Web API running"}), 200


# -------------------------
# AUTH
# -------------------------

@api.route("/register", methods=["POST"])
def register():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    name = (data.get("name") or "").strip() or None
    level = data.get("level")
    # Nadie se da de alta como admin desde la web (ver ADMIN_EMAILS)
    role = "player"

    if not email or "@" not in email:
        return jsonify({"error": "Escribe un email válido"}), 400

    if len(password) < 6:
        return jsonify({"error": "La contraseña debe tener al menos 6 caracteres"}), 400

    existing_user = User.query.filter(db.func.lower(User.email) == email).first()

    if existing_user:
        return jsonify({"error": "Ya hay una cuenta con ese email"}), 400

    hashed_password = generate_password_hash(password)

    user = User(
        email=email,
        password=hashed_password,
        name=name,
        role=role,
        level=level,
        is_active=True,
    )

    db.session.add(user)
    db.session.commit()

    ranking_player = Ranking(
        user_id=user.id,
        points=0,
        matches_played=0,
        wins=0,
        losses=0,
    )

    db.session.add(ranking_player)
    db.session.commit()
    apply_admin_emails(user)

    access_token = create_access_token(identity=str(user.id))

    return jsonify({
        "message": "User registered successfully",
        "token": access_token,
        "user": user.serialize(),
    }), 201


@api.route("/login", methods=["POST"])
def login():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""

    if not email:
        return jsonify({"error": "Email is required"}), 400

    if not password:
        return jsonify({"error": "Password is required"}), 400

    user = User.query.filter(db.func.lower(User.email) == email).first()

    if user is None or not check_password_hash(user.password, password):
        return jsonify({"error": "Email o contraseña incorrectos"}), 401

    if user.is_active is False:
        return jsonify({"error": "Esta cuenta está desactivada. Llama al club."}), 403

    apply_admin_emails(user)

    access_token = create_access_token(identity=str(user.id))

    return jsonify({
        "message": "Login successful",
        "token": access_token,
        "user": user.serialize(),
    }), 200


# -------------------------
# USERS
# -------------------------

@api.route("/me", methods=["GET"])
@jwt_required()
def get_my_profile():
    """Perfil del usuario con sesión: datos, ranking, reservas y torneos."""
    user = current_user_from_token()

    if user is None:
        return jsonify({"error": "User not found"}), 404

    # Quita las reservas sin pagar que ya caducaron antes de enseñarlas
    release_expired_holds()

    ranking_data = None
    ranking_entry = Ranking.query.filter_by(user_id=user.id).first()

    if ranking_entry:
        matches_played = ranking_entry.matches_played or 0
        wins = ranking_entry.wins or 0
        is_eligible = matches_played >= RANKING_MIN_MATCHES
        eligible_players = sorted(
            [
                player for player in Ranking.query.all()
                if (player.matches_played or 0) >= RANKING_MIN_MATCHES
            ],
            key=ranking_sort_key,
            reverse=True,
        )
        position = None
        if is_eligible:
            position = next(
                (index + 1 for index, player in enumerate(eligible_players)
                 if player.id == ranking_entry.id),
                None,
            )

        ranking_data = {
            "matches_played": matches_played,
            "wins": wins,
            "losses": ranking_entry.losses or 0,
            "win_ratio": round((wins / matches_played) * 100) if matches_played > 0 else 0,
            "is_eligible": is_eligible,
            "position": position,
            "total_ranked": len(eligible_players),
            "minimum_matches_required": RANKING_MIN_MATCHES,
        }

    court_reservations = sorted(
        user.court_reservations,
        key=lambda reservation: (reservation.date, reservation.start_time),
    )
    class_reservations = sorted(
        user.class_reservations,
        key=lambda reservation: (reservation.date, reservation.start_time),
    )

    tournaments = []
    for registration in user.tournament_registrations:
        tournament = registration.tournament
        if tournament is None or registration.status == "pending_payment":
            continue
        tournaments.append({
            "registration_id": registration.id,
            "tournament_id": tournament.id,
            "name": tournament.name,
            "date": tournament.date.isoformat() if tournament.date else None,
            "category": tournament.category,
            "level": tournament.level,
            "tournament_status": tournament.status,
            "partner_name": registration.partner_name,
            "status": registration.status,
        })
    tournaments.sort(key=lambda item: item["date"] or "")

    return jsonify({
        "user": user.serialize(),
        "ranking": ranking_data,
        "court_reservations": [reservation.serialize() for reservation in court_reservations],
        "class_reservations": [reservation.serialize() for reservation in class_reservations],
        "tournaments": tournaments,
    }), 200


@api.route("/users", methods=["GET"])
@login_required
def get_users():
    """Lista de jugadores para elegir pareja. Los emails solo los ve un admin."""
    users = User.query.filter(User.is_active.isnot(False)).order_by(User.name).all()
    if g.user.role == "admin":
        return jsonify([user.serialize() for user in users]), 200
    return jsonify([
        {"id": u.id, "name": u.name or u.email.split("@")[0], "level": u.level, "role": u.role}
        for u in users
    ]), 200


def current_user_from_token():
    """Usuario del token JWT, o None si ya no existe."""
    identity = get_jwt_identity()
    try:
        return User.query.get(int(identity))
    except (TypeError, ValueError):
        return None


def can_manage_user(current_user, user_id):
    """Solo el propio usuario o un admin pueden ver o cambiar una cuenta."""
    return current_user is not None and (
        current_user.id == user_id or current_user.role == "admin"
    )


@api.route("/users/<int:user_id>", methods=["GET"])
@jwt_required()
def get_user(user_id):
    current_user = current_user_from_token()

    if not can_manage_user(current_user, user_id):
        return jsonify({"error": "No tienes permiso para ver este usuario"}), 403

    user = User.query.get(user_id)

    if user is None:
        return jsonify({"error": "User not found"}), 404

    return jsonify(user.serialize()), 200


@api.route("/users", methods=["POST"])
@admin_required
def create_user():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    if not data.get("email"):
        return jsonify({"error": "email is required"}), 400

    if not data.get("password"):
        return jsonify({"error": "password is required"}), 400

    existing_user = User.query.filter_by(email=data.get("email")).first()

    if existing_user:
        return jsonify({"error": "User already exists"}), 400

    hashed_password = generate_password_hash(data.get("password"))

    user = User(
        email=data.get("email"),
        password=hashed_password,
        name=data.get("name"),
        role=data.get("role", "player"),
        level=data.get("level"),
        is_active=data.get("is_active", True),
    )

    db.session.add(user)
    db.session.commit()

    ranking_player = Ranking(
        user_id=user.id,
        points=0,
        matches_played=0,
        wins=0,
        losses=0,
    )

    db.session.add(ranking_player)
    db.session.commit()

    return jsonify(user.serialize()), 201


@api.route("/users/<int:user_id>", methods=["PUT"])
@jwt_required()
def update_user(user_id):
    current_user = current_user_from_token()

    if not can_manage_user(current_user, user_id):
        return jsonify({"error": "No tienes permiso para cambiar este usuario"}), 403

    user = User.query.get(user_id)

    if user is None:
        return jsonify({"error": "User not found"}), 404

    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    new_email = (data.get("email") or user.email).strip().lower()
    if new_email != (user.email or "").lower():
        if User.query.filter(db.func.lower(User.email) == new_email, User.id != user.id).first():
            return jsonify({"error": "Ya hay una cuenta con ese email"}), 400
    user.email = new_email

    if data.get("password"):
        user.password = generate_password_hash(data.get("password"))

    user.name = data.get("name", user.name)
    user.level = data.get("level", user.level)

    # Rol y estado de la cuenta solo los cambia un admin
    if current_user.role == "admin":
        user.role = data.get("role", user.role)
        user.is_active = data.get("is_active", user.is_active)

    db.session.commit()

    return jsonify(user.serialize()), 200


@api.route("/users/<int:user_id>", methods=["DELETE"])
@jwt_required()
def delete_user(user_id):
    current_user = current_user_from_token()

    if not can_manage_user(current_user, user_id):
        return jsonify({"error": "No tienes permiso para borrar este usuario"}), 403

    user = User.query.get(user_id)

    if user is None:
        return jsonify({"error": "User not found"}), 404

    ranking_player = Ranking.query.filter_by(user_id=user_id).first()

    if ranking_player:
        db.session.delete(ranking_player)

    db.session.delete(user)
    db.session.commit()

    return jsonify({"message": "User deleted successfully"}), 200


# -------------------------
# COURTS
# -------------------------

@api.route("/courts", methods=["GET"])
def get_courts():
    courts = Court.query.all()
    return jsonify([court.serialize() for court in courts]), 200


@api.route("/courts/<int:court_id>", methods=["GET"])
def get_court(court_id):
    court = Court.query.get(court_id)

    if court is None:
        return jsonify({"error": "Court not found"}), 404

    return jsonify(court.serialize()), 200


# Horario del club para las pistas (cierra de madrugada, al día siguiente)
COURT_OPENING_TIME = time(16, 0)
COURT_CLOSING_TIME = time(2, 30)
COURT_UNIT_MINUTES = 30


def get_court_time_units():
    """Franjas de 30 minutos desde la apertura hasta el cierre: [("16:00", "16:30"), ...]."""
    units = []
    current = datetime.combine(datetime.today(), COURT_OPENING_TIME)
    closing = datetime.combine(datetime.today() + timedelta(days=1), COURT_CLOSING_TIME)

    while current < closing:
        unit_end = current + timedelta(minutes=COURT_UNIT_MINUTES)
        units.append((current.strftime("%H:%M"), unit_end.strftime("%H:%M")))
        current = unit_end

    return units


@api.route("/courts/<int:court_id>/availability", methods=["GET"])
def get_court_availability(court_id):
    release_expired_holds()
    court = Court.query.get(court_id)

    if court is None:
        return jsonify({"error": "Court not found"}), 404

    selected_date_param = request.args.get("date")

    if selected_date_param:
        selected_date = parse_date(selected_date_param)
    else:
        selected_date = datetime.today().date()

    week_start = selected_date - timedelta(days=selected_date.weekday())

    # Franjas de 30 minutos entre la apertura y el cierre del club.
    # El frontend combina 2 o 3 franjas seguidas para reservas de 1h o 1h30.
    court_slots = get_court_time_units()

    week_days = []

    for day_index in range(7):
        current_date = week_start + timedelta(days=day_index)
        slots = []

        for slot_start_string, slot_end_string in court_slots:
            slot_start = parse_time(slot_start_string)
            slot_end = parse_time(slot_end_string)

            if slot_start < COURT_OPENING_TIME:
                slot_date = current_date + timedelta(days=1)
            else:
                slot_date = current_date

            slot_start_datetime = datetime.combine(slot_date, slot_start)
            slot_end_datetime = datetime.combine(slot_date, slot_end)

            if slot_end <= slot_start:
                slot_end_datetime = slot_end_datetime + timedelta(days=1)

            candidate_start_date = slot_start_datetime.date() - timedelta(days=1)
            candidate_end_date = slot_end_datetime.date()

            reservations = CourtReservation.query.filter(
                CourtReservation.court_id == court_id,
                CourtReservation.date >= candidate_start_date,
                CourtReservation.date <= candidate_end_date,
            ).all()

            is_available = True

            for reservation in reservations:
                reservation_start_datetime = datetime.combine(
                    reservation.date,
                    reservation.start_time,
                )

                reservation_end_datetime = datetime.combine(
                    reservation.date,
                    reservation.end_time,
                )

                if reservation.end_time <= reservation.start_time:
                    reservation_end_datetime = reservation_end_datetime + timedelta(days=1)

                overlaps = (
                    slot_start_datetime < reservation_end_datetime
                    and slot_end_datetime > reservation_start_datetime
                )

                if overlaps:
                    is_available = False
                    break

            slots.append({
                "date": slot_date.isoformat(),
                "start_time": slot_start.strftime("%H:%M"),
                "end_time": slot_end.strftime("%H:%M"),
                "available": is_available,
            })

        week_days.append({
            "date": current_date.isoformat(),
            "day_name": current_date.strftime("%A"),
            "slots": slots,
        })

    return jsonify({
        "court_id": court.id,
        "court_name": court.name,
        "week_start": week_start.isoformat(),
        "days": week_days,
    }), 200


@api.route("/courts", methods=["POST"])
@admin_required
def create_court():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    if not data.get("name"):
        return jsonify({"error": "Court name is required"}), 400

    court = Court(
        name=data.get("name"),
        court_type=data.get("court_type"),
        price_per_hour=data.get("price_per_hour", 20),
        is_active=data.get("is_active", True),
    )

    db.session.add(court)
    db.session.commit()

    return jsonify(court.serialize()), 201


@api.route("/courts/<int:court_id>", methods=["PUT"])
@admin_required
def update_court(court_id):
    court = Court.query.get(court_id)

    if court is None:
        return jsonify({"error": "Court not found"}), 404

    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    court.name = data.get("name", court.name)
    court.court_type = data.get("court_type", court.court_type)
    court.price_per_hour = data.get("price_per_hour", court.price_per_hour)
    court.is_active = data.get("is_active", court.is_active)

    db.session.commit()

    return jsonify(court.serialize()), 200


@api.route("/courts/<int:court_id>", methods=["DELETE"])
@admin_required
def delete_court(court_id):
    court = Court.query.get(court_id)

    if court is None:
        return jsonify({"error": "Court not found"}), 404

    db.session.delete(court)
    db.session.commit()

    return jsonify({"message": "Court deleted successfully"}), 200


# -------------------------
# COURT RESERVATIONS
# -------------------------

@api.route("/court-reservations", methods=["GET"])
@admin_required
def get_court_reservations():
    reservations = CourtReservation.query.all()
    return jsonify([reservation.serialize() for reservation in reservations]), 200


@api.route("/court-reservations", methods=["POST"])
@login_required
def create_court_reservation():
    # La reserva queda pendiente hasta que se paga (ver api/payments.py)
    release_expired_holds()

    if not payments_available():
        return jsonify({"error": "La reserva online todavía no está activa. Para reservar, llama al club."}), 503

    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    required_fields = ["court_id", "date", "start_time", "end_time"]

    for field in required_fields:
        if not data.get(field):
            return jsonify({"error": f"{field} is required"}), 400

    user = g.user

    court = Court.query.get(data.get("court_id"))

    if court is None:
        return jsonify({"error": "Court not found"}), 404

    if not court.is_active:
        return jsonify({"error": "Court is not active"}), 400

    reservation_date = parse_date(data.get("date"))
    start_time = parse_time(data.get("start_time"))
    end_time = parse_time(data.get("end_time"))

    reservation_start_datetime = datetime.combine(reservation_date, start_time)
    reservation_end_datetime = datetime.combine(reservation_date, end_time)

    if end_time <= start_time:
        reservation_end_datetime = reservation_end_datetime + timedelta(days=1)

    # Hora de A Coruña (el servidor puede estar en UTC)
    from api.club import club_now

    if reservation_start_datetime < club_now():
        return jsonify({
            "error": "No se pueden reservar pistas en fechas u horas pasadas"
        }), 400

    duration_minutes = int(
        (reservation_end_datetime - reservation_start_datetime).total_seconds() / 60
    )

    if duration_minutes not in (60, 90):
        return jsonify({
            "error": "Las reservas de pista deben ser de 1 hora o de 1 hora y media"
        }), 400

    # Se puede empezar en cualquier franja de 30 minutos, siempre que la
    # reserva termine antes del cierre del club.
    if start_time.minute not in (0, 30):
        return jsonify({
            "error": "Las reservas empiezan en punto o y media"
        }), 400

    opening_datetime = datetime.combine(reservation_date, COURT_OPENING_TIME)
    if start_time < COURT_OPENING_TIME:
        # Reservas de madrugada: pertenecen a la jornada del día anterior
        opening_datetime = opening_datetime - timedelta(days=1)
    closing_datetime = datetime.combine(
        opening_datetime.date() + timedelta(days=1), COURT_CLOSING_TIME
    )

    if (
        reservation_start_datetime < opening_datetime
        or reservation_end_datetime > closing_datetime
    ):
        return jsonify({
            "error": "Horario no permitido. Las pistas se reservan entre las 16:00 y las 02:30"
        }), 400

    candidate_start_date = reservation_start_datetime.date() - timedelta(days=1)
    candidate_end_date = reservation_end_datetime.date()

    existing_reservations = CourtReservation.query.filter(
        CourtReservation.court_id == data.get("court_id"),
        CourtReservation.date >= candidate_start_date,
        CourtReservation.date <= candidate_end_date,
    ).all()

    for existing_reservation in existing_reservations:
        existing_start_datetime = datetime.combine(
            existing_reservation.date,
            existing_reservation.start_time,
        )

        existing_end_datetime = datetime.combine(
            existing_reservation.date,
            existing_reservation.end_time,
        )

        if existing_reservation.end_time <= existing_reservation.start_time:
            existing_end_datetime = existing_end_datetime + timedelta(days=1)

        overlaps = (
            reservation_start_datetime < existing_end_datetime
            and reservation_end_datetime > existing_start_datetime
        )

        if overlaps:
            return jsonify({
                "error": "Esta pista ya está reservada en ese horario"
            }), 400

    # El precio se calcula en el servidor, nunca se acepta el que manda el navegador
    reservation = CourtReservation(
        user_id=user.id,
        court_id=data.get("court_id"),
        date=reservation_date,
        start_time=start_time,
        end_time=end_time,
        price=round(float(court.price_per_hour or 0) * duration_minutes / 60, 2),
    )

    try:
        checkout_url = start_checkout(reservation, user)
    except stripe.error.StripeError as error:
        print("Stripe error:", error)
        return jsonify({"error": "No se pudo iniciar el pago. Inténtalo de nuevo."}), 502

    return jsonify({**reservation.serialize(), "checkout_url": checkout_url}), 201


@api.route("/court-reservations/<int:reservation_id>", methods=["DELETE"])
@login_required
def delete_court_reservation(reservation_id):
    reservation = CourtReservation.query.get(reservation_id)

    if reservation is None:
        return jsonify({"error": "Reservation not found"}), 404

    if g.user.role != "admin" and reservation.user_id != g.user.id:
        return jsonify({"error": "No puedes borrar una reserva de otra persona"}), 403

    if g.user.role != "admin" and reservation.status == "confirmed":
        return jsonify({"error": "Para anular una reserva pagada, llama al club"}), 400

    db.session.delete(reservation)
    db.session.commit()

    return jsonify({"message": "Reservation deleted successfully"}), 200


# -------------------------
# COACHES
# -------------------------

@api.route("/coaches", methods=["GET"])
def get_coaches():
    coaches = Coach.query.all()
    return jsonify([coach.serialize() for coach in coaches]), 200


@api.route("/coaches/<int:coach_id>", methods=["GET"])
def get_coach(coach_id):
    coach = Coach.query.get(coach_id)

    if coach is None:
        return jsonify({"error": "Coach not found"}), 404

    return jsonify(coach.serialize()), 200


@api.route("/coaches/<int:coach_id>/availability", methods=["GET"])
def get_coach_availability(coach_id):
    coach = Coach.query.get(coach_id)

    if coach is None:
        return jsonify({"error": "Coach not found"}), 404

    selected_date_param = request.args.get("date")

    if selected_date_param:
        selected_date = parse_date(selected_date_param)
    else:
        selected_date = datetime.today().date()

    week_start = selected_date - timedelta(days=selected_date.weekday())

    slot_starts = [
        "16:00",
        "17:00",
        "18:00",
        "19:00",
        "20:00",
        "21:00",
        "22:00",
        "23:00",
    ]

    week_days = []

    for day_index in range(7):
        current_date = week_start + timedelta(days=day_index)

        reservations = ClassReservation.query.filter_by(
            coach_id=coach_id,
            date=current_date,
        ).all()

        slots = []

        for slot_start_string in slot_starts:
            slot_start = parse_time(slot_start_string)

            if slot_start_string == "23:00":
                slot_end = parse_time("00:00")
            else:
                slot_end_hour = int(slot_start_string.split(":")[0]) + 1
                slot_end = parse_time(f"{slot_end_hour:02d}:00")

            is_available = True

            for reservation in reservations:
                if time_ranges_overlap(
                    slot_start,
                    slot_end,
                    reservation.start_time,
                    reservation.end_time,
                ):
                    is_available = False
                    break

            slots.append({
                "start_time": slot_start.strftime("%H:%M"),
                "end_time": slot_end.strftime("%H:%M"),
                "available": is_available,
            })

        week_days.append({
            "date": current_date.isoformat(),
            "day_name": current_date.strftime("%A"),
            "slots": slots,
        })

    return jsonify({
        "coach_id": coach.id,
        "coach_name": coach.name,
        "week_start": week_start.isoformat(),
        "days": week_days,
    }), 200


@api.route("/coaches", methods=["POST"])
@admin_required
def create_coach():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    if not data.get("name"):
        return jsonify({"error": "Coach name is required"}), 400

    coach = Coach(
        name=data.get("name"),
        bio=data.get("bio"),
        level=data.get("level"),
        price_private=CLASS_PRICE,
        price_group=CLASS_PRICE,
        is_active=data.get("is_active", True),
    )

    db.session.add(coach)
    db.session.commit()

    return jsonify(coach.serialize()), 201


@api.route("/coaches/<int:coach_id>", methods=["PUT"])
@admin_required
def update_coach(coach_id):
    coach = Coach.query.get(coach_id)

    if coach is None:
        return jsonify({"error": "Coach not found"}), 404

    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    coach.name = data.get("name", coach.name)
    coach.bio = data.get("bio", coach.bio)
    coach.level = data.get("level", coach.level)
    coach.price_private = CLASS_PRICE
    coach.price_group = CLASS_PRICE
    coach.is_active = data.get("is_active", coach.is_active)

    db.session.commit()

    return jsonify(coach.serialize()), 200


@api.route("/coaches/<int:coach_id>", methods=["DELETE"])
@admin_required
def delete_coach(coach_id):
    coach = Coach.query.get(coach_id)

    if coach is None:
        return jsonify({"error": "Coach not found"}), 404

    db.session.delete(coach)
    db.session.commit()

    return jsonify({"message": "Coach deleted successfully"}), 200


# -------------------------
# CLASS RESERVATIONS
# -------------------------

@api.route("/class-reservations", methods=["GET"])
@admin_required
def get_class_reservations():
    reservations = ClassReservation.query.all()
    return jsonify([reservation.serialize() for reservation in reservations]), 200


@api.route("/class-reservations", methods=["POST"])
@login_required
def create_class_reservation():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    required_fields = [
        "coach_id",
        "date",
        "start_time",
        "end_time",
        "class_type",
    ]

    for field in required_fields:
        if not data.get(field):
            return jsonify({"error": f"{field} is required"}), 400

    user = g.user

    coach = Coach.query.get(data.get("coach_id"))

    if coach is None:
        return jsonify({"error": "Coach not found"}), 404

    class_date = parse_date(data.get("date"))
    start_time = parse_time(data.get("start_time"))
    end_time = parse_time(data.get("end_time"))

    class_datetime = datetime.combine(class_date, start_time)

    if class_datetime < datetime.now():
        return jsonify({
            "error": "No se pueden reservar clases en fechas u horas pasadas"
        }), 400

    if end_time <= start_time:
        return jsonify({
            "error": "La hora de fin debe ser posterior a la hora de inicio"
        }), 400

    existing_classes = ClassReservation.query.filter_by(
        coach_id=data.get("coach_id"),
        date=class_date,
    ).all()

    for existing_class in existing_classes:
        if time_ranges_overlap(
            start_time,
            end_time,
            existing_class.start_time,
            existing_class.end_time,
        ):
            return jsonify({
                "error": "Este profesor ya tiene una clase reservada en ese horario"
            }), 400

    reservation = ClassReservation(
        user_id=user.id,
        coach_id=data.get("coach_id"),
        date=class_date,
        start_time=start_time,
        end_time=end_time,
        class_type=data.get("class_type"),
        level=data.get("level"),
        price=CLASS_PRICE,
        status="confirmed",
    )

    db.session.add(reservation)
    db.session.commit()

    return jsonify(reservation.serialize()), 201


@api.route("/class-reservations/<int:reservation_id>", methods=["DELETE"])
@login_required
def delete_class_reservation(reservation_id):
    reservation = ClassReservation.query.get(reservation_id)

    if reservation is None:
        return jsonify({"error": "Class reservation not found"}), 404

    if g.user.role != "admin" and reservation.user_id != g.user.id:
        return jsonify({"error": "No puedes borrar una reserva de otra persona"}), 403

    db.session.delete(reservation)
    db.session.commit()

    return jsonify({"message": "Class reservation deleted successfully"}), 200


# -------------------------
# TOURNAMENTS
# -------------------------

@api.route("/tournaments", methods=["GET"])
def get_tournaments():
    release_expired_holds()
    tournaments = Tournament.query.all()
    return jsonify([tournament.serialize() for tournament in tournaments]), 200


@api.route("/tournaments/<int:tournament_id>", methods=["GET"])
def get_tournament(tournament_id):
    release_expired_holds()
    tournament = Tournament.query.get(tournament_id)

    if tournament is None:
        return jsonify({"error": "Tournament not found"}), 404

    return jsonify(tournament.serialize()), 200


@api.route("/tournaments", methods=["POST"])
@admin_required
def create_tournament():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    required_fields = ["name", "date", "max_players"]

    for field in required_fields:
        if not data.get(field):
            return jsonify({"error": f"{field} is required"}), 400

    tournament = Tournament(
        name=data.get("name"),
        date=parse_date(data.get("date")),
        category=data.get("category"),
        level=data.get("level"),
        max_players=data.get("max_players"),
        price=data.get("price", 0),
        status="open",
        description=data.get("description"),
        bracket=None,
        bracket_generated_at=None,
    )

    db.session.add(tournament)
    db.session.commit()

    return jsonify({
        "message": "Torneo creado correctamente",
        "tournament": tournament.serialize(),
    }), 201


@api.route("/tournaments/<int:tournament_id>", methods=["PUT"])
@admin_required
def update_tournament(tournament_id):
    tournament = Tournament.query.get(tournament_id)

    if tournament is None:
        return jsonify({"error": "Tournament not found"}), 404

    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    if tournament.status == "closed":
        return jsonify({
            "error": "Los torneos cerrados no se pueden editar"
        }), 400

    tournament.name = data.get("name", tournament.name)

    if data.get("date"):
        tournament.date = parse_date(data.get("date"))

    tournament.category = data.get("category", tournament.category)
    tournament.level = data.get("level", tournament.level)

    try:
        max_players = int(data.get("max_players", tournament.max_players))
    except (TypeError, ValueError):
        return jsonify({"error": "Número de plazas no válido"}), 400
    registered = len(tournament.registrations or [])
    if max_players < max(registered, 4):
        return jsonify({
            "error": f"Las plazas no pueden ser menos de {max(registered, 4)} (ya hay {registered} inscritos)"
        }), 400
    tournament.max_players = max_players
    tournament.price = data.get("price", tournament.price)
    tournament.status = "open"
    tournament.description = data.get("description", tournament.description)

    db.session.commit()

    return jsonify({
        "message": "Torneo actualizado correctamente",
        "tournament": tournament.serialize(),
    }), 200


@api.route("/tournaments/<int:tournament_id>/close", methods=["PUT"])
@admin_required
def close_tournament(tournament_id):
    tournament = Tournament.query.get(tournament_id)

    if tournament is None:
        return jsonify({"error": "Tournament not found"}), 404

    if tournament.status == "closed" and tournament.bracket:
        return jsonify({
            "message": "Tournament already closed. Bracket already generated.",
            "tournament": tournament.serialize(),
            "bracket": tournament.bracket,
        }), 200

    teams = build_tournament_teams(tournament_id)

    if len(teams) < 2:
        return jsonify({
            "error": "No hay suficientes parejas pagadas para cerrar el torneo y generar el cuadro"
        }), 400

    # Las parejas que estaban pagando se quedan fuera: se cierra su pago para que no se cobre
    for registration in [r for r in tournament.registrations if r.status == "pending_payment"]:
        expire_checkout(registration.payment_session_id)
        db.session.delete(registration)

    bracket = seeded_tournament_bracket(teams)

    tournament.status = "closed"
    tournament.bracket = bracket
    tournament.bracket_generated_at = datetime.now()
    flag_modified(tournament, "bracket")

    db.session.commit()

    return jsonify({
        "message": "Inscripciones cerradas. Cuadro generado.",
        "tournament": tournament.serialize(),
        "bracket": tournament.bracket,
    }), 200


def bracket_has_results(bracket):
    for round_data in (bracket or {}).get("rounds", []):
        for match in round_data.get("matches", []):
            team_1, team_2 = match.get("team_1") or {}, match.get("team_2") or {}
            if match.get("winner") and team_1 and team_2 and "bye" not in (team_1.get("status"), team_2.get("status")):
                return True
    return False


@api.route("/tournaments/<int:tournament_id>/reopen", methods=["PUT"])
@admin_required
def reopen_tournament(tournament_id):
    """Vuelve a abrir las inscripciones (solo si el cuadro aún no tiene resultados)."""
    tournament = Tournament.query.get(tournament_id)

    if tournament is None:
        return jsonify({"error": "Tournament not found"}), 404

    if bracket_has_results(tournament.bracket):
        return jsonify({"error": "El cuadro ya tiene resultados; no se pueden reabrir las inscripciones"}), 409

    free_tournament_courts(tournament)
    tournament.status = "open"
    tournament.bracket = None
    tournament.bracket_generated_at = None
    db.session.commit()

    return jsonify({
        "message": "Inscripciones abiertas de nuevo",
        "tournament": tournament.serialize(),
    }), 200


@api.route("/tournaments/<int:tournament_id>/join", methods=["DELETE"])
@login_required
def leave_tournament(tournament_id):
    """Borra la inscripción de la pareja (el propio jugador o el admin, con inscripciones abiertas)."""
    tournament = Tournament.query.get(tournament_id)

    if tournament is None:
        return jsonify({"error": "Tournament not found"}), 404

    if tournament.status != "open":
        return jsonify({"error": "Las inscripciones ya están cerradas. Llama al club."}), 400

    user_id = g.user.id
    data = request.get_json(silent=True) or {}
    if g.user.role == "admin" and data.get("user_id"):
        user_id = int(data.get("user_id"))

    registration = TournamentRegistration.query.filter_by(
        tournament_id=tournament_id, user_id=user_id
    ).first()

    if registration is None:
        return jsonify({"error": "No estás inscrito en este torneo"}), 404

    if g.user.role != "admin" and registration.status != "pending_payment":
        return jsonify({"error": "La inscripción ya está pagada. Para anularla, llama al club."}), 400

    if registration.status == "pending_payment":
        pending = TournamentRegistration.query.filter_by(
            payment_session_id=registration.payment_session_id
        ).all() if registration.payment_session_id else [registration]
        expire_checkout(registration.payment_session_id)
        for reg in pending:
            db.session.delete(reg)
        db.session.commit()
        return jsonify({"message": "Inscripción anulada", "tournament": tournament.serialize()}), 200

    team = next(
        (t for t in build_tournament_teams(tournament_id) if user_id in (t["player_1_id"], t["player_2_id"])),
        None,
    )
    pair_ids = [team["player_1_id"], team["player_2_id"]] if team else [user_id]
    for reg in TournamentRegistration.query.filter(
        TournamentRegistration.tournament_id == tournament_id,
        TournamentRegistration.user_id.in_(pair_ids),
    ).all():
        db.session.delete(reg)
    db.session.commit()

    return jsonify({"message": "Inscripción anulada", "tournament": tournament.serialize()}), 200


@api.route("/tournaments/<int:tournament_id>/bracket", methods=["GET"])
def get_tournament_bracket(tournament_id):
    tournament = Tournament.query.get(tournament_id)

    if tournament is None:
        return jsonify({"error": "Tournament not found"}), 404

    if tournament.status != "closed":
        return jsonify({
            "error": "El cuadro estará disponible cuando se cierren las inscripciones"
        }), 403

    if not tournament.bracket:
        teams = build_tournament_teams(tournament_id)

        if len(teams) < 2:
            return jsonify({
                "error": "No hay suficientes parejas para generar el cuadro"
            }), 400

        tournament.bracket = seeded_tournament_bracket(teams)
        tournament.bracket_generated_at = datetime.now()
        db.session.commit()

    return jsonify({
        "tournament": tournament.serialize(),
        "total_teams": tournament.bracket.get("total_teams", 0),
        "bracket_size": tournament.bracket.get("bracket_size", 0),
        "rounds": tournament.bracket.get("rounds", []),
        "champion": tournament.bracket.get("champion"),
        "bracket_generated_at": tournament.bracket_generated_at.isoformat()
        if tournament.bracket_generated_at else None,
    }), 200


@api.route("/tournaments/<int:tournament_id>/bracket/matches/<match_id>/winner", methods=["PUT"])
@admin_required
def update_bracket_match_winner(tournament_id, match_id):
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    winner_team_id = data.get("winner_team_id")
    sets = None

    if data.get("sets") is not None:
        # Con el marcador, el ganador lo calcula el servidor
        side, sets, score_error = winner_from_sets(data.get("sets"))
        if score_error:
            return jsonify({"error": score_error}), 400
        winner_team_id = side
    elif not winner_team_id:
        return jsonify({"error": "Escribe el resultado del partido"}), 400

    tournament = Tournament.query.get(tournament_id)

    if tournament is None:
        return jsonify({"error": "Tournament not found"}), 404

    if tournament.status != "closed":
        return jsonify({
            "error": "Solo se pueden actualizar resultados cuando el torneo está cerrado"
        }), 400

    if not tournament.bracket:
        return jsonify({"error": "El torneo no tiene cuadro generado"}), 400

    bracket = tournament.bracket
    rounds = bracket.get("rounds", [])

    current_round_index = None
    current_match_index = None
    current_match = None

    for round_index, round_data in enumerate(rounds):
        for match_index, match in enumerate(round_data.get("matches", [])):
            if match.get("match_id") == match_id:
                current_round_index = round_index
                current_match_index = match_index
                current_match = match
                break

        if current_match:
            break

    if current_match is None:
        return jsonify({"error": "Match not found in bracket"}), 404

    team_1 = current_match.get("team_1")
    team_2 = current_match.get("team_2")

    valid_winner = None

    if sets is not None:
        # El marcador va siempre de la pareja de arriba (team_1) a la de abajo (team_2)
        winner_team_id = ((team_1 if winner_team_id == 1 else team_2) or {}).get("team_id")

    if team_1 and team_1.get("team_id") == winner_team_id:
        valid_winner = team_1

    if team_2 and team_2.get("team_id") == winner_team_id:
        valid_winner = team_2

    if valid_winner is None or valid_winner.get("status") == "bye":
        return jsonify({
            "error": "Esa pareja no juega este partido"
        }), 400

    if not team_1 or not team_2 or "bye" in (team_1.get("status"), team_2.get("status")):
        return jsonify({"error": "Este partido todavía no tiene las dos parejas"}), 400

    is_final_round = current_round_index == len(rounds) - 1
    next_match = None

    if not is_final_round:
        next_match = rounds[current_round_index + 1]["matches"][current_match_index // 2]
        if next_match.get("winner"):
            return jsonify({
                "error": "La siguiente ronda ya tiene resultado. Corrige primero ese partido."
            }), 409

    previous_winner = current_match.get("winner")
    if previous_winner and previous_winner.get("team_id") == valid_winner.get("team_id"):
        # Mismo ganador: solo cambia el marcador
        current_match["score"] = sets
        tournament.bracket = bracket
        flag_modified(tournament, "bracket")
        db.session.commit()
        return jsonify({
            "message": "Resultado guardado",
            "tournament": tournament.serialize(),
            "bracket": tournament.bracket,
        }), 200

    # Cada partido de torneo cuenta en el ranking; si se corrige, se deshace el anterior
    if previous_winner and current_match.get("ranked"):
        previous_loser = team_2 if previous_winner.get("team_id") == team_1.get("team_id") else team_1
        apply_match_to_ranking(previous_winner, previous_loser, -1)

    loser = team_2 if valid_winner is team_1 else team_1
    apply_match_to_ranking(valid_winner, loser, 1)
    current_match["winner"] = valid_winner
    current_match["score"] = sets
    current_match["ranked"] = True

    if next_match is not None:
        if current_match_index % 2 == 0:
            next_match["team_1"] = valid_winner
        else:
            next_match["team_2"] = valid_winner
    else:
        bracket["champion"] = valid_winner

    tournament.bracket = bracket
    flag_modified(tournament, "bracket")
    db.session.commit()

    return jsonify({
        "message": "Resultado guardado",
        "tournament": tournament.serialize(),
        "bracket": tournament.bracket,
    }), 200

@api.route("/tournaments/<int:tournament_id>", methods=["DELETE"])
@admin_required
def delete_tournament(tournament_id):
    tournament = Tournament.query.get(tournament_id)

    if tournament is None:
        return jsonify({"error": "Tournament not found"}), 404

    # Libera las pistas que el cuadro tenía bloqueadas
    free_tournament_courts(tournament)

    db.session.delete(tournament)
    db.session.commit()

    return jsonify({"message": "Torneo eliminado correctamente"}), 200


@api.route("/tournaments/<int:tournament_id>/join", methods=["POST"])
@login_required
def join_tournament(tournament_id):
    data = request.get_json(silent=True) or {}

    if not data.get("partner_id"):
        return jsonify({"error": "Elige a tu pareja"}), 400

    # Un jugador se inscribe a sí mismo; el admin puede inscribir a cualquier pareja
    try:
        user_id = g.user.id
        if g.user.role == "admin" and data.get("user_id"):
            user_id = int(data.get("user_id"))
        partner_id = int(data.get("partner_id"))
    except (TypeError, ValueError):
        return jsonify({"error": "Pareja no válida"}), 400

    if user_id == partner_id:
        return jsonify({
            "error": "No puedes inscribirte contigo mismo como pareja"
        }), 400

    tournament = Tournament.query.get(tournament_id)

    if tournament is None:
        return jsonify({"error": "Tournament not found"}), 404

    if tournament.status != "open":
        return jsonify({"error": "Las inscripciones de este torneo están cerradas"}), 400

    user = User.query.get(user_id)

    if user is None:
        return jsonify({"error": "User not found"}), 404

    partner = User.query.get(partner_id)

    if partner is None or partner.is_active is False:
        return jsonify({"error": "Esa pareja no tiene cuenta activa en el club"}), 404

    release_expired_holds()

    # Si esta misma pareja dejó un pago a medias, se descarta y se empieza de nuevo
    stale = TournamentRegistration.query.filter(
        TournamentRegistration.tournament_id == tournament_id,
        TournamentRegistration.status == "pending_payment",
        TournamentRegistration.user_id.in_([user_id, partner_id]),
        TournamentRegistration.partner_id.in_([user_id, partner_id]),
    ).all()
    for reg in stale:
        expire_checkout(reg.payment_session_id)
        db.session.delete(reg)
    if stale:
        db.session.commit()
        db.session.refresh(tournament)

    # Las plazas que se están pagando también cuentan, para no vender de más
    current_registered = len(tournament.registrations)

    if current_registered + 2 > tournament.max_players:
        return jsonify({
            "error": "No hay plazas suficientes para inscribir a la pareja"
        }), 400

    existing_user_registration = TournamentRegistration.query.filter_by(
        tournament_id=tournament_id,
        user_id=user_id,
    ).first()

    if existing_user_registration:
        if existing_user_registration.status == "pending_payment":
            return jsonify({"error": "Ya tienes una inscripción pendiente de pago en este torneo"}), 400
        return jsonify({
            "error": "Ya estás inscrito en este torneo"
        }), 400

    existing_partner_registration = TournamentRegistration.query.filter_by(
        tournament_id=tournament_id,
        user_id=partner_id,
    ).first()

    if existing_partner_registration:
        return jsonify({
            "error": "Tu pareja ya está inscrita en este torneo"
        }), 400

    user_registration = TournamentRegistration(
        tournament_id=tournament_id,
        user_id=user_id,
        partner_id=partner_id,
        partner_name=partner.name or partner.email,
        status="registered",
    )

    partner_registration = TournamentRegistration(
        tournament_id=tournament_id,
        user_id=partner_id,
        partner_id=user_id,
        partner_name=user.name or user.email,
        status="registered",
    )

    # Quien inscribe paga las dos plazas (precio por jugador x 2). Gratis si el
    # torneo no tiene precio; el club (admin) puede apuntar a una pareja que paga en recepción.
    amount = round(float(tournament.price or 0) * 2, 2)

    if amount <= 0 or g.user.role == "admin":
        db.session.add(user_registration)
        db.session.add(partner_registration)
        db.session.commit()
        return jsonify({
            "message": "Pareja inscrita correctamente",
            "players": [user.serialize(), partner.serialize()],
        }), 201

    if not payments_available():
        return jsonify({
            "error": "La inscripción online no está disponible ahora mismo. Llama al club para inscribiros."
        }), 503

    try:
        checkout_url = start_tournament_checkout(
            [user_registration, partner_registration], tournament, g.user, amount
        )
    except stripe.error.StripeError as error:
        print("Stripe error:", error)
        return jsonify({"error": "No se pudo iniciar el pago. Inténtalo de nuevo."}), 502

    return jsonify({
        "message": "Paga para confirmar la inscripción",
        "amount": amount,
        "checkout_url": checkout_url,
    }), 201


# -------------------------
# RANKING
# -------------------------

# -------------------------
# RANKING
# -------------------------

RANKING_MIN_MATCHES = 5


def ranking_sort_key(player):
    matches_played = player.matches_played or 0
    wins = player.wins or 0

    win_ratio = wins / matches_played if matches_played > 0 else 0
    is_eligible = matches_played >= RANKING_MIN_MATCHES

    return (
        1 if is_eligible else 0,
        win_ratio,
        wins,
        matches_played,
    )


@api.route("/ranking", methods=["GET"])
def get_ranking():
    ranking_players = Ranking.query.all()

    ranking_players = sorted(
        ranking_players,
        key=ranking_sort_key,
        reverse=True,
    )

    result = []

    for player in ranking_players:
        matches_played = player.matches_played or 0
        wins = player.wins or 0
        losses = player.losses or 0

        win_ratio = round((wins / matches_played) * 100) if matches_played > 0 else 0
        is_eligible = matches_played >= RANKING_MIN_MATCHES

        result.append({
            "id": player.id,
            "user_id": player.user_id,
            "player": player.user.name if player.user and player.user.name else player.user.email if player.user else None,
            "matches_played": matches_played,
            "wins": wins,
            "losses": losses,
            "win_ratio": win_ratio,
            "is_eligible": is_eligible,
            "minimum_matches_required": RANKING_MIN_MATCHES,
        })

    return jsonify(result), 200


@api.route("/ranking", methods=["POST"])
@admin_required
def create_ranking_player():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    if not data.get("user_id"):
        return jsonify({"error": "user_id is required"}), 400

    user = User.query.get(data.get("user_id"))

    if user is None:
        return jsonify({"error": "User not found"}), 404

    existing_ranking = Ranking.query.filter_by(user_id=data.get("user_id")).first()

    if existing_ranking:
        return jsonify({"error": "User already exists in ranking"}), 400

    ranking_player = Ranking(
        user_id=data.get("user_id"),
        points=0,
        matches_played=data.get("matches_played", 0),
        wins=data.get("wins", 0),
        losses=data.get("losses", 0),
    )

    db.session.add(ranking_player)
    db.session.commit()

    return jsonify(ranking_player.serialize()), 201


@api.route("/ranking/sync", methods=["POST"])
@admin_required
def sync_ranking():
    users = User.query.all()
    created = 0

    for user in users:
        existing_ranking = Ranking.query.filter_by(user_id=user.id).first()

        if not existing_ranking:
            ranking_player = Ranking(
                user_id=user.id,
                points=0,
                matches_played=0,
                wins=0,
                losses=0,
            )

            db.session.add(ranking_player)
            created += 1

    db.session.commit()

    return jsonify({
        "message": "Ranking synced successfully",
        "created": created,
    }), 200


@api.route("/ranking/reset", methods=["POST"])
@admin_required
def reset_ranking():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    ranking_players = Ranking.query.all()

    for player in ranking_players:
        player.points = 0
        player.matches_played = 0
        player.wins = 0
        player.losses = 0

    db.session.commit()

    return jsonify({
        "message": "Ranking reseteado correctamente"
    }), 200


@api.route("/ranking/<int:ranking_id>", methods=["PUT"])
@admin_required
def update_ranking_player(ranking_id):
    ranking_player = Ranking.query.get(ranking_id)

    if ranking_player is None:
        return jsonify({"error": "Ranking player not found"}), 404

    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    ranking_player.points = 0
    ranking_player.matches_played = data.get(
        "matches_played",
        ranking_player.matches_played,
    )
    ranking_player.wins = data.get("wins", ranking_player.wins)
    ranking_player.losses = data.get("losses", ranking_player.losses)

    db.session.commit()

    return jsonify(ranking_player.serialize()), 200


@api.route("/ranking/<int:ranking_id>", methods=["DELETE"])
@admin_required
def delete_ranking_player(ranking_id):
    ranking_player = Ranking.query.get(ranking_id)

    if ranking_player is None:
        return jsonify({"error": "Ranking player not found"}), 404

    db.session.delete(ranking_player)
    db.session.commit()

    return jsonify({"message": "Ranking player deleted successfully"}), 200

# -------------------------
# MATCH RESULTS
# -------------------------

# -------------------------
# MATCH RESULTS
# -------------------------

@api.route("/matches/result", methods=["POST"])
@login_required
def upload_match_result():
    data = request.get_json()

    if not data:
        return jsonify({"error": "Missing JSON body"}), 400

    required_fields = [
        "team1_drive_id",
        "team1_left_id",
        "team2_drive_id",
        "team2_left_id",
        "set1_team1",
        "set1_team2",
        "set2_team1",
        "set2_team2",
    ]

    for field in required_fields:
        if data.get(field) is None or data.get(field) == "":
            return jsonify({"error": f"{field} is required"}), 400

    submitted_by = g.user.id

    try:
        team1_drive_id = int(data.get("team1_drive_id"))
        team1_left_id = int(data.get("team1_left_id"))
        team2_drive_id = int(data.get("team2_drive_id"))
        team2_left_id = int(data.get("team2_left_id"))
        games = [
            int(data.get(key)) for key in ("set1_team1", "set1_team2", "set2_team1", "set2_team2")
        ]
        if data.get("set3_team1") not in (None, "") or data.get("set3_team2") not in (None, ""):
            games += [int(data.get("set3_team1")), int(data.get("set3_team2"))]
    except (TypeError, ValueError):
        return jsonify({"error": "Revisa los jugadores y los juegos de cada set"}), 400

    for index in range(0, len(games), 2):
        set_error = check_set(games[index], games[index + 1], index // 2 + 1)
        if set_error:
            return jsonify({"error": set_error}), 400

    player_ids = [
        team1_drive_id,
        team1_left_id,
        team2_drive_id,
        team2_left_id,
    ]

    if submitted_by not in player_ids and g.user.role != "admin":
        return jsonify({
            "error": "Solo un jugador del partido puede subir el resultado"
        }), 403

    if len(player_ids) != len(set(player_ids)):
        return jsonify({
            "error": "No puedes repetir jugadores en el mismo partido"
        }), 400

    players = User.query.filter(User.id.in_(player_ids)).all()

    if len(players) != 4:
        return jsonify({"error": "Alguno de los jugadores no existe"}), 404

    submitted_user = User.query.get(submitted_by)

    if submitted_user is None:
        return jsonify({"error": "El usuario que sube el resultado no existe"}), 404

    set1_team1 = int(data.get("set1_team1"))
    set1_team2 = int(data.get("set1_team2"))
    set2_team1 = int(data.get("set2_team1"))
    set2_team2 = int(data.get("set2_team2"))

    team1_sets = 0
    team2_sets = 0

    if set1_team1 > set1_team2:
        team1_sets += 1
    elif set1_team2 > set1_team1:
        team2_sets += 1
    else:
        return jsonify({"error": "Un set no puede acabar empatado"}), 400

    if set2_team1 > set2_team2:
        team1_sets += 1
    elif set2_team2 > set2_team1:
        team2_sets += 1
    else:
        return jsonify({"error": "Un set no puede acabar empatado"}), 400

    if team1_sets == 1 and team2_sets == 1:
        if data.get("set3_team1") is None or data.get("set3_team1") == "":
            return jsonify({
                "error": "Se necesita Set 3 porque cada equipo ganó un set"
            }), 400

        if data.get("set3_team2") is None or data.get("set3_team2") == "":
            return jsonify({
                "error": "Se necesita Set 3 porque cada equipo ganó un set"
            }), 400

        set3_team1 = int(data.get("set3_team1"))
        set3_team2 = int(data.get("set3_team2"))

        if set3_team1 > set3_team2:
            team1_sets += 1
        elif set3_team2 > set3_team1:
            team2_sets += 1
        else:
            return jsonify({"error": "Un set no puede acabar empatado"}), 400

    if team1_sets > team2_sets:
        winner_ids = [team1_drive_id, team1_left_id]
        loser_ids = [team2_drive_id, team2_left_id]
        winner_team = "Equipo 1"
    else:
        winner_ids = [team2_drive_id, team2_left_id]
        loser_ids = [team1_drive_id, team1_left_id]
        winner_team = "Equipo 2"

    for user_id in winner_ids:
        ranking_player = get_or_create_ranking(user_id)
        ranking_player.points = 0
        ranking_player.matches_played += 1
        ranking_player.wins += 1

    for user_id in loser_ids:
        ranking_player = get_or_create_ranking(user_id)
        ranking_player.points = 0
        ranking_player.matches_played += 1
        ranking_player.losses += 1

    db.session.commit()

    return jsonify({
        "message": "Resultado subido correctamente",
        "submitted_by": submitted_by,
        "winner_team": winner_team,
        "team1_sets": team1_sets,
        "team2_sets": team2_sets,
    }), 201