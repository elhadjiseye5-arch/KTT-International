// Connexion commune aux clients et à l'équipe KTT.
// POST = connexion, GET = mes données, PUT = changer mon mot de passe, DELETE = déconnexion
import { query } from "./_lib/db.js";
import { hashPassword, verifyPassword, openSession, currentUser, closeSession } from "./_lib/auth.js";
import { UserError, normalizeLogin, clientIp, jsonBody, fail } from "./_lib/util.js";

const MAX_BY_LOGIN = 5, MAX_BY_IP = 30; // échecs tolérés sur 15 minutes

async function login(req, res) {
  const { login, password } = jsonBody(req);
  if (typeof login !== "string" || typeof password !== "string" || !login.trim() || !password || login.length > 200 || password.length > 200)
    return res.status(400).json({ error: "missing" });

  const id = normalizeLogin(login), ip = clientIp(req);
  const [fails] = await query(
    `select count(*) filter (where after->>'login' = $1 and ip is not distinct from $2::inet)::int as by_login,
            count(*) filter (where ip = $2::inet)::int as by_ip
       from audit_log where action = 'login.fail' and created_at > now() - interval '15 minutes'`, [id, ip]);
  if (fails.by_login >= MAX_BY_LOGIN || fails.by_ip >= MAX_BY_IP) return res.status(429).json({ error: "too_many" });

  const [user] = await query(
    "select id, role, password_hash from users where (lower(email) = $1 or phone = $1) and is_active", [id]);
  if (!(await verifyPassword(password, user?.password_hash))) {
    await query("insert into audit_log (action, entity, after, ip) values ('login.fail', 'users', jsonb_build_object('login', $1::text), $2::inet)", [id, ip]);
    return res.status(401).json({ error: "invalid" });
  }
  await openSession(req, res, user.id);
  await query("update users set last_login_at = now() where id = $1", [user.id]);
  await query("insert into audit_log (actor_id, action, entity, entity_id, ip) values ($1, 'login.ok', 'users', $1, $2::inet)", [user.id, ip]);
  return res.status(200).json({ ok: true, staff: user.role !== "client" });
}

async function changePassword(req, res) {
  const { current, next } = jsonBody(req);
  const me = await currentUser(req);
  if (!me) throw new UserError("Votre session a expiré. Reconnectez-vous.", 401);
  if (typeof next !== "string" || next.length < 8 || next.length > 200) throw new UserError("Le nouveau mot de passe doit avoir au moins 8 caractères.");
  const [u] = await query("select password_hash from users where id = $1", [me.id]);
  if (typeof current !== "string" || current.length > 200 || !(await verifyPassword(current, u.password_hash))) throw new UserError("Le mot de passe actuel est incorrect.");
  await query("update users set password_hash = $2 where id = $1", [me.id, await hashPassword(next)]);
  await query("delete from sessions where user_id = $1", [me.id]); // ferme les autres appareils
  await openSession(req, res, me.id);
  return res.status(200).json({ ok: true });
}

async function data(req, res) {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "signed_out" });
  if (user.role !== "client") return res.status(200).json({ staff: true, user: { name: user.full_name, role: user.role } });
  // Toutes les requêtes sont limitées au client connecté.
  const [shipments, quotes, documents] = await Promise.all([
    query(`select s.ktt_ref, s.mode, s.goods_description, s.goods_type, s.origin, s.destination,
             coalesce((select json_agg(json_build_object('kind', r.kind, 'value', r.value) order by r.created_at, r.kind)
                from shipment_refs r where r.shipment_id = s.id), '[]') as refs,
             coalesce((select json_agg(json_build_object('status', e.status, 'location', e.location,
                  'date', to_char(e.occurred_at at time zone 'Africa/Dakar', 'YYYY-MM-DD'), 'estimate', e.is_estimate) order by e.occurred_at, e.created_at)
                from shipment_events e where e.shipment_id = s.id), '[]') as events
             from shipments s where s.client_id = $1 order by s.created_at desc`, [user.id]),
    query(`select quote_number, goods_type, origin, destination, status, amount_xof::float8 as amount_xof,
             to_char(created_at at time zone 'Africa/Dakar', 'YYYY-MM-DD') as date
             from quotes where client_id = $1 order by created_at desc`, [user.id]),
    query(`select d.id, d.file_name, d.kind, coalesce(s.ktt_ref, q.quote_number) as ref
             from documents d left join shipments s on s.id = d.shipment_id left join quotes q on q.id = d.quote_id
             where (s.client_id = $1 or q.client_id = $1) and d.visible_to_client order by d.created_at desc`, [user.id]),
  ]);
  return res.status(200).json({ user: { name: user.full_name, company: user.company, clientCode: user.client_code }, shipments, quotes, documents });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "POST") return await login(req, res);
    if (req.method === "GET") return await data(req, res);
    if (req.method === "PUT") return await changePassword(req, res);
    if (req.method === "DELETE") { await closeSession(req, res); return res.status(200).json({ ok: true }); }
    res.setHeader("Allow", "GET, POST, PUT, DELETE");
    return res.status(405).json({ error: "method" });
  } catch (e) {
    return fail(res, e, "session");
  }
}
