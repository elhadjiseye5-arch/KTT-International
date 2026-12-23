// Administration KTT. GET ?r=section[&id=] : lecture ; POST { r, action, id, data } : écriture
import { query } from "./_lib/db.js";
import { currentUser, hashPassword } from "./_lib/auth.js";
import { UserError, jsonBody, text, digits, freeRef, newPassword, normalizeLogin, readFile, saveFile, audit, fail } from "./_lib/util.js";
import { can, sections } from "./_lib/roles.js";

const DAY = c => `to_char(${c} at time zone 'Africa/Dakar', 'YYYY-MM-DD')`;
const STAFF = ["admin", "transit", "china_cargo"];

/* ---------- Champs modifiables par section ---------- */
const TABLES = {
  shipments: { table: "shipments", fields: ["client_id", "service", "mode", "container_type", "goods_type", "goods_description", "cartons", "weight_kg", "volume_m3", "origin", "destination"] },
  quotes: { table: "quotes", fields: ["status", "amount_xof", "valid_until"], noCreate: true },
  clients: { table: "users", fields: ["full_name", "company", "phone", "email", "ninea", "lang", "is_active"], where: "role = 'client'" },
  team: { table: "users", fields: ["full_name", "role", "phone", "email", "is_active"], where: "role <> 'client'" },
  parcels: { table: "cargo_parcels", fields: ["client_id", "shipment_id", "supplier_name", "supplier_tracking", "cartons", "weight_kg", "volume_m3", "description", "status", "received_at"] },
  partners: { table: "partners", fields: ["name", "category", "country", "website", "logo_url", "description_fr", "description_en", "is_published", "sort_order"] },
};
const SETTINGS = ["whatsapp", "phone", "email", "hours_fr", "hours_en"];

/* ---------- Lecture ---------- */
const LISTS = {
  shipments: q => query(
    `select s.id, s.ktt_ref, s.origin, s.destination, s.current_status, s.goods_description, s.goods_type, u.full_name as client, ${DAY("s.updated_at")} as updated,
            exists (select 1 from shipment_events e where e.shipment_id = s.id and not e.is_estimate) as started
       from shipments s left join users u on u.id = s.client_id
      where $1 = '' or s.ktt_ref ilike $2 or u.full_name ilike $2 or u.company ilike $2 or s.goods_description ilike $2
         or exists (select 1 from shipment_refs r where r.shipment_id = s.id and r.value ilike $2)
      order by s.delivered_at is not null, s.updated_at desc limit 200`, [q, like(q)]),
  quotes: q => query(
    `select q.*, q.amount_xof::float8 as amount_xof, to_char(q.valid_until, 'YYYY-MM-DD') as valid_until, ${DAY("q.created_at")} as date, s.ktt_ref,
            coalesce((select json_agg(json_build_object('id', d.id, 'name', d.file_name)) from documents d where d.quote_id = q.id), '[]') as files
       from quotes q left join shipments s on s.id = q.shipment_id
      where $1 = '' or concat_ws(' ', q.quote_number, q.full_name, q.company, q.phone, q.origin, q.destination) ilike $2
      order by q.created_at desc limit 200`, [q, like(q)]),
  clients: q => query(
    `select id, full_name, company, phone, email, ninea, lang, is_active, client_code, password_hash is not null as has_access, ${DAY("last_login_at")} as last_login,
            (select count(*)::int from shipments s where s.client_id = users.id) as shipments
       from users where role = 'client' and ($1 = '' or concat_ws(' ', full_name, company, phone, email, client_code) ilike $2) order by full_name limit 500`, [q, like(q)]),
  team: () => query(`select id, full_name, role, phone, email, is_active, password_hash is not null as has_access, ${DAY("last_login_at")} as last_login from users where role <> 'client' order by full_name`),
  parcels: q => query(
    `select p.id, p.cargo_ref, p.client_id, p.shipment_id, p.supplier_name, p.supplier_tracking, p.cartons, p.weight_kg::float8, p.volume_m3::float8, p.description, p.status,
            ${DAY("p.received_at")} as received_at, u.full_name as client, u.client_code, s.ktt_ref
       from cargo_parcels p left join users u on u.id = p.client_id left join shipments s on s.id = p.shipment_id
      where $1 = '' or concat_ws(' ', p.cargo_ref, p.supplier_name, p.supplier_tracking, u.full_name, u.client_code, s.ktt_ref) ilike $2
      order by p.created_at desc limit 200`, [q, like(q)]),
  messages: () => query(
    `select id, full_name, contact, subject, message, ${DAY("created_at")} as date, handled_at is not null as done
       from contact_messages order by handled_at is not null, created_at desc limit 200`),
  partners: () => query("select id, name, category, country, website, logo_url, description_fr, description_en, is_published, sort_order from partners order by sort_order, name"),
  settings: async () => Object.fromEntries((await query("select key, value from settings")).map(s => [s.key, s.value])),
  overview: async () => {
    const [n] = await query(
      `select (select count(*)::int from quotes where status = 'nouveau') as quotes,
              (select count(*)::int from contact_messages where handled_at is null) as messages,
              (select count(*)::int from shipments where delivered_at is null) as active,
              (select count(*)::int from shipments where current_status = 'formalites' and delivered_at is null) as customs,
              (select count(*)::int from launch_waitlist) as waitlist`);
    const late = await query(
      `select s.id, s.ktt_ref, e.status, ${DAY("e.occurred_at")} as date, u.full_name as client
         from shipment_events e join shipments s on s.id = e.shipment_id left join users u on u.id = s.client_id
        where e.is_estimate and e.occurred_at < now() and s.delivered_at is null order by e.occurred_at limit 20`);
    const waitlist = await query(`select phone, ${DAY("created_at")} as date from launch_waitlist order by created_at desc limit 100`);
    return { ...n, late, waitlistRows: waitlist };
  },
  // Listes de choix des formulaires
  choices: async () => ({
    clients: await query("select id, concat_ws(', ', full_name, company, client_code) as label from users where role = 'client' and is_active order by full_name"),
    shipments: await query("select id, ktt_ref as label from shipments where delivered_at is null order by created_at desc limit 300"),
  }),
};
const like = q => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

async function shipment(id) {
  const [s] = await query(
    `select s.*, s.weight_kg::float8 as weight_kg, s.volume_m3::float8 as volume_m3, u.full_name as client, u.phone as client_phone, u.lang as client_lang
       from shipments s left join users u on u.id = s.client_id where s.id = $1`, [id]);
  if (!s) throw new UserError("Dossier introuvable.", 404);
  const [refs, events, documents] = await Promise.all([
    query("select id, kind, value from shipment_refs where shipment_id = $1 order by created_at", [id]),
    query(`select id, status, location, note, is_estimate, ${DAY("occurred_at")} as date from shipment_events where shipment_id = $1 order by occurred_at, created_at`, [id]),
    query("select id, kind, file_name, visible_to_client from documents where shipment_id = $1 order by created_at desc", [id]),
  ]);
  return { ...s, refs, events, documents };
}

/* ---------- Écriture ---------- */
function clean(section, data) {
  const out = {};
  for (const f of TABLES[section].fields) {
    if (!(f in data)) continue;
    let v = data[f];
    if (typeof v !== "boolean") v = text(v, "Champ", { max: f === "logo_url" ? 400_000 : 3000 });
    if (v && f === "phone") v = normalizeLogin(v);
    if (v && f === "email") { v = v.toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new UserError("Adresse e-mail incorrecte."); }
    if (v && f === "website" && !/^https?:\/\//.test(v)) v = "https://" + v;
    if (v && f === "logo_url" && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) throw new UserError("Logo refusé.");
    if (f === "role" && !STAFF.includes(v)) throw new UserError("Rôle inconnu.");
    if (f === "sort_order") v = v ?? "0";
    out[f] = v;
  }
  return out;
}

async function save(me, section, id, data) {
  const T = TABLES[section], row = clean(section, data);
  if (section === "team" && id === me.id && (row.is_active === false || (row.role && row.role !== "admin")))
    throw new UserError("Vous ne pouvez pas retirer vos propres droits d'administrateur.");
  let password;
  if (!id) {
    if (T.noCreate) throw new UserError("Création impossible ici.");
    if (section === "shipments") row.ktt_ref = await freeRef("shipments", "ktt_ref", () => "KTT-" + digits(6));
    if (section === "parcels") row.cargo_ref = await freeRef("cargo_parcels", "cargo_ref", () => "CN-" + digits(6));
    if (section === "clients") { row.role = "client"; row.client_code = await freeRef("users", "client_code", () => "KTT-C-" + digits(5)); }
    if (section === "clients" || section === "team") {
      if (!row.phone && !row.email) throw new UserError("Indiquez un téléphone ou un e-mail : il sert d'identifiant.");
      password = newPassword(); row.password_hash = await hashPassword(password);
    }
  }
  const cols = Object.keys(row), vals = Object.values(row);
  if (!cols.length) throw new UserError("Rien à enregistrer.");
  // cols vient des listes ci-dessus, jamais de la demande
  const [r] = id
    ? await query(`update ${T.table} set ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")} where id = $1 ${T.where ? "and " + T.where : ""} returning *`, [id, ...vals])
    : await query(`insert into ${T.table} (${cols.join(", ")}) values (${cols.map((_, i) => "$" + (i + 1)).join(", ")}) returning *`, vals);
  if (!r) throw new UserError("Élément introuvable.", 404);
  if (row.is_active === false) await query("delete from sessions where user_id = $1", [id]);
  return { id: r.id, ref: r.ktt_ref || r.cargo_ref, name: r.full_name, phone: r.phone, login: r.phone || r.email, password };
}

// Le statut affiché suit la dernière étape confirmée
const syncStatus = id => query(
  `update shipments s set current_status = coalesce(l.status, 'recu_chine'), delivered_at = case when l.status = 'livree' then l.occurred_at end
     from (select 1) x left join lateral (select status, occurred_at from shipment_events where shipment_id = $1 and not is_estimate
           order by occurred_at desc, created_at desc limit 1) l on true where s.id = $1`, [id]);

const ACTIONS = {
  shipments: {
    async addEvent(me, id, d) {
      const date = text(d.date, "Date", { required: true }), est = d.is_estimate === true;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new UserError("Date incorrecte.");
      if (!est && date > new Date(Date.now() + 14 * 3600e3).toISOString().slice(0, 10)) // marge : la Chine est en avance sur Dakar
        throw new UserError("Une étape future doit être marquée « Estimée ».");
      await query("insert into shipment_events (shipment_id, status, location, note, occurred_at, is_estimate, created_by) values ($1,$2,$3,$4,$5::date + interval '12 hours',$6,$7)",
        [id, text(d.status, "Étape", { required: true }), text(d.location, "Lieu"), text(d.note, "Note", { max: 1000 }), date, est, me.id]);
      // Une étape confirmée remplace son estimation
      if (!est) await query("delete from shipment_events where shipment_id = $1 and status = $2 and is_estimate", [id, d.status]);
      await syncStatus(id);
    },
    async deleteEvent(me, id, d) { await query("delete from shipment_events where id = $2 and shipment_id = $1", [id, d.event]); await syncStatus(id); },
    async addRef(me, id, d) {
      await query("insert into shipment_refs (shipment_id, kind, value) values ($1,$2,$3)", [id, d.kind, text(d.value, "Référence", { max: 60, required: true }).toUpperCase()]);
    },
    async deleteRef(me, id, d) { await query("delete from shipment_refs where id = $2 and shipment_id = $1", [id, d.ref]); },
    async addDocument(me, id, d) { await saveFile(readFile(d.file), { shipmentId: id, kind: text(d.kind, "Type", { required: true }), visible: d.visible !== false, userId: me.id }); },
    async deleteDocument(me, id, d) { await query("delete from documents where id = $2 and shipment_id = $1", [id, d.document]); },
    async delete(me, id) {
      if (me.role !== "admin") throw new UserError("Seul un administrateur peut supprimer un dossier.", 403);
      await query("delete from shipments where id = $1", [id]);
    },
  },
  quotes: {
    // Devis accepté → fiche client (retrouvée ou créée) + dossier d'expédition
    async convert(me, id) {
      const [q] = await query("select * from quotes where id = $1", [id]);
      if (!q) throw new UserError("Devis introuvable.", 404);
      if (q.shipment_id) throw new UserError("Ce devis a déjà un dossier.");
      let clientId = q.client_id;
      if (!clientId) clientId = (await query("select id from users where role = 'client' and phone = $1", [q.phone]))[0]?.id;
      if (!clientId) {
        const code = await freeRef("users", "client_code", () => "KTT-C-" + digits(5));
        [{ id: clientId }] = await query("insert into users (role, full_name, company, phone, client_code, lang) values ('client',$1,$2,$3,$4,$5) returning id", [q.full_name, q.company, q.phone, code, q.lang]);
      }
      const c = q.container || "";
      const box = /HC/.test(c) ? "40HC" : /^40/.test(c) ? "40" : /^20/.test(c) ? "20" : /frigo|reefer/i.test(c) ? "reefer" : null;
      const mode = q.mode === "air" ? "air" : q.mode === "route" ? "road" : box ? "sea_fcl" : "sea_lcl";
      const ref = await freeRef("shipments", "ktt_ref", () => "KTT-" + digits(6));
      // Une seule requête : le dossier et le devis changent ensemble ou pas du tout
      const [s] = await query(
        `with s as (insert into shipments (ktt_ref, client_id, service, mode, container_type, goods_type, goods_description, origin, destination)
                    select $2,$3,$4,$5,$6,$7,$8,$9,$10 from quotes where id = $1 and shipment_id is null returning id)
         update quotes set shipment_id = s.id, client_id = $3, status = 'accepte' from s where quotes.id = $1 returning s.id`,
        [id, ref, clientId, q.service === "china" ? "china_cargo" : q.service, mode, box, q.goods_type, [q.goods_type, q.weight_volume].filter(Boolean).join(", "), q.origin, q.destination]);
      if (!s) throw new UserError("Ce devis a déjà un dossier.");
      return { shipment: s.id, ref };
    },
  },
  clients: { password: (me, id) => resetPassword(id, "role = 'client'") },
  team: { password: (me, id) => resetPassword(id, "role <> 'client'") },
  messages: { async done(me, id, d) { await query("update contact_messages set handled_at = case when $2 then now() end, handled_by = $3 where id = $1", [id, d.done === true, me.id]); } },
  parcels: { async delete(me, id) { await query("delete from cargo_parcels where id = $1", [id]); } },
  partners: { async delete(me, id) { await query("delete from partners where id = $1", [id]); } },
  settings: {
    async save(me, id, d) {
      for (const k of SETTINGS) {
        if (!(k in d)) continue;
        let v = text(d[k], "Coordonnée");
        if (v && k === "whatsapp") { v = normalizeLogin(v).replace(/\D/g, ""); if (v.length < 8 || v.length > 15) throw new UserError("Numéro WhatsApp incorrect."); }
        if (v) await query("insert into settings (key, value) values ($1,$2) on conflict (key) do update set value = $2, updated_at = now()", [k, v]);
        else await query("delete from settings where key = $1", [k]);
      }
    },
  },
};

async function resetPassword(id, where) {
  const password = newPassword();
  const [u] = await query(`update users set password_hash = $2 where id = $1 and ${where} returning full_name, phone, email`, [id, await hashPassword(password)]);
  if (!u) throw new UserError("Compte introuvable.", 404);
  await query("delete from sessions where user_id = $1", [id]);
  return { name: u.full_name, phone: u.phone, login: u.phone || u.email, password };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const me = await currentUser(req);
    if (!me || !sections(me).length) throw new UserError("Connectez-vous avec un compte de l'équipe KTT.", 401);
    if (req.method === "GET") {
      const p = new URL(req.url, "http://x").searchParams, r = p.get("r"), id = p.get("id");
      if (r === "me") return res.status(200).json({ id: me.id, name: me.full_name, role: me.role, sections: sections(me) });
      if (r === "choices") return res.status(200).json(await LISTS.choices());
      if (!can(me, r)) throw new UserError("Accès refusé.", 403);
      return res.status(200).json(id && r === "shipments" ? await shipment(id) : await LISTS[r]((p.get("q") || "").trim().slice(0, 100)));
    }
    if (req.method !== "POST") throw new UserError("Méthode refusée.", 405);
    const { r, action, id, data = {} } = jsonBody(req);
    if (!can(me, r)) throw new UserError("Accès refusé.", 403);
    const own = Object.hasOwn(ACTIONS, r) && Object.hasOwn(ACTIONS[r], action) ? ACTIONS[r][action] : null;
    let out;
    if (own) out = await own(me, id, data);
    else if (action === "save" && Object.hasOwn(TABLES, r)) out = await save(me, r, id || null, data);
    else throw new UserError("Action inconnue.");
    // Journal : qui a fait quoi, sans les fichiers ni les mots de passe
    const { file, logo_url, ...logged } = data;
    await audit(me.id, `${r}.${action}`, r, id || out?.id || null, logged);
    return res.status(200).json(out || { ok: true });
  } catch (e) { return fail(res, e, "admin"); }
}
