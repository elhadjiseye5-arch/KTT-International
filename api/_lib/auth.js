import { scrypt, timingSafeEqual, randomBytes, createHash } from "node:crypto";
import { promisify } from "node:util";
import { query } from "./db.js";

const scryptAsync = promisify(scrypt);
const DAYS = 7;
const COOKIE = "ktt_session";

// Format stocké dans users.password_hash : scrypt$<sel hex>$<empreinte hex>
export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${(await scryptAsync(password, salt, 64)).toString("hex")}`;
}

// Empreinte factice : même durée de calcul quand le compte n'existe pas.
const DUMMY = `scrypt$${"00".repeat(16)}$${"00".repeat(64)}`;

export async function verifyPassword(password, stored) {
  const [algo, salt, hash] = (stored || DUMMY).split("$");
  if (algo !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  if (expected.length !== 64) return false;
  const ok = timingSafeEqual(await scryptAsync(password, Buffer.from(salt, "hex"), 64), expected);
  return ok && Boolean(stored);
}

const digest = token => createHash("sha256").update(token).digest("hex");

function readToken(req) {
  const m = (req.headers.cookie || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? m[1] : null;
}

function setCookie(req, res, value, maxAge) {
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || "");
  res.setHeader("Set-Cookie", `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${local ? "" : "; Secure"}`);
}

export async function openSession(req, res, userId) {
  const token = randomBytes(32).toString("base64url");
  await query("delete from sessions where expires_at < now()");
  // Seule l'empreinte du jeton est gardée en base.
  await query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))", [digest(token), userId, DAYS]);
  setCookie(req, res, token, DAYS * 86400);
}

export async function currentUser(req) {
  const token = readToken(req);
  if (!token) return null;
  const [user] = await query(
    `select u.id, u.full_name, u.company, u.client_code, u.role
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now() and u.is_active`, [digest(token)]);
  return user || null;
}

export async function closeSession(req, res) {
  const token = readToken(req);
  if (token) await query("delete from sessions where token_hash = $1", [digest(token)]);
  setCookie(req, res, "", 0);
}
