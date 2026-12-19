import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const ownerKey = "auth/owner.json";
const sessionLifetime = 7 * 24 * 60 * 60;
const digest = (value) => createHash("sha256").update(value).digest("base64url");
const token = () => randomBytes(32).toString("base64url");
const failure = (status, message) => Object.assign(new Error(message), { status });

function cookieName(url, name) {
  return url.protocol === "https:" ? `__Host-wardrobe-${name}` : `wardrobe-local-${name}`;
}

function cookie(url, name, value, seconds) {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${cookieName(url, name)}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Strict${secure}`;
}

function readCookie(request, url, name) {
  const prefix = cookieName(url, name) + "=";
  const entry = request.headers.get("cookie")?.split(/;\s*/).find((part) => part.startsWith(prefix));
  return entry?.slice(prefix.length);
}

export function createOwnerAccess({ storage, setting, keys = googleKeys }) {
  const clientId = setting("GOOGLE_CLIENT_ID", "").trim();
  const email = setting("WARDROBE_OWNER_EMAIL", "").trim().toLowerCase();
  // The client ID is public. Never send an accidentally pasted OAuth secret to the browser.
  const configured = /^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId) && /^[^@\s]+@[^@\s]+$/.test(email);
  const limit = Number(setting("WARDROBE_DAILY_LIMIT", "60"));

  function challenge(url) {
    if (!configured) throw failure(503, "Owner sign-in is not configured.");
    const value = token();
    return { nonce: digest(value), cookie: cookie(url, "login", value, 600) };
  }

  async function signIn(request, url, credential) {
    const login = readCookie(request, url, "login");
    if (!configured || !login || typeof credential !== "string") throw failure(401, "Start sign-in again.");
    let claims;
    try {
      const { payload } = await jwtVerify(credential, keys, {
        algorithms: ["RS256"],
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: clientId,
        requiredClaims: ["sub", "exp", "iat", "nonce"],
        maxTokenAge: "10m",
        clockTolerance: 5,
      });
      claims = payload;
    } catch {
      throw failure(401, "Could not verify Google sign-in. Try again.");
    }
    if (claims.nonce !== digest(login) || (claims.azp && claims.azp !== clientId) ||
        typeof claims.sub !== "string" || !claims.sub) throw failure(401, "Invalid Google sign-in.");
    const denied = failure(403, "Only the wardrobe owner can sign in.");
    const hosted = typeof claims.hd === "string" && claims.hd.length > 0;
    if (claims.email_verified !== true || typeof claims.email !== "string" ||
        claims.email.toLowerCase() !== email || (!email.endsWith("@gmail.com") && !hosted)) throw denied;

    const value = token();
    const expiresAt = Date.now() + sessionLifetime * 1000;
    const session = { id: digest(value), expiresAt, origin: url.origin, clientId };
    await storage.updateJson(ownerKey, (owner) => {
      // Bind the verified address to Google's permanent account ID, even if the address is later reassigned.
      const existing = owner?.email === email;
      if (existing && owner.sub !== claims.sub) throw denied;
      const active = existing ? owner.sessions.filter((item) => item.expiresAt > Date.now()) : [];
      const recent = (owner?.logins || []).filter((item) => item.expiresAt > Date.now());
      if (recent.some((item) => item.nonce === claims.nonce)) throw failure(401, "Start sign-in again.");
      recent.push({ nonce: claims.nonce, expiresAt: (claims.iat + 605) * 1000 });
      return { ...owner, email, sub: claims.sub, sessions: [...active.slice(-11), session], logins: recent };
    });
    return [cookie(url, "session", value, sessionLifetime), cookie(url, "login", "", 0)];
  }

  async function session(request, url) {
    const value = readCookie(request, url, "session");
    if (!configured || !value) return null;
    const owner = await storage.readJson(ownerKey);
    if (owner?.email !== email || !owner.sub) return null;
    const id = digest(value);
    return owner.sessions.find((item) => item.id === id && item.clientId === clientId &&
      item.origin === url.origin && item.expiresAt > Date.now()) || null;
  }

  async function signOut(request, url) {
    const current = await session(request, url);
    if (current) {
      await storage.updateJson(ownerKey, (owner) => ({
        ...owner, sessions: owner.sessions.filter((item) => item.id !== current.id),
      }));
    }
    return cookie(url, "session", "", 0);
  }

  // Reserve before starting paid work, including retries requested by the owner and recovered jobs.
  async function reserveRequest() {
    if (!configured || !Number.isSafeInteger(limit) || limit < 0) throw failure(503, "Check owner and daily limit settings.");
    await storage.updateJson(ownerKey, (owner) => {
      const day = new Date().toISOString().slice(0, 10);
      const used = owner?.usage?.day === day ? owner.usage.used : 0;
      if (used >= limit) throw failure(429, "Daily AI limit reached. Try again after midnight UTC.");
      return { ...owner, usage: { day, used: used + 1 } };
    });
  }

  return { clientId: configured ? clientId : null, challenge, signIn, session, signOut, reserveRequest };
}
