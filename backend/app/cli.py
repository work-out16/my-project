"""Command line tools:  flask --app run.py <command>"""
import click
from sqlalchemy import func

from .extensions import db
from .models import User
from .services.orders import expire_stale_orders
from .utils import hash_password, validate_password


def register_cli(app):
    @app.cli.command("seed")
    def seed_command():
        """Load sample categories/products (and demo data) into an empty database."""
        from .seed import ensure_product_galleries, seed_catalog, seed_demo
        click.echo(f"Sample catalog: {'added' if seed_catalog() else 'already present'}")
        ensure_product_galleries()
        if app.config["SEED_DEMO_DATA"]:
            click.echo(f"Demo data: {'added' if seed_demo() else 'already present'}")

    @app.cli.command("create-admin")
    @click.option("--name", prompt=True)
    @click.option("--email", prompt=True)
    @click.password_option()
    def create_admin(name, email, password):
        """Create (or promote) an administrator account."""
        problem = validate_password(password)
        if problem:
            raise click.ClickException(problem)
        email = email.strip().lower()
        user = User.query.filter(func.lower(User.email) == email).first()
        if user:
            user.role, user.is_active = "admin", True
            user.password_hash = hash_password(password)
            click.echo(f"Updated existing account {email} -> admin")
        else:
            db.session.add(User(name=name.strip(), email=email, role="admin",
                                password_hash=hash_password(password)))
            click.echo(f"Created admin {email}")
        db.session.commit()

    @app.cli.command("expire-orders")
    def expire_orders():
        """Cancel unpaid online-payment orders older than the configured limit."""
        click.echo(f"Cancelled {expire_stale_orders()} stale order(s)")

    @app.cli.command("chapa-check")
    def chapa_check():
        """Verify the Chapa secret key and show what is still missing for payments."""
        from .services import chapa
        result = chapa.check_credentials()
        click.echo(("OK: " if result["ok"] else "PROBLEM: ") + result["message"])
        for warning in chapa.setup_warnings() if chapa.is_configured() else []:
            click.echo(f"- {warning}")

    @app.cli.command("reset-db")
    @click.confirmation_option(prompt="This DELETES ALL DATA. Continue?")
    def reset_db():
        """Drop every table and rebuild with seed data (development only)."""
        if app.config["IS_PRODUCTION"]:
            raise click.ClickException("reset-db is disabled in production")
        from .seed import setup_database
        db.drop_all()
        setup_database()
        click.echo("Database reset")
