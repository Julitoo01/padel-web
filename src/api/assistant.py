"""
Asistente de reservas por chat.

El frontend busca los huecos libres y hace la reserva con los endpoints de siempre
(/api/courts/<id>/availability y /api/court-reservations). Este módulo solo
interpreta el mensaje del jugador con un modelo de IA y devuelve una intención
estructurada (día, hora, duración...) o una respuesta corta a una duda.

Sin clave de API el asistente funciona en "modo simulado": el frontend interpreta
los mensajes con reglas propias y no llama a /api/assistant/chat.

Variables de entorno:
    AI_PROVIDER   anthropic | openai   (vacío = modo simulado)
    AI_API_KEY    clave del proveedor
    AI_MODEL      modelo (opcional en anthropic)
    CLUB_PHONE, CLUB_ADDRESS           datos que puede dar el asistente
"""

import json
import os
import re
import urllib.error
import urllib.request
from datetime import datetime

from flask import Blueprint, jsonify, request

assistant_api = Blueprint("assistant_api", __name__)

INTENTS = {
    "booking", "hours", "prices", "location", "contact", "courts",
    "classes", "tournaments", "cancel", "greeting", "thanks", "unknown",
}

DEFAULT_MODELS = {
    "anthropic": "claude-haiku-5-5",
}

MAX_MESSAGE_LENGTH = 300
MAX_HISTORY = 8


def ai_settings():
    provider = (os.getenv("AI_PROVIDER") or "").strip().lower()
    api_key = os.getenv("AI_API_KEY") or ""
    model = os.getenv("AI_MODEL") or DEFAULT_MODELS.get(provider, "")

    if provider not in ("anthropic", "openai") or not api_key or not model:
        return None

    return {"provider": provider, "api_key": api_key, "model": model}


def club_facts():
    phone = os.getenv("CLUB_PHONE", "")
    address = os.getenv("CLUB_ADDRESS", "")
    lines = [
        "- 6 pistas indoor de cristal.",
        "- Horario: todos los días de 16:00 a 02:30.",
        "- Reservas de pista completa de 1 hora (24 €) o 1h 30min (36 €), empezando en punto o a y media, sin solapes.",
        "- Las clases NO se reservan en la web: se ven los entrenadores en la página Clases y se llama al club.",
        "- Para cancelar o cambiar una reserva hay que llamar al club.",
        "- Los torneos y su inscripción están en la página Torneos.",
    ]
    if phone:
        lines.append(f"- Teléfono del club: {phone}.")
    if address:
        lines.append(f"- Dirección: {address}.")
    return "\n".join(lines)


def system_prompt(now_text, last_query):
    return f"""Eres el asistente de reservas de un club de pádel. Hablas en español de España, con frases cortas y tono profesional.

Datos del club (no inventes nada fuera de esto):
{club_facts()}

Fecha y hora actuales del jugador: {now_text}.
Búsqueda anterior de la conversación: {json.dumps(last_query, ensure_ascii=False) if last_query else "ninguna"}.

Tu tarea es interpretar el último mensaje y responder SOLO con un objeto JSON, sin texto alrededor:
{{
  "intent": "booking" | "hours" | "prices" | "location" | "contact" | "courts" | "classes" | "tournaments" | "cancel" | "greeting" | "thanks" | "unknown",
  "date": "YYYY-MM-DD" o null,
  "time": "HH:MM" o null,
  "from": "HH:MM" o null,
  "to": "HH:MM" o null,
  "duration": 60 | 90 | null,
  "out_of_hours": true | false,
  "answer": "texto" o null
}}

Reglas:
- "booking" cuando el jugador quiere pista o pregunta por huecos libres. Rellena date/time/duration; "answer" debe ser null porque la web buscará los huecos reales.
- "date" es el día de club: una hora de madrugada (00:00–02:30) pertenece a la noche del día anterior.
- Sin "de la mañana", horas como "a las 7" significan 19:00 porque el club abre a las 16:00.
- "por la tarde" = from 16:00 to 20:30; "por la noche" = from 20:30 to 01:00.
- Si el mensaje es un seguimiento ("¿y a las 20?", "mejor 1 hora", "¿y el viernes?"), combina con la búsqueda anterior.
- out_of_hours = true si pide una hora entre las 02:30 y las 16:00.
- Para el resto de intenciones escribe en "answer" una respuesta de 1 o 2 frases usando solo los datos del club. Si no sabes algo, dilo y sugiere llamar al club.
- Nunca confirmes una reserva ni digas que una pista está libre: eso lo comprueba la web."""


def post_json(url, headers, body, timeout=15):
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json", **headers})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def call_model(settings, system, messages):
    if settings["provider"] == "anthropic":
        result = post_json(
            "https://api.anthropic.com/v1/messages",
            {"x-api-key": settings["api_key"], "anthropic-version": "2023-06-01"},
            {
                "model": settings["model"],
                "max_tokens": 400,
                "system": system,
                "messages": messages,
            },
        )
        return "".join(block.get("text", "") for block in result.get("content", []) if block.get("type") == "text")

    result = post_json(
        "https://api.openai.com/v1/chat/completions",
        {"Authorization": f"Bearer {settings['api_key']}"},
        {
            "model": settings["model"],
            "messages": [{"role": "system", "content": system}, *messages],
            "response_format": {"type": "json_object"},
        },
    )
    return result["choices"][0]["message"]["content"]


def clean_time(value):
    if isinstance(value, str) and re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", value):
        return value
    return None


def clean_date(value):
    try:
        return datetime.strptime(value, "%Y-%m-%d").date().isoformat()
    except (TypeError, ValueError):
        return None


def clean_result(raw_text):
    match = re.search(r"\{.*\}", raw_text or "", re.S)
    if not match:
        raise ValueError("La IA no devolvió JSON")
    data = json.loads(match.group(0))

    intent = data.get("intent") if data.get("intent") in INTENTS else "unknown"
    duration = data.get("duration") if data.get("duration") in (60, 90) else None
    answer = data.get("answer")
    answer = answer.strip()[:600] if isinstance(answer, str) and answer.strip() else None

    return {
        "intent": intent,
        "date": clean_date(data.get("date")),
        "time": clean_time(data.get("time")),
        "from": clean_time(data.get("from")),
        "to": clean_time(data.get("to")),
        "duration": duration,
        "out_of_hours": bool(data.get("out_of_hours")),
        "answer": None if intent == "booking" else answer,
    }


@assistant_api.route("/assistant/config", methods=["GET"])
def assistant_config():
    return jsonify({"ai_enabled": ai_settings() is not None}), 200


@assistant_api.route("/assistant/chat", methods=["POST"])
def assistant_chat():
    settings = ai_settings()
    if settings is None:
        return jsonify({"error": "Asistente en modo simulado: no hay proveedor de IA configurado"}), 503

    data = request.get_json(silent=True) or {}
    message = (data.get("message") or "").strip()[:MAX_MESSAGE_LENGTH]
    if not message:
        return jsonify({"error": "message is required"}), 400

    history = []
    for item in (data.get("history") or [])[-MAX_HISTORY:]:
        role = item.get("role")
        content = (item.get("content") or "")[:MAX_MESSAGE_LENGTH * 2]
        if role in ("user", "assistant") and content:
            history.append({"role": role, "content": content})
    # La conversación tiene que empezar por el jugador
    while history and history[0]["role"] != "user":
        history.pop(0)
    if history and history[-1]["role"] == "user" and history[-1]["content"] == message:
        history.pop()

    now_text = data.get("now") or datetime.now().isoformat(timespec="minutes")
    last_query = data.get("last_query") if isinstance(data.get("last_query"), dict) else None

    try:
        raw = call_model(settings, system_prompt(now_text, last_query), history + [{"role": "user", "content": message}])
        return jsonify(clean_result(raw)), 200
    except (urllib.error.URLError, ValueError, KeyError, json.JSONDecodeError, TimeoutError) as error:
        print("Assistant error:", error)
        return jsonify({"error": "El asistente no está disponible ahora mismo"}), 502
