import { getStore } from "@netlify/blobs";

const STORE_NAME = "smu-auth";
const SESSION_COOKIE = "smu_session";
const IDLE_TIMEOUT_MINUTES = 30;
const DEFAULT_IDLE_SECONDS = IDLE_TIMEOUT_MINUTES * 60; // 1800s (30 min)
const PBKDF2_ITERS = 200_000;
const VALID_ROLES = new Set(["admin", "invitado"]);
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const MAX_LOGIN_ATTEMPTS = 8;
const LOGIN_WINDOW_MS = 300 * 1000;
const MAX_AUDIT_ENTRIES = 120;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function nowIsoAR(date = new Date()) {
  // Argentina UTC-3: YYYY-MM-DD HH:MM:SS
  const arMs = date.getTime() - 3 * 3600 * 1000;
  const d = new Date(arMs);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
  );
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  if (!hex || hex.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function randomHex(byteLen) {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return bytesToHex(buf);
}

function b64uEncodeBytes(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64uEncodeText(str) {
  return b64uEncodeBytes(encoder.encode(str));
}

function b64uDecodeToBytes(b64u) {
  const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
  const b64 = (b64u + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function timingSafeEqualStr(a, b) {
  return timingSafeEqualBytes(encoder.encode(a), encoder.encode(b));
}

function getAuthSecret() {
  const s = (process.env.AUTH_SECRET || "").trim();
  return s.length >= 24 ? s : "";
}

async function hmacSignB64u(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return b64uEncodeBytes(new Uint8Array(sig));
}

async function signPayload(secret, payload) {
  const body = b64uEncodeText(JSON.stringify(payload));
  const sig = await hmacSignB64u(secret, body);
  return `${body}.${sig}`;
}

async function decodeSignedPayload(secret, token) {
  if (!secret || !token || !token.includes(".")) return null;
  const dotIdx = token.indexOf(".");
  const body = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!body || !sig) return null;
  try {
    const expected = await hmacSignB64u(secret, body);
    if (!timingSafeEqualStr(sig, expected)) return null;
    const parsed = JSON.parse(decoder.decode(b64uDecodeToBytes(body)));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMat = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERS },
    keyMat,
    256
  );
  const dkHex = bytesToHex(new Uint8Array(bits));
  return `pbkdf2_sha256$${PBKDF2_ITERS}$${bytesToHex(salt)}$${dkHex}`;
}

async function verifyPassword(password, stored) {
  try {
    if (!stored || typeof stored !== "string") return false;
    const parts = stored.split("$");
    if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
    const iters = parseInt(parts[1], 10);
    if (!Number.isFinite(iters) || iters < 10_000) return false;
    const salt = hexToBytes(parts[2]);
    const expected = hexToBytes(parts[3]);
    if (!salt.length || !expected.length) return false;
    const keyMat = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"]
    );
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: iters },
      keyMat,
      expected.length * 8
    );
    return timingSafeEqualBytes(new Uint8Array(bits), expected);
  } catch {
    return false;
  }
}

function userIdleMinutes(user) {
  const mins = parseInt(user?.idle_timeout_minutes, 10);
  return Number.isFinite(mins) && mins > 0 ? mins : IDLE_TIMEOUT_MINUTES;
}

function userIdleSeconds(user) {
  return userIdleMinutes(user) * 60;
}

function publicUser(u) {
  return {
    username: u.username,
    name: u.name || u.username,
    role: u.role || "invitado",
    active: Boolean(u.active ?? true),
    idle_timeout_minutes: userIdleMinutes(u),
    created_at: u.created_at || null,
    last_login: u.last_login || null,
  };
}

function countActiveAdmins(db) {
  return Object.values(db.users || {}).filter(
    (u) => u.role === "admin" && u.active
  ).length;
}

function authStore() {
  return getStore({ name: STORE_NAME, consistency: "strong" });
}

async function loadUsersDb(store) {
  let db = await store.get("users", { type: "json" }).catch(() => null);
  if (!db || !db.users || typeof db.users !== "object") {
    const now = nowIsoAR();
    const adminPwd = process.env.ADMIN_INITIAL_PASSWORD || "smu2026.";
    const guestPwd = process.env.INVITADO_INITIAL_PASSWORD || "InvitSMU26.";
    db = {
      users: {
        admin: {
          username: "admin",
          name: "Administrador SMU",
          role: "admin",
          active: true,
          password_hash: await hashPassword(adminPwd),
          session_version: 1,
          idle_timeout_minutes: IDLE_TIMEOUT_MINUTES,
          created_at: now,
          last_login: null,
        },
        invitado: {
          username: "invitado",
          name: "Usuario Invitado",
          role: "invitado",
          active: true,
          password_hash: await hashPassword(guestPwd),
          session_version: 1,
          idle_timeout_minutes: IDLE_TIMEOUT_MINUTES,
          created_at: now,
          last_login: null,
        },
      },
    };
    await store.setJSON("users", db);
  }
  return db;
}

async function saveUsersDb(store, db) {
  await store.setJSON("users", db);
}

async function loadAuditList(store) {
  const list = await store.get("audit", { type: "json" }).catch(() => null);
  return Array.isArray(list) ? list : [];
}

async function logAudit(store, event, username, ip, detail = "") {
  try {
    const list = await loadAuditList(store);
    list.push({
      ts: nowIsoAR(),
      event,
      username,
      ip: ip || "-",
      detail,
      tsMs: Date.now(),
    });
    const trimmed = list.slice(-MAX_AUDIT_ENTRIES);
    await store.setJSON("audit", trimmed);
  } catch {
    // No interrumpir flujo principal si falla escritura de auditoría
  }
}

async function readRecentAudit(store, limit = 35) {
  const list = await loadAuditList(store);
  return list
    .slice(-limit)
    .reverse()
    .map(({ ts, event, username, ip, detail }) => ({
      ts,
      event,
      username,
      ip,
      detail,
    }));
}

async function isRateLimited(store, ip) {
  const list = await loadAuditList(store);
  const cutoff = Date.now() - LOGIN_WINDOW_MS;
  let fails = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i];
    if ((item.tsMs || 0) < cutoff) break;
    if (item.ip === ip && item.event === "login_failed") {
      fails++;
      if (fails >= MAX_LOGIN_ATTEMPTS) return true;
    }
  }
  return false;
}

async function loadRevokedMap(store) {
  const raw = await store.get("revoked", { type: "json" }).catch(() => null);
  const nowSec = Math.floor(Date.now() / 1000);
  const clean = {};
  if (raw && typeof raw === "object") {
    for (const [jti, info] of Object.entries(raw)) {
      if (info && typeof info === "object" && (info.until || 0) > nowSec) {
        clean[jti] = info;
      }
    }
  }
  return clean;
}

async function markRevoked(store, jti, reason = "revoked", loggedExpired = false) {
  if (!jti) return false;
  const map = await loadRevokedMap(store);
  const prev = map[jti];
  const alreadyLogged = Boolean(prev?.loggedExpired);
  map[jti] = {
    until: Math.floor(Date.now() / 1000) + 24 * 3600,
    reason,
    loggedExpired: alreadyLogged || loggedExpired,
  };
  await store.setJSON("revoked", map);
  return !alreadyLogged;
}

function extractSessionCookie(req) {
  const raw = req.headers.get("cookie") || "";
  if (!raw) return "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === SESSION_COOKIE) return part.slice(idx + 1).trim();
  }
  return "";
}

function buildSessionCookie(token, maxAge, isSecure) {
  const secFlag = isSecure ? " Secure;" : "";
  return `${SESSION_COOKIE}=${token}; HttpOnly;${secFlag} SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

function clearSessionCookie(isSecure) {
  const secFlag = isSecure ? " Secure;" : "";
  return `${SESSION_COOKIE}=; HttpOnly;${secFlag} SameSite=Lax; Path=/; Max-Age=0`;
}

function jsonResponse(status, payload, cookieHeader = "") {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "Pragma": "no-cache",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "no-referrer",
  });
  if (cookieHeader) headers.set("Set-Cookie", cookieHeader);
  return new Response(JSON.stringify(payload), { status, headers });
}

function getClientIp(req, context) {
  return (
    context?.ip ||
    req.headers.get("x-nf-client-connection-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "-"
  );
}

async function verifyRequestSession(req, store, secret, ip, isSecure, touch = true) {
  const rawToken = extractSessionCookie(req);
  if (!rawToken) {
    return { user: null, payload: null, expired: false, cookieHeader: "" };
  }
  const payload = await decodeSignedPayload(secret, rawToken);
  if (!payload || !payload.jti) {
    return {
      user: null,
      payload: null,
      expired: false,
      cookieHeader: clearSessionCookie(isSecure),
    };
  }

  const jti = String(payload.jti);
  const revokedMap = await loadRevokedMap(store);
  if (revokedMap[jti]) {
    return {
      user: null,
      payload: null,
      expired: revokedMap[jti].reason === "expired",
      cookieHeader: clearSessionCookie(isSecure),
    };
  }

  const db = await loadUsersDb(store);
  const user = db.users?.[payload.u || ""];
  if (!user || !user.active || Number(user.session_version || 1) !== Number(payload.v)) {
    return {
      user: null,
      payload: null,
      expired: false,
      cookieHeader: clearSessionCookie(isSecure),
    };
  }

  const timeoutSec = userIdleSeconds(user);
  const nowSec = Math.floor(Date.now() / 1000);
  const prevLa = Number(payload.la);
  const exp = Number(payload.exp || 0);

  if (!Number.isFinite(prevLa) || nowSec - prevLa > timeoutSec || exp <= nowSec) {
    const firstLog = await markRevoked(store, jti, "expired", true);
    if (firstLog) {
      await logAudit(
        store,
        "session_expired",
        user.username,
        ip,
        `Inactividad > ${Math.round(timeoutSec / 60)} min`
      );
    }
    return {
      user: null,
      payload: null,
      expired: true,
      cookieHeader: clearSessionCookie(isSecure),
    };
  }

  let cookieHeader = "";
  if (touch) {
    const updatedPayload = {
      ...payload,
      la: nowSec,
      exp: nowSec + timeoutSec,
      ttl: timeoutSec,
    };
    if (nowSec > prevLa) {
      const refreshedToken = await signPayload(secret, updatedPayload);
      cookieHeader = buildSessionCookie(refreshedToken, timeoutSec, isSecure);
    }
    return { user, payload: updatedPayload, expired: false, cookieHeader, db };
  }

  return { user, payload, expired: false, cookieHeader, db };
}

async function readJsonBody(req) {
  try {
    const data = await req.json();
    return data && typeof data === "object" && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export default async (req, context) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = req.method.toUpperCase();
  const isSecure = url.protocol === "https:";
  const ip = getClientIp(req, context);
  const secret = getAuthSecret();

  if (!secret) {
    return jsonResponse(500, {
      error:
        "Falta configurar la variable de entorno AUTH_SECRET (mín. 24 caracteres) en Netlify.",
    });
  }

  const store = authStore();

  // POST /api/login
  if (method === "POST" && path === "/api/login") {
    if (await isRateLimited(store, ip)) {
      await logAudit(store, "login_blocked", "-", ip, "Demasiados intentos fallidos");
      return jsonResponse(429, {
        error: "Demasiados intentos fallidos. Esperá unos minutos e intentá nuevamente.",
      });
    }

    const body = await readJsonBody(req);
    if (!body) return jsonResponse(400, { error: "Solicitud inválida" });

    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    const db = await loadUsersDb(store);
    const user = db.users?.[username];
    const validPwd = user ? await verifyPassword(password, user.password_hash) : false;

    if (!user || !validPwd) {
      await logAudit(store, "login_failed", username || "(vacío)", ip, "Credenciales inválidas");
      return jsonResponse(401, { error: "Usuario o contraseña incorrectos" });
    }

    if (!user.active) {
      await logAudit(store, "login_disabled", username, ip, "Cuenta deshabilitada");
      return jsonResponse(403, {
        error: "Esta cuenta se encuentra deshabilitada. Contactá al administrador.",
      });
    }

    user.last_login = nowIsoAR();
    await saveUsersDb(store, db);

    const nowSec = Math.floor(Date.now() / 1000);
    const timeoutSec = userIdleSeconds(user);
    const tokenPayload = {
      u: user.username,
      r: user.role,
      v: user.session_version || 1,
      jti: randomHex(12),
      iat: nowSec,
      la: nowSec,
      exp: nowSec + timeoutSec,
      ttl: timeoutSec,
    };
    const token = await signPayload(secret, tokenPayload);
    const cookieHeader = buildSessionCookie(token, timeoutSec, isSecure);

    await logAudit(store, "login_ok", username, ip, `Rol: ${user.role}`);
    return jsonResponse(
      200,
      {
        ok: true,
        user: publicUser(user),
        idle_timeout_seconds: timeoutSec,
      },
      cookieHeader
    );
  }

  // POST /api/logout
  if (method === "POST" && path === "/api/logout") {
    const isIdle = url.searchParams.get("reason") === "idle";
    const rawToken = extractSessionCookie(req);
    const payload = rawToken ? await decodeSignedPayload(secret, rawToken) : null;

    if (payload && payload.jti) {
      const jti = String(payload.jti);
      const uname = String(payload.u || "-");
      if (isIdle) {
        const firstLog = await markRevoked(store, jti, "expired", true);
        if (firstLog) {
          await logAudit(
            store,
            "session_expired",
            uname,
            ip,
            `Inactividad > ${IDLE_TIMEOUT_MINUTES} min`
          );
        }
      } else {
        const revokedMap = await loadRevokedMap(store);
        const wasRevoked = Boolean(revokedMap[jti]);
        await markRevoked(store, jti, "logout", false);
        if (!wasRevoked && uname !== "-") {
          await logAudit(store, "logout", uname, ip, "Cierre de sesión");
        }
      }
    }

    return jsonResponse(200, { ok: true }, clearSessionCookie(isSecure));
  }

  // GET /api/me
  if (method === "GET" && path === "/api/me") {
    const sess = await verifyRequestSession(req, store, secret, ip, isSecure, true);
    if (!sess.user) {
      return jsonResponse(
        401,
        { error: "No autenticado", expired: sess.expired },
        sess.cookieHeader
      );
    }
    return jsonResponse(
      200,
      {
        user: publicUser(sess.user),
        idle_timeout_seconds: userIdleSeconds(sess.user),
      },
      sess.cookieHeader
    );
  }

  // POST /api/session/ping
  if (method === "POST" && path === "/api/session/ping") {
    const sess = await verifyRequestSession(req, store, secret, ip, isSecure, true);
    if (!sess.user) {
      return jsonResponse(
        401,
        { error: "Sesión expirada por inactividad", expired: true },
        sess.cookieHeader
      );
    }
    return jsonResponse(
      200,
      {
        ok: true,
        idle_timeout_seconds: userIdleSeconds(sess.user),
      },
      sess.cookieHeader
    );
  }

  // GET /api/media/:routeKey
  if (method === "GET" && path.startsWith("/api/media/")) {
    const sess = await verifyRequestSession(req, store, secret, ip, isSecure, true);
    if (!sess.user) {
      return jsonResponse(401, { error: "No autenticado" }, sess.cookieHeader);
    }
    const routeKey = decodeURIComponent(path.slice("/api/media/".length)).trim();
    if (!/^[A-Za-z0-9_-]{1,24}$/.test(routeKey)) {
      return jsonResponse(400, { error: "Identificador de recorrido inválido" });
    }
    return jsonResponse(200, { routeKey, files: [] }, sess.cookieHeader);
  }

  // GET /api/users
  if (method === "GET" && path === "/api/users") {
    const sess = await verifyRequestSession(req, store, secret, ip, isSecure, true);
    if (!sess.user) {
      return jsonResponse(401, { error: "No autenticado" }, sess.cookieHeader);
    }
    if (sess.user.role !== "admin") {
      return jsonResponse(403, { error: "Acceso restringido a administradores" });
    }
    const usersList = Object.values(sess.db.users || {})
      .map(publicUser)
      .sort((a, b) => {
        const ra = a.role === "admin" ? 0 : 1;
        const rb = b.role === "admin" ? 0 : 1;
        return ra !== rb ? ra - rb : a.username.localeCompare(b.username);
      });
    const audit = await readRecentAudit(store, 35);
    return jsonResponse(200, { users: usersList, audit }, sess.cookieHeader);
  }

  // POST /api/users
  if (method === "POST" && path === "/api/users") {
    const sess = await verifyRequestSession(req, store, secret, ip, isSecure, true);
    if (!sess.user) {
      return jsonResponse(401, { error: "No autenticado" }, sess.cookieHeader);
    }
    if (sess.user.role !== "admin") {
      return jsonResponse(403, { error: "Solo administradores pueden crear usuarios" });
    }

    const body = await readJsonBody(req);
    if (!body) return jsonResponse(400, { error: "Datos inválidos" });

    const username = String(body.username || "").trim();
    const name = String(body.name || "").trim() || username;
    const password = String(body.password || "");
    const role = String(body.role || "invitado").trim().toLowerCase();

    if (!USERNAME_RE.test(username)) {
      return jsonResponse(400, {
        error: "Usuario inválido (3-32 caracteres: letras, números, ., _, -)",
      });
    }
    if (password.length < 6) {
      return jsonResponse(400, { error: "La contraseña debe tener al menos 6 caracteres" });
    }
    if (!VALID_ROLES.has(role)) {
      return jsonResponse(400, { error: "Rol inválido (admin o invitado)" });
    }

    const db = sess.db;
    if (db.users[username]) {
      return jsonResponse(409, { error: `El usuario '${username}' ya existe` });
    }

    const newUser = {
      username,
      name: name.slice(0, 80),
      role,
      active: true,
      password_hash: await hashPassword(password),
      session_version: 1,
      idle_timeout_minutes: IDLE_TIMEOUT_MINUTES,
      created_at: nowIsoAR(),
      last_login: null,
    };
    db.users[username] = newUser;
    await saveUsersDb(store, db);
    await logAudit(store, "user_created", sess.user.username, ip, `Creó '${username}' (${role})`);

    return jsonResponse(201, { ok: true, user: publicUser(newUser) }, sess.cookieHeader);
  }

  // PATCH /api/users/:username
  if (method === "PATCH" && path.startsWith("/api/users/")) {
    const sess = await verifyRequestSession(req, store, secret, ip, isSecure, true);
    if (!sess.user) {
      return jsonResponse(401, { error: "No autenticado" }, sess.cookieHeader);
    }
    if (sess.user.role !== "admin") {
      return jsonResponse(403, { error: "Solo administradores pueden modificar usuarios" });
    }

    const targetUsername = decodeURIComponent(path.slice("/api/users/".length)).trim();
    const body = await readJsonBody(req);
    if (!body) return jsonResponse(400, { error: "Datos inválidos" });

    const db = sess.db;
    const target = db.users?.[targetUsername];
    if (!target) return jsonResponse(404, { error: "Usuario no encontrado" });

    const changes = [];

    if ("name" in body) {
      const newName = String(body.name || "").trim();
      if (newName) {
        target.name = newName.slice(0, 80);
        changes.push("nombre");
      }
    }

    if ("role" in body) {
      const newRole = String(body.role || "").trim().toLowerCase();
      if (!VALID_ROLES.has(newRole)) {
        return jsonResponse(400, { error: "Rol inválido" });
      }
      if (target.role === "admin" && newRole !== "admin" && countActiveAdmins(db) <= 1) {
        return jsonResponse(400, { error: "Debe permanecer al menos un administrador activo" });
      }
      if (target.role !== newRole) {
        target.role = newRole;
        target.session_version = Number(target.session_version || 1) + 1;
        changes.push(`rol->${newRole}`);
      }
    }

    if ("active" in body) {
      const newActive = Boolean(body.active);
      if (!newActive && target.username === sess.user.username) {
        return jsonResponse(400, { error: "No podés desactivar tu propia cuenta" });
      }
      if (!newActive && target.role === "admin" && countActiveAdmins(db) <= 1) {
        return jsonResponse(400, { error: "Debe permanecer al menos un administrador activo" });
      }
      if (Boolean(target.active) !== newActive) {
        target.active = newActive;
        target.session_version = Number(target.session_version || 1) + 1;
        changes.push(newActive ? "activo" : "desactivado");
      }
    }

    if ("password" in body && body.password) {
      const newPwd = String(body.password);
      if (newPwd.length < 6) {
        return jsonResponse(400, { error: "La contraseña debe tener al menos 6 caracteres" });
      }
      target.password_hash = await hashPassword(newPwd);
      target.session_version = Number(target.session_version || 1) + 1;
      changes.push("contraseña");
    }

    await saveUsersDb(store, db);
    await logAudit(
      store,
      "user_updated",
      sess.user.username,
      ip,
      `Editó '${targetUsername}': ${changes.join(", ") || "sin cambios"}`
    );

    return jsonResponse(200, { ok: true, user: publicUser(target) }, sess.cookieHeader);
  }

  // DELETE /api/users/:username
  if (method === "DELETE" && path.startsWith("/api/users/")) {
    const sess = await verifyRequestSession(req, store, secret, ip, isSecure, true);
    if (!sess.user) {
      return jsonResponse(401, { error: "No autenticado" }, sess.cookieHeader);
    }
    if (sess.user.role !== "admin") {
      return jsonResponse(403, { error: "Solo administradores pueden eliminar usuarios" });
    }

    const targetUsername = decodeURIComponent(path.slice("/api/users/".length)).trim();
    if (targetUsername === sess.user.username) {
      return jsonResponse(400, { error: "No podés eliminar tu propia cuenta" });
    }

    const db = sess.db;
    const target = db.users?.[targetUsername];
    if (!target) return jsonResponse(404, { error: "Usuario no encontrado" });
    if (target.role === "admin" && countActiveAdmins(db) <= 1) {
      return jsonResponse(400, { error: "Debe permanecer al menos un administrador activo" });
    }

    delete db.users[targetUsername];
    await saveUsersDb(store, db);
    await logAudit(store, "user_deleted", sess.user.username, ip, `Eliminó '${targetUsername}'`);

    return jsonResponse(200, { ok: true }, sess.cookieHeader);
  }

  return jsonResponse(404, { error: "Endpoint no encontrado" });
};

export const config = {
  path: ["/api", "/api/*"],
};
