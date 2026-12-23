// Données publiques du site.
// GET = coordonnées et partenaires, GET ?ref= : suivi ; POST = devis, contact, liste d'attente
import { query } from "./_lib/db.js";
import { currentUser } from "./_lib/auth.js";
import { UserError, clientIp, jsonBody, text, digits, freeRef, readFile, saveFile, MAX_BYTES, normalizeLogin, fail } from "./_lib/util.js";

const MAX_PER_HOUR = 30; // par adresse IP, large car les réseaux mobiles la partagent

async function track(raw, res) {
  const ref = raw.toUpperCase().replace(/\s+/g, "").replace(/^KTT(\d)/, "KTT-$1").slice(0, 60);
  const ids = await query("select distinct shipment_id from tracking_lookup where upper(replace(ref, ' ', '')) = $1 limit 2", [ref]);
  if (!ids.length) return res.status(404).json({ error: "not_found" });
  if (ids.length > 1) return res.status(409).json({ error: "several" });
  // Page publique : ni nom du client, ni détail de la marchandise.
  const [s] = await query(
    `select s.ktt_ref, s.mode, s.origin, s.destination,
       coalesce((select json_agg(json_build_object('status', e.status, 'location', e.location,
          'date', to_char(e.occurred_at at time zone 'Africa/Dakar', 'YYYY-MM-DD'), 'estimate', e.is_estimate) order by e.occurred_at, e.created_at)
          from shipment_events e where e.shipment_id = s.id), '[]') as events
     from shipments s where s.id = $1`, [ids[0].shipment_id]);
  return res.status(200).json(s);
}

async function site(res) {
  const [settings, partners] = await Promise.all([
    query("select key, value from settings"),
    query("select name, category, country, logo_url, website, description_fr, description_en from partners where is_published order by sort_order, name"),
  ]);
  return res.status(200).json({ settings: Object.fromEntries(settings.map(s => [s.key, s.value])), partners });
}

async function quote(req, b) {
  const files = Array.isArray(b.files) ? b.files.slice(0, 5).map(readFile) : [];
  if (files.reduce((n, f) => n + f.content.length, 0) > MAX_BYTES) throw new UserError("Pièces jointes trop lourdes : 3 Mo au total.");
  const me = await currentUser(req);
  const year = new Date().getFullYear();
  const number = await freeRef("quotes", "quote_number", () => `DV-${year}-${digits(5)}`);
  const [q] = await query(
    `insert into quotes (quote_number, client_id, service, goods_type, weight_volume, container, mode, origin, destination, full_name, company, phone, email, message, lang)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
    [number, me?.role === "client" ? me.id : null, text(b.service, "Service", { required: true }), text(b.type, "Marchandise", { required: true }),
      text(b.weight, "Poids ou volume", { required: true }), text(b.container, "Conteneur"), text(b.mode, "Mode"),
      text(b.from, "Origine", { required: true }), text(b.to, "Destination", { required: true }), text(b.name, "Nom", { required: true }),
      text(b.company, "Entreprise"), normalizeLogin(text(b.tel, "Téléphone", { max: 40, required: true })), text(b.email, "E-mail"),
      text(b.msg, "Précisions", { max: 3000 }), b.lang === "en" ? "en" : "fr"]);
  for (const f of files) await saveFile(f, { quoteId: q.id });
  return { number };
}

async function contact(req, b) {
  const me = await currentUser(req);
  await query("insert into contact_messages (user_id, full_name, contact, subject, message) values ($1,$2,$3,$4,$5)",
    [me?.role === "client" ? me.id : null, text(b.name, "Nom", { required: true }), text(b.contact, "Téléphone ou e-mail", { required: true }),
      text(b.subject, "Sujet", { required: true }), text(b.message, "Message", { max: 5000, required: true })]);
  return { ok: true };
}

async function waitlist(req, b) {
  await query("insert into launch_waitlist (phone, lang) values ($1,$2) on conflict do nothing",
    [normalizeLogin(text(b.phone, "Numéro", { max: 40, required: true })), b.lang === "en" ? "en" : "fr"]);
  return { ok: true };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") {
      const ref = new URL(req.url, "http://x").searchParams.get("ref");
      return ref ? await track(ref, res) : await site(res);
    }
    if (req.method !== "POST") throw new UserError("Méthode refusée.", 405);
    const b = jsonBody(req), ip = clientIp(req);
    const run = { quote, contact, waitlist }[b.form];
    if (!run) throw new UserError("Formulaire inconnu.");
    const [n] = await query("select count(*)::int as n from audit_log where action = 'site.form' and ip = $1::inet and created_at > now() - interval '1 hour'", [ip]);
    if (n.n >= MAX_PER_HOUR) throw new UserError("Trop d'envois. Réessayez plus tard.", 429);
    const out = await run(req, b);
    await query("insert into audit_log (action, entity, ip) values ('site.form', $1, $2::inet)", [b.form, ip]);
    return res.status(200).json(out);
  } catch (e) { return fail(res, e, "site"); }
}
