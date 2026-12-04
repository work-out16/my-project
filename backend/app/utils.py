"""Shared helpers: errors, validation, auth guards, pagination, rate limiting."""
import re
import threading
import time
from collections import defaultdict, deque
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from functools import wraps

from flask import current_app, g, request
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request
from werkzeug.security import check_password_hash, generate_password_hash

from .extensions import db
from .models import User

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
CENT = Decimal("0.01")


class ApiError(Exception):
    """Raised anywhere in a request to produce a JSON error response."""

    def __init__(self, message, status=400, details=None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.details = details


# --------------------------------------------------------------------------- request body
def json_body() -> dict:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("Request body must be a JSON object", 400)
    return data


def money(value) -> Decimal:
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


class Fields:
    """Collects validation errors for several fields, then raises one 422."""

    def __init__(self, data: dict):
        self.data = data
        self.errors: dict[str, str] = {}

    def _fail(self, key, message):
        self.errors.setdefault(key, message)

    def text(self, key, label=None, *, required=True, min_len=1, max_len=255, default=None):
        label = label or key.replace("_", " ").capitalize()
        value = self.data.get(key)
        value = value.strip() if isinstance(value, str) else ""
        if not value:
            if required:
                self._fail(key, f"{label} is required")
            return default
        if len(value) < min_len:
            self._fail(key, f"{label} must be at least {min_len} characters")
        elif len(value) > max_len:
            self._fail(key, f"{label} must be at most {max_len} characters")
        return value

    def email(self, key="email", label="Email"):
        value = self.text(key, label, max_len=190)
        if value is None:
            return None
        value = value.lower()
        if not EMAIL_RE.match(value):
            self._fail(key, "Enter a valid email address")
        return value

    def decimal(self, key, label=None, *, required=True, minimum=Decimal("0"), maximum=Decimal("100000000"), default=None):
        label = label or key.replace("_", " ").capitalize()
        raw = self.data.get(key)
        if raw is None or (isinstance(raw, str) and not raw.strip()):
            if required:
                self._fail(key, f"{label} is required")
            return default
        if isinstance(raw, bool):
            self._fail(key, f"{label} must be a number")
            return default
        try:
            value = Decimal(str(raw).strip())
            if not value.is_finite():
                raise InvalidOperation
        except InvalidOperation:
            self._fail(key, f"{label} must be a number")
            return default
        if value < minimum:
            self._fail(key, f"{label} must be at least {minimum}")
        elif value > maximum:
            self._fail(key, f"{label} is too large")
        return money(value)

    def integer(self, key, label=None, *, required=True, minimum=0, maximum=1_000_000, default=None):
        label = label or key.replace("_", " ").capitalize()
        raw = self.data.get(key)
        if raw is None or (isinstance(raw, str) and not raw.strip()):
            if required:
                self._fail(key, f"{label} is required")
            return default
        try:
            if isinstance(raw, bool) or (isinstance(raw, float) and not raw.is_integer()):
                raise ValueError
            value = int(str(raw).strip()) if not isinstance(raw, (int, float)) else int(raw)
        except ValueError:
            self._fail(key, f"{label} must be a whole number")
            return default
        if value < minimum:
            self._fail(key, f"{label} must be at least {minimum}")
        elif value > maximum:
            self._fail(key, f"{label} must be at most {maximum}")
        return value

    def boolean(self, key, default=False):
        value = self.data.get(key, default)
        return value if isinstance(value, bool) else default

    def choice(self, key, choices, label=None, *, required=True, default=None):
        label = label or key.replace("_", " ").capitalize()
        value = self.data.get(key)
        value = value.strip().lower() if isinstance(value, str) else value
        if value in choices:
            return value
        if value is None and not required:
            return default
        self._fail(key, f"{label} must be one of: {', '.join(choices)}")
        return default

    def check(self):
        if self.errors:
            raise ApiError("Please correct the highlighted fields", 422, self.errors)


def validate_password(password) -> str | None:
    if not isinstance(password, str) or len(password) < 8:
        return "Password must be at least 8 characters"
    if len(password) > 128:
        return "Password is too long"
    if not re.search(r"[A-Za-z]", password) or not re.search(r"\d", password):
        return "Password must contain at least one letter and one number"
    return None


def hash_password(password: str) -> str:
    return generate_password_hash(password, method=current_app.config["PASSWORD_HASH_METHOD"])


def verify_password(hashed: str, password: str) -> bool:
    try:
        return check_password_hash(hashed, password)
    except (ValueError, TypeError):
        return False


def like_pattern(term: str) -> str:
    """Escape LIKE wildcards in user search terms."""
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "item"


# --------------------------------------------------------------------------- pagination
def page_args(default_per_page=12, max_per_page=100):
    try:
        page = max(1, int(request.args.get("page", 1)))
    except ValueError:
        page = 1
    try:
        per_page = int(request.args.get("per_page", default_per_page))
    except ValueError:
        per_page = default_per_page
    return page, min(max(1, per_page), max_per_page)


def paginate(query, serialize, default_per_page=12, max_per_page=100):
    page, per_page = page_args(default_per_page, max_per_page)
    result = query.paginate(page=page, per_page=per_page, error_out=False)
    return {
        "items": [serialize(item) for item in result.items],
        "page": result.page,
        "per_page": per_page,
        "total": result.total,
        "pages": result.pages,
    }


# --------------------------------------------------------------------------- auth guards
def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        verify_jwt_in_request()
        try:
            user_id = int(get_jwt_identity())
        except (TypeError, ValueError):
            raise ApiError("Invalid session. Please sign in again.", 401)
        user = db.session.get(User, user_id)
        if not user or not user.is_active:
            raise ApiError("Your session is no longer valid. Please sign in again.", 401)
        g.user = user
        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn):
    @wraps(fn)
    @login_required
    def wrapper(*args, **kwargs):
        if not g.user.is_admin:
            raise ApiError("Administrator access required", 403)
        return fn(*args, **kwargs)

    return wrapper


# --------------------------------------------------------------------------- rate limiting
_hits: dict = defaultdict(deque)
_hits_lock = threading.Lock()


def reset_rate_limits():
    with _hits_lock:
        _hits.clear()


def rate_limit(max_calls: int, per_seconds: int):
    """Small in-memory sliding-window limiter (per client IP + endpoint).

    Fine for a single process. For several workers/servers use a shared store
    such as Redis (e.g. Flask-Limiter).
    """

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if current_app.config.get("RATELIMIT_ENABLED", True):
                key = (request.endpoint, request.remote_addr)
                now = time.monotonic()
                with _hits_lock:
                    window = _hits[key]
                    while window and now - window[0] > per_seconds:
                        window.popleft()
                    if len(window) >= max_calls:
                        raise ApiError("Too many attempts. Please wait a minute and try again.", 429)
                    window.append(now)
            return fn(*args, **kwargs)

        return wrapper

    return decorator
