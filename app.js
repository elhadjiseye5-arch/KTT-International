/* KTT International — front-end */
(() => {
  // À confirmer avant publication (cf. cahier des charges §11)
  const CONFIG = { whatsapp: "221000000000" };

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
    setWa();
    if (lastTrack) renderTrack(lastTrack);
  }
  $("#langBtn").addEventListener("click", () => applyLang(root.lang === "fr" ? "en" : "fr"));

  /* ---------- WhatsApp ---------- */
  function waLink(text) {
    return `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(text)}`;
  }
  function setWa() {
    const href = waLink(t("Bonjour KTT, j'ai besoin d'informations sur un envoi.", "Hello KTT, I need information about a shipment."));
    $$(".js-wa").forEach(a => (a.href = href));
  }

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
      document.title = (name === "home" ? "KTT International — Transit, transport et cargo Chine–Dakar" : $(`.page[data-page="${name}"] h1`)?.innerText.split("\n")[0] + " · KTT International");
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
    stepsOl.appendChild(li);
  });
  const stops = $$(".stop"), stepLis = $$("li", stepsOl);
  const voyage = $("#voyage");
  let ticking = false;
  function onScroll() {
    ticking = false;
    if (voyage.offsetParent === null) return;
    const r = voyage.getBoundingClientRect();
    const span = r.height - innerHeight;
    let k = Math.min(1, Math.max(0, -r.top / (span * 0.9)));
    path.style.strokeDashoffset = L * (1 - k);
    const p = path.getPointAtLength(L * k);
    const p2 = path.getPointAtLength(Math.min(L, L * k + 1));
    const ang = Math.atan2(p2.y - p.y, p2.x - p.x) * 180 / Math.PI + 180;
    box.setAttribute("transform", `translate(${p.x} ${p.y - 18}) rotate(${Math.max(-12, Math.min(12, (((ang % 360) + 540) % 360) - 180)) * 0.5})`);
    let last = 0;
    STAGES.forEach((s, i) => { const on = k >= s.at - 0.001; stops[i].classList.toggle("on", on); stepLis[i].classList.toggle("on", on); if (on) last = i; });
    stepLis.forEach((li, i) => li.classList.toggle("now", i === last));
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener("resize", onScroll);

  /* ---------- Suivi (démo) ---------- */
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
  };
  const DEMO = {
    "KTT-24871": {
      client: "Boutique Ndèye Fall", goods: ["Textile, 38 cartons · 4,2 m³", "Textiles, 38 cartons · 4.2 m³"], mode: ["Maritime groupage", "Sea groupage"],
      links: [["Cargo Chine", "China cargo", "CN-GZ-55102"], ["Conteneur", "Container", "MSCU4471223"], ["BL", "BL", "MEDU-DKR-889120"]],
      events: [
        ["recu", "Guangzhou", "2026-10-21"], ["enreg", "Guangzhou", "2026-10-21"], ["conso", "Guangzhou", "2026-10-28"],
        ["prep", "Nansha", "2026-11-02"], ["depart", "Nansha", "2026-11-04"], ["arrivee", "Port de Dakar, Môle 8", "2026-12-15"],
        ["forma", "Dakar", "2026-12-16", "now"], ["douane", "Dakar", "2026-12-20", "est"], ["transp", "Dakar → Touba", "2026-12-21", "est"], ["livre", "Touba", "2026-12-22", "est"],
      ],
    },
    "KTT-24790": {
      client: "SARL Diop Matériaux", goods: ["Carrelage, 40' HC", "Floor tiles, 40' HC"], mode: ["Maritime complet", "Sea FCL"],
      links: [["Conteneur", "Container", "CMAU8120456"]],
      events: [
        ["recu", "Foshan", "2026-09-30"], ["enreg", "Foshan", "2026-09-30"], ["prep", "Shekou", "2026-10-03"], ["depart", "Shekou", "2026-10-05"],
        ["arrivee", "Port de Dakar", "2026-11-12"], ["forma", "Dakar", "2026-11-13"], ["douane", "Dakar", "2026-11-17"], ["transp", "Dakar → Diamniadio", "2026-11-18"], ["livre", "Diamniadio", "2026-11-18"],
      ],
    },
  };
  // index des références secondaires
  const ALIAS = {};
  Object.entries(DEMO).forEach(([k, v]) => v.links.forEach(l => (ALIAS[l[2].toUpperCase()] = k)));

  let lastTrack = null;
  const fmt = d => new Date(d + "T12:00:00").toLocaleDateString(root.lang === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "short" });

  function doTrack(ref, sub) {
    const key = (ref || "").trim().toUpperCase().replace(/\s+/g, "").replace(/^KTT(\d)/, "KTT-$1");
    const found = DEMO[key] ? key : ALIAS[key] || ALIAS[(sub || "").trim().toUpperCase()];
    lastTrack = { key: found, raw: ref.trim() };
    renderTrack(lastTrack);
  }
  function renderTrack({ key, raw }) {
    const out = $("#trackResult");
    if (!key) {
      out.innerHTML = `<div class="tr-empty"><b>${t("Aucune expédition trouvée pour « " + esc(raw) + " ».", "No shipment found for “" + esc(raw) + "”.")}</b>${t("Vérifiez la référence sur votre reçu KTT (format KTT-00000), ou saisissez la référence cargo ou le numéro de conteneur. Vous pouvez aussi nous écrire sur WhatsApp.", "Check the reference on your KTT receipt (format KTT-00000), or enter the cargo reference or container number. You can also message us on WhatsApp.")}</div>`;
      return;
    }
    const d = DEMO[key], L = root.lang === "en" ? 1 : 0;
    const ev = d.events;
    const cur = ev.find(e => e[3] === "now") || ev[ev.length - 1];
    out.innerHTML = `
      <article class="tr-card">
        <div class="tr-head">
          <div><div class="tr-meta">${t("Référence", "Reference")}</div><div class="tr-ref">${key}</div></div>
          <div class="tr-meta">${t("Statut", "Status")}<b>${S[cur[0]][L]}</b></div>
          <div class="tr-meta">${t("Marchandise", "Goods")}<b>${d.goods[L]}</b></div>
          <div class="tr-meta">Mode<b>${d.mode[L]}</b></div>
        </div>
        <div class="tr-links"><span>${t("Références rattachées :", "Linked references:")}</span>${d.links.map(l => `<span class="tr-chip">${l[L]} ${l[2]}</span>`).join("")}</div>
        <div class="tr-legend"><span class="l-ok">${t("Confirmé", "Confirmed")}</span><span class="l-est">${t("Estimation", "Estimate")}</span></div>
        <ol class="timeline">
          ${ev.map(e => `<li class="${e[3] || ""}"><span class="dot"></span><div><div class="t-title">${S[e[0]][L]}${e[3] === "est" ? `<span class="tag-est">${t("estimé", "estimated")}</span>` : ""}</div><div class="t-where">${e[1]}</div></div><time datetime="${e[2]}">${e[3] === "est" ? "≈ " : ""}${fmt(e[2])}</time></li>`).join("")}
        </ol>
      </article>
      <p class="small muted">${t("Données de démonstration. Les statuts réels proviendront du partenaire China Cargo et des équipes KTT au Sénégal.", "Demo data. Real statuses will come from the China Cargo partner and KTT teams in Senegal.")}</p>`;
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
  const prev = $("#qPrev"), next = $("#qNext"), send = $("#qSend"), qErr = $("#quoteErr");
  let step = 0;
  function showStep(i) {
    step = i;
    steps.forEach((s, j) => (s.hidden = j !== i));
    prog.forEach((p, j) => p.classList.toggle("on", j <= i));
    prev.hidden = i === 0; next.hidden = i === steps.length - 1; send.hidden = i !== steps.length - 1;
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

  qf.addEventListener("submit", e => {
    e.preventDefault();
    if (!validStep(2)) return;
    const f = new FormData(qf);
    const num = "DV-" + new Date().getFullYear() + "-" + String(Math.floor(1000 + Math.random() * 9000));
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
        <a class="btn btn-crimson" target="_blank" rel="noopener" href="${waLink(t("Bonjour KTT, voici ma demande de devis " + num, "Hello KTT, here is my quote request " + num) + "\n" + rows.map(r => r.join(" : ")).join("\n"))}"><svg aria-hidden="true" viewBox="0 0 24 24" class="ico"><use href="#i-wa"/></svg>${t("Envoyer aussi sur WhatsApp", "Also send on WhatsApp")}</a>
        <a class="btn btn-ghost" href="#home">${t("Retour à l'accueil", "Back to home")}</a>
      </div>`;
    qf.hidden = true; r.hidden = false; r.focus();
  });

  /* ---------- Formulaires simples ---------- */
  function simpleForm(id, okFr, okEn) {
    const f = $(id);
    f.addEventListener("submit", e => {
      e.preventDefault();
      const msg = $(".form-msg", f);
      msg.className = "form-msg ok";
      msg.textContent = t(okFr, okEn);
      f.reset && f.querySelectorAll("input,textarea").forEach(i => (i.value = ""));
    });
  }
  simpleForm("#contactForm", "Message envoyé. Nous vous répondons dans la journée.", "Message sent. We will reply today.");
  simpleForm("#notifyForm", "C'est noté : vous serez prévenu sur WhatsApp à l'ouverture.", "Noted: we will notify you on WhatsApp at launch.");
  $("#loginForm").addEventListener("submit", e => {
    e.preventDefault();
    const msg = $(".form-msg", e.target);
    msg.className = "form-msg err";
    msg.textContent = t("L'espace client ouvre bientôt. En attendant, suivez vos envois avec votre référence KTT.", "The client area opens soon. Meanwhile, track shipments with your KTT reference.");
  });

  /* ---------- Init ---------- */
  let saved = null;
  try { saved = localStorage.getItem("ktt-lang"); } catch (e) {}
  applyLang(saved || ((navigator.language || "fr").startsWith("en") ? "en" : "fr"));
  route();
})();
