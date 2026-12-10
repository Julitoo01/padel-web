"""
Informe semanal del club: datos de lunes a domingo comparados con la semana anterior
y su versión en PDF (A4) para descargar desde el panel del club.
"""

import io
from datetime import date, timedelta

from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from api.club import (
    CLUB_CITY, DAY_NAMES, MONTH_NAMES, UNITS_PER_DAY, WEAK_THRESHOLD,
    club_today, day_stats, euros, reservation_bounds, suggest_promo, unit_label, weak_blocks,
)
from api.models import CourtReservation, Tournament


# ---------- Datos ----------

def week_start(d):
    return d - timedelta(days=d.weekday())


def week_label(monday):
    sunday = monday + timedelta(days=6)
    if monday.month == sunday.month:
        return f"{monday.day} al {sunday.day} de {MONTH_NAMES[sunday.month - 1]} de {sunday.year}"
    if monday.year == sunday.year:
        return f"{monday.day} de {MONTH_NAMES[monday.month - 1]} al {sunday.day} de {MONTH_NAMES[sunday.month - 1]} de {sunday.year}"
    return (f"{monday.day} de {MONTH_NAMES[monday.month - 1]} de {monday.year} al "
            f"{sunday.day} de {MONTH_NAMES[sunday.month - 1]} de {sunday.year}")


def totals(days):
    booked = sum(d["booked_hours"] for d in days)
    capacity = sum(d["capacity_hours"] for d in days)
    return {
        "bookings": sum(d["bookings"] for d in days),
        "revenue": round(sum(d["revenue"] for d in days), 2),
        "booked_hours": booked,
        "capacity_hours": capacity,
        "occupancy": round(booked / capacity, 3) if capacity else 0,
        "pending_payment": sum(d["pending_payment"] for d in days),
    }


def tournament_hours(monday):
    """Horas de pista bloqueadas por torneos en la semana."""
    sunday = monday + timedelta(days=6)
    rows = CourtReservation.query.filter(
        CourtReservation.status == "tournament",
        CourtReservation.date >= monday,
        CourtReservation.date <= sunday + timedelta(days=1),
    ).all()
    minutes = 0
    for r in rows:
        start, end = reservation_bounds(r)
        if monday <= (start - timedelta(hours=4)).date() <= sunday:
            minutes += (end - start).total_seconds() / 60
    return minutes / 60


def tournament_rows(first, last):
    rows = Tournament.query.filter(Tournament.date >= first, Tournament.date <= last).order_by(Tournament.date).all()
    status_text = {"open": "Inscripción abierta", "closed": "Cuadro hecho", "finished": "Terminado"}
    result = []
    for t in rows:
        players = len(t.registrations or [])
        result.append({
            "id": t.id,
            "name": t.name,
            "date": t.date.isoformat(),
            "day": f"{DAY_NAMES[t.date.weekday()][:3]} {t.date.day}/{t.date.month}",
            "level": t.level or t.category or "",
            "players": players,
            "max_players": t.max_players,
            "status": status_text.get(t.status, t.status or ""),
        })
    return result


def week_report(any_day, courts_count):
    monday = week_start(any_day)
    sunday = monday + timedelta(days=6)
    today = club_today()

    days = [day_stats(monday + timedelta(days=i), courts_count) for i in range(7)]
    previous_days = [day_stats(monday - timedelta(days=7 - i), courts_count) for i in range(7)]
    # Semana en curso: se compara con los mismos días de la semana anterior
    elapsed = 7 if today > sunday else max(0, (today - monday).days + 1)
    current, previous = totals(days[:elapsed]), totals(previous_days[:elapsed])

    # Horas flojas de la semana: medias horas seguidas por debajo del umbral, día a día
    weak = []
    for d in days:
        if d["date"] > today.isoformat():
            continue
        ratios = [u["booked"] / courts_count if courts_count else 0 for u in d["by_unit"]]
        for block in weak_blocks(ratios):
            weak.append({"day": d["label"], **block, "promo": suggest_promo(block)})
    weak.sort(key=lambda b: (b["occupancy"], b["from"]))

    played = [d for d in days if d["date"] <= today.isoformat()]
    best = max(played, key=lambda d: d["occupancy"], default=None)
    worst = min(played, key=lambda d: d["occupancy"], default=None)

    # Franja más llena de media en la semana
    unit_totals = [sum(d["by_unit"][i]["booked"] for d in played) for i in range(UNITS_PER_DAY)]
    peak_index = max(range(UNITS_PER_DAY), key=lambda i: unit_totals[i]) if played and any(unit_totals) else None

    return {
        "week_start": monday.isoformat(),
        "week_end": sunday.isoformat(),
        "label": week_label(monday),
        "in_progress": monday <= today <= sunday,
        "days_counted": elapsed,
        "is_future": monday > today,
        "courts": courts_count,
        "city": CLUB_CITY,
        "totals": current,
        "previous": previous,
        "days": [
            {k: d[k] for k in ("date", "label", "bookings", "revenue", "booked_hours", "occupancy", "pending_payment")}
            | {"by_unit": [u["booked"] for u in d["by_unit"]]}
            for d in days
        ],
        "previous_days": [{"date": d["date"], "occupancy": d["occupancy"]} for d in previous_days],
        "best_day": best and {"label": best["label"], "occupancy": best["occupancy"]},
        "worst_day": worst and {"label": worst["label"], "occupancy": worst["occupancy"]},
        "peak": None if peak_index is None else {
            "from": unit_label(peak_index),
            "to": unit_label(peak_index + 1),
            "average": round(unit_totals[peak_index] / len(played), 1),
        },
        "weak_hours": weak[:6],
        "weak_count": len(weak),
        "tournament_hours": tournament_hours(monday),
        "tournaments": tournament_rows(monday, sunday),
        "upcoming_tournaments": tournament_rows(sunday + timedelta(days=1), sunday + timedelta(days=21)),
        "units": [unit_label(i) for i in range(UNITS_PER_DAY)],
    }


# ---------- PDF ----------

NAVY = HexColor("#0E1B2C")
BLUE = HexColor("#1D5C9E")
LIME = HexColor("#C8F031")
INK = HexColor("#18212D")
MUTED = HexColor("#5B6676")
LINE = HexColor("#DDE2E8")
SOFT = HexColor("#F3F5F7")
PREV = HexColor("#B8C1CC")
UP = HexColor("#1E7A46")
DOWN = HexColor("#B4232A")
# Escala secuencial de un solo tono (claro → oscuro) para el mapa de calor
HEAT = ["#F3F5F7", "#DCE8F5", "#B5CFEA", "#83AEDA", "#4F86C3", "#1D5C9E", "#123E6E"]

W, H = A4
M = 40  # margen


def pct(value):
    return f"{round(float(value or 0) * 100)} %"


def hours(value):
    value = float(value or 0)
    return f"{int(value)} h" if value == int(value) else f"{value:.1f} h".replace(".", ",")


def delta_text(current, previous, kind):
    """Variación frente a la semana anterior y si es buena o mala."""
    if kind == "points":
        diff = round((current - previous) * 100)
        if diff == 0:
            return "igual que la semana anterior", None
        return f"{'+' if diff > 0 else '−'}{abs(diff)} pts vs. semana anterior", diff > 0
    if not previous:
        return ("sin datos de la semana anterior", None) if not current else ("nuevo esta semana", True)
    change = round((current - previous) / previous * 100)
    if change == 0:
        return "igual que la semana anterior", None
    return f"{'+' if change > 0 else '−'}{abs(change)} % vs. semana anterior", change > 0


class Report:
    def __init__(self, data, club_name):
        self.data = data
        self.club = club_name
        self.buffer = io.BytesIO()
        self.c = canvas.Canvas(self.buffer, pagesize=A4)
        self.c.setTitle(f"Informe semanal · {data['label']}")
        self.c.setAuthor(club_name)
        self.page = 0

    # Utilidades de dibujo
    def text(self, x, y, value, size=9, color=INK, font="Helvetica", align="left"):
        self.c.setFont(font, size)
        self.c.setFillColor(color)
        if align == "right":
            self.c.drawRightString(x, y, value)
        elif align == "center":
            self.c.drawCentredString(x, y, value)
        else:
            self.c.drawString(x, y, value)

    def fit(self, value, width, size, font="Helvetica"):
        while value and self.c.stringWidth(value, font, size) > width:
            value = value[:-2] + "…"
        return value

    def section(self, y, title, note=None):
        self.text(M, y, title, 12, NAVY, "Helvetica-Bold")
        if note:
            self.text(W - M, y, note, 8, MUTED, align="right")
        self.c.setStrokeColor(LINE)
        self.c.setLineWidth(0.8)
        self.c.line(M, y - 7, W - M, y - 7)
        return y - 24

    def header(self):
        self.page += 1
        c = self.c
        c.setFillColor(NAVY)
        c.rect(0, H - 92, W, 92, stroke=0, fill=1)
        c.setFillColor(LIME)
        c.rect(0, H - 95, W, 3, stroke=0, fill=1)
        self.text(M, H - 40, self.club.upper(), 9, LIME, "Helvetica-Bold")
        self.text(M, H - 64, "Informe semanal", 22, white, "Helvetica-Bold")
        self.text(W - M, H - 40, f"{self.data['courts']} pistas · {self.data['city']}", 9, HexColor("#AEB9C7"), align="right")
        self.text(W - M, H - 64, f"Semana del {self.data['label']}", 11, white, align="right")
        if self.data["in_progress"]:
            self.text(W - M, H - 79, "Semana en curso: datos hasta hoy", 8, LIME, align="right")

    def footer(self):
        today = club_today()
        self.text(M, 26, f"Generado el {today.day} de {MONTH_NAMES[today.month - 1]} de {today.year} · "
                         "Reservas pagadas; los torneos no cuentan como ocupación.", 7.5, MUTED)
        self.text(W - M, 26, f"Página {self.page}", 7.5, MUTED, align="right")

    # Bloques
    def kpis(self, y):
        t, p = self.data["totals"], self.data["previous"]
        items = [
            ("Ingresos", euros(t["revenue"]), delta_text(t["revenue"], p["revenue"], "rel")),
            ("Ocupación", pct(t["occupancy"]), delta_text(t["occupancy"], p["occupancy"], "points")),
            ("Reservas pagadas", str(t["bookings"]), delta_text(t["bookings"], p["bookings"], "rel")),
            ("Horas de pista", hours(t["booked_hours"]), (f"de {hours(t['capacity_hours'])} disponibles", None)),
        ]
        gap = 10
        box_w = (W - 2 * M - gap * 3) / 4
        box_h = 70
        for i, (label, value, (note, good)) in enumerate(items):
            x = M + i * (box_w + gap)
            self.c.setFillColor(SOFT)
            self.c.roundRect(x, y - box_h, box_w, box_h, 6, stroke=0, fill=1)
            self.text(x + 12, y - 18, label.upper(), 7.5, MUTED, "Helvetica-Bold")
            self.text(x + 12, y - 44, value, 20, NAVY, "Helvetica-Bold")
            color = MUTED if good is None else (UP if good else DOWN)
            self.text(x + 12, y - 60, self.fit(note, box_w - 20, 7.5), 7.5, color)
        return y - box_h - 28

    def highlights(self, y):
        d = self.data
        lines = []
        if d["best_day"] and d["totals"]["bookings"]:
            lines.append(f"Día con más ocupación: {d['best_day']['label']} ({pct(d['best_day']['occupancy'])}).")
            lines.append(f"Día más flojo: {d['worst_day']['label']} ({pct(d['worst_day']['occupancy'])}).")
        if d["peak"] and d["peak"]["average"]:
            avg = str(d["peak"]["average"]).replace(".", ",")
            lines.append(f"Franja más llena: {d['peak']['from']}–{d['peak']['to']}, con {avg} de {d['courts']} pistas ocupadas de media.")
        pending = d["totals"]["pending_payment"]
        if pending:
            lines.append(f"{pending} {'reserva pendiente' if pending == 1 else 'reservas pendientes'} de pago en este momento "
                         "(la pista se libera si no se paga en 35 minutos).")
        else:
            lines.append("Sin reservas pendientes de pago.")
        if d["tournament_hours"]:
            lines.append(f"Torneos: {hours(d['tournament_hours'])} de pista bloqueadas, sin contar en la ocupación.")
        if not d["totals"]["bookings"]:
            lines = ["No hay reservas pagadas esta semana."] + lines[-2:]

        y = self.section(y, "Lo más importante")
        for line in lines:
            self.c.setFillColor(BLUE)
            self.c.circle(M + 3, y + 3, 1.8, stroke=0, fill=1)
            self.text(M + 12, y, line, 9.5, INK)
            y -= 16
        return y - 14

    def daily_chart(self, y):
        d = self.data
        y = self.section(y, "Ocupación por día", "Esta semana frente a la anterior")
        chart_h = 120
        base = y - chart_h
        left = M + 28
        plot_w = W - M - left
        # Rejilla y eje
        for v in (0, 0.25, 0.5, 0.75, 1):
            gy = base + v * chart_h
            self.c.setStrokeColor(LINE)
            self.c.setLineWidth(0.5)
            self.c.line(left, gy, W - M, gy)
            self.text(left - 6, gy - 3, f"{int(v * 100)} %", 7, MUTED, align="right")
        slot = plot_w / 7
        bar = min(22, (slot - 18) / 2)
        for i, (cur, prev) in enumerate(zip(d["days"], d["previous_days"])):
            cx = left + slot * i + slot / 2
            for value, color, x in ((prev["occupancy"], PREV, cx - bar - 1), (cur["occupancy"], BLUE, cx + 1)):
                h = value * chart_h
                if h > 0:
                    r = min(3, h / 2)
                    p = self.c.beginPath()
                    p.moveTo(x, base)
                    p.lineTo(x, base + h - r)
                    p.arcTo(x, base + h - 2 * r, x + 2 * r, base + h, 180, -90)
                    p.lineTo(x + bar - r, base + h)
                    p.arcTo(x + bar - 2 * r, base + h - 2 * r, x + bar, base + h, 90, -90)
                    p.lineTo(x + bar, base)
                    p.close()
                    self.c.setFillColor(color)
                    self.c.drawPath(p, stroke=0, fill=1)
            if cur["occupancy"]:
                self.text(cx + 1 + bar / 2, base + cur["occupancy"] * chart_h + 4, pct(cur["occupancy"]), 7, INK, align="center")
            day = date.fromisoformat(cur["date"])
            self.text(cx, base - 12, f"{DAY_NAMES[day.weekday()][:3].capitalize()} {day.day}", 8, MUTED, align="center")
        # Leyenda
        ly = base - 30
        for label, color, x in (("Esta semana", BLUE, left), ("Semana anterior", PREV, left + 90)):
            self.c.setFillColor(color)
            self.c.roundRect(x, ly, 9, 9, 2, stroke=0, fill=1)
            self.text(x + 14, ly + 1.5, label, 8, INK)
        return ly - 26

    def day_table(self, y):
        d = self.data
        y = self.section(y, "Detalle por día")
        cols = [(M, "Día", "left"), (M + 200, "Reservas", "right"), (M + 280, "Horas", "right"),
                (M + 360, "Ocupación", "right"), (W - M, "Ingresos", "right")]
        for x, label, align in cols:
            self.text(x, y, label.upper(), 7.5, MUTED, "Helvetica-Bold", align)
        y -= 8
        rows = [(r["label"].capitalize(), str(r["bookings"]), hours(r["booked_hours"]), pct(r["occupancy"]), euros(r["revenue"]))
                for r in d["days"]]
        t = d["totals"]
        rows.append(("Total semana", str(t["bookings"]), hours(t["booked_hours"]), pct(t["occupancy"]), euros(t["revenue"])))
        for i, row in enumerate(rows):
            total = i == len(rows) - 1
            self.c.setStrokeColor(NAVY if total else LINE)
            self.c.setLineWidth(1 if total else 0.5)
            self.c.line(M, y, W - M, y)
            y -= 15
            for (x, _, align), value in zip(cols, row):
                self.text(x, y, value, 9, INK, "Helvetica-Bold" if total else "Helvetica", align)
            y -= 5
        return y - 20

    def heatmap(self, y):
        d = self.data
        y = self.section(y, "Pistas ocupadas por media hora", "Más oscuro = más pistas ocupadas")
        left = M + 52
        cell_w = (W - M - left) / UNITS_PER_DAY
        cell_h = 16
        for row, day in enumerate(d["days"]):
            dd = date.fromisoformat(day["date"])
            cy = y - row * (cell_h + 2) - cell_h
            self.text(M, cy + 5, f"{DAY_NAMES[dd.weekday()][:3].capitalize()} {dd.day}", 8, MUTED)
            for i, booked in enumerate(day["by_unit"]):
                level = 0 if not d["courts"] else min(round(booked / d["courts"] * (len(HEAT) - 1)), len(HEAT) - 1)
                self.c.setFillColor(HexColor(HEAT[level]))
                self.c.rect(left + i * cell_w + 1, cy, cell_w - 2, cell_h, stroke=0, fill=1)
                if booked:
                    self.text(left + i * cell_w + cell_w / 2, cy + 5, str(booked), 6.5,
                              white if level >= 4 else INK, align="center")
        axis_y = y - 7 * (cell_h + 2) - 10
        for i, label in enumerate(d["units"]):
            if i % 2 == 0:
                self.text(left + i * cell_w + cell_w / 2, axis_y, label, 6.5, MUTED, align="center")
        # Escala
        sy = axis_y - 20
        self.text(left, sy, "0", 7, MUTED)
        for i, color in enumerate(HEAT):
            self.c.setFillColor(HexColor(color))
            self.c.rect(left + 10 + i * 16, sy - 2, 14, 9, stroke=0, fill=1)
        self.text(left + 10 + len(HEAT) * 16 + 4, sy, f"{d['courts']} pistas", 7, MUTED)
        return sy - 26

    def weak_section(self, y):
        d = self.data
        note = f"Por debajo del {round(WEAK_THRESHOLD * 100)} % durante 1 hora o más"
        y = self.section(y, "Horas flojas y promoción sugerida", note)
        if not d["weak_hours"]:
            self.text(M, y, "No ha habido franjas flojas esta semana.", 9.5, INK)
            return y - 30
        cols = [(M, "Cuándo"), (M + 175, "Ocupación"), (M + 245, "Promoción sugerida")]
        for x, label in cols:
            self.text(x, y, label.upper(), 7.5, MUTED, "Helvetica-Bold")
        y -= 8
        for b in d["weak_hours"]:
            self.c.setStrokeColor(LINE)
            self.c.setLineWidth(0.5)
            self.c.line(M, y, W - M, y)
            y -= 15
            self.text(M, y, f"{b['day'].capitalize()}, {b['from']}–{b['to']}", 9, INK)
            self.text(M + 175, y, pct(b["occupancy"]), 9, INK)
            promo = f"{b['promo']['title']}: {b['promo']['offer']}"
            self.text(M + 245, y, self.fit(promo, W - M - (M + 245), 9), 9, INK)
            y -= 5
        if d["weak_count"] > len(d["weak_hours"]):
            y -= 12
            self.text(M, y, f"Y {d['weak_count'] - len(d['weak_hours'])} franjas flojas más. Las promociones son sugerencias: no cambian precios.", 8, MUTED)
        else:
            y -= 12
            self.text(M, y, "Las promociones son sugerencias: no cambian los precios de la web.", 8, MUTED)
        return y - 26

    def tournaments(self, y):
        d = self.data
        y = self.section(y, "Torneos")
        groups = [("Esta semana", d["tournaments"]), ("Próximas 3 semanas", d["upcoming_tournaments"])]
        if not any(rows for _, rows in groups):
            self.text(M, y, "No hay torneos esta semana ni en las próximas 3 semanas.", 9.5, INK)
            return y - 30
        for title, rows in groups:
            self.text(M, y, title.upper(), 7.5, MUTED, "Helvetica-Bold")
            y -= 15
            if not rows:
                self.text(M, y, "Ninguno.", 9, MUTED)
                y -= 18
                continue
            for t in rows:
                self.text(M, y, t["day"], 9, MUTED)
                self.text(M + 55, y, self.fit(t["name"], 200, 9, "Helvetica-Bold"), 9, INK, "Helvetica-Bold")
                self.text(M + 265, y, self.fit(t["level"], 90, 9), 9, INK)
                self.text(M + 400, y, f"{t['players']}/{t['max_players']} jugadores", 9, INK, align="right")
                self.text(W - M, y, t["status"], 9, MUTED, align="right")
                y -= 16
            y -= 6
        return y - 10

    def build(self):
        self.header()
        y = H - 122
        y = self.kpis(y)
        y = self.highlights(y)
        y = self.daily_chart(y)
        y = self.day_table(y)
        self.footer()
        self.c.showPage()

        self.header()
        y = H - 122
        y = self.heatmap(y)
        y = self.weak_section(y)
        y = self.tournaments(y)
        self.footer()
        self.c.showPage()
        self.c.save()
        return self.buffer.getvalue()


def week_report_pdf(data, club_name="Club de pádel"):
    return Report(data, club_name).build()
