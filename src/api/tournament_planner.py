"""
Cuadro de torneo automático: cruces por nivel y horario de cada partido.

- Cruces: las parejas se ordenan por nivel (media de los dos jugadores) y, a igual
  nivel, por su ranking. Se colocan como cabezas de serie para que las mejores no
  se crucen hasta el final, y los byes (pases directos) van a las mejores.
- Horario: cada partido recibe pista y hora. Un partido empieza cuando ha acabado
  el de las dos parejas que lo juegan, más el descanso; nunca pisa una reserva y
  no pasa de la hora de cierre.

Es lógica pura (sin base de datos) para poder probarla y reutilizarla.
"""

from datetime import datetime, timedelta

LEVEL_WORDS = {
    "iniciacion": 1.0, "iniciación": 1.0,
    "intermedio": 2.0,
    "avanzado": 3.0,
    "competicion": 4.0, "competición": 4.0,
}

SLOT_MINUTES = 30


def level_value(level):
    """'Avanzado' -> 3.0, '3.5' -> 3.5, desconocido -> None."""
    if level is None:
        return None
    text = str(level).strip().lower()
    if text in LEVEL_WORDS:
        return LEVEL_WORDS[text]
    try:
        return float(text.replace(",", "."))
    except ValueError:
        return None


def team_strength(team, levels, points):
    values = [levels.get(team.get("player_1_id")), levels.get(team.get("player_2_id"))]
    known = [v for v in values if v is not None]
    level = sum(known) / len(known) if known else None
    score = sum(points.get(team.get(k), 0) or 0 for k in ("player_1_id", "player_2_id"))
    return level, score


def seed_positions(size):
    """Orden clásico de cabezas de serie: para 8 -> [1, 8, 4, 5, 2, 7, 3, 6]."""
    seeds = [1]
    while len(seeds) < size:
        total = len(seeds) * 2 + 1
        seeds = [x for s in seeds for x in (s, total - s)]
    return seeds


def round_name(teams_in_round):
    return {2: "Final", 4: "Semifinales", 8: "Cuartos de final", 16: "Octavos de final"}.get(
        teams_in_round, f"1/{teams_in_round // 2}"
    )


def next_power_of_two(number):
    power = 1
    while power < number:
        power *= 2
    return power


def bye_team(index):
    return {
        "team_id": f"bye-{index}", "player_1_id": None, "player_1": "BYE",
        "player_2_id": None, "player_2": "", "label": "BYE", "status": "bye",
    }


def seeded_bracket(teams, levels, points):
    """Cuadro de eliminación con cabezas de serie. Devuelve el mismo formato que usa la web."""
    ranked = []
    for team in teams:
        level, score = team_strength(team, levels, points)
        ranked.append({**team, "level": level, "ranking_points": score})
    # Primero nivel (los que no tienen, al final), luego ranking
    ranked.sort(key=lambda t: (t["level"] is None, -(t["level"] or 0), -t["ranking_points"]))
    for index, team in enumerate(ranked, start=1):
        team["seed"] = index

    size = max(next_power_of_two(len(ranked)), 2)
    by_seed = {t["seed"]: t for t in ranked}
    order = seed_positions(size)
    slots = [by_seed.get(seed) or bye_team(seed) for seed in order]

    rounds = []
    first = []
    for index in range(0, size, 2):
        team_1, team_2 = slots[index], slots[index + 1]
        winner = None
        if team_2.get("status") == "bye" and team_1.get("status") != "bye":
            winner = team_1
        elif team_1.get("status") == "bye" and team_2.get("status") != "bye":
            winner = team_2
        first.append({"match_id": f"R1-M{index // 2 + 1}", "team_1": team_1, "team_2": team_2, "winner": winner})
    rounds.append({"name": round_name(size), "matches": first})

    teams_in_round, round_index = size // 2, 2
    while teams_in_round >= 2:
        rounds.append({
            "name": round_name(teams_in_round),
            "matches": [
                {"match_id": f"R{round_index}-M{i + 1}", "team_1": None, "team_2": None, "winner": None}
                for i in range(teams_in_round // 2)
            ],
        })
        teams_in_round //= 2
        round_index += 1

    # Los que pasan por bye ya aparecen en la segunda ronda
    if len(rounds) > 1:
        for index, match in enumerate(first):
            if match["winner"]:
                target = rounds[1]["matches"][index // 2]
                target["team_1" if index % 2 == 0 else "team_2"] = match["winner"]

    return {
        "total_teams": len(ranked),
        "bracket_size": size,
        "rounds": rounds,
        "champion": None,
        "seeds": [
            {"seed": t["seed"], "team_id": t["team_id"], "label": t["label"], "level": t["level"], "ranking_points": t["ranking_points"]}
            for t in ranked
        ],
    }


def round_up(dt):
    minutes = (dt.minute % SLOT_MINUTES)
    if minutes == 0 and dt.second == 0:
        return dt
    return dt + timedelta(minutes=SLOT_MINUTES - minutes, seconds=-dt.second)


def schedule_bracket(bracket, courts, busy, start, close, match_minutes, rest_minutes=0):
    """
    Asigna pista y hora a cada partido que hay que jugar.

    courts: [{"id": 1, "name": "Pista 1"}, ...]
    busy:   {court_id: [(inicio, fin), ...]} reservas que no se pueden pisar
    start, close: datetime de inicio del torneo y cierre del club
    Devuelve (lista de partidos con horario, avisos).
    """
    duration = timedelta(minutes=match_minutes)
    rest = timedelta(minutes=rest_minutes)
    occupied = {c["id"]: sorted(busy.get(c["id"], [])) for c in courts}
    ends = {}  # match_id -> hora a la que su ganador queda libre
    scheduled, warnings = [], []

    def court_free(court_id, begin):
        finish = begin + duration
        return all(not (begin < b_end and finish > b_start) for b_start, b_end in occupied[court_id])

    for round_index, round_data in enumerate(bracket["rounds"]):
        for match_index, match in enumerate(round_data["matches"]):
            t1, t2 = match.get("team_1"), match.get("team_2")
            is_bye = round_index == 0 and ((t1 or {}).get("status") == "bye" or (t2 or {}).get("status") == "bye")
            if is_bye:
                ends[match["match_id"]] = start - rest  # el que pasa está libre desde el inicio
                continue

            if round_index == 0:
                earliest = start
            else:
                previous = bracket["rounds"][round_index - 1]["matches"]
                feeders = [previous[match_index * 2]["match_id"], previous[match_index * 2 + 1]["match_id"]]
                earliest = max(ends[f] for f in feeders) + rest
            earliest = round_up(max(earliest, start))

            chosen = None
            moment = earliest
            while moment + duration <= close and chosen is None:
                for court in courts:
                    if court_free(court["id"], moment):
                        chosen = (court, moment)
                        break
                if chosen is None:
                    moment += timedelta(minutes=SLOT_MINUTES)

            if chosen is None:
                warnings.append(f"{round_data['name']}, partido {match_index + 1}: no cabe antes del cierre.")
                ends[match["match_id"]] = earliest + duration
                match["schedule"] = None
                continue

            court, begin = chosen
            finish = begin + duration
            occupied[court["id"]].append((begin, finish))
            ends[match["match_id"]] = finish
            match["schedule"] = {
                "court_id": court["id"],
                "court_name": court["name"],
                "start": begin.isoformat(timespec="minutes"),
                "end": finish.isoformat(timespec="minutes"),
                "start_time": begin.strftime("%H:%M"),
                "end_time": finish.strftime("%H:%M"),
            }
            scheduled.append({"match_id": match["match_id"], "round": round_data["name"], "number": match_index + 1, **match["schedule"]})

    if scheduled:
        last = max(datetime.fromisoformat(s["end"]) for s in scheduled)
        bracket["schedule_end"] = last.strftime("%H:%M")
    return scheduled, warnings
