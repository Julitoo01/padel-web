"""
This module takes care of starting the API Server, Loading the DB and Adding the endpoints
"""

import os
import re
from datetime import timedelta
from flask import Flask, jsonify, send_from_directory
from flask_migrate import Migrate
from flask_cors import CORS
from flask_jwt_extended import JWTManager

from api.utils import APIException, generate_sitemap
from api.models import db
from api.routes import api
from api.assistant import assistant_api
from api.payments import payments_api
from api.club import club_api
from api.admin import setup_admin
from api.commands import setup_commands


ENV = "development" if os.getenv("FLASK_DEBUG") == "1" else "production"

static_file_dir = os.path.join(
    os.path.dirname(os.path.realpath(__file__)),
    "../dist/"
)

# Archivos que genera `ng build`: nombre-HASH.js, nombre-HASH.css, media/fuente-HASH.woff2
HASHED_FILE = re.compile(r"-[\w-]{8}\.(js|css|woff2?|ttf)$")

app = Flask(__name__)
app.url_map.strict_slashes = False

# CORS: permite que el frontend pueda conectarse con el backend
CORS(app, resources={r"/api/*": {"origins": "*"}})

# JWT: necesario para login/register con token
app.config["JWT_SECRET_KEY"] = os.getenv("FLASK_APP_KEY", "dev-secret-key")
# La sesión dura 7 días (por defecto serían 15 minutos y el perfil pediría entrar de nuevo enseguida)
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(days=7)
jwt = JWTManager(app)

# Database configuration
db_url = os.getenv("DATABASE_URL")

if db_url is not None:
    app.config["SQLALCHEMY_DATABASE_URI"] = db_url.replace(
        "postgres://",
        "postgresql://"
    )
else:
    app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:////tmp/test.db"

app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

MIGRATE = Migrate(app, db, compare_type=True)
db.init_app(app)

# Admin
setup_admin(app)

# Commands
setup_commands(app)

# API routes
app.register_blueprint(api, url_prefix="/api")
app.register_blueprint(assistant_api, url_prefix="/api")
app.register_blueprint(payments_api, url_prefix="/api")
app.register_blueprint(club_api, url_prefix="/api")


# Handle/serialize errors like a JSON object
@app.errorhandler(APIException)
def handle_invalid_usage(error):
    return jsonify(error.to_dict()), error.status_code


# Generate sitemap with all your endpoints
@app.route("/")
def sitemap():
    if ENV == "development":
        return generate_sitemap(app)

    response = send_from_directory(static_file_dir, "index.html")
    response.cache_control.no_cache = True
    return response


# Any other endpoint will try to serve it like a static file
@app.route("/<path:path>", methods=["GET"])
def serve_any_other_file(path):
    # Una ruta de la API que no existe responde en JSON, no con la web
    if path == "api" or path.startswith("api/"):
        return jsonify({"error": "No existe esa dirección de la API"}), 404

    if not os.path.isfile(os.path.join(static_file_dir, path)):
        # Rutas de la web (/courts, /perfil, una página que no existe...):
        # Angular decide qué mostrar, incluida la página 404
        path = "index.html"

    response = send_from_directory(static_file_dir, path)
    if HASHED_FILE.search(path):
        # Angular pone un hash en el nombre (main-AJG5MY6V.js): se pueden guardar un año
        response.cache_control.no_cache = None  # Flask lo pone por defecto y anularía la caché
        response.cache_control.public = True
        response.cache_control.max_age = 31536000
        response.cache_control.immutable = True
    else:
        response.cache_control.no_cache = True

    return response


# This only runs if `$ python src/main.py` is executed
if __name__ == "__main__":
    PORT = int(os.environ.get("PORT", 3001))
    app.run(host="0.0.0.0", port=PORT, debug=True)