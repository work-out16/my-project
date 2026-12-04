"""EtechStar Online Shopping System - Flask application factory."""
import logging
import warnings
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix

from .config import Config, check_production_settings
from .extensions import cors, db, jwt
from .utils import ApiError

FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"


def create_app(overrides: dict | None = None) -> Flask:
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(Config)
    if overrides:
        app.config.update(overrides)
    check_production_settings(app.config)
    app.json.sort_keys = False
    warnings.filterwarnings("ignore", message=".*does \\*not\\* support Decimal.*")
    if not app.config.get("TESTING"):
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    if app.config["TRUST_PROXY"]:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    db.init_app(app)
    jwt.init_app(app)
    cors.init_app(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGINS"]}},
                  allow_headers=["Content-Type", "Authorization"], max_age=600)

    register_error_handlers(app)
    register_security_headers(app)
    register_static_routes(app)

    from .routes import register_blueprints
    register_blueprints(app)

    from .cli import register_cli
    register_cli(app)

    if app.config["AUTO_SETUP"]:
        with app.app_context():
            from .seed import setup_database
            setup_database()
    return app


def register_error_handlers(app: Flask) -> None:
    @app.errorhandler(ApiError)
    def handle_api_error(error: ApiError):
        db.session.rollback()
        body = {"error": error.message}
        if error.details:
            body["details"] = error.details
        return jsonify(body), error.status

    @app.errorhandler(HTTPException)
    def handle_http_error(error: HTTPException):
        if not request.path.startswith("/api/"):
            return error
        messages = {413: "The uploaded file is too large (max 5 MB)", 404: "Resource not found",
                    405: "Method not allowed"}
        return jsonify({"error": messages.get(error.code, error.description)}), error.code

    @app.errorhandler(Exception)
    def handle_unexpected(error: Exception):
        db.session.rollback()
        app.logger.exception("Unhandled error: %s", error)
        return jsonify({"error": "Something went wrong on our side. Please try again."}), 500

    @jwt.unauthorized_loader
    def missing_token(_reason):
        return jsonify({"error": "Please sign in to continue"}), 401

    @jwt.invalid_token_loader
    def invalid_token(_reason):
        return jsonify({"error": "Your session is invalid. Please sign in again."}), 401

    @jwt.expired_token_loader
    def expired_token(_header, _payload):
        return jsonify({"error": "Your session has expired. Please sign in again."}), 401


def register_security_headers(app: Flask) -> None:
    @app.after_request
    def add_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response


def register_static_routes(app: Flask) -> None:
    @app.get("/uploads/<path:filename>")
    def uploaded_file(filename):
        response = send_from_directory(app.config["UPLOAD_FOLDER"], filename, max_age=60 * 60 * 24 * 30)
        response.headers["Content-Security-Policy"] = "default-src 'none'; img-src 'self'"
        return response

    dist = Path(app.config.get("FRONTEND_DIST", FRONTEND_DIST))
    if not (dist / "index.html").exists():
        @app.get("/")
        def api_root():
            return jsonify({"service": "EtechStar Online Shopping System API", "docs": "/api/health",
                            "hint": "Build the frontend (npm run build) to serve the website from this server."})
        return

    @app.get("/", defaults={"path": ""})
    @app.get("/<path:path>")
    def spa(path):
        if path.startswith("api/") or path.startswith("uploads/"):
            return jsonify({"error": "Resource not found"}), 404
        target = (dist / path).resolve()
        if path and target.is_file() and dist.resolve() in target.parents:
            response = send_from_directory(dist, path)
            if path.startswith("assets/"):
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return response
        response = send_from_directory(dist, "index.html")
        response.headers["Cache-Control"] = "no-cache"
        return response
