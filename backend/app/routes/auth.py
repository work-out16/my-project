import re
import secrets
from pathlib import Path

from flask import Blueprint, current_app, g, jsonify, request
from flask_jwt_extended import create_access_token
from sqlalchemy import func

from ..extensions import db
from ..models import User
from ..utils import (ApiError, Fields, hash_password, json_body, login_required, rate_limit,
                     validate_password, verify_password)

bp = Blueprint("auth", __name__)
PHONE_RE = re.compile(r"^\+?[\d\s\-()]{7,20}$")


def clean_phone(fields: Fields, required=False):
    phone = fields.text("phone", "Phone", required=required, max_len=20)
    if phone and not PHONE_RE.match(phone):
        fields.errors.setdefault("phone", "Enter a valid phone number")
    return phone


def auth_payload(user: User):
    return {"token": create_access_token(identity=str(user.id)), "user": user.to_dict()}


@bp.post("/auth/register")
@rate_limit(10, 60)
def register():
    data = json_body()
    fields = Fields(data)
    name = fields.text("name", "Full name", min_len=2, max_len=120)
    email = fields.email()
    phone = clean_phone(fields)
    password = data.get("password")
    problem = validate_password(password)
    if problem:
        fields.errors["password"] = problem
    fields.check()

    if User.query.filter(func.lower(User.email) == email).first():
        raise ApiError("An account with this email already exists", 409, {"email": "Email is already registered"})

    user = User(name=name, email=email, phone=phone, password_hash=hash_password(password), role="customer")
    db.session.add(user)
    db.session.commit()
    return jsonify(auth_payload(user)), 201


@bp.post("/auth/login")
@rate_limit(10, 60)
def login():
    data = json_body()
    email = str(data.get("email") or "").strip().lower()
    password = str(data.get("password") or "")
    user = User.query.filter(func.lower(User.email) == email).first()
    if not user or not verify_password(user.password_hash, password):
        raise ApiError("Incorrect email or password", 401)
    if not user.is_active:
        raise ApiError("This account has been disabled. Please contact support.", 403)
    return jsonify(auth_payload(user))


@bp.get("/auth/me")
@login_required
def me():
    return jsonify({"user": g.user.to_dict()})


@bp.put("/auth/me")
@login_required
def update_me():
    fields = Fields(json_body())
    g.user.name = fields.text("name", "Full name", min_len=2, max_len=120) or g.user.name
    phone = clean_phone(fields)
    fields.check()
    g.user.phone = phone
    db.session.commit()
    return jsonify({"user": g.user.to_dict()})


@bp.post("/auth/avatar")
@login_required
@rate_limit(10, 60)
def upload_avatar():
    """Replace the signed-in user's profile photo (PNG, JPEG, GIF or WebP)."""
    file = request.files.get("file")
    if file is None or not file.filename:
        raise ApiError("Choose an image file to upload", 422)
    from .admin import _detect_image_type  # reuse the shared signature sniffing
    extension = _detect_image_type(file.stream.read(16))
    file.stream.seek(0)
    if extension is None or extension not in current_app.config["ALLOWED_IMAGE_EXTENSIONS"]:
        raise ApiError("Only PNG, JPEG, GIF and WebP images are allowed", 415)
    folder = Path(current_app.config["UPLOAD_FOLDER"])
    folder.mkdir(parents=True, exist_ok=True)
    name = f"avatar-{secrets.token_hex(12)}.{extension}"
    file.save(folder / name)
    g.user.avatar_url = f"/uploads/{name}"
    db.session.commit()
    return jsonify({"user": g.user.to_dict()}), 201


@bp.delete("/auth/avatar")
@login_required
def remove_avatar():
    """Remove the profile photo and fall back to the initial-letter avatar."""
    g.user.avatar_url = None
    db.session.commit()
    return jsonify({"user": g.user.to_dict()})


@bp.put("/auth/password")
@login_required
@rate_limit(10, 60)
def change_password():
    data = json_body()
    if not verify_password(g.user.password_hash, str(data.get("current_password") or "")):
        raise ApiError("Current password is incorrect", 422, {"current_password": "Current password is incorrect"})
    new_password = data.get("new_password")
    problem = validate_password(new_password)
    if problem:
        raise ApiError(problem, 422, {"new_password": problem})
    if new_password == data.get("current_password"):
        raise ApiError("New password must be different", 422, {"new_password": "New password must be different"})
    g.user.password_hash = hash_password(new_password)
    db.session.commit()
    return jsonify({"message": "Password updated"})
