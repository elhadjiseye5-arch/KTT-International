import { isIP } from "node:net";
import { randomInt } from "node:crypto";
import { query } from "./db.js";

// Erreur dont le message peut être montré à l'utilisateur
export class UserError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

// « 77 123 45 67 » → « +221771234567 » ; les e-mails passent en minuscules
export function normalizeLogin(value) {
  const s = String(value).trim();
  if (s.includes("@")) return s.toLowerCase();
  const n = s.replace(/[^\d+]/g, "").replace(/^00/, "+");
  return n.startsWith("+") ? n : n.length === 9 ? "+221" + n : "+" + n;
}

export function clientIp(req) {
  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return isIP(ip) ? ip : null;
}

// Le JSON obligatoire empêche un formulaire d'un autre site d'agir au nom de l'utilisateur.
export function jsonBody(req) {
  if (!/^application\/json/.test(req.headers["content-type"] || "")) throw new UserError("Format attendu : JSON.", 415);
  if (!req.body || typeof req.body !== "object") throw new UserError("Demande vide.");
  return req.body;
}

export function text(value, label, { max = 300, required = false } = {}) {
  const s = value == null ? "" : String(value).trim();
  if (!s && required) throw new UserError(`${label} : champ obligatoire.`);
  if (s.length > max) throw new UserError(`${label} : ${max} caractères maximum.`);
  return s || null;
}

export const digits = n => Array.from({ length: n }, (_, i) => randomInt(i ? 0 : 1, 10)).join("");

const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
export const newPassword = () =>
  Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join("")).join("-");

// Référence libre, tirée au hasard pour qu'on ne puisse pas deviner celle d'un autre client
export async function freeRef(table, column, make) {
  for (let i = 0; i < 20; i++) {
    const ref = make();
    if (!(await query(`select 1 from ${table} where ${column} = $1`, [ref])).length) return ref;
  }
  throw new Error("aucune référence libre");
}

export const audit = (userId, action, entity, id, after, ip = null) =>
  query("insert into audit_log (actor_id, action, entity, entity_id, after, ip) values ($1,$2,$3,$4,$5,$6::inet)",
    [userId, action, entity, id, after ? JSON.stringify(after) : null, ip]);

/* ---------- Fichiers (gardés dans la base, 3 Mo au total par envoi) ---------- */
export const MAX_BYTES = 3 * 1024 * 1024;
const SIGNATURES = [
  ["application/pdf", b => b.subarray(0, 5).toString("latin1") === "%PDF-"],
  ["image/jpeg", b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ["image/png", b => b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"],
  ["image/webp", b => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP"],
];
export function readFile(f) {
  const content = Buffer.from(String(f?.data || ""), "base64");
  const type = SIGNATURES.find(([, ok]) => ok(content));
  if (!type) throw new UserError("Fichier refusé : envoyez un PDF ou une image (JPG, PNG, WebP).");
  if (content.length > MAX_BYTES) throw new UserError("Fichier trop lourd : 3 Mo maximum.");
  return { name: text(f.name, "Nom du fichier", { max: 200, required: true }), mime: type[0], content };
}
export async function saveFile(file, { shipmentId = null, quoteId = null, kind = "autre", visible = true, userId = null }) {
  const [d] = await query(
    `with d as (insert into documents (shipment_id, quote_id, kind, file_name, blob_url, size_bytes, visible_to_client, uploaded_by)
                values ($1,$2,$3,$4,'base',$5,$6,$7) returning id)
     insert into document_files (document_id, mime, content) select id, $8, $9 from d returning document_id as id`,
    [shipmentId, quoteId, kind, file.name, file.content.length, visible, userId, file.mime, file.content]);
  return d.id;
}

/* ---------- Réponse d'erreur commune ---------- */
export function fail(res, e, where) {
  if (e instanceof UserError) return res.status(e.status).json({ error: e.message });
  const known = { 23505: "Cette valeur existe déjà (téléphone, e-mail ou référence).", 23514: "Une valeur n'est pas acceptée. Vérifiez les champs.", 23502: "Un champ obligatoire est vide.", 23503: "Élément lié introuvable.", "22P02": "Une valeur n'a pas le bon format.", 22007: "Date incorrecte.", 22008: "Date incorrecte.", 22003: "Nombre trop grand." }[e.code];
  if (known) return res.status(400).json({ error: known });
  console.error(where, e.message);
  return res.status(500).json({ error: "server" });
}
