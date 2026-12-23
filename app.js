/* KTT International — front-end */
(() => {
  // Coordonnées et partenaires : saisis dans /admin, chargés depuis /api/site
  let site = { settings: {}, partners: [] };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const t = (fr, en) => (root.lang === "en" ? en : fr);

  /* ---------- Langue ---------- */
  function applyLang(l) {
    root.lang = l;
    $$("[data-ph-fr]").forEach(el => (el.placeholder = el.dataset["ph" + (l === "en" ? "En" : "Fr")]));
    $$("option[data-fr]").forEach(o => (o.textContent = o.dataset[l]));
    try { localStorage.setItem("ktt-lang", l); } catch (e) {}
    renderSite();
    if (lastTrack) renderTrack(lastTrack);
    if (account) renderAccount();
  }
  $("#langBtn").addEventListener("click", () => applyLang(root.lang === "fr" ? "en" : "fr"));

  /* ---------- WhatsApp ---------- */
  const waLink = text => `https://wa.me/${site.settings.whatsapp}?text=${encodeURIComponent(text)}`;
  function renderSite() {
    const c = site.settings;
    // Sans numéro enregistré, les boutons WhatsApp mènent à la page Contact.
    $$(".js-wa").forEach(a => {
      a.href = c.whatsapp ? waLink(t("Bonjour KTT, j'ai besoin d'informations sur un envoi.", "Hello KTT, I need information about a shipment.")) : "#contact";
      a.target = c.whatsapp ? "_blank" : "";
    });
    const rows = [
      [t("Téléphone", "Phone"), c.phone && `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${esc(c.phone)}</a>`],
      ["E-mail", c.email && `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`],
      [t("Horaires", "Hours"), esc(t(c.hours_fr, c.hours_en || c.hours_fr) || "")],
    ].filter(r => r[1]);
    $("#coords").innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("");
    $$(".prow").forEach(row => {
      const list = site.partners.filter(p => row.dataset.cat.split(" ").includes(p.category));
      row.hidden = !list.length;
      $(".slots", row).innerHTML = list.map(p => {
        const inner = (p.logo_url ? `<img src="${esc(p.logo_url)}" alt="">` : "") + `<b>${esc(p.name)}</b>` +
          `<span>${esc(t(p.description_fr, p.description_en || p.description_fr) || p.country || "")}</span>`;
        return /^https?:\/\//.test(p.website || "") ? `<a class="partner" href="${esc(p.website)}" target="_blank" rel="noopener">${inner}</a>` : `<div class="partner">${inner}</div>`;
      }).join("");
    });
  }

  /* ---------- Appels au serveur ---------- */
  async function send(url, body, method = "POST") {
    let r;
    try { r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
    catch (e) { throw new Error(OFFLINE()); }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(r.status < 500 && data.error ? data.error : OFFLINE());
    return data;
  }
  const OFFLINE = () => t("Le service ne répond pas. Réessayez dans un instant.", "The service is not responding. Try again in a moment.");
  const toBase64 = file => new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok({ name: file.name, data: r.result.split(",")[1] || "" });
    r.onerror = () => ko(new Error(t("Fichier illisible : ", "Unreadable file: ") + file.name));
    r.readAsDataURL(file);
  });

  /* ---------- Navigation mobile ---------- */
  const burger = $("#burger"), nav = $("#nav");
  burger.addEventListener("click", () => {
    const open = burger.getAttribute("aria-expanded") !== "true";
    burger.setAttribute("aria-expanded", open);
    nav.classList.toggle("open", open);
  });

  /* ---------- Routeur ---------- */
  const pages = $$(".page");
  let pendingRef = null;
  const known = pages.map(p => p.dataset.page);
  function route() {
    const h = location.hash.slice(1);
    if (h && !known.includes(h) && document.getElementById(h)) return; // ancre interne (ex. #main)
    const name = known.includes(h) ? h : "home";
    const swap = () => {
      pages.forEach(p => (p.hidden = p.dataset.page !== name));
      $$(".nav a").forEach(a => a.getAttribute("href") === "#" + name ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
      nav.classList.remove("open"); burger.setAttribute("aria-expanded", "false");
      window.scrollTo({ top: 0, behavior: "instant" });
      document.title = (name === "home" ? "KTT International — Transit, transport et cargo Chine–Dakar" : $(`.page[data-page="${name}"] :is(.page-head, .login) h1 [lang=${root.lang}]`)?.textContent + " · KTT International");
    };
    if (document.startViewTransition && !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const vt = document.startViewTransition(swap);
      vt.ready.catch(() => {}); vt.finished.catch(() => {});
    }
    else swap();
    if (name === "suivi" && pendingRef) { $("#trackRef").value = pendingRef; doTrack(pendingRef, ""); pendingRef = null; }
    requestAnimationFrame(onScroll);
  }
  window.addEventListener("hashchange", route);

  /* ---------- Le trajet (scroll) ---------- */
  const STAGES = [
    { at: 0.00, fr: "Reçu en Chine", en: "Received in China" },
    { at: 0.12, fr: "Colis enregistré", en: "Parcel registered" },
    { at: 0.25, fr: "Consolidation", en: "Consolidation" },
    { at: 0.38, fr: "Départ confirmé", en: "Departure confirmed" },
    { at: 0.70, fr: "Arrivée à Dakar", en: "Arrived in Dakar" },
    { at: 0.86, fr: "Dédouané", en: "Cleared" },
    { at: 1.00, fr: "Livré chez vous", en: "Delivered to you" },
  ];
  const path = $("#routeDone"), box = $("#box"), stopsG = $("#stops"), stepsOl = $("#voyageSteps");
  const L = path.getTotalLength();
  path.style.strokeDasharray = `${L} ${L}`;
  STAGES.forEach(s => {
    const p = path.getPointAtLength(L * s.at);
    const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    c.setAttribute("cx", p.x); c.setAttribute("cy", p.y); c.setAttribute("r", 9); c.setAttribute("class", "stop");
    stopsG.appendChild(c);
    const li = document.createElement("li");
    li.innerHTML = `<span lang="fr">${s.fr}</span><span lang="en">${s.en}</span>`;
    li.dataset.n = stepsOl.children.length + 1;
    stepsOl.appendChild(li);
  });
  const stops = $$(".stop"), stepLis = $$("li", stepsOl);
  const voyage = $("#voyage");
  let ticking = false;
  // Ordinateur : le défilement fait avancer le conteneur. Téléphone : il part tout seul quand on le voit.
  const phone = matchMedia("(max-width: 720px)"), calm = matchMedia("(prefers-reduced-motion: reduce)");
  let sailed = 0;
  function onScroll() {
    ticking = false;
    if (voyage.offsetParent === null) return;
    if (phone.matches) return draw(calm.matches ? 1 : sailed);
    const r = voyage.getBoundingClientRect();
    draw(Math.min(1, Math.max(0, -r.top / ((r.height - innerHeight) * 0.9))));
  }
  new IntersectionObserver((entries, io) => {
    if (!entries[0].isIntersecting || !phone.matches) return;
    io.disconnect();
    const t0 = performance.now();
    (function step(now) { sailed = Math.min(1, Math.max(0, now - t0) / 7000); onScroll(); if (sailed < 1) requestAnimationFrame(step); })(t0);
  }, { threshold: 0.6 }).observe($(".voyage-stage"));
  function draw(k) {
    path.style.strokeDashoffset = L * (1 - k);
    const p = path.getPointAtLength(L * k);
    const p2 = path.getPointAtLength(Math.min(L, L * k + 1));
    const ang = Math.atan2(p2.y - p.y, p2.x - p.x) * 180 / Math.PI + 180;
    box.setAttribute("transform", `translate(${p.x} ${p.y - 18}) rotate(${Math.max(-12, Math.min(12, (((ang % 360) + 540) % 360) - 180)) * 0.5}) scale(${phone.matches ? 2 : 1})`);
    let last = 0;
    STAGES.forEach((s, i) => { const on = k >= s.at - 0.001; stops[i].classList.toggle("on", on); stepLis[i].classList.toggle("on", on); if (on) last = i; });
    stepLis.forEach((li, i) => li.classList.toggle("now", i === last));
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener("resize", onScroll);

  /* ---------- Suivi ---------- */
  const S = {
    recu: ["Réception en Chine", "Received in China"],
    enreg: ["Colis enregistré", "Parcel registered"],
    conso: ["Consolidation en cours", "Consolidation in progress"],
    prep: ["Expédition préparée", "Shipment prepared"],
    depart: ["Départ confirmé", "Departure confirmed"],
    arrivee: ["Arrivée au Sénégal", "Arrived in Senegal"],
    forma: ["Formalités en cours", "Customs formalities in progress"],
    douane: ["Marchandise dédouanée", "Goods cleared"],
    transp: ["Transport en cours", "In transit to you"],
    livre: ["Livraison effectuée", "Delivered"],
    incident: ["Incident signalé", "Incident reported"],
  };
  // Statuts et valeurs de la base → libellés du site
  const DB_STATUS = { recu_chine: "recu", colis_enregistre: "enreg", consolidation: "conso", expedition_preparee: "prep", depart_confirme: "depart", arrivee_senegal: "arrivee", formalites: "forma", dedouanee: "douane", transport: "transp", livree: "livre", incident: "incident" };
  const MODES = { sea_lcl: ["Maritime groupage", "Sea groupage"], sea_fcl: ["Maritime complet", "Sea FCL"], air: ["Aérien", "Air"], road: ["Routier", "Road"] };
  const REFS = { china_cargo: ["Cargo Chine", "China cargo"], container: ["Conteneur", "Container"], bl: ["BL", "BL"], awb: ["LTA", "AWB"], carrier: ["Transporteur", "Carrier"], customs: ["Douane", "Customs"] };
  let lastTrack = null, account = null;
  const fmt = d => new Date(d + "T12:00:00").toLocaleDateString(root.lang === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "short" });

  async function doTrack(ref, sub) {
    const btn = $("#trackForm button");
    btn.disabled = true; lastTrack = null;
    for (const raw of [ref, sub].map(x => (x || "").trim()).filter(Boolean)) {
      try {
        const r = await fetch("/api/site?ref=" + encodeURIComponent(raw));
        lastTrack = r.ok ? { data: await r.json() } : { raw, state: { 404: "none", 409: "several" }[r.status] || "error" };
      } catch (e) { lastTrack = { raw, state: "error" }; }
      if (lastTrack.data || lastTrack.state !== "none") break;
    }
    btn.disabled = false;
    if (lastTrack) renderTrack(lastTrack);
  }
  function trackCard(key, d) {
    const L = root.lang === "en" ? 1 : 0;
    const ev = d.events;
    const cur = ev.filter(e => e[3] !== "est").pop();
    return `
      <article class="tr-card">
        <div class="tr-head">
          <div><div class="tr-meta">${t("Référence", "Reference")}</div><div class="tr-ref">${esc(key)}</div></div>
          <div class="tr-meta">${t("Statut", "Status")}<b>${cur ? S[cur[0]][L] : t("Dossier ouvert", "File opened")}</b></div>
          ${d.goods ? `<div class="tr-meta">${t("Marchandise", "Goods")}<b>${esc(d.goods)}</b></div>` : ""}
          ${d.route ? `<div class="tr-meta">${t("Trajet", "Route")}<b>${esc(d.route)}</b></div>` : ""}
          <div class="tr-meta">Mode<b>${d.mode[L]}</b></div>
        </div>
        ${d.links.length ? `<div class="tr-links"><span>${t("Références rattachées :", "Linked references:")}</span>${d.links.map(l => `<span class="tr-chip">${esc(l[L])} ${esc(l[2])}</span>`).join("")}</div>` : ""}
        ${ev.length ? "" : `<p class="tr-wait">${t("Votre dossier est ouvert. Les étapes s'afficheront ici.", "Your file is open. Steps will appear here.")}</p>`}
        <div class="tr-legend"><span class="l-ok">${t("Confirmé", "Confirmed")}</span><span class="l-est">${t("Estimation", "Estimate")}</span></div>
        <ol class="timeline">
          ${ev.map(e => `<li class="${e[3] || ""}"><span class="dot"></span><div><div class="t-title">${S[e[0]][L]}${e[3] === "est" ? `<span class="tag-est">${t("estimé", "estimated")}</span>` : ""}</div><div class="t-where">${esc(e[1] || "")}</div></div><time datetime="${e[2]}">${e[3] === "est" ? "≈ " : ""}${fmt(e[2])}</time></li>`).join("")}
        </ol>
      </article>`;
  }
  function toCard(s) {
    const ev = s.events.map(e => [DB_STATUS[e.status], e.location, e.date, e.estimate ? "est" : ""]);
    const last = ev.filter(e => !e[3]).pop();
    if (last && last[0] !== "livre") last[3] = "now";
    return { goods: s.goods_description || s.goods_type, route: [s.origin, s.destination].filter(Boolean).join(" → "), mode: MODES[s.mode], links: (s.refs || []).map(r => [...REFS[r.kind], r.value]), events: ev };
  }
  function renderTrack({ data, raw, state }) {
    const box = (title, body) => `<div class="tr-empty"><b>${title}</b>${body}</div>`;
    $("#trackResult").innerHTML = data ? trackCard(data.ktt_ref, toCard(data))
      : state === "several" ? box(t("Plusieurs dossiers partagent cette référence.", "Several files share this reference."), t("C'est le cas des conteneurs de groupage. Saisissez votre référence KTT, indiquée sur votre reçu.", "This happens with groupage containers. Enter your KTT reference, shown on your receipt."))
      : state === "error" ? box(t("Le suivi ne répond pas.", "Tracking is not responding."), t("Réessayez dans un instant.", "Try again in a moment."))
      : box(t("Aucune expédition trouvée pour «\u00a0" + esc(raw) + "\u00a0».", "No shipment found for “" + esc(raw) + "”."), t("Vérifiez la référence sur votre reçu KTT, ou saisissez la référence cargo ou le numéro de conteneur.", "Check the reference on your KTT receipt, or enter the cargo reference or container number."));
  }
  const esc = s => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  $("#trackForm").addEventListener("submit", e => { e.preventDefault(); doTrack($("#trackRef").value, $("#trackSub").value); });
  $("#heroTrack").addEventListener("submit", e => {
    e.preventDefault();
    pendingRef = $("#heroRef").value.trim();
    if (location.hash === "#suivi") route(); else location.hash = "#suivi";
  });

  /* ---------- Devis multi-étapes ---------- */
  const qf = $("#quoteForm"), steps = $$(".q-step", qf), prog = $$(".q-progress li", qf);
  const prev = $("#qPrev"), next = $("#qNext"), send$ = $("#qSend"), qErr = $("#quoteErr");
  let step = 0;
  function showStep(i) {
    step = i;
    steps.forEach((s, j) => (s.hidden = j !== i));
    prog.forEach((p, j) => p.classList.toggle("on", j <= i));
    prev.hidden = i === 0; next.hidden = i === steps.length - 1; send$.hidden = i !== steps.length - 1;
    qErr.textContent = "";
    steps[i].querySelector("input:not([type=radio]),select")?.focus({ preventScroll: true });
  }
  function validStep(i) {
    let ok = true;
    $$("[required]", steps[i]).forEach(el => {
      const bad = !el.value.trim() || (el.type === "email" && el.value && !el.checkValidity());
      el.setAttribute("aria-invalid", bad); if (bad) ok = false;
    });
    const mail = $("#qMail");
    if (i === 2 && mail.value && !mail.checkValidity()) { mail.setAttribute("aria-invalid", true); ok = false; }
    if (!ok) qErr.textContent = t("Complétez les champs en rouge pour continuer.", "Fill in the fields in red to continue.");
    return ok;
  }
  next.addEventListener("click", () => validStep(step) && showStep(step + 1));
  prev.addEventListener("click", () => showStep(step - 1));
  qf.addEventListener("input", e => e.target.removeAttribute("aria-invalid"));

  const drop = $(".drop"), files = $("#qFiles");
  ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove("over")));
  drop.addEventListener("drop", e => { e.preventDefault(); files.files = e.dataTransfer.files; showFiles(); });
  files.addEventListener("change", showFiles);
  function showFiles() {
    const n = files.files.length;
    $(".drop-txt").innerHTML = n ? [...files.files].map(f => esc(f.name)).join(", ") : `<span lang="fr">Déposer des fichiers ou cliquer pour choisir</span><span lang="en">Drop files or click to choose</span>`;
  }

  qf.addEventListener("submit", async e => {
    e.preventDefault();
    if (!validStep(2)) return;
    const f = new FormData(qf);
    let num;
    send$.disabled = true; qErr.textContent = "";
    try {
      const list = [...files.files];
      if (list.length > 5 || list.reduce((n, x) => n + x.size, 0) > 3 * 1024 * 1024) throw new Error(t("Pièces jointes : 5 fichiers et 3 Mo au total maximum.", "Attachments: 5 files and 3 MB in total at most."));
      f.delete("files");
      num = (await send("/api/site", { form: "quote", lang: root.lang, ...Object.fromEntries(f), files: await Promise.all(list.map(toBase64)) })).number;
    } catch (err) { qErr.textContent = err.message; return; }
    finally { send$.disabled = false; }
    const lab = sel => sel.options[sel.selectedIndex].textContent;
    const chip = name => { const l = qf.querySelector(`[name=${name}]:checked`).closest("label"); return (l.querySelector(`span[lang=${root.lang}]`) || l.querySelector("span")).textContent; };
    const rows = [
      [t("Service", "Service"), chip("service")],
      [t("Marchandise", "Goods"), lab($("#qType")) + " · " + f.get("weight")],
      [t("Trajet", "Route"), `${f.get("from")} → ${f.get("to")} (${chip("mode")})`],
      [t("Contact", "Contact"), `${f.get("name")} · +221 ${f.get("tel")}`],
    ];
    const r = $("#receipt");
    r.innerHTML = `
      <p class="crumb">${t("Accusé de réception", "Acknowledgement of receipt")}</p>
      <div class="rnum">${num}</div>
      <p>${t("Merci " + esc(f.get("name").split(" ")[0]) + ". Votre demande est enregistrée. Un conseiller KTT vous contacte sous 24 h ouvrées avec un devis détaillé.", "Thank you " + esc(f.get("name").split(" ")[0]) + ". Your request is registered. A KTT advisor will contact you within one business day with a detailed quote.")}</p>
      <dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join("")}</dl>
      <div class="hero-cta">
        ${site.settings.whatsapp ? `<a class="btn btn-crimson" target="_blank" rel="noopener" href="${waLink(t("Bonjour KTT, voici ma demande de devis " + num, "Hello KTT, here is my quote request " + num) + "\n" + rows.map(r => r.join(" : ")).join("\n"))}"><svg aria-hidden="true" viewBox="0 0 24 24" class="ico"><use href="#i-wa"/></svg>${t("Envoyer aussi sur WhatsApp", "Also send on WhatsApp")}</a>` : ""}
        <a class="btn btn-ghost" href="#home">${t("Retour à l'accueil", "Back to home")}</a>
      </div>`;
    qf.hidden = true; r.hidden = false; r.focus();
  });

  /* ---------- Formulaires simples ---------- */
  function simpleForm(id, read, okFr, okEn) {
    const f = $(id);
    f.addEventListener("submit", async e => {
      e.preventDefault();
      const msg = $(".form-msg", f), btn = $("button", f);
      msg.textContent = ""; btn.disabled = true;
      try { await send("/api/site", { lang: root.lang, ...read() }); f.reset(); msg.className = "form-msg ok"; msg.textContent = t(okFr, okEn); }
      catch (err) { msg.className = "form-msg err"; msg.textContent = err.message; }
      btn.disabled = false;
    });
  }
  simpleForm("#contactForm", () => ({ form: "contact", name: $("#cName").value, contact: $("#cTel").value, subject: $("#cSubj").value, message: $("#cMsg").value }),
    "Message envoyé. L'équipe KTT vous répondra.", "Message sent. The KTT team will reply.");
  simpleForm("#notifyForm", () => ({ form: "waitlist", phone: $("#notifyTel").value }), "C'est noté : votre numéro est enregistré.", "Noted: your number is registered.");

  /* ---------- Espace client ---------- */
  const QUOTES = { nouveau: ["Reçu", "Received"], contacte: ["En cours d'étude", "Under review"], devis_envoye: ["Devis envoyé", "Quote sent"], accepte: ["Accepté", "Accepted"], refuse: ["Refusé", "Declined"], expire: ["Expiré", "Expired"] };

  function renderAccount() {
    const { user, shipments, quotes, documents } = account, L = root.lang === "en" ? 1 : 0;
    const empty = (fr, en) => `<p class="muted">${t(fr, en)}</p>`;
    $("#account").innerHTML = `
      <div class="acc-head">
        <div><h1 class="display-s">${t("Bonjour", "Hello")} ${esc(user.name)}</h1>
        <p class="muted">${[user.company, user.clientCode && t("Code client", "Client code") + " " + user.clientCode].filter(Boolean).map(esc).join(", ")}</p></div>
        <button class="btn btn-ghost" id="logout" type="button">${t("Se déconnecter", "Sign out")}</button>
      </div>
      <h2 class="h2">${t("Mes expéditions", "My shipments")}</h2>
      <div class="acc-list">${shipments.map(s => trackCard(s.ktt_ref, toCard(s))).join("") || empty("Aucune expédition pour le moment.", "No shipments yet.")}</div>
      <h2 class="h2">${t("Mes devis", "My quotes")}</h2>
      ${quotes.length ? `<ul class="acc-rows">${quotes.map(q => `<li><b>${esc(q.quote_number)}</b><span>${esc([q.goods_type, [q.origin, q.destination].filter(Boolean).join(" → ")].filter(Boolean).join(", "))}</span><span>${q.amount_xof == null ? "" : q.amount_xof.toLocaleString(L ? "en-GB" : "fr-FR") + " FCFA"}</span><span class="tr-chip">${QUOTES[q.status][L]}</span></li>`).join("")}</ul>` : empty("Aucun devis pour le moment.", "No quotes yet.")}
      <h2 class="h2">${t("Mes documents", "My documents")}</h2>
      ${documents.length ? `<ul class="acc-rows">${documents.map(d => `<li><b>${esc(d.ref)}</b><span><a href="/api/document?id=${esc(d.id)}">${esc(d.file_name)}</a></span></li>`).join("")}</ul>` : empty("Aucun document pour le moment.", "No documents yet.")}
      <h2 class="h2">${t("Mon mot de passe", "My password")}</h2>
      <form class="pw-form" id="pwForm">
        <div class="field"><label class="lbl" for="pwOld">${t("Mot de passe actuel", "Current password")}</label><input id="pwOld" type="password" required autocomplete="current-password"></div>
        <div class="field"><label class="lbl" for="pwNew">${t("Nouveau (8 caractères minimum)", "New (8 characters minimum)")}</label><input id="pwNew" type="password" required minlength="8" autocomplete="new-password"></div>
        <button class="btn btn-ghost" type="submit">${t("Changer", "Change")}</button>
        <p class="form-msg" role="status"></p>
      </form>`;
  }
  function showAccount(data) {
    account = data;
    $("#loginWrap").hidden = !!data; $("#account").hidden = !data;
    if (data) renderAccount(); else $("#account").innerHTML = "";
  }
  async function loadAccount() {
    const r = await fetch("/api/session");
    if (!r.ok) return false;
    const data = await r.json();
    if (!data.staff) showAccount(data);
    return true;
  }
  $("#loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    const msg = $(".form-msg", e.target), btn = $("button", e.target);
    msg.className = "form-msg err"; msg.textContent = ""; btn.disabled = true;
    try {
      const r = await fetch("/api/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ login: $("#lId").value, password: $("#lPw").value }) });
      if (r.ok && (await r.json()).staff) { location.href = "/admin"; return; }
      if (r.ok) { if (!(await loadAccount())) throw new Error("session"); e.target.reset(); scrollTo(0, 0); }
      else if (r.status === 401) msg.textContent = t("Identifiant ou mot de passe incorrect.", "Incorrect login or password.");
      else if (r.status === 429) msg.textContent = t("Trop d'essais. Réessayez dans 15 minutes.", "Too many attempts. Try again in 15 minutes.");
      else throw new Error(r.status);
    } catch (err) {
      msg.textContent = t("Connexion impossible pour le moment. Réessayez, ou suivez vos envois avec votre référence KTT.", "Sign-in is unavailable right now. Try again, or track shipments with your KTT reference.");
    }
    btn.disabled = false;
  });
  $("#account").addEventListener("click", async e => {
    if (!e.target.closest("#logout")) return;
    try { if ((await fetch("/api/session", { method: "DELETE" })).ok) showAccount(null); } catch (err) {}
  });

  $("#account").addEventListener("submit", async e => {
    e.preventDefault();
    const msg = $(".form-msg", e.target);
    try {
      await send("/api/session", { current: $("#pwOld").value, next: $("#pwNew").value }, "PUT");
      e.target.reset(); msg.className = "form-msg ok"; msg.textContent = t("Mot de passe changé.", "Password changed.");
    } catch (err) { msg.className = "form-msg err"; msg.textContent = err.message; }
  });

  /* ---------- Init ---------- */
  let saved = null;
  try { saved = localStorage.getItem("ktt-lang"); } catch (e) {}
  applyLang(saved || ((navigator.language || "fr").startsWith("en") ? "en" : "fr"));
  route();
  fetch("/api/site").then(r => (r.ok ? r.json() : null)).then(d => { if (d) { site = d; renderSite(); } }).catch(() => {});
  // Lien direct envoyé aux clients : /?ref=KTT-123456
  const direct = new URLSearchParams(location.search).get("ref");
  if (direct) { pendingRef = direct; history.replaceState(null, "", location.pathname); location.hash = "#suivi"; }
  loadAccount().catch(() => {}); // session déjà ouverte
})();
