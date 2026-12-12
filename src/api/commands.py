import click
from api.models import db, User, Court

"""
Comandos de mantenimiento. Se ejecutan con: flask <comando>
"""

DEFAULT_COURTS = 6
DEFAULT_PRICE_PER_HOUR = 24


def seed_courts():
    """Crea las 6 pistas del club si la base de datos aún no tiene ninguna."""
    if Court.query.count() > 0:
        return 0
    for number in range(1, DEFAULT_COURTS + 1):
        db.session.add(Court(
            name=f"Pista {number}",
            court_type="Indoor · cristal",
            price_per_hour=DEFAULT_PRICE_PER_HOUR,
            is_active=True,
        ))
    db.session.commit()
    return DEFAULT_COURTS


def setup_commands(app):

    @app.cli.command("seed-courts")
    def seed_courts_command():
        """Crea las pistas del club si no hay ninguna (se puede lanzar en cada despliegue)."""
        created = seed_courts()
        print(f"Pistas creadas: {created}" if created else "Ya hay pistas; no se ha creado ninguna")

    @app.cli.command("make-admin")
    @click.argument("email")
    def make_admin(email):
        """Da permisos de administrador a una cuenta: flask make-admin correo@ejemplo.com"""
        user = User.query.filter(db.func.lower(User.email) == email.strip().lower()).first()
        if user is None:
            print("No hay ninguna cuenta con ese email")
            return
        user.role = "admin"
        db.session.commit()
        print(f"{user.email} ya es administrador")

    @app.cli.command("insert-test-data")
    def insert_test_data():
        pass
