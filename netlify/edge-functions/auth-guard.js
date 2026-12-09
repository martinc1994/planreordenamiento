const SESSION_COOKIE = "smu_session";
const DEFAULT_IDLE_SECONDS = 30 * 60; // 1800s (30 minutos)

const encoder = new TextEncoder();
const decoder = new TextDecoder();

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

function timingSafeEqualStr(a, b) {
  const ba = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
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

function withSecurityHeaders(res, cookieHeader = "") {
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
  headers.set("Pragma", "no-cache");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Referrer-Policy", "no-referrer");
  if (cookieHeader) headers.set("Set-Cookie", cookieHeader);
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

function redirectResponse(location, cookieHeader = "") {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "Pragma": "no-cache",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "no-referrer",
  });
  if (cookieHeader) headers.set("Set-Cookie", cookieHeader);
  return new Response(null, { status: 302, headers });
}

export default async (req, context) => {
  const url = new URL(req.url);
  const rawPath = url.pathname;
  const pathname = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath;
  const isSecure = url.protocol === "https:";

  // No interceptar API serverless, assets públicos del login ni rutas internas de Netlify
  if (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/.netlify/")
  ) {
    return context.next();
  }

  const secret = (
    (typeof Netlify !== "undefined" && Netlify.env?.get("AUTH_SECRET")) ||
    ""
  ).trim();

  const isLoginRoute = pathname === "/login" || pathname === "/login.html";
  const isPageRoute =
    pathname === "/" ||
    pathname === "/index.html" ||
    pathname === "/visor" ||
    pathname === "/visor.html";

  // Fail-closed si aún no se cargó AUTH_SECRET en Netlify
  if (secret.length < 24) {
    if (isLoginRoute) {
      const loginRes =
        pathname === "/login"
          ? await context.rewrite("/login.html")
          : await context.next();
      return withSecurityHeaders(loginRes);
    }
    if (isPageRoute) {
      return redirectResponse("/login");
    }
    return new Response(
      JSON.stringify({ error: "Autenticación no configurada (AUTH_SECRET)" }),
      {
        status: 401,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const rawToken = extractSessionCookie(req);
  let validPayload = null;
  let wasExpired = false;

  if (rawToken) {
    const decoded = await decodeSignedPayload(secret, rawToken);
    if (decoded && decoded.jti) {
      const nowSec = Math.floor(Date.now() / 1000);
      const la = Number(decoded.la);
      const exp = Number(decoded.exp || 0);
      const ttl = Number(decoded.ttl) > 0 ? Number(decoded.ttl) : DEFAULT_IDLE_SECONDS;
      if (Number.isFinite(la) && nowSec - la <= ttl && exp > nowSec) {
        validPayload = { ...decoded, ttl };
      } else {
        wasExpired = true;
      }
    }
  }

  if (isLoginRoute) {
    if (validPayload) {
      return redirectResponse("/");
    }
    const loginRes =
      pathname === "/login"
        ? await context.rewrite("/login.html")
        : await context.next();
    return withSecurityHeaders(
      loginRes,
      rawToken ? clearSessionCookie(isSecure) : ""
    );
  }

  if (!validPayload) {
    const clearHdr = rawToken ? clearSessionCookie(isSecure) : "";
    const acceptsHtml = (req.headers.get("accept") || "").includes("text/html");
    if (isPageRoute || acceptsHtml) {
      return redirectResponse(wasExpired ? "/login?expired=1" : "/login", clearHdr);
    }
    const headers = new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    });
    if (clearHdr) headers.set("Set-Cookie", clearHdr);
    return new Response(
      JSON.stringify({
        error: "Autenticación requerida para acceder a este recurso",
        expired: wasExpired,
      }),
      { status: 401, headers }
    );
  }

  // Sesión válida: servir recurso estático (con rewrite limpio para /visor)
  let refreshCookie = "";
  const nowSec = Math.floor(Date.now() / 1000);
  if (isPageRoute && nowSec > Number(validPayload.la)) {
    const ttl = validPayload.ttl || DEFAULT_IDLE_SECONDS;
    const nextPayload = {
      ...validPayload,
      la: nowSec,
      exp: nowSec + ttl,
      ttl,
    };
    const nextToken = await signPayload(secret, nextPayload);
    refreshCookie = buildSessionCookie(nextToken, ttl, isSecure);
  }

  const upstream =
    pathname === "/visor"
      ? await context.rewrite("/visor.html")
      : await context.next();

  return withSecurityHeaders(upstream, refreshCookie);
};
