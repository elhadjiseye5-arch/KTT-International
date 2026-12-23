// Téléchargement d'un document : équipe KTT, ou client propriétaire du dossier
import { query } from "./_lib/db.js";
import { currentUser } from "./_lib/auth.js";
import { UserError, fail } from "./_lib/util.js";
import { can } from "./_lib/roles.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    if (req.method !== "GET") throw new UserError("Méthode refusée.", 405);
    const me = await currentUser(req);
    if (!me) throw new UserError("Connectez-vous pour ouvrir ce document.", 401);
    const id = new URL(req.url, "http://x").searchParams.get("id");
    const [d] = await query(
      `select d.file_name, d.visible_to_client, f.mime, f.content, s.client_id as ship_client, q.client_id as quote_client
         from documents d join document_files f on f.document_id = d.id
         left join shipments s on s.id = d.shipment_id left join quotes q on q.id = d.quote_id where d.id = $1`, [id]);
    const mine = d && d.visible_to_client && (d.ship_client === me.id || d.quote_client === me.id);
    if (!d || !(can(me, "quotes") || mine)) throw new UserError("Document introuvable.", 404);
    res.setHeader("Content-Type", d.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(d.file_name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16))}`);
    res.statusCode = 200;
    return res.end(d.content);
  } catch (e) { return fail(res, e, "document"); }
}
