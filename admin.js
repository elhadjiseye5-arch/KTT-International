/* Administration KTT */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const day = d => (d ? new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const view = $("#view"), dlg = $("#dlg");
  let me = null, turn = 0;

  /* ---------- Vocabulaire ---------- */
  const STATUS = { recu_chine: "Réception en Chine", colis_enregistre: "Colis enregistré", consolidation: "Consolidation en cours", expedition_preparee: "Expédition préparée", depart_confirme: "Départ confirmé", arrivee_senegal: "Arrivée au Sénégal", formalites: "Formalités en cours", dedouanee: "Marchandise dédouanée", transport: "Transport en cours", livree: "Livraison effectuée", incident: "Incident signalé" };
  const SERVICE = { china_cargo: "China Cargo", transit: "Transit et douane", transport: "Transport seul" };
  const MODE = { sea_lcl: "Maritime groupage", sea_fcl: "Maritime complet", air: "Aérien", road: "Routier" };
  const BOX = { "": "Aucun ou groupage", 20: "20 pieds", 40: "40 pieds", "40HC": "40 pieds HC", reefer: "Frigorifique", out_of_gauge: "Hors gabarit" };
  const REF = { china_cargo: "Cargo Chine", container: "Conteneur", bl: "BL", awb: "LTA (aérien)", carrier: "Transporteur", customs: "Douane" };
  const DOC = { bl: "BL", awb: "LTA", facture_commerciale: "Facture commerciale", liste_colisage: "Liste de colisage", certificat_origine: "Certificat d'origine", declaration_douane: "Déclaration en douane", bon_enlevement: "Bon à enlever", facture_ktt: "Facture KTT", justificatif: "Justificatif", photo: "Photo", autre: "Autre" };
  const QSTAT = { nouveau: "Nouveau", contacte: "Client contacté", devis_envoye: "Devis envoyé", accepte: "Accepté", refuse: "Refusé", expire: "Expiré" };
  const PSTAT = { attendu: "Attendu", recu: "Reçu", enregistre: "Enregistré", consolide: "Consolidé", charge: "Chargé", litige: "Litige" };
  const SUBJ = { dossier: "Question sur un dossier", devenir_client: "Devenir client", partenariat: "Partenariat", autre: "Autre" };
  const CAT = { china_cargo: "Cargo en Chine", maritime: "Compagnie maritime", aerien: "Compagnie aérienne", transport_routier: "Transport routier", paiement: "Banque ou paiement", autre: "Autre" };
  const ROLE = { admin: "Administrateur (tout)", transit: "Transit et transport", china_cargo: "China Cargo (colis seulement)" };
  const NAV = { overview: "Accueil", shipments: "Expéditions", quotes: "Devis", clients: "Clients", parcels: "Colis en Chine", messages: "Messages", partners: "Partenaires", settings: "Coordonnées", team: "Équipe" };

  /* ---------- Serveur ---------- */
  async function call(url, body) {
    let r;
    try { r = await fetch(url, body && { method: body.method || "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body.data) }); }
    catch (e) { throw new Error("Pas de connexion au serveur. Vérifiez votre réseau."); }
    const data = await r.json().catch(() => ({}));
    if (r.ok) return data;
    if (r.status === 401 && me) { me = null; dlg.close(); showLogin("Votre session a expiré. Reconnectez-vous."); }
    throw new Error(r.status >= 500 || !data.error ? "Le serveur a rencontré un problème. Réessayez." : data.error);
  }
  const get = (r, extra = "") => call(`/api/admin?r=${r}${extra}`);
  const act = (r, action, id, data) => call("/api/admin", { data: { r, action, id, data } });

  let timer;
  function toast(text, bad) {
    const t = $("#toast"); t.textContent = text; t.className = "on" + (bad ? " bad" : "");
    clearTimeout(timer); timer = setTimeout(() => (t.className = ""), bad ? 6000 : 2600);
  }
  // Lance une action, bloque le bouton pendant ce temps, affiche l'erreur éventuelle
  async function run(btn, fn, ok) {
    if (btn) btn.disabled = true;
    try { const out = await fn(); if (ok) toast(ok); return out ?? true; }
    catch (e) { toast(e.message, true); return null; }
    finally { if (btn) btn.disabled = false; }
  }

  /* ---------- Formulaires ---------- */
  // Champ : [nom, libellé, type ou liste de choix, options]
  function field([name, label, type = "text", o = {}], v) {
    const wide = o.wide || type === "area" ? ' class="wide"' : "", req = o.required ? " required" : "", hint = o.hint ? `<small>${esc(o.hint)}</small>` : "";
    if (type === "check") return `<label class="check wide"><input type="checkbox" name="${name}"${v ? " checked" : ""}>${esc(label)}</label>`;
    if (typeof type === "object") return `<label${wide}>${esc(label)}${hint}<select name="${name}"${req}>${(Array.isArray(type) ? type : Object.entries(type)).map(([k, l]) => `<option value="${esc(k)}"${String(v ?? "") === String(k) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    if (type === "area") return `<label${wide}>${esc(label)}${hint}<textarea name="${name}" rows="3"${req}>${esc(v)}</textarea></label>`;
    if (type === "file") return `<label${wide}>${esc(label)}${hint}<input type="file" name="${name}" accept="${o.accept}"${req}></label>`;
    return `<label${wide}>${esc(label)}${hint}<input type="${type}" name="${name}" value="${esc(v)}"${req}${type === "number" ? ` min="0" step="${o.step || 1}"` : ""}></label>`;
  }
  const fields = (list, v = {}) => `<div class="form">${list.map(f => field(f, v[f[0]] ?? f[3]?.value)).join("")}</div>`;
  function read(form) {
    const out = {};
    for (const el of form.elements) if (el.name && el.type !== "file" && (el.type !== "radio" || el.checked)) out[el.name] = el.type === "checkbox" ? el.checked : el.value;
    return out;
  }
  function ask(title, list, values, button, submit) {
    dlg.innerHTML = `<form><h2>${esc(title)}</h2>${fields(list, values)}<p class="msg" role="alert"></p><div class="foot"><button type="button" data-close>Annuler</button><button class="main">${esc(button)}</button></div></form>`;
    $("form", dlg).onsubmit = async e => {
      e.preventDefault();
      const btn = $(".main", dlg); btn.disabled = true;
      try { const out = await submit(read(e.target), e.target); if (out !== "stay") dlg.close(); }
      catch (err) { const m = $(".msg", dlg); if (m) m.textContent = err.message; }
      btn.disabled = false;
    };
    if (!dlg.open) dlg.showModal();
  }
  const confirmBox = (title, text, button, fn) => {
    dlg.innerHTML = `<form><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="foot"><button type="button" data-close>Annuler</button><button class="main">${esc(button)}</button></div></form>`;
    $("form", dlg).onsubmit = async e => { e.preventDefault(); if (await run($(".main", dlg), fn)) dlg.close(); };
    dlg.showModal();
  };
  dlg.addEventListener("click", e => { if (e.target.closest("[data-close]")) dlg.close(); });

  const waLink = (phone, text) => `https://wa.me/${String(phone).replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
  // Le mot de passe n'est montré qu'une fois : la base n'en garde que l'empreinte.
  function showAccess(a, staff) {
    const link = location.origin + (staff ? "/admin" : "/#espace-client");
    const text = `Bonjour ${a.name}, voici votre accès KTT International.\n${link}\nIdentifiant : ${a.login}\nMot de passe : ${a.password}\nVous pourrez le changer après connexion.`;
    dlg.innerHTML = `<h2>Accès de ${esc(a.name)}</h2><p>Transmettez ces informations maintenant : le mot de passe ne sera plus affiché.</p>
      <div class="secret">Identifiant<br><b>${esc(a.login)}</b><br>Mot de passe<br><b>${esc(a.password)}</b></div>
      <div class="foot"><button data-copy type="button">Copier</button>${a.phone ? `<a class="btn" target="_blank" rel="noopener" href="${esc(waLink(a.phone, text))}">Envoyer sur WhatsApp</a>` : ""}<button data-close type="button">Terminé</button></div>`;
    $("[data-copy]", dlg).onclick = () => navigator.clipboard.writeText(text).then(() => toast("Copié"), () => toast("Copie impossible : sélectionnez le texte.", true));
    if (!dlg.open) dlg.showModal();
  }
  const toFile = f => new Promise((ok, ko) => {
    if (f.size > 3 * 1024 * 1024) return ko(new Error("Fichier trop lourd : 3 Mo maximum."));
    const r = new FileReader(); r.onload = () => ok({ name: f.name, data: r.result.split(",")[1] }); r.onerror = () => ko(new Error("Fichier illisible.")); r.readAsDataURL(f);
  });
  async function toLogo(f) {
    const img = await createImageBitmap(f).catch(() => { throw new Error("Logo illisible : choisissez une image PNG ou JPG."); });
    const k = Math.min(1, 360 / img.width, 160 / img.height), c = document.createElement("canvas");
    c.width = Math.max(1, img.width * k); c.height = Math.max(1, img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  }

  /* ---------- Éléments de page ---------- */
  const head = (title, button = "") => `<div class="head"><h1>${title}</h1>${button}</div>`;
  const table = (cols, rows, empty) => rows.length ? `<table><thead><tr>${cols.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>` : `<p class="empty">${empty}</p>`;
  const row = (cells, cls = "") => `<tr class="${cls}">${cells.map(c => `<td>${c}</td>`).join("")}</tr>`;
  const sub = s => (s ? `<span class="sub">${esc(s)}</span>` : "");
  const btn = (label, data, cls = "") => `<button type="button" class="${cls}" data-do="${data}">${label}</button>`;
  const join = (...a) => a.filter(Boolean).join(", ");

  // Liste avec recherche ; draw(lignes) rend le tableau
  async function listPage(r, title, button, draw, handlers) {
    const my = turn;
    view.innerHTML = head(title, button) + `<input class="search" type="search" placeholder="Rechercher" aria-label="Rechercher"><div class="list"></div>`;
    let rows = [], n = 0, wait;
    const load = async () => {
      const k = ++n, data = await get(r, "&q=" + encodeURIComponent($(".search", view)?.value || ""));
      if (my !== turn || k !== n) return;
      rows = data; $(".list", view).innerHTML = draw(rows);
    };
    $(".search", view).oninput = () => { clearTimeout(wait); wait = setTimeout(() => load().catch(e => toast(e.message, true)), 250); };
    view.onclick = e => {
      const b = e.target.closest("[data-do]"); if (!b) return;
      const [what, id] = b.dataset.do.split(":");
      handlers[what](rows.find(x => x.id === id), load, b);
    };
    await load();
  }

  /* ---------- Sections ---------- */
  const PAGES = {
    async overview() {
      const o = await get("overview");
      view.innerHTML = head(`Bonjour ${esc(me.name)}`, `<a class="btn" href="#shipments/new">Nouvelle expédition</a>`) + `
        <div class="nums">
          <a href="#quotes"><b>${o.quotes}</b>devis à traiter</a><a href="#messages"><b>${o.messages}</b>messages à lire</a>
          <a href="#shipments"><b>${o.active}</b>expéditions en cours</a><a href="#shipments"><b>${o.customs}</b>en formalités de douane</a>
        </div>
        <h2>Étapes à confirmer</h2>
        ${table(["Dossier", "Étape prévue", "Date estimée", ""], o.late.map(l => row([`<b>${esc(l.ktt_ref)}</b>${sub(l.client)}`, STATUS[l.status], day(l.date), `<a href="#shipments/${l.id}">Mettre à jour</a>`])), "Aucune étape estimée n'est dépassée. Tout est à jour.")}
        ${o.waitlist ? `<details class="sec"><summary>Payment Services : ${o.waitlist} numéro${o.waitlist > 1 ? "s" : ""} à prévenir</summary><ul class="rows">${o.waitlistRows.map(w => `<li>${esc(w.phone)}<span class="muted">${day(w.date)}</span></li>`).join("")}</ul></details>` : ""}`;
    },

    async shipments(id) {
      if (id && id !== "new") return shipmentPage(id);
      await listPage("shipments", "Expéditions", btn("Nouvelle expédition", "add", "main"),
        rows => table(["Dossier", "Marchandise", "Trajet", "Statut", ""], rows.map(s => row([
          `<b>${esc(s.ktt_ref)}</b>${sub(s.client || "Sans client")}`, esc(s.goods_description || s.goods_type), esc([s.origin, s.destination].filter(Boolean).join(" → ")),
          `<span class="tag">${s.started ? STATUS[s.current_status] : "Dossier ouvert"}</span>`, `<a href="#shipments/${s.id}">Ouvrir</a>`])), "Aucune expédition trouvée. Créez-en une avec le bouton « Nouvelle expédition »."),
        { add: () => editShipment() });
      if (id === "new") { history.replaceState(null, "", "#shipments"); editShipment(); }
    },

    quotes: () => listPage("quotes", "Devis", "",
      rows => table(["Demande", "Marchandise", "Trajet", "Statut", ""], rows.map(q => row([
        `<b>${esc(q.quote_number)}</b>${sub(join(q.full_name, q.company))}${sub(day(q.date))}`, `${esc(q.goods_type)}${sub(join(q.weight_volume, q.container))}`, esc(`${q.origin} → ${q.destination}`),
        `<span class="tag${q.status === "nouveau" ? " hot" : ""}">${QSTAT[q.status]}</span>${sub(q.amount_xof == null ? "" : q.amount_xof.toLocaleString("fr-FR") + " FCFA")}`,
        btn("Ouvrir", "open:" + q.id)], q.status === "nouveau" ? "new" : "")), "Aucun devis. Les demandes envoyées depuis le site arrivent ici."),
      { open: (q, load) => openQuote(q, load) }),

    clients: () => listPage("clients", "Clients", btn("Nouveau client", "add", "main"),
      rows => table(["Client", "Contact", "Code", "Espace client", ""], rows.map(c => row([
        `<b>${esc(c.full_name)}</b>${sub(c.company)}`, `${esc(c.phone)}${sub(c.email)}`, `${esc(c.client_code)}${sub(c.shipments + " expédition" + (c.shipments > 1 ? "s" : ""))}`,
        !c.is_active ? "Compte désactivé" : c.has_access ? `Accès actif${sub(c.last_login ? "Vu le " + day(c.last_login) : "Jamais connecté")}` : "Sans accès",
        `<span class="acts">${btn("Modifier", "edit:" + c.id)}${c.is_active ? btn(c.has_access ? "Nouveau mot de passe" : "Donner l'accès", "pass:" + c.id) : ""}</span>`], c.is_active ? "" : "off")), "Aucun client trouvé."),
      accountHandlers("clients", [["full_name", "Nom complet", "text", { required: true }], ["company", "Entreprise"], ["phone", "Téléphone / WhatsApp", "tel", { hint: "Sert d'identifiant de connexion" }], ["email", "E-mail", "email"], ["ninea", "NINEA"], ["lang", "Langue", { fr: "Français", en: "Anglais" }], ["is_active", "Compte actif", "check", { value: true }]], "client")),

    team: () => listPage("team", "Équipe", btn("Ajouter une personne", "add", "main"),
      rows => table(["Personne", "Contact", "Accès", "Dernière connexion", ""], rows.map(c => row([
        `<b>${esc(c.full_name)}</b>`, `${esc(c.phone)}${sub(c.email)}`, c.is_active ? ROLE[c.role] || esc(c.role) : "Compte désactivé", day(c.last_login) || "Jamais",
        `<span class="acts">${btn("Modifier", "edit:" + c.id)}${c.is_active && c.id !== me.id ? btn("Nouveau mot de passe", "pass:" + c.id) : ""}</span>`], c.is_active ? "" : "off")), "Aucun membre."),
      accountHandlers("team", [["full_name", "Nom complet", "text", { required: true }], ["role", "Accès", ROLE, { value: "transit" }], ["phone", "Téléphone", "tel"], ["email", "E-mail", "email"], ["is_active", "Compte actif", "check", { value: true }]], "membre de l'équipe")),

    parcels: () => listPage("parcels", "Colis en Chine", btn("Enregistrer un colis", "add", "main"),
      rows => table(["Colis", "Client", "Contenu", "Statut", ""], rows.map(p => row([
        `<b>${esc(p.cargo_ref)}</b>${sub(join(p.supplier_name, p.supplier_tracking))}`, `${esc(p.client || "À identifier")}${sub(join(p.client_code, p.ktt_ref))}`,
        `${esc(p.description)}${sub(join(p.cartons != null && p.cartons + " cartons", p.weight_kg != null && p.weight_kg.toLocaleString("fr-FR") + " kg", p.volume_m3 != null && p.volume_m3.toLocaleString("fr-FR") + " m³"))}`,
        `<span class="tag${p.status === "litige" ? " hot" : ""}">${PSTAT[p.status]}</span>${sub(day(p.received_at))}`,
        `<span class="acts">${btn("Modifier", "edit:" + p.id)}${btn("Supprimer", "del:" + p.id, "danger")}</span>`])), "Aucun colis enregistré."),
      { add: (_, load) => editParcel(null, load), edit: editParcel,
        del: (p, load) => confirmBox("Supprimer ce colis ?", `Le colis ${p.cargo_ref} sera effacé définitivement.`, "Supprimer", async () => { await act("parcels", "delete", p.id); await load(); }) }),

    async messages() {
      const rows = await get("messages");
      view.innerHTML = head("Messages") + table(["De", "Message", ""], rows.map(m => row([
        `<b>${esc(m.full_name)}</b>${sub(m.contact)}${sub(day(m.date))}`, `<b>${SUBJ[m.subject]}</b><br>${esc(m.message).replace(/\n/g, "<br>")}`,
        `<span class="acts">${contactLink(m.contact, `Bonjour ${m.full_name}, `)}${btn(m.done ? "Rouvrir" : "Marquer traité", `done:${m.id}:${m.done ? 0 : 1}`)}</span>`], m.done ? "off" : "new")), "Aucun message. Ceux du formulaire de contact arrivent ici.");
      view.onclick = async e => {
        const b = e.target.closest("[data-do]"); if (!b) return;
        const [, id, done] = b.dataset.do.split(":");
        if (await run(b, () => act("messages", "done", id, { done: done === "1" }))) { PAGES.messages(); badges(); }
      };
    },

    partners: () => listPage("partners", "Partenaires", btn("Ajouter un partenaire", "add", "main"),
      rows => table(["Partenaire", "Catégorie", "Sur le site", ""], rows.map(p => row([
        `<b>${esc(p.name)}</b>${sub(p.country)}`, CAT[p.category], p.is_published ? `<span class="tag hot">Publié</span>` : `<span class="tag">Masqué</span>`,
        `<span class="acts">${btn("Modifier", "edit:" + p.id)}${btn("Supprimer", "del:" + p.id, "danger")}</span>`])), "Aucun partenaire. Publiez uniquement les collaborations validées par contrat."),
      { add: (_, load) => editPartner(null, load), edit: editPartner,
        del: (p, load) => confirmBox("Supprimer ce partenaire ?", `${p.name} disparaîtra du site et de l'administration.`, "Supprimer", async () => { await act("partners", "delete", p.id); await load(); }) }),

    async settings() {
      const s = await get("settings");
      view.innerHTML = head("Coordonnées du site") + `<form style="max-width:640px"><p class="muted">Un champ vide n'apparaît pas sur le site.</p>${fields([["whatsapp", "Numéro WhatsApp", "tel", { hint: "Utilisé par tous les boutons WhatsApp", wide: true }], ["phone", "Téléphone affiché", "tel"], ["email", "E-mail", "email"], ["hours_fr", "Horaires en français"], ["hours_en", "Horaires en anglais"]], s)}<div class="foot"><button class="main">Enregistrer</button></div></form>`;
      $("form", view).onsubmit = e => { e.preventDefault(); run($(".main", e.target), () => act("settings", "save", null, read(e.target)), "Coordonnées mises à jour sur le site"); };
    },
  };

  function contactLink(contact, text) {
    if (contact.includes("@")) return `<a class="btn" href="mailto:${esc(contact)}">Répondre par e-mail</a>`;
    let n = contact.replace(/[^\d+]/g, "").replace(/^00/, "+"); if (/^\d{9}$/.test(n)) n = "221" + n;
    return n.length > 7 ? `<a class="btn" target="_blank" rel="noopener" href="${esc(waLink(n, text))}">Répondre sur WhatsApp</a>` : "";
  }
  function accountHandlers(r, list, word) {
    const edit = (c, load) => ask(c ? `Modifier ${c.full_name}` : `Nouveau ${word}`, list, c || {}, c ? "Enregistrer" : "Créer le compte", async d => {
      const out = await act(r, "save", c?.id, d); await load();
      if (c) return toast("Enregistré");
      showAccess(out, r === "team"); return "stay";
    });
    return { add: (_, load) => edit(null, load), edit,
      pass: (c, load) => confirmBox("Créer un nouveau mot de passe ?", `${c.full_name} devra utiliser le nouveau. L'ancien ne marchera plus.`, "Créer", async () => {
        const out = await act(r, "password", c.id); await load(); setTimeout(() => showAccess(out, r === "team")); }) };
  }
  const choice = (list, none) => [["", none], ...list.map(x => [x.id, x.label])];

  async function editShipment(s) {
    const c = await run(null, () => get("choices")); if (!c) return;
    ask(s ? `Modifier ${s.ktt_ref}` : "Nouvelle expédition", [
      ["client_id", "Client", choice(c.clients, "À choisir plus tard"), { wide: true }], ["service", "Service", SERVICE], ["mode", "Transport", MODE],
      ["goods_description", "Marchandise", "text", { required: true, wide: true }], ["origin", "Origine", "text", { required: true }], ["destination", "Destination", "text", { required: true }],
      ["container_type", "Conteneur", Object.entries(BOX)], ["cartons", "Cartons", "number"], ["weight_kg", "Poids (kg)", "number", { step: "0.01" }], ["volume_m3", "Volume (m³)", "number", { step: "0.001" }],
    ], s || {}, s ? "Enregistrer" : "Créer le dossier", async d => {
      const out = await act("shipments", "save", s?.id, d);
      toast(s ? "Enregistré" : `Dossier ${out.ref} créé`);
      if (s) shipmentPage(s.id); else location.hash = "#shipments/" + out.id;
    });
  }
  async function editParcel(p, load) {
    const c = await run(null, () => get("choices")); if (!c) return;
    ask(p ? `Modifier ${p.cargo_ref}` : "Enregistrer un colis", [
      ["client_id", "Client", choice(c.clients, "À identifier"), { wide: true }], ["description", "Contenu", "text", { required: true, wide: true }],
      ["supplier_name", "Fournisseur"], ["supplier_tracking", "N° de suivi chinois"], ["cartons", "Cartons", "number"], ["weight_kg", "Poids (kg)", "number", { step: "0.01" }], ["volume_m3", "Volume (m³)", "number", { step: "0.001" }],
      ["received_at", "Reçu le", "date", { value: p ? "" : today() }], ["status", "Statut", PSTAT, { value: "recu" }], ["shipment_id", "Dossier KTT", choice(p?.shipment_id && !c.shipments.some(x => x.id === p.shipment_id) ? [{ id: p.shipment_id, label: p.ktt_ref }, ...c.shipments] : c.shipments, "Pas encore rattaché")],
    ], p || {}, "Enregistrer", async d => { const out = await act("parcels", "save", p?.id, d); await load(); toast(p ? "Enregistré" : `Colis ${out.ref} enregistré`); });
  }
  function editPartner(p, load) {
    ask(p ? `Modifier ${p.name}` : "Nouveau partenaire", [["name", "Nom", "text", { required: true }], ["category", "Catégorie", CAT], ["country", "Pays"], ["website", "Site web"],
      ["description_fr", "Description en français", "area"], ["description_en", "Description en anglais", "area"], ["logo", p?.logo_url ? "Remplacer le logo" : "Logo", "file", { accept: "image/png,image/jpeg,image/webp", wide: true }],
      ["sort_order", "Ordre d'affichage", "number", { value: 0 }], ["is_published", "Afficher sur le site (contrat signé)", "check"]], p || {}, "Enregistrer", async (d, form) => {
      const f = form.elements.logo.files[0]; if (f) d.logo_url = await toLogo(f);
      await act("partners", "save", p?.id, d); await load(); toast("Enregistré");
    });
  }
  function openQuote(q, load) {
    dlg.innerHTML = `<form><h2>${esc(q.quote_number)}</h2>
      <dl><dt>Client</dt><dd>${esc(join(q.full_name, q.company))}</dd><dt>Contact</dt><dd>${esc(join(q.phone, q.email))}</dd><dt>Marchandise</dt><dd>${esc(join(q.goods_type, q.weight_volume, q.container))}</dd><dt>Trajet</dt><dd>${esc(`${q.origin} → ${q.destination}`)}</dd>${q.message ? `<dt>Précisions</dt><dd>${esc(q.message)}</dd>` : ""}${q.files.length ? `<dt>Pièces jointes</dt><dd>${q.files.map(f => `<a href="/api/document?id=${f.id}">${esc(f.name)}</a>`).join("<br>")}</dd>` : ""}</dl>
      ${fields([["amount_xof", "Montant proposé (FCFA)", "number"], ["valid_until", "Valable jusqu'au", "date"], ["status", "Statut", QSTAT, { wide: true }]], q)}
      <p class="msg" role="alert"></p>
      <div class="foot" style="flex-wrap:wrap"><button type="button" data-close>Fermer</button>${contactLink(q.phone, `Bonjour ${q.full_name}, au sujet de votre demande ${q.quote_number} (${q.goods_type}, ${q.origin} → ${q.destination})`)}${q.shipment_id ? `<a class="btn" data-close href="#shipments/${q.shipment_id}">Voir ${esc(q.ktt_ref)}</a>` : `<button type="button" data-convert>Accepté : créer le dossier</button>`}<button class="main">Enregistrer</button></div></form>`;
    $("form", dlg).onsubmit = async e => { e.preventDefault(); if (await run($("form .main", dlg), async () => { await act("quotes", "save", q.id, read(e.target)); await load(); }, "Devis enregistré")) { dlg.close(); badges(); } };
    const conv = $("[data-convert]", dlg);
    if (conv) conv.onclick = async () => {
      const out = await run(conv, async () => { const d = read($("form", dlg)); delete d.status; await act("quotes", "save", q.id, d); return act("quotes", "convert", q.id); });
      if (out) { dlg.close(); toast(`Dossier ${out.ref} créé`); location.hash = "#shipments/" + out.shipment; badges(); }
    };
    dlg.showModal();
  }

  /* ---------- Fiche expédition ---------- */
  async function shipmentPage(id) {
    const my = turn, s = await get("shipments", "&id=" + encodeURIComponent(id));
    if (my !== turn) return;
    const done = s.events.filter(e => !e.is_estimate), last = done[done.length - 1];
    const order = Object.keys(STATUS).filter(k => k !== "incident");
    const seen = done.filter(e => e.status !== "incident").pop(), next = order[Math.min(order.indexOf(seen?.status) + 1, order.length - 1)];
    const link = `${location.origin}/?ref=${s.ktt_ref}`;
    const news = s.client_lang === "en"
      ? `Hello ${s.client}, your shipment ${s.ktt_ref} has a new update. Track it here: ${link}`
      : `Bonjour ${s.client}, votre expédition ${s.ktt_ref} : ${last ? STATUS[last.status].toLowerCase() + (last.location ? ` (${last.location})` : "") : "dossier ouvert"}. Suivi : ${link}`;
    view.innerHTML = `<p><a href="#shipments">Toutes les expéditions</a></p>` + head(esc(s.ktt_ref), `<span class="acts">${s.client_phone ? `<a class="btn" target="_blank" rel="noopener" href="${esc(waLink(s.client_phone, news))}">Prévenir le client sur WhatsApp</a>` : ""}${btn("Copier le lien de suivi", "copy")}</span>`) + `
      <div class="cols"><div>
        <form id="step" class="panel"><h2>Ajouter une étape</h2>
          ${fields([["status", "Étape", STATUS, { value: next }], ["date", "Date", "date", { required: true, value: today() }], ["location", "Lieu", "text", { wide: true }]])}
          <div class="head" style="margin:14px 0 0"><label class="check"><input type="checkbox" name="is_estimate">Date estimée, pas encore confirmée</label><button class="main">Ajouter l'étape</button></div>
        </form>
        ${s.events.length ? `<ul class="line">${s.events.map(e => `<li class="${e.is_estimate ? "est" : ""}"><div><b>${STATUS[e.status]}</b><span class="sub">${esc(join(day(e.date), e.location, e.is_estimate && "estimé"))}</span></div>${btn("Retirer", "event:" + e.id, "danger")}</li>`).join("")}</ul>` : `<p class="empty" style="margin-top:16px">Aucune étape. Le client voit « Dossier ouvert » jusqu'à la première.</p>`}
      </div><div>
        <h2>Dossier</h2>
        <dl><dt>Client</dt><dd>${esc(s.client || "À choisir")}</dd><dt>Marchandise</dt><dd>${esc(s.goods_description || s.goods_type)}</dd><dt>Trajet</dt><dd>${esc([s.origin, s.destination].filter(Boolean).join(" → "))}</dd><dt>Transport</dt><dd>${esc(join(MODE[s.mode], s.container_type && BOX[s.container_type]))}</dd>
        <dt>Volume</dt><dd>${esc(join(s.cartons != null && s.cartons + " cartons", s.weight_kg != null && s.weight_kg.toLocaleString("fr-FR") + " kg", s.volume_m3 != null && s.volume_m3.toLocaleString("fr-FR") + " m³") || "Non renseigné")}</dd></dl>
        ${btn("Modifier le dossier", "edit")}
        <div class="sec"><h2>Références rattachées</h2><ul class="rows">${s.refs.map(r => `<li><span>${REF[r.kind]} <b>${esc(r.value)}</b></span>${btn("Retirer", "ref:" + r.id, "danger")}</li>`).join("")}</ul>${btn("Ajouter une référence", "addref")}</div>
        <div class="sec"><h2>Documents</h2><ul class="rows">${s.documents.map(d => `<li><span><a href="/api/document?id=${d.id}">${esc(d.file_name)}</a><span class="sub">${DOC[d.kind]}${d.visible_to_client ? "" : ", caché au client"}</span></span>${btn("Supprimer", "doc:" + d.id, "danger")}</li>`).join("")}</ul>${btn("Ajouter un document", "adddoc")}</div>
        ${me.role === "admin" ? `<div class="sec">${btn("Supprimer ce dossier", "del", "danger")}</div>` : ""}
      </div></div>`;
    const again = () => { if (my === turn) return shipmentPage(id); };
    $("#step").onsubmit = async e => { e.preventDefault(); if (await run($(".main", e.target), () => act("shipments", "addEvent", id, read(e.target)), "Étape ajoutée, visible sur le site")) again(); };
    view.onclick = e => {
      const b = e.target.closest("[data-do]"); if (!b) return;
      const [what, x] = b.dataset.do.split(":");
      ({
        copy: () => navigator.clipboard.writeText(link).then(() => toast("Lien copié"), () => toast(link, true)),
        edit: () => editShipment(s),
        event: () => confirmBox("Retirer cette étape ?", "Elle disparaîtra aussi du suivi vu par le client.", "Retirer", async () => { await act("shipments", "deleteEvent", id, { event: x }); await again(); }),
        ref: () => confirmBox("Retirer cette référence ?", "Le client ne pourra plus retrouver son dossier avec elle.", "Retirer", async () => { await act("shipments", "deleteRef", id, { ref: x }); await again(); }),
        doc: () => confirmBox("Supprimer ce document ?", "Le fichier sera effacé définitivement.", "Supprimer", async () => { await act("shipments", "deleteDocument", id, { document: x }); await again(); }),
        addref: () => ask("Ajouter une référence", [["kind", "Type", REF, { value: "container" }], ["value", "Numéro", "text", { required: true }]], {}, "Ajouter", async d => { await act("shipments", "addRef", id, d); await again(); }),
        adddoc: () => ask("Ajouter un document", [["kind", "Type", DOC], ["file", "Fichier", "file", { accept: "application/pdf,image/jpeg,image/png,image/webp", required: true, hint: "PDF ou image, 3 Mo maximum" }], ["visible", "Visible par le client", "check", { value: true }]], {}, "Ajouter", async (d, form) => { await act("shipments", "addDocument", id, { ...d, file: await toFile(form.elements.file.files[0]) }); await again(); }),
        del: () => confirmBox(`Supprimer ${s.ktt_ref} ?`, "Le dossier, ses étapes et ses documents seront effacés définitivement.", "Supprimer", async () => { await act("shipments", "delete", id); location.hash = "#shipments"; }),
      })[what]();
    };
  }

  /* ---------- Navigation et connexion ---------- */
  async function badges() {
    if (!me?.sections.includes("overview")) return;
    const o = await get("overview").catch(() => null); if (!o) return;
    for (const k of ["quotes", "messages"]) { const i = $(`nav [data-b=${k}]`); i.textContent = o[k]; i.hidden = !o[k]; }
  }
  async function route() {
    if (!me) return;
    const [name, id] = location.hash.slice(1).split("/"), page = me.sections.includes(name) ? name : me.sections[0];
    turn++; view.onclick = null;
    document.querySelectorAll("nav a").forEach(a => a.toggleAttribute("aria-current", a.hash === "#" + page));
    document.title = NAV[page] + ", administration KTT";
    try { await PAGES[page](id); scrollTo(0, 0); }
    catch (e) { if (me) view.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
  }
  addEventListener("hashchange", route);

  function showLogin(text = "") { $("#app").hidden = true; $("#login").hidden = false; $("#login .msg").textContent = text; }
  async function start() {
    const user = await get("me");
    me = user; $("#login").hidden = true; $("#app").hidden = false; $("#meName").textContent = me.name;
    $("#nav").innerHTML = me.sections.map(k => `<a href="#${k}">${NAV[k]}<i data-b="${k}" hidden></i></a>`).join("");
    badges(); route();
  }
  $("#loginForm").onsubmit = async e => {
    e.preventDefault();
    const b = $("button", e.target), msg = $("#login .msg"); b.disabled = true; msg.textContent = "";
    try {
      const r = await fetch("/api/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login: $("#user").value, password: $("#pass").value }) });
      if (r.ok) { $("#pass").value = ""; await start(); }
      else msg.textContent = r.status === 401 ? "Identifiant ou mot de passe incorrect." : r.status === 429 ? "Trop d'essais. Réessayez dans 15 minutes." : "Le serveur ne répond pas. Réessayez.";
    } catch (err) { msg.textContent = err.message; }
    b.disabled = false;
  };
  $("#out").onclick = e => run(e.target, async () => { await call("/api/session", { method: "DELETE", data: {} }); me = null; view.innerHTML = ""; showLogin(); });
  $("#pw").onclick = () => ask("Changer mon mot de passe", [["current", "Mot de passe actuel", "password", { required: true, wide: true }], ["next", "Nouveau mot de passe", "password", { required: true, wide: true, hint: "8 caractères minimum" }]], {}, "Changer", async d => { await call("/api/session", { method: "PUT", data: d }); toast("Mot de passe changé"); });

  start().catch(() => showLogin());
})();
