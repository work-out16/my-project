"""Application configuration, read from environment variables / backend/.env."""
import os
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DEV_SECRET = "dev-only-secret-key-change-me-before-going-live"
DEV_JWT_SECRET = "dev-only-jwt-secret-change-me-before-going-live"
DEFAULT_SECRETS = {"", "change-me", "change-me-too", "etechstar-secret-key", "etechstar-jwt-secret",
                   DEV_SECRET, DEV_JWT_SECRET}


def _bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, "") or default)
    except ValueError:
        return default


def _decimal(name: str, default: str) -> Decimal:
    try:
        return Decimal(os.getenv(name, "") or default)
    except Exception:  # noqa: BLE001 - invalid number in .env, fall back
        return Decimal(default)


def _list(name: str, default: str) -> list[str]:
    raw = os.getenv(name, "") or default
    return [item.strip() for item in raw.split(",") if item.strip()]


def _database_uri() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        # Render/Heroku commonly provide postgres:// or postgresql:// URLs.
        # psycopg 3 is used explicitly so the same URL works consistently.
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url[len("postgres://"):]
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url[len("postgresql://"):]
        return url
    instance = BASE_DIR / "instance"
    instance.mkdir(exist_ok=True)
    return "sqlite:///" + (instance / "online_shop.db").as_posix()


APP_ENV = os.getenv("APP_ENV", os.getenv("FLASK_ENV", "development")).lower()
IS_PRODUCTION = APP_ENV == "production"


class Config:
    APP_ENV = APP_ENV
    IS_PRODUCTION = IS_PRODUCTION
    TESTING = False

    SECRET_KEY = os.getenv("SECRET_KEY") or DEV_SECRET
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY") or DEV_JWT_SECRET
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=_int("JWT_EXPIRES_HOURS", 12))

    SQLALCHEMY_DATABASE_URI = _database_uri()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True, "pool_recycle": 280}

    CORS_ORIGINS = _list("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    PUBLIC_API_URL = os.getenv("PUBLIC_API_URL", "").rstrip("/")
    TRUST_PROXY = _bool("TRUST_PROXY", False)

    # Store
    STORE_NAME = os.getenv("STORE_NAME", "EtechStar IT Solutions P.LC")
    STORE_EMAIL = os.getenv("STORE_EMAIL", "info@etechstar.com")
    STORE_PHONE = os.getenv("STORE_PHONE", "+251 900 000 000")
    STORE_ADDRESS = os.getenv("STORE_ADDRESS", "Addis Ababa, Ethiopia")
    BANK_INSTRUCTIONS = os.getenv(
        "BANK_INSTRUCTIONS",
        "Transfer the order total to the EtechStar account shown on your invoice and "
        "send the receipt to the store email, quoting your order number.",
    )
    CURRENCY = os.getenv("CURRENCY", "ETB").upper()
    SHIPPING_FEE = _decimal("SHIPPING_FEE", "150")
    FREE_SHIPPING_THRESHOLD = _decimal("FREE_SHIPPING_THRESHOLD", "5000")
    LOW_STOCK_THRESHOLD = _int("LOW_STOCK_THRESHOLD", 5)
    MAX_LINE_QUANTITY = 20

    # Payments
    CHAPA_SECRET_KEY = os.getenv("CHAPA_SECRET_KEY", "").strip()
    CHAPA_WEBHOOK_SECRET = os.getenv("CHAPA_WEBHOOK_SECRET", "").strip()
    CHAPA_FALLBACK_EMAIL = os.getenv("CHAPA_FALLBACK_EMAIL", "").strip()
    CHAPA_BASE_URL = os.getenv("CHAPA_BASE_URL", "https://api.chapa.co/v1").rstrip("/")
    UNPAID_ORDER_EXPIRY_MINUTES = _int("UNPAID_ORDER_EXPIRY_MINUTES", 60)

    # Accounts / seeding
    ADMIN_NAME = os.getenv("ADMIN_NAME", "Admin User")
    ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@etechstar.com").strip().lower()
    ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin123")
    SEED_SAMPLE_DATA = _bool("SEED_SAMPLE_DATA", True)
    SEED_DEMO_DATA = _bool("SEED_DEMO_DATA", not IS_PRODUCTION)
    AUTO_SETUP = True  # create tables + seed on start
    PASSWORD_HASH_METHOD = "scrypt"
    RATELIMIT_ENABLED = True

    # Uploads
    UPLOAD_FOLDER = str(BASE_DIR / "instance" / "uploads")
    MAX_CONTENT_LENGTH = 5 * 1024 * 1024
    ALLOWED_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "gif"}

    JSON_SORT_KEYS = False


def check_production_settings(config) -> None:
    """Refuse to start in production with unsafe defaults."""
    if not config.get("IS_PRODUCTION"):
        return
    problems = []
    for key in ("SECRET_KEY", "JWT_SECRET_KEY"):
        value = config.get(key, "")
        if value in DEFAULT_SECRETS or len(value) < 32 or value.startswith("REPLACE_"):
            problems.append(f"{key} must be a random value of at least 32 characters")
    admin_password = str(config.get("ADMIN_PASSWORD", ""))
    if admin_password in {"admin123", "", "password"} or len(admin_password) < 12 or admin_password.startswith("REPLACE_"):
        problems.append("ADMIN_PASSWORD must be a unique password of at least 12 characters")
    admin_email = str(config.get("ADMIN_EMAIL", "")).lower()
    if admin_email in {"", "admin@etechstar.com"} or admin_email.endswith("@example.com"):
        problems.append("ADMIN_EMAIL must be set to the real store administrator email")
    if str(config.get("SQLALCHEMY_DATABASE_URI", "")).startswith("sqlite:"):
        problems.append("Production must use a persistent database server, not SQLite")
    if config.get("SEED_DEMO_DATA"):
        problems.append("SEED_DEMO_DATA must be false in production")
    for key in ("FRONTEND_URL",):
        if not str(config.get(key, "")).startswith("https://"):
            problems.append(f"{key} must use HTTPS in production")
    public_api_url = str(config.get("PUBLIC_API_URL", ""))
    if public_api_url and not public_api_url.startswith("https://"):
        problems.append("PUBLIC_API_URL must use HTTPS in production")
    if problems:
        raise RuntimeError("Unsafe production configuration: " + "; ".join(problems))
