"""
Informe del club (semanal o mensual) y su PDF en A4.

Responde a dos preguntas: cuánto se ha generado y qué franja horaria es la más débil.
- Ingresos: reservas pagadas del periodo, comparadas con el periodo anterior
  (si el periodo está en curso, con los mismos días del anterior).
- Franjas: ocupación e ingresos por franja horaria (16:00–17:00 … 01:00–02:30) y por
  día de la semana × franja, para ver cuándo flojea y cuánto se podría ganar.
"""

import calendar
import io
from datetime import date, datetime, timedelta

from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from api.club import (
    CLUB_CITY, DAY_NAMES, MONTH_NAMES, OPENING, UNIT_MINUTES, UNITS_PER_DAY,
    club_now, club_today, euros, is_active_hold, reservation_bounds, reservations_between, unit_start,
)
from api.models import Tournament

# Franjas horarias: horas completas de 16:00 a 01:00 y la última, de 01:00 al cierre
BANDS = [(i * 2, i * 2 + 2) for i in range(9)] + [(18, UNITS_PER_DAY)]
DAY_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]


def unit_text(index):
    return (datetime.combine(date(2000, 1, 1), OPENING) + timedelta(minutes=UNIT_MINUTES * index)).strftime("%H:%M")


def band_label(band):
    return f"{unit_text(band[0])}–{unit_text(band[1])}"


# ---------- Periodos ----------

def period_bounds(kind, any_day):
    if kind == "month":
        first = any_day.replace(day=1)
        last = first.replace(day=calendar.monthrange(first.year, first.month)[1])
    else:
        first = any_day - timedelta(days=any_day.weekday())
        last = first + timedelta(days=6)
    return first, last


def period_label(kind, first, last):
    if kind == "month":
        return f"{MONTH_NAMES[first.month - 1]} de {first.year}"
    if first.month == last.month:
        return f"del {first.day} al {last.day} de {MONTH_NAMES[last.month - 1]} de {last.year}"
    if first.year == last.year:
        return f"del {first.day} de {MONTH_NAMES[first.month - 1]} al {last.day} de {MONTH_NAMES[last.month - 1]} de {last.year}"
    return (f"del {first.day} de {MONTH_NAMES[first.month - 1]} de {first.year} al "
            f"{last.day} de {MONTH_NAMES[last.month - 1]} de {last.year}")


def club_day_of(start):
    """Jornada a la que pertenece una reserva (la madrugada cuenta como el día anterior)."""
    return (start - timedelta(hours=16)).date()


# ---------- Cálculo ----------

def collect(first, last_counted):
    """Reservas pagadas de las jornadas first..last_counted, repartidas por día y media hora."""
    days = {}
    d = first
    while d <= last_counted:
        days[d] = {"units": [0] * UNITS_PER_DAY, "revenue_units": [0.0] * UNITS_PER_DAY,
                   "bookings": 0, "revenue": 0.0, "pending": 0}
        d += timedelta(days=1)
    if not days:
        return days

    now = club_now()
    for r in reservations_between(first, last_counted):
        start, end = reservation_bounds(r)
        day = club_day_of(start)
        if day not in days:
            continue
        if r.status == "pending_payment" and is_active_hold(r, now):
            days[day]["pending"] += 1
        if r.status != "confirmed":
            continue
        covered = [i for i in range(UNITS_PER_DAY)
                   if unit_start(day, i) < end and unit_start(day, i) + timedelta(minutes=UNIT_MINUTES) > start]
        info = days[day]
        info["bookings"] += 1
        info["revenue"] += r.price or 0
        for i in covered:
            info["units"][i] += 1
            info["revenue_units"][i] += (r.price or 0) / len(covered)
    return days


def summarize(days, courts_count):
    booked = sum(sum(v["units"]) for v in days.values())
    capacity = courts_count * UNITS_PER_DAY * len(days)
    bookings = sum(v["bookings"] for v in days.values())
    revenue = round(sum(v["revenue"] for v in days.values()), 2)
    return {
        "days": len(days),
        "bookings": bookings,
        "revenue": revenue,
        "booked_hours": booked / 2,
        "capacity_hours": capacity / 2,
        "occupancy": round(booked / capacity, 3) if capacity else 0,
        "average_ticket": round(revenue / bookings, 2) if bookings else 0,
        "pending_payment": sum(v["pending"] for v in days.values()),
    }


def band_stats(days, courts_count, price_per_hour, weekday=None):
    rows = []
    selected = [v for d, v in days.items() if weekday is None or d.weekday() == weekday]
    for band in BANDS:
        units = range(band[0], band[1])
        booked = sum(v["units"][i] for v in selected for i in units)
        capacity = courts_count * len(units) * len(selected)
        free_hours = max(capacity - booked, 0) / 2
        rows.append({
            "from": unit_text(band[0]),
            "to": unit_text(band[1]),
            "label": band_label(band),
            "occupancy": round(booked / capacity, 3) if capacity else None,
            "revenue": round(sum(v["revenue_units"][i] for v in selected for i in units), 2),
            "booked_hours": booked / 2,
            "free_hours": free_hours,
            "potential": round(free_hours * price_per_hour, 2),
        })
    return rows


def suggest(band_from):
    hour = int(band_from[:2])
    if 16 <= hour < 19:
        return "Tarde tranquila: 20 € la hora en lugar de 24 €"
    if hour < 4 or hour >= 23:
        return "Pádel de noche: 1h 30min por 30 € en lugar de 36 €"
    return "Hora valle: 10 % de descuento reservando online"


def tournament_rows(first, last):
    rows = Tournament.query.filter(Tournament.date >= first, Tournament.date <= last).order_by(Tournament.date).all()
    status_text = {"open": "Inscripción abierta", "closed": "Cuadro hecho", "finished": "Terminado"}
    return [{
        "name": t.name,
        "date": t.date.isoformat(),
        "day": f"{DAY_SHORT[t.date.weekday()]} {t.date.day}/{t.date.month}",
        "level": t.level or t.category or "",
        "players": len(t.paid_registrations()),
        "max_players": t.max_players,
        "status": status_text.get(t.status, t.status or ""),
    } for t in rows]


def day_rows(days, courts_count):
    return [{
        "date": d.isoformat(),
        "label": f"{DAY_NAMES[d.weekday()]} {d.day}",
        "short": f"{DAY_SHORT[d.weekday()]} {d.day}",
        "bookings": v["bookings"],
        "revenue": round(v["revenue"], 2),
        "booked_hours": sum(v["units"]) / 2,
        "occupancy": round(sum(v["units"]) / (courts_count * UNITS_PER_DAY), 3) if courts_count else 0,
    } for d, v in sorted(days.items())]


def period_report(kind, any_day, courts_count, price_per_hour=24):
    kind = "month" if kind == "month" else "week"
    first, last = period_bounds(kind, any_day)
    today = club_today()
    last_counted = min(last, today)          # en un periodo en curso, solo los días ya jugados
    elapsed = max((last_counted - first).days + 1, 0)
    complete = last_counted == last

    prev_first, prev_last = period_bounds(kind, first - timedelta(days=1))
    prev_counted = prev_last if complete else min(prev_last, prev_first + timedelta(days=max(elapsed, 1) - 1))

    days = collect(first, last_counted)
    prev_days = collect(prev_first, prev_counted)
    totals, previous = summarize(days, courts_count), summarize(prev_days, courts_count)

    bands = band_stats(days, courts_count, price_per_hour)
    for row, prev in zip(bands, band_stats(prev_days, courts_count, price_per_hour)):
        row["previous_occupancy"] = prev["occupancy"]

    played = [b for b in bands if b["occupancy"] is not None]
    weakest = min(played, key=lambda b: (b["occupancy"], b["revenue"]), default=None)
    strongest = max(played, key=lambda b: (b["occupancy"], b["revenue"]), default=None)

    # Día de la semana × franja: dónde flojea exactamente
    matrix, cells = [], []
    for weekday in range(7):
        count = sum(1 for d in days if d.weekday() == weekday)
        row = band_stats(days, courts_count, price_per_hour, weekday) if count else []
        matrix.append({"weekday": weekday, "label": DAY_SHORT[weekday], "days": count,
                       "bands": [b["occupancy"] for b in row] if row else [None] * len(BANDS)})
        for b in row:
            cells.append({"weekday": weekday, "day": DAY_NAMES[weekday] if kind == "week" else
                          ("sábados" if weekday == 5 else "domingos" if weekday == 6 else DAY_NAMES[weekday]), **b})
    cells.sort(key=lambda c: (c["occupancy"], c["revenue"]))
    weakest_slots = [{**c, "promo": suggest(c["from"])} for c in cells[:5]]

    by_day = day_rows(days, courts_count)
    by_weekday = []
    for weekday in range(7):
        rows = [x for x in by_day if date.fromisoformat(x["date"]).weekday() == weekday]
        if rows:
            by_weekday.append({
                "label": DAY_NAMES[weekday].capitalize(),
                "days": len(rows),
                "bookings": sum(x["bookings"] for x in rows),
                "revenue": round(sum(x["revenue"] for x in rows), 2),
                "average_revenue": round(sum(x["revenue"] for x in rows) / len(rows)),
                "occupancy": round(sum(x["occupancy"] for x in rows) / len(rows), 3),
            })

    return {
        "period": kind,
        "start": first.isoformat(),
        "end": last.isoformat(),
        "label": period_label(kind, first, last),
        "title": "Informe mensual" if kind == "month" else "Informe semanal",
        "in_progress": first <= today <= last,
        "is_future": first > today,
        "days_counted": elapsed,
        "previous_label": period_label(kind, prev_first, prev_last),
        "courts": courts_count,
        "city": CLUB_CITY,
        "price_per_hour": price_per_hour,
        "totals": totals,
        "previous": previous,
        "best_day": max(by_day, key=lambda x: x["revenue"], default=None),
        "bands": bands,
        "weakest_band": weakest,
        "strongest_band": strongest,
        "weekday_bands": matrix,
        "weakest_slots": weakest_slots,
        "by_day": by_day,
        "previous_by_day": day_rows(prev_days, courts_count) if kind == "week" else [],
        "by_weekday": by_weekday,
        "tournaments": tournament_rows(first, last),
    }


# ---------- PDF ----------

NAVY = HexColor("#0E1B2C")
BLUE = HexColor("#1D5C9E")
LIME = HexColor("#C8F031")
INK = HexColor("#18212D")
MUTED = HexColor("#5B6676")
ON_DARK = HexColor("#AEB9C7")
LINE = HexColor("#DDE2E8")
SOFT = HexColor("#F3F5F7")
PREV = HexColor("#B8C1CC")
DOWN = HexColor("#B4232A")
WEAK_BG = HexColor("#FBEDEA")
# Escala secuencial de un solo tono (claro → oscuro) para el mapa de calor
HEAT = ["#F3F5F7", "#DCE8F5", "#B5CFEA", "#83AEDA", "#4F86C3", "#1D5C9E", "#123E6E"]

W, H = A4
M = 40  # margen


def pct(value):
    return "—" if value is None else f"{round(float(value or 0) * 100)} %"


def hours(value):
    value = float(value or 0)
    return f"{int(value)} h" if value == int(value) else f"{value:.1f} h".replace(".", ",")


def delta(current, previous):
    """Variación frente al periodo anterior: texto y si es buena (True), mala (False) o sin comparación (None)."""
    if not previous:
        return "sin datos del periodo anterior", None
    change = round((current - previous) / previous * 100)
    if change == 0:
        return "igual que el periodo anterior", None
    return f"{'+' if change > 0 else '−'}{abs(change)} %", change > 0


class Report:
    def __init__(self, data, club_name):
        self.d = data
        self.club = club_name
        self.buffer = io.BytesIO()
        self.c = canvas.Canvas(self.buffer, pagesize=A4)
        self.c.setTitle(f"{data['title']} · {data['label']}")
        self.c.setAuthor(club_name)
        self.page = 0
        self.vs = "vs. mes anterior" if data["period"] == "month" else "vs. semana anterior"

    # Utilidades
    def text(self, x, y, value, size=9, color=INK, font="Helvetica", align="left"):
        self.c.setFont(font, size)
        self.c.setFillColor(color)
        {"right": self.c.drawRightString, "center": self.c.drawCentredString}.get(align, self.c.drawString)(x, y, value)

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

    def rounded_bar(self, x, base, w, h, color, radius=3):
        if h <= 0:
            return
        r = min(radius, h / 2, w / 2)
        p = self.c.beginPath()
        p.moveTo(x, base)
        p.lineTo(x, base + h - r)
        p.arcTo(x, base + h - 2 * r, x + 2 * r, base + h, 180, -90)
        p.lineTo(x + w - r, base + h)
        p.arcTo(x + w - 2 * r, base + h - 2 * r, x + w, base + h, 90, -90)
        p.lineTo(x + w, base)
        p.close()
        self.c.setFillColor(color)
        self.c.drawPath(p, stroke=0, fill=1)

    def header(self):
        self.page += 1
        c, d = self.c, self.d
        c.setFillColor(NAVY)
        c.rect(0, H - 92, W, 92, stroke=0, fill=1)
        c.setFillColor(LIME)
        c.rect(0, H - 95, W, 3, stroke=0, fill=1)
        self.text(M, H - 40, self.club.upper(), 9, LIME, "Helvetica-Bold")
        self.text(M, H - 64, d["title"], 22, white, "Helvetica-Bold")
        self.text(W - M, H - 40, f"{d['courts']} pistas · {d['city']}", 9, ON_DARK, align="right")
        label = d["label"][0].upper() + d["label"][1:] if d["period"] == "month" else f"Semana {d['label']}"
        self.text(W - M, H - 64, label, 11, white, align="right")
        if d["in_progress"]:
            self.text(W - M, H - 79, f"En curso: {d['days_counted']} días, comparados con los mismos del periodo anterior",
                      8, LIME, align="right")

    def footer(self):
        today = club_today()
        self.text(M, 26, f"Generado el {today.day} de {MONTH_NAMES[today.month - 1]} de {today.year} · "
                         "Solo reservas pagadas. Los torneos no cuentan.", 7.5, MUTED)
        self.text(W - M, 26, f"Página {self.page}", 7.5, MUTED, align="right")

    # Bloque principal: lo generado y la franja más débil
    def hero(self, y):
        d, t, p = self.d, self.d["totals"], self.d["previous"]
        c = self.c
        gap = 14
        box_w = (W - 2 * M - gap) / 2
        box_h = 150
        top = y

        c.setFillColor(NAVY)
        c.roundRect(M, top - box_h, box_w, box_h, 8, stroke=0, fill=1)
        x = M + 18
        self.text(x, top - 24, "HAS GENERADO", 8, LIME, "Helvetica-Bold")
        self.text(x, top - 62, euros(t["revenue"]), 32, white, "Helvetica-Bold")
        change, good = delta(t["revenue"], p["revenue"])
        color = ON_DARK if good is None else (HexColor("#7FD9A0") if good else HexColor("#FF9C94"))
        line = f"{change} {self.vs} ({euros(p['revenue'])})" if good is not None else change
        self.text(x, top - 82, self.fit(line, box_w - 36, 9), 9, color)
        c.setStrokeColor(HexColor("#2A3A50"))
        c.line(x, top - 96, M + box_w - 18, top - 96)
        stats = [("Reservas", str(t["bookings"])), ("Ticket medio", euros(t["average_ticket"])), ("Ocupación", pct(t["occupancy"]))]
        col = (box_w - 36) / 3
        for i, (label, value) in enumerate(stats):
            self.text(x + i * col, top - 114, label, 7.5, ON_DARK)
            self.text(x + i * col, top - 132, value, 13, white, "Helvetica-Bold")

        wb = d["weakest_band"]
        x0 = M + box_w + gap
        c.setFillColor(WEAK_BG)
        c.roundRect(x0, top - box_h, box_w, box_h, 8, stroke=0, fill=1)
        c.setFillColor(DOWN)
        c.rect(x0, top - box_h + 10, 3, box_h - 20, stroke=0, fill=1)
        x = x0 + 18
        self.text(x, top - 24, "FRANJA MÁS DÉBIL", 8, DOWN, "Helvetica-Bold")
        if not wb or not t["bookings"]:
            self.text(x, top - 62, "Sin datos", 24, INK, "Helvetica-Bold")
            return top - box_h - 28
        self.text(x, top - 62, wb["label"], 28, INK, "Helvetica-Bold")
        self.text(x, top - 82, f"{pct(wb['occupancy'])} de ocupación · {euros(wb['revenue'])} generados", 9, INK)
        c.setStrokeColor(HexColor("#EBCFCB"))
        c.line(x, top - 96, x0 + box_w - 18, top - 96)
        self.text(x, top - 114, self.fit(f"{hours(wb['free_hours'])} de pista libres: hasta {euros(wb['potential'])} más",
                                         box_w - 36, 8.5), 8.5, INK)
        slot = d["weakest_slots"][0] if d["weakest_slots"] else None
        if slot:
            when = f"los {slot['day']}" if d["period"] == "month" else f"el {slot['day']}"
            self.text(x, top - 132, self.fit(f"Peor momento: {when} de {slot['from']} a {slot['to']} ({pct(slot['occupancy'])})",
                                             box_w - 36, 8.5, "Helvetica-Bold"), 8.5, INK, "Helvetica-Bold")
        return top - box_h - 28

    def revenue_chart(self, y):
        d = self.d
        month = d["period"] == "month"
        y = self.section(y, "Ingresos por día", None if month else "Esta semana frente a la anterior")
        rows = d["by_day"]
        if not rows:
            self.text(M, y, "Este periodo todavía no ha empezado.", 9.5, INK)
            return y - 30
        chart_h = 100
        base = y - chart_h
        left = M + 40
        plot_w = W - M - left
        prev = d.get("previous_by_day") or []
        top_value = max([r["revenue"] for r in rows] + [r["revenue"] for r in prev] + [1])
        step = 250 if top_value <= 1000 else 500 if top_value <= 2500 else 1000
        top_value = (int(top_value // step) + 1) * step
        for v in range(0, int(top_value) + 1, step):
            gy = base + v / top_value * chart_h
            self.c.setStrokeColor(LINE)
            self.c.setLineWidth(0.5)
            self.c.line(left, gy, W - M, gy)
            self.text(left - 6, gy - 3, euros(v), 7, MUTED, align="right")
        if month:
            slot = plot_w / 31
            bar = slot - 3
            for i, r in enumerate(rows):
                x = left + i * slot + 1.5
                self.rounded_bar(x, base, bar, r["revenue"] / top_value * chart_h, BLUE, 2)
                day = date.fromisoformat(r["date"]).day
                if day == 1 or day % 5 == 0:
                    self.text(x + bar / 2, base - 11, str(day), 7, MUTED, align="center")
            return base - 32
        slot = plot_w / 7
        bar = min(24, (slot - 18) / 2)
        for i, r in enumerate(rows):
            cx = left + slot * i + slot / 2
            if i < len(prev):
                self.rounded_bar(cx - bar - 1, base, bar, prev[i]["revenue"] / top_value * chart_h, PREV)
            self.rounded_bar(cx + 1, base, bar, r["revenue"] / top_value * chart_h, BLUE)
            if r["revenue"]:
                self.text(cx + 1 + bar / 2, base + r["revenue"] / top_value * chart_h + 4, euros(r["revenue"]), 7, INK, align="center")
            self.text(cx, base - 12, r["short"], 8, MUTED, align="center")
        ly = base - 30
        for label, color, x in (("Esta semana", BLUE, left), ("Semana anterior", PREV, left + 90)):
            self.c.setFillColor(color)
            self.c.roundRect(x, ly, 9, 9, 2, stroke=0, fill=1)
            self.text(x + 14, ly + 1.5, label, 8, INK)
        return ly - 24

    def bands_table(self, y):
        d = self.d
        y = self.section(y, "Franjas horarias", "De la más débil a la más fuerte")
        xs = {"label": M, "bar": M + 92, "rev": M + 330, "free": M + 415, "pot": W - M}
        for key, label, align in (("label", "Franja", "left"), ("bar", "Ocupación", "left"), ("rev", "Generado", "right"),
                                  ("free", "Horas libres", "right"), ("pot", "Podrías ganar", "right")):
            self.text(xs[key], y, label.upper(), 7, MUTED, "Helvetica-Bold", align)
        y -= 8
        rows = sorted([b for b in d["bands"] if b["occupancy"] is not None], key=lambda b: (b["occupancy"], b["revenue"]))
        weakest = d["weakest_band"]
        for b in rows:
            is_weak = bool(weakest) and b["label"] == weakest["label"]
            if is_weak:
                self.c.setFillColor(WEAK_BG)
                self.c.rect(M - 4, y - 18, W - 2 * M + 8, 18, stroke=0, fill=1)
            self.c.setStrokeColor(LINE)
            self.c.setLineWidth(0.5)
            self.c.line(M, y, W - M, y)
            y -= 13
            font = "Helvetica-Bold" if is_weak else "Helvetica"
            self.text(xs["label"], y, b["label"], 9, INK, font)
            bw = 140
            self.c.setFillColor(SOFT)
            self.c.roundRect(xs["bar"], y - 1, bw, 7, 3.5, stroke=0, fill=1)
            self.c.setFillColor(DOWN if is_weak else BLUE)
            self.c.roundRect(xs["bar"], y - 1, max(bw * b["occupancy"], 7), 7, 3.5, stroke=0, fill=1)
            self.text(xs["bar"] + bw + 8, y, pct(b["occupancy"]), 9, INK, font)
            self.text(xs["rev"], y, euros(b["revenue"]), 9, INK, font, "right")
            self.text(xs["free"], y, hours(b["free_hours"]), 9, INK, font, "right")
            self.text(xs["pot"], y, euros(b["potential"]), 9, MUTED, font, "right")
            y -= 5
        y -= 12
        self.text(M, y, f"Podrías ganar: horas libres × {euros(d['price_per_hour'])} la hora. Es el máximo si se llenaran, no una previsión.",
                  7.5, MUTED)
        return y - 24

    def heatmap(self, y):
        d = self.d
        month = d["period"] == "month"
        y = self.section(y, "Cuándo flojea: día × franja",
                         "Ocupación media de cada día de la semana" if month else "Ocupación de cada día")
        left = M + 40
        cell_w = (W - M - left) / len(BANDS)
        cell_h = 20
        for i, band in enumerate(BANDS):
            self.text(left + i * cell_w + cell_w / 2, y, band_label(band).replace("–", "-"), 6.5, MUTED, align="center")
        y -= 8
        for row_i, row in enumerate(d["weekday_bands"]):
            cy = y - row_i * (cell_h + 2) - cell_h
            self.text(M, cy + 7, row["label"], 8.5, MUTED)
            for i, value in enumerate(row["bands"]):
                x = left + i * cell_w + 1
                if value is None:
                    self.c.setStrokeColor(LINE)
                    self.c.rect(x, cy, cell_w - 2, cell_h, stroke=1, fill=0)
                    continue
                level = min(round(value * (len(HEAT) - 1)), len(HEAT) - 1)
                self.c.setFillColor(HexColor(HEAT[level]))
                self.c.rect(x, cy, cell_w - 2, cell_h, stroke=0, fill=1)
                self.text(x + (cell_w - 2) / 2, cy + 7, pct(value).replace(" ", ""), 7, white if level >= 4 else INK, align="center")
        sy = y - 7 * (cell_h + 2) - 18
        self.text(left, sy, "0 %", 7, MUTED)
        for i, color in enumerate(HEAT):
            self.c.setFillColor(HexColor(color))
            self.c.rect(left + 18 + i * 16, sy - 2, 14, 9, stroke=0, fill=1)
        self.text(left + 18 + len(HEAT) * 16 + 4, sy, "100 %", 7, MUTED)
        return sy - 28

    def weakest_list(self, y):
        d = self.d
        y = self.section(y, "Los 5 momentos más flojos y qué hacer")
        if not d["weakest_slots"]:
            self.text(M, y, "Sin datos todavía.", 9.5, INK)
            return y - 28
        for i, s in enumerate(d["weakest_slots"], 1):
            self.c.setFillColor(SOFT)
            self.c.circle(M + 8, y + 3, 8, stroke=0, fill=1)
            self.text(M + 8, y, str(i), 8, NAVY, "Helvetica-Bold", "center")
            self.text(M + 24, y, f"{s['day'].capitalize()}, {s['from']}–{s['to']}", 9.5, INK, "Helvetica-Bold")
            self.text(M + 175, y, f"{pct(s['occupancy'])} · {hours(s['free_hours'])} libres", 9, INK)
            self.text(W - M, y, s["promo"], 8.5, MUTED, align="right")
            y -= 20
        self.text(M, y - 2, "Las promociones son sugerencias para anunciar: no cambian los precios de la web.", 7.5, MUTED)
        return y - 28

    def detail_table(self, y):
        d = self.d
        month = d["period"] == "month"
        y = self.section(y, "Por día de la semana" if month else "Detalle por día")
        t = d["totals"]
        if month:
            cols = [(M, "Día", "left"), (M + 150, "Días", "right"), (M + 230, "Reservas", "right"),
                    (M + 320, "Ocupación", "right"), (M + 420, "Media por día", "right"), (W - M, "Generado", "right")]
            rows = [(r["label"], str(r["days"]), str(r["bookings"]), pct(r["occupancy"]), euros(r["average_revenue"]), euros(r["revenue"]))
                    for r in d["by_weekday"]]
            total = ("Total", str(t["days"]), str(t["bookings"]), pct(t["occupancy"]), "", euros(t["revenue"]))
        else:
            cols = [(M, "Día", "left"), (M + 200, "Reservas", "right"), (M + 290, "Horas", "right"),
                    (M + 380, "Ocupación", "right"), (W - M, "Generado", "right")]
            rows = [(r["label"].capitalize(), str(r["bookings"]), hours(r["booked_hours"]), pct(r["occupancy"]), euros(r["revenue"]))
                    for r in d["by_day"]]
            total = ("Total", str(t["bookings"]), hours(t["booked_hours"]), pct(t["occupancy"]), euros(t["revenue"]))
        for x, label, align in cols:
            self.text(x, y, label.upper(), 7, MUTED, "Helvetica-Bold", align)
        y -= 8
        for i, row in enumerate(rows + [total]):
            last = i == len(rows)
            self.c.setStrokeColor(NAVY if last else LINE)
            self.c.setLineWidth(1 if last else 0.5)
            self.c.line(M, y, W - M, y)
            y -= 14
            for (x, _, align), value in zip(cols, row):
                self.text(x, y, value, 9, INK, "Helvetica-Bold" if last else "Helvetica", align)
            y -= 4
        return y - 22

    def build(self):
        self.header()
        y = H - 122
        y = self.hero(y)
        y = self.revenue_chart(y)
        self.bands_table(y)
        self.footer()
        self.c.showPage()

        self.header()
        y = H - 122
        y = self.heatmap(y)
        y = self.weakest_list(y)
        self.detail_table(y)
        self.footer()
        self.c.showPage()
        self.c.save()
        return self.buffer.getvalue()


def report_pdf(data, club_name="Club de pádel"):
    return Report(data, club_name).build()
