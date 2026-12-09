"""
Asistente de reservas por chat.

El frontend busca los huecos libres y hace la reserva con los endpoints de siempre
(/api/courts/<id>/availability y /api/court-reservations). Este módulo solo
interpreta el mensaje del jugador con Claude y devuelve una intención
estructurada (día, hora, duración...) o una respuesta corta a una duda.

Sin clave de API el asistente funciona en "modo simulado": el frontend interpreta
los mensajes con reglas propias y no llama a /api/assistant/chat.

Variables de entorno:
    ANTHROPIC_API_KEY   clave de la API de Claude (vacía = modo simulado)
    ASSISTANT_MODEL     modelo (por defecto claude-haiku-5-5)
    CLUB_PHONE, CLUB_ADDRESS   datos que puede dar el asistente
"""

import json
import os
from datetime import datetime

import anthropic
from flask import Blueprint, jsonify, request

assistant_api = Blueprint("assistant_api", __name__)

INTENTS = [
    "booking", "hours", "prices", "location", "contact", "courts",
    "classes", "tournaments", "cancel", "greeting", "thanks", "unknown",
]

DEFAULT_MODEL = "claude-haiku-5-5"
MAX_MESSAGE_LENGTH = 300
MAX_HISTORY = 8

NULLABLE_TIME = {"anyOf": [{"type": "string", "pattern": "^([01][0-9]|2[0-3]):[0-5][0-9]$"}, {"type": "null"}]}

# La respuesta de Claude se ajusta siempre a este esquema (structured outputs)
RESULT_SCHEMA = {
    "type": "object",
    "properties": {
        "intent": {"type": "string", "enum": INTENTS},
        "date": {"anyOf": [{"type": "string", "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"}, {"type": "null"}]},
        "time": NULLABLE_TIME,
        "from": NULLABLE_TIME,
        "to": NULLABLE_TIME,
        "duration": {"anyOf": [{"type": "integer", "enum": [60, 90]}, {"type": "null"}]},
        "out_of_hours": {"type": "boolean"},
        "answer": {"anyOf": [{"type": "string"}, {"type": "null"}]},
    },
    "required": ["intent", "date", "time", "from", "to", "duration", "out_of_hours", "answer"],
    "additionalProperties": False,
}

_client = None


def ai_enabled():
    return bool(os.getenv("ANTHROPIC_API_KEY"))


def get_client():
    global _client
    if _client is None:
        _client = anthropic.Anthropic(timeout=20.0, max_retries=1)
    return _client


def club_facts():
    phone = os.getenv("CLUB_PHONE", "")
    address = os.getenv("CLUB_ADDRESS", "")
    lines = [
        "- Está en A Coruña (España).",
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

Interpreta el último mensaje del jugador y rellena estos campos:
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


def call_claude(system, messages):
    response = get_client().messages.create(
        model=os.getenv("ASSISTANT_MODEL") or DEFAULT_MODEL,
        max_tokens=1024,
        system=system,
        messages=messages,
        output_config={
            "effort": "low",
            "format": {"type": "json_schema", "schema": RESULT_SCHEMA},
        },
    )
    if response.stop_reason in ("refusal", "max_tokens"):
        raise ValueError(f"Respuesta incompleta: {response.stop_reason}")
    text = next(block.text for block in response.content if block.type == "text")
    return json.loads(text)


def clean_date(value):
    try:
        return datetime.strptime(value, "%Y-%m-%d").date().isoformat()
    except (TypeError, ValueError):
        return None


def clean_result(data):
    intent = data.get("intent") if data.get("intent") in INTENTS else "unknown"
    answer = data.get("answer")
    answer = answer.strip()[:600] if isinstance(answer, str) and answer.strip() else None
    return {
        "intent": intent,
        "date": clean_date(data.get("date")),
        "time": data.get("time"),
        "from": data.get("from"),
        "to": data.get("to"),
        "duration": data.get("duration") if data.get("duration") in (60, 90) else None,
        "out_of_hours": bool(data.get("out_of_hours")),
        "answer": None if intent == "booking" else answer,
    }


@assistant_api.route("/assistant/config", methods=["GET"])
def assistant_config():
    return jsonify({"ai_enabled": ai_enabled()}), 200


@assistant_api.route("/assistant/chat", methods=["POST"])
def assistant_chat():
    if not ai_enabled():
        return jsonify({"error": "Asistente en modo simulado: falta ANTHROPIC_API_KEY"}), 503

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
        result = call_claude(system_prompt(now_text, last_query), history + [{"role": "user", "content": message}])
        return jsonify(clean_result(result)), 200
    except anthropic.AuthenticationError:
        print("Assistant error: ANTHROPIC_API_KEY no válida")
    except anthropic.RateLimitError:
        print("Assistant error: límite de peticiones")
    except anthropic.APIStatusError as error:
        print("Assistant error:", error.status_code, error.message)
    except anthropic.APIConnectionError as error:
        print("Assistant error: sin conexión", error)
    except (ValueError, StopIteration, json.JSONDecodeError) as error:
        print("Assistant error:", error)
    # El frontend cae al modo simulado si recibe un error
    return jsonify({"error": "El asistente no está disponible ahora mismo"}), 502
