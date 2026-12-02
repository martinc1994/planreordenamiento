"""Servidor local con autenticación y gestión de usuarios para el Visor SMU.

Ejecutar:
    python server.py
    (por defecto escucha en http://localhost:4000)

Protege /data.js, /app.js, /style.css y /index.html detrás de sesión HttpOnly firmada
para evitar filtraciones de datos cartográficos sin autenticación.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sys
import threading
import time
from datetime import datetime, timezone, timedelta
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, unquote, parse_qs

ROOT_DIR = Path(__file__).resolve().parent
WEB_DIR = ROOT_DIR / "web"
USERS_FILE = ROOT_DIR / "users.json"
SECRET_FILE = ROOT_DIR / ".auth_secret"
AUDIT_FILE = ROOT_DIR / "auth_audit.jsonl"

DEFAULT_PORT = int(os.environ.get("PORT", "4000"))
SESSION_COOKIE = "smu_session"
IDLE_TIMEOUT_MINUTES = 30
SESSION_TTL_SECONDS = IDLE_TIMEOUT_MINUTES * 60  # 30 minutos de inactividad (1800s)
PBKDF2_ITERS = 200_000
VALID_ROLES = {"admin", "invitado"}
USERNAME_RE = re.compile(r"^[a-zA-Z0-9._-]{3,32}$")

AR_TZ = timezone(timedelta(hours=-3))

_STORE_LOCK = threading.RLock()
_REVOKED_JTIS: set[str] = set()
_EXPIRED_LOGGED_JTIS: set[str] = set()
_SESSION_LAST_SEEN: dict[str, float] = {}
_LOGIN_ATTEMPTS: dict[str, list[float]] = {}
MAX_LOGIN_ATTEMPTS = 8
LOGIN_WINDOW_SECONDS = 300


def _now_iso() -> str:
    return datetime.now(AR_TZ).strftime("%Y-%m-%d %H:%M:%S")


def _load_or_create_secret() -> bytes:
    if SECRET_FILE.exists():
        raw = SECRET_FILE.read_text(encoding="utf-8").strip()
        if len(raw) >= 32:
            return raw.encode("utf-8")
    secret = secrets.token_hex(32)
    SECRET_FILE.write_text(secret, encoding="utf-8")
    return secret.encode("utf-8")


SECRET_KEY = _load_or_create_secret()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERS)
    return f"pbkdf2_sha256${PBKDF2_ITERS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, iters_s, salt_hex, hash_hex = stored.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iters = int(iters_s)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
        return hmac.compare_digest(dk, expected)
    except Exception:
        return False


def _default_users() -> dict:
    now = _now_iso()
    return {
        "users": {
            "admin": {
                "username": "admin",
                "name": "Administrador SMU",
                "role": "admin",
                "active": True,
                "password_hash": hash_password("smu2026."),
                "session_version": 1,
                "idle_timeout_minutes": IDLE_TIMEOUT_MINUTES,
                "created_at": now,
                "last_login": None,
            },
            "invitado": {
                "username": "invitado",
                "name": "Usuario Invitado",
                "role": "invitado",
                "active": True,
                "password_hash": hash_password("InvitSMU26."),
                "session_version": 1,
                "idle_timeout_minutes": IDLE_TIMEOUT_MINUTES,
                "created_at": now,
                "last_login": None,
            },
        }
    }


def _user_idle_timeout_minutes(user: dict) -> int:
    try:
        mins = int(user.get("idle_timeout_minutes", IDLE_TIMEOUT_MINUTES))
        return mins if mins > 0 else IDLE_TIMEOUT_MINUTES
    except (TypeError, ValueError):
        return IDLE_TIMEOUT_MINUTES


def _user_idle_timeout_seconds(user: dict) -> int:
    return _user_idle_timeout_minutes(user) * 60


def load_users_db() -> dict:
    with _STORE_LOCK:
        if not USERS_FILE.exists():
            db = _default_users()
            save_users_db(db)
            return db
        try:
            db = json.loads(USERS_FILE.read_text(encoding="utf-8"))
            if "users" not in db or not isinstance(db["users"], dict):
                raise ValueError("Invalid users.json structure")
            changed = False
            for u in db["users"].values():
                if isinstance(u, dict) and u.get("idle_timeout_minutes") != IDLE_TIMEOUT_MINUTES:
                    if "idle_timeout_minutes" not in u:
                        u["idle_timeout_minutes"] = IDLE_TIMEOUT_MINUTES
                        changed = True
            if changed:
                save_users_db(db)
            return db
        except Exception:
            db = _default_users()
            save_users_db(db)
            return db


def save_users_db(db: dict) -> None:
    with _STORE_LOCK:
        tmp = USERS_FILE.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(db, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(USERS_FILE)


def log_audit(event: str, username: str, ip: str, detail: str = "") -> None:
    entry = {
        "ts": _now_iso(),
        "event": event,
        "username": username,
        "ip": ip,
        "detail": detail,
    }
    with _STORE_LOCK:
        try:
            with AUDIT_FILE.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except Exception:
            pass


def read_recent_audit(limit: int = 40) -> list[dict]:
    with _STORE_LOCK:
        if not AUDIT_FILE.exists():
            return []
        try:
            lines = AUDIT_FILE.read_text(encoding="utf-8").splitlines()
            out = []
            for ln in lines[-limit:]:
                if ln.strip():
                    out.append(json.loads(ln))
            out.reverse()
            return out
        except Exception:
            return []


def _b64u_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64u_decode(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def _sign_payload(payload: dict) -> str:
    body = _b64u_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = _b64u_encode(hmac.new(SECRET_KEY, body.encode("ascii"), hashlib.sha256).digest())
    return f"{body}.{sig}"


def _decode_signed_payload(token: str) -> dict | None:
    if not token or "." not in token:
        return None
    try:
        body, sig = token.split(".", 1)
        expected_sig = _b64u_encode(
            hmac.new(SECRET_KEY, body.encode("ascii"), hashlib.sha256).digest()
        )
        if not hmac.compare_digest(sig, expected_sig):
            return None
        payload = json.loads(_b64u_decode(body).decode("utf-8"))
        return payload if isinstance(payload, dict) else None
    except Exception:
        return None


def _build_session_cookie(token: str, max_age: int) -> str:
    return (
        f"{SESSION_COOKIE}={token}; HttpOnly; SameSite=Lax; Path=/; "
        f"Max-Age={max_age}"
    )


def _clear_session_cookie() -> str:
    return f"{SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0"


def create_session_token(user: dict) -> tuple[str, int]:
    now = time.time()
    now_i = int(now)
    timeout_sec = _user_idle_timeout_seconds(user)
    jti = secrets.token_hex(12)
    with _STORE_LOCK:
        _SESSION_LAST_SEEN[jti] = now
    payload = {
        "u": user["username"],
        "r": user["role"],
        "v": user.get("session_version", 1),
        "jti": jti,
        "iat": now_i,
        "la": now_i,
        "exp": now_i + timeout_sec,
    }
    return _sign_payload(payload), timeout_sec


def verify_session_token(
    token: str,
    ip: str = "",
    touch: bool = True,
) -> tuple[dict | None, dict | None, bool]:
    payload = _decode_signed_payload(token)
    if not payload:
        return None, None, False
    try:
        jti = str(payload.get("jti", ""))
        if not jti:
            return None, None, False
        with _STORE_LOCK:
            if jti in _REVOKED_JTIS:
                return None, None, False

        db = load_users_db()
        user = db["users"].get(payload.get("u", ""))
        if not user or not user.get("active", False):
            return None, None, False
        if int(user.get("session_version", 1)) != int(payload.get("v", -1)):
            return None, None, False

        timeout_sec = _user_idle_timeout_seconds(user)
        la_raw = payload.get("la")
        if la_raw is None:
            # Invalida tokens antiguos que no tenían control de inactividad
            with _STORE_LOCK:
                _REVOKED_JTIS.add(jti)
            return None, None, True

        now = time.time()
        should_log_expired = False
        with _STORE_LOCK:
            last_seen = _SESSION_LAST_SEEN.get(jti, float(la_raw))
            idle_elapsed = now - last_seen
            token_expired = int(payload.get("exp", 0)) <= int(now)
            if idle_elapsed > timeout_sec or token_expired:
                _REVOKED_JTIS.add(jti)
                _SESSION_LAST_SEEN.pop(jti, None)
                if jti not in _EXPIRED_LOGGED_JTIS:
                    _EXPIRED_LOGGED_JTIS.add(jti)
                    should_log_expired = True
            else:
                if touch:
                    _SESSION_LAST_SEEN[jti] = now
                    payload["la"] = int(now)
                    payload["exp"] = int(now) + timeout_sec

        if should_log_expired:
            log_audit(
                "session_expired",
                user["username"],
                ip or "-",
                f"Inactividad > {timeout_sec // 60} min",
            )
            return None, None, True

        if jti in _REVOKED_JTIS:
            return None, None, True

        return user, payload, False
    except Exception:
        return None, None, False


def _is_rate_limited(ip: str) -> bool:
    now = time.time()
    with _STORE_LOCK:
        recent = [t for t in _LOGIN_ATTEMPTS.get(ip, []) if now - t < LOGIN_WINDOW_SECONDS]
        _LOGIN_ATTEMPTS[ip] = recent
        return len(recent) >= MAX_LOGIN_ATTEMPTS


def _record_failed_attempt(ip: str) -> None:
    now = time.time()
    with _STORE_LOCK:
        recent = [t for t in _LOGIN_ATTEMPTS.get(ip, []) if now - t < LOGIN_WINDOW_SECONDS]
        recent.append(now)
        _LOGIN_ATTEMPTS[ip] = recent


def _clear_failed_attempts(ip: str) -> None:
    with _STORE_LOCK:
        _LOGIN_ATTEMPTS.pop(ip, None)


def _public_user(u: dict) -> dict:
    return {
        "username": u["username"],
        "name": u.get("name", u["username"]),
        "role": u.get("role", "invitado"),
        "active": bool(u.get("active", True)),
        "idle_timeout_minutes": _user_idle_timeout_minutes(u),
        "created_at": u.get("created_at"),
        "last_login": u.get("last_login"),
    }


def _count_active_admins(db: dict) -> int:
    return sum(
        1
        for u in db["users"].values()
        if u.get("role") == "admin" and u.get("active", False)
    )


class SMUHandler(BaseHTTPRequestHandler):
    server_version = "SMU-Visor/1.0"

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write(f"[{_now_iso()}] {self.client_address[0]} - {fmt % args}\n")

    def _client_ip(self) -> str:
        fwd = self.headers.get("X-Forwarded-For")
        if fwd:
            return fwd.split(",")[0].strip()
        return self.client_address[0]

    def _extract_session_cookie(self) -> str | None:
        raw_cookie = self.headers.get("Cookie", "")
        if not raw_cookie:
            return None
        cookie = SimpleCookie()
        try:
            cookie.load(raw_cookie)
        except Exception:
            return None
        morsel = cookie.get(SESSION_COOKIE)
        if not morsel or not morsel.value:
            return None
        return morsel.value

    def _get_session(self, touch: bool = True) -> tuple[dict | None, dict | None]:
        raw_token = self._extract_session_cookie()
        if not raw_token:
            return None, None
        prev_payload = _decode_signed_payload(raw_token)
        prev_la = int(prev_payload.get("la", 0)) if prev_payload else 0
        user, payload, was_expired = verify_session_token(
            raw_token,
            ip=self._client_ip(),
            touch=touch,
        )
        if not user:
            self._session_expired = was_expired
            self._cookie_header = _clear_session_cookie()
            return None, None
        if touch and payload:
            timeout_sec = _user_idle_timeout_seconds(user)
            if int(payload.get("la", 0)) > prev_la:
                refreshed_token = _sign_payload(payload)
                self._cookie_header = _build_session_cookie(refreshed_token, timeout_sec)
        return user, payload

    def _read_json_body(self) -> dict | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None
        if length <= 0 or length > 65536:
            return None
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else None
        except Exception:
            return None

    def _send_security_headers(
        self,
        no_store: bool = True,
        emit_session_cookie: bool = True,
    ) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "no-referrer")
        if no_store:
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
        if emit_session_cookie:
            cookie_hdr = getattr(self, "_cookie_header", None)
            if cookie_hdr:
                self.send_header("Set-Cookie", cookie_hdr)
                self._cookie_header = None

    def _send_json(
        self,
        status: int,
        payload: dict,
        extra_headers: list[tuple[str, str]] | None = None,
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        has_explicit_cookie = any(
            k.lower() == "set-cookie" for k, _ in (extra_headers or [])
        )
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._send_security_headers(
            no_store=True,
            emit_session_cookie=not has_explicit_cookie,
        )
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _send_redirect(self, location: str) -> None:
        self.send_response(HTTPStatus.FOUND)
        self.send_header("Location", location)
        self._send_security_headers(no_store=True)
        self.end_headers()

    def _serve_file(self, file_path: Path, no_store: bool = True) -> None:
        if not file_path.is_file():
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Archivo no encontrado"})
            return
        ctype, _ = mimetypes.guess_type(str(file_path))
        if not ctype:
            ext = file_path.suffix.lower()
            ctype = {
                ".mp4": "video/mp4",
                ".webm": "video/webm",
                ".mov": "video/quicktime",
                ".m4v": "video/mp4",
                ".webp": "image/webp",
            }.get(ext, "application/octet-stream")
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"

        file_size = file_path.stat().st_size
        range_header = self.headers.get("Range")

        if range_header and range_header.startswith("bytes="):
            try:
                spec = range_header[6:].split(",")[0].strip()
                start_s, end_s = spec.split("-", 1)
                start = int(start_s) if start_s else 0
                end = int(end_s) if end_s else file_size - 1
                if start < 0 or start >= file_size or end < start:
                    self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    self.send_header("Content-Range", f"bytes */{file_size}")
                    self.end_headers()
                    return
                end = min(end, file_size - 1)
                chunk_len = end - start + 1
                self.send_response(HTTPStatus.PARTIAL_CONTENT)
                self.send_header("Content-Type", ctype)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
                self.send_header("Content-Length", str(chunk_len))
                self._send_security_headers(no_store=no_store)
                self.end_headers()
                with file_path.open("rb") as fh:
                    fh.seek(start)
                    remaining = chunk_len
                    while remaining > 0:
                        buf = fh.read(min(65536, remaining))
                        if not buf:
                            break
                        self.wfile.write(buf)
                        remaining -= len(buf)
                return
            except Exception:
                pass

        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(file_size))
        self._send_security_headers(no_store=no_store)
        self.end_headers()
        with file_path.open("rb") as fh:
            while True:
                buf = fh.read(65536)
                if not buf:
                    break
                self.wfile.write(buf)

    def _safe_web_path(self, rel_path: str) -> Path | None:
        cleaned = unquote(rel_path).lstrip("/")
        candidate = (WEB_DIR / cleaned).resolve()
        try:
            candidate.relative_to(WEB_DIR.resolve())
        except ValueError:
            return None
        return candidate

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        # API: sesión actual
        if path == "/api/me":
            user, _ = self._get_session(touch=True)
            if not user:
                self._send_json(
                    HTTPStatus.UNAUTHORIZED,
                    {
                        "error": "No autenticado",
                        "expired": bool(getattr(self, "_session_expired", False)),
                    },
                )
                return
            self._send_json(
                HTTPStatus.OK,
                {
                    "user": _public_user(user),
                    "idle_timeout_seconds": _user_idle_timeout_seconds(user),
                },
            )
            return

        # API: listar usuarios y auditoría (solo admin)
        if path == "/api/users":
            user, _ = self._get_session()
            if not user:
                self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "No autenticado"})
                return
            if user.get("role") != "admin":
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Acceso restringido a administradores"})
                return
            db = load_users_db()
            users_list = sorted(
                (_public_user(u) for u in db["users"].values()),
                key=lambda x: (0 if x["role"] == "admin" else 1, x["username"]),
            )
            self._send_json(
                HTTPStatus.OK,
                {"users": users_list, "audit": read_recent_audit(35)},
            )
            return

        # API: listar archivos multimedia (videos/fotos) disponibles para un recorrido
        if path.startswith("/api/media/"):
            user, _ = self._get_session()
            if not user:
                self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "No autenticado"})
                return
            route_key = unquote(path[len("/api/media/"):]).strip()
            if not re.match(r"^[A-Za-z0-9_-]{1,24}$", route_key):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Identificador de recorrido inválido"})
                return
            media_dir = (WEB_DIR / "media" / route_key).resolve()
            files_out = []
            try:
                media_dir.relative_to((WEB_DIR / "media").resolve())
                if media_dir.is_dir():
                    video_exts = {".mp4", ".webm", ".mov", ".m4v"}
                    img_exts = {".jpg", ".jpeg", ".png", ".webp"}
                    for entry in sorted(media_dir.iterdir()):
                        if not entry.is_file():
                            continue
                        ext = entry.suffix.lower()
                        if ext in video_exts or ext in img_exts:
                            files_out.append({
                                "name": entry.name,
                                "kind": "video" if ext in video_exts else "image",
                                "url": f"/media/{route_key}/{entry.name}",
                                "size": entry.stat().st_size,
                            })
            except ValueError:
                pass
            self._send_json(HTTPStatus.OK, {"routeKey": route_key, "files": files_out})
            return

        # Página de login pública
        if path in ("/login", "/login.html"):
            user, _ = self._get_session(touch=False)
            if user:
                self._send_redirect("/")
                return
            self._serve_file(WEB_DIR / "login.html", no_store=True)
            return

        # Assets públicos menores (logo/favicon)
        if path.startswith("/assets/"):
            target = self._safe_web_path(path)
            if not target or not target.is_file():
                # Fallback a carpeta assets en raíz si existe
                root_asset = (ROOT_DIR / path.lstrip("/")).resolve()
                try:
                    root_asset.relative_to((ROOT_DIR / "assets").resolve())
                    if root_asset.is_file():
                        self._serve_file(root_asset, no_store=False)
                        return
                except ValueError:
                    pass
                self.send_response(HTTPStatus.NOT_FOUND)
                self.end_headers()
                return
            self._serve_file(target, no_store=False)
            return

        # Todo lo demás requiere sesión autenticada
        user, _ = self._get_session(touch=True)
        if not user:
            if path in ("/", "/index.html", "/visor", "/visor.html"):
                login_url = (
                    "/login?expired=1"
                    if getattr(self, "_session_expired", False)
                    else "/login"
                )
                self._send_redirect(login_url)
                return
            self._send_json(
                HTTPStatus.UNAUTHORIZED,
                {
                    "error": "Autenticación requerida para acceder a este recurso",
                    "expired": bool(getattr(self, "_session_expired", False)),
                },
            )
            return

        if path in ("/", "/index.html"):
            self._serve_file(WEB_DIR / "index.html", no_store=True)
            return

        if path in ("/visor", "/visor.html"):
            self._serve_file(WEB_DIR / "visor.html", no_store=True)
            return

        target = self._safe_web_path(path)
        if not target or not target.is_file():
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Recurso no encontrado"})
            return

        # Nunca cachear data.js / app.js para evitar persistencia en equipos compartidos
        self._serve_file(target, no_store=True)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        ip = self._client_ip()

        if path == "/api/login":
            if _is_rate_limited(ip):
                log_audit("login_blocked", "-", ip, "Demasiados intentos fallidos")
                self._send_json(
                    HTTPStatus.TOO_MANY_REQUESTS,
                    {"error": "Demasiados intentos fallidos. Esperá unos minutos e intentá nuevamente."},
                )
                return

            body = self._read_json_body()
            if not body:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Solicitud inválida"})
                return

            username = str(body.get("username", "")).strip()
            password = str(body.get("password", ""))

            db = load_users_db()
            user = db["users"].get(username)
            if not user or not verify_password(password, user.get("password_hash", "")):
                _record_failed_attempt(ip)
                log_audit("login_failed", username or "(vacío)", ip, "Credenciales inválidas")
                self._send_json(
                    HTTPStatus.UNAUTHORIZED,
                    {"error": "Usuario o contraseña incorrectos"},
                )
                return

            if not user.get("active", True):
                log_audit("login_disabled", username, ip, "Cuenta deshabilitada")
                self._send_json(
                    HTTPStatus.FORBIDDEN,
                    {"error": "Esta cuenta se encuentra deshabilitada. Contactá al administrador."},
                )
                return

            _clear_failed_attempts(ip)
            with _STORE_LOCK:
                db = load_users_db()
                db["users"][username]["last_login"] = _now_iso()
                save_users_db(db)
                user = db["users"][username]

            token, timeout_sec = create_session_token(user)
            cookie_val = _build_session_cookie(token, timeout_sec)
            log_audit("login_ok", username, ip, f"Rol: {user['role']}")
            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "user": _public_user(user),
                    "idle_timeout_seconds": timeout_sec,
                },
                extra_headers=[("Set-Cookie", cookie_val)],
            )
            return

        if path == "/api/session/ping":
            user, _ = self._get_session(touch=True)
            if not user:
                self._send_json(
                    HTTPStatus.UNAUTHORIZED,
                    {
                        "error": "Sesión expirada por inactividad",
                        "expired": True,
                    },
                )
                return
            timeout_sec = _user_idle_timeout_seconds(user)
            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "idle_timeout_seconds": timeout_sec,
                },
            )
            return

        if path == "/api/logout":
            is_idle = parse_qs(parsed.query).get("reason", [""])[0] == "idle"
            raw_token = self._extract_session_cookie()
            payload = _decode_signed_payload(raw_token) if raw_token else None
            if payload:
                jti = str(payload.get("jti", ""))
                uname = str(payload.get("u", "")) or "-"
                should_log_idle = False
                should_log_manual = False
                with _STORE_LOCK:
                    was_already_revoked = jti in _REVOKED_JTIS if jti else False
                    if jti:
                        _REVOKED_JTIS.add(jti)
                        _SESSION_LAST_SEEN.pop(jti, None)
                    if is_idle:
                        if jti and jti not in _EXPIRED_LOGGED_JTIS:
                            _EXPIRED_LOGGED_JTIS.add(jti)
                            should_log_idle = True
                    elif not was_already_revoked and uname != "-":
                        should_log_manual = True
                if should_log_idle:
                    log_audit(
                        "session_expired",
                        uname,
                        ip,
                        f"Inactividad > {IDLE_TIMEOUT_MINUTES} min",
                    )
                elif should_log_manual:
                    log_audit("logout", uname, ip, "Cierre de sesión")
            clear_cookie = _clear_session_cookie()
            self._send_json(
                HTTPStatus.OK,
                {"ok": True},
                extra_headers=[("Set-Cookie", clear_cookie)],
            )
            return

        if path == "/api/users":
            actor, _ = self._get_session()
            if not actor:
                self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "No autenticado"})
                return
            if actor.get("role") != "admin":
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Solo administradores pueden crear usuarios"})
                return

            body = self._read_json_body()
            if not body:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Datos inválidos"})
                return

            username = str(body.get("username", "")).strip()
            name = str(body.get("name", "")).strip() or username
            password = str(body.get("password", ""))
            role = str(body.get("role", "invitado")).strip().lower()

            if not USERNAME_RE.match(username):
                self._send_json(
                    HTTPStatus.BAD_REQUEST,
                    {"error": "Usuario inválido (3-32 caracteres: letras, números, ., _, -)"},
                )
                return
            if len(password) < 6:
                self._send_json(
                    HTTPStatus.BAD_REQUEST,
                    {"error": "La contraseña debe tener al menos 6 caracteres"},
                )
                return
            if role not in VALID_ROLES:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Rol inválido (admin o invitado)"})
                return

            with _STORE_LOCK:
                db = load_users_db()
                if username in db["users"]:
                    self._send_json(HTTPStatus.CONFLICT, {"error": f"El usuario '{username}' ya existe"})
                    return
                new_user = {
                    "username": username,
                    "name": name[:80],
                    "role": role,
                    "active": True,
                    "password_hash": hash_password(password),
                    "session_version": 1,
                    "idle_timeout_minutes": IDLE_TIMEOUT_MINUTES,
                    "created_at": _now_iso(),
                    "last_login": None,
                }
                db["users"][username] = new_user
                save_users_db(db)

            log_audit("user_created", actor["username"], ip, f"Creó '{username}' ({role})")
            self._send_json(HTTPStatus.CREATED, {"ok": True, "user": _public_user(new_user)})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint no encontrado"})

    def do_PATCH(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        ip = self._client_ip()

        if not path.startswith("/api/users/"):
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint no encontrado"})
            return

        actor, _ = self._get_session()
        if not actor:
            self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "No autenticado"})
            return
        if actor.get("role") != "admin":
            self._send_json(HTTPStatus.FORBIDDEN, {"error": "Solo administradores pueden modificar usuarios"})
            return

        target_username = unquote(path[len("/api/users/"):]).strip()
        body = self._read_json_body()
        if not body:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Datos inválidos"})
            return

        with _STORE_LOCK:
            db = load_users_db()
            target = db["users"].get(target_username)
            if not target:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Usuario no encontrado"})
                return

            changes = []
            if "name" in body:
                new_name = str(body["name"]).strip()
                if new_name:
                    target["name"] = new_name[:80]
                    changes.append("nombre")

            if "role" in body:
                new_role = str(body["role"]).strip().lower()
                if new_role not in VALID_ROLES:
                    self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Rol inválido"})
                    return
                if target["role"] == "admin" and new_role != "admin" and _count_active_admins(db) <= 1:
                    self._send_json(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "Debe permanecer al menos un administrador activo"},
                    )
                    return
                if target["role"] != new_role:
                    target["role"] = new_role
                    target["session_version"] = int(target.get("session_version", 1)) + 1
                    changes.append(f"rol->{new_role}")

            if "active" in body:
                new_active = bool(body["active"])
                if not new_active and target["username"] == actor["username"]:
                    self._send_json(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "No podés desactivar tu propia cuenta"},
                    )
                    return
                if not new_active and target["role"] == "admin" and _count_active_admins(db) <= 1:
                    self._send_json(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "Debe permanecer al menos un administrador activo"},
                    )
                    return
                if target["active"] != new_active:
                    target["active"] = new_active
                    target["session_version"] = int(target.get("session_version", 1)) + 1
                    changes.append("activo" if new_active else "desactivado")

            if "password" in body and body["password"]:
                new_pwd = str(body["password"])
                if len(new_pwd) < 6:
                    self._send_json(
                        HTTPStatus.BAD_REQUEST,
                        {"error": "La contraseña debe tener al menos 6 caracteres"},
                    )
                    return
                target["password_hash"] = hash_password(new_pwd)
                target["session_version"] = int(target.get("session_version", 1)) + 1
                changes.append("contraseña")

            save_users_db(db)

        log_audit("user_updated", actor["username"], ip, f"Editó '{target_username}': {', '.join(changes) or 'sin cambios'}")
        self._send_json(HTTPStatus.OK, {"ok": True, "user": _public_user(target)})

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        ip = self._client_ip()

        if not path.startswith("/api/users/"):
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint no encontrado"})
            return

        actor, _ = self._get_session()
        if not actor:
            self._send_json(HTTPStatus.UNAUTHORIZED, {"error": "No autenticado"})
            return
        if actor.get("role") != "admin":
            self._send_json(HTTPStatus.FORBIDDEN, {"error": "Solo administradores pueden eliminar usuarios"})
            return

        target_username = unquote(path[len("/api/users/"):]).strip()
        if target_username == actor["username"]:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "No podés eliminar tu propia cuenta"})
            return

        with _STORE_LOCK:
            db = load_users_db()
            target = db["users"].get(target_username)
            if not target:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Usuario no encontrado"})
                return
            if target["role"] == "admin" and _count_active_admins(db) <= 1:
                self._send_json(
                    HTTPStatus.BAD_REQUEST,
                    {"error": "Debe permanecer al menos un administrador activo"},
                )
                return
            del db["users"][target_username]
            save_users_db(db)

        log_audit("user_deleted", actor["username"], ip, f"Eliminó '{target_username}'")
        self._send_json(HTTPStatus.OK, {"ok": True})


def main() -> None:
    port = DEFAULT_PORT
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass

    # Inicializar base de usuarios por defecto si no existe
    load_users_db()

    server = ThreadingHTTPServer(("0.0.0.0", port), SMUHandler)
    print(f"SMU Visor autenticado escuchando en http://localhost:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.", flush=True)
        server.server_close()


if __name__ == "__main__":
    main()
