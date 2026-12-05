(async () => {
  const C = window.POUSADA;
  // teste local: ?local usa a API em localhost:8787 (Citin real ou simulado, conforme api/.dev.vars)
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&](mock|local)\b/.test(location.search)) {
    C.motor = "citin";
    C.citin = { ...(C.citin || {}), api: "http://localhost:8787/v1" };
  }
  const MOCK = C.motor === "citin" && /localhost:8787/.test((C.citin && C.citin.api) || "");

  // =================================================================
  //  CONTEÚDO EDITÁVEL (content.json, publicado pelo painel /admin)
  // =================================================================
  let CT = null;
  try {
    const src = `content.json?v=${Math.floor(Date.now() / 60000)}`;
    const r = await fetch(src, { cache: "no-store" });
    if (r.ok) CT = await r.json();
  } catch (e) { console.warn("[conteudo] usando o padrão do HTML", e); }
  const imgUrl = (p) => p;
  if (CT) {
    const g = CT.geral || {};
    for (const k of ["nome", "tagline", "cidade", "whatsapp", "instagram", "instagramUsuario", "endereco", "mapsEmbed", "distanciaPraia", "checkin", "checkout", "avaliacao"]) if (g[k] !== undefined) C[k] = g[k];
    for (const [u, x] of Object.entries(CT.unidades || {})) C.unidades[u] = { ...(C.unidades[u] || {}), nome: x.nome, curto: x.curto, hospedes: +x.hospedes || (C.unidades[u] || {}).hospedes || 5 };
  }
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const brl = (n) => "R$ " + Number(n).toLocaleString("pt-BR", { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const wa = (msg) => `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(msg)}`;
  const MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  const MES3 = MESES.map((m) => m.slice(0, 3));

  // =================================================================
  //  FOTOS (por unidade e cômodo)
  // =================================================================
  let FOTOS = {
    cobertura: {
      "Terraço e vista": ["b19", "b01", "b02", "b04", "b15"], "Quartos": ["b06", "b07", "b03", "b11", "b14"],
      "Sala": ["b12", "b13", "b17", "b18"], "Cozinha": ["b05", "b20", "b10", "b16"], "Banheiros": ["b08", "b09"],
    },
    apartamento: {
      "Sala": ["a03", "a09"], "Quartos": ["a10", "a11", "a04", "a05"], "Cozinha": ["a01", "a02"],
      "Banheiros": ["a07", "a08", "a13"], "Circulação": ["a06", "a12"],
    },
  };
  let DESTAQUE = { cobertura: ["b19", "b02", "b06", "b12", "b05", "b07", "b04"], apartamento: ["a03", "a10", "a09", "a04", "a11", "a01", "a07"] };
  let TEXTO = {
    cobertura: { tag: "Mais pedida", desc: "No topo do prédio, com terraço privativo, rede e vista para o mar e para a cidade. Dois quartos com ar-condicionado, sala com sofá-cama e cozinha equipada.",
      chips: [["group", "até 5"], ["bed", "2 quartos"], ["deck", "terraço privativo"], ["water", "vista mar"], ["ac_unit", "ar-cond."]] },
    apartamento: { tag: "Ideal p/ famílias", desc: "Amplo e iluminado: quarto de casal, quarto com duas camas de solteiro, sala com sofá-cama e Smart TV e cozinha completa para os dias de praia.",
      chips: [["group", "até 5"], ["king_bed", "1 casal"], ["single_bed", "2 solteiro"], ["weekend", "sofá-cama"], ["tv", "Smart TV"]] },
  };
  // ids antigos ("b19") viram caminhos ("img/b19.jpg")
  const P = (f) => (f.includes("/") ? f : `img/${f}.jpg`);
  for (const u of Object.keys(FOTOS)) { for (const c of Object.keys(FOTOS[u])) FOTOS[u][c] = FOTOS[u][c].map(P); DESTAQUE[u] = DESTAQUE[u].map(P); }
  if (CT && CT.unidades) {
    FOTOS = {}; DESTAQUE = {}; TEXTO = {};
    for (const [u, x] of Object.entries(CT.unidades)) {
      FOTOS[u] = Object.fromEntries((x.galeria || []).filter((g) => g.fotos && g.fotos.length).map((g) => [g.comodo, g.fotos]));
      DESTAQUE[u] = (x.carrossel && x.carrossel.length ? x.carrossel : Object.values(FOTOS[u]).flat()).slice(0, 12);
      TEXTO[u] = { tag: x.tag, desc: x.descricao, chips: (x.chips || []).map((c) => [c.icone, c.texto]) };
    }
  }
  const flat = (u) => Object.entries(FOTOS[u]).flatMap(([cat, fs]) => fs.map((f) => ({ src: imgUrl(f), id: f, cap: cat })));
  const total = (u) => flat(u).length;

  // =================================================================
  //  PREÇOS E DISPONIBILIDADE
  //  motor "citin": disponibilidade, diárias e total vêm do Citin (via api/).
  //  Demais motores: tabela do config.js.
  // =================================================================
  const pad = (n) => String(n).padStart(2, "0");
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const nightsBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const inSeason = (md, [s, e]) => (s <= e ? md >= s && md <= e : md >= s || md <= e);
  const todayK = key(new Date());

  const CITIN = C.motor === "citin";
  const API = (C.citin && C.citin.api || "").replace(/\/+$/, "");
  // cada tipo do site pode ter vários quartos no Citin: [acm_…, acm_…] (o servidor junta o calendário e escolhe o quarto livre)
  const ACMS = (u) => [].concat((C.citin && C.citin.acomodacoes && C.citin.acomodacoes[u]) || []).filter(Boolean);
  const ACM = (u) => ACMS(u).join(",");
  const CAL = {};          // unidade → Map(data → noite do Citin) | "loading" | null
  const CAP = {};          // unidade → capacidade máxima (Citin)
  let PROP = null;         // dados da propriedade (Citin)
  let citinDown = CITIN && !API;
  let READY = false;

  async function api(path, opts = {}) {
    const r = await fetch(API + path, { ...opts, headers: { "Content-Type": "application/json", ...(opts.headers || {}) } });
    let body = null; try { body = await r.json(); } catch (e) {}
    return { status: r.status, ok: r.ok && !!body && body.sucesso !== false, body: body || {} };
  }
  const calReady = (u) => CITIN && CAL[u] instanceof Map;
  async function loadCal(u, force) {
    if (!CITIN || citinDown || (!force && (CAL[u] === "loading" || calReady(u)))) return;
    CAL[u] = "loading";
    try {
      const r = await api(`/calendario?acomodacao=${ACM(u)}&de=${todayK}&ate=${key(addDays(new Date(), 400))}`);
      if (!r.ok) throw new Error(r.body.codigo || r.status);
      const m = new Map(r.body.dados.map((n) => [n.data, n]));
      const vals = r.body.dados.filter((n) => n.disponivel && n.diaria).map((n) => n.diaria);
      m.base = vals.length ? Math.min(...vals) : null;
      CAL[u] = m;
    } catch (e) { CAL[u] = null; citinDown = true; console.warn("[citin] calendário indisponível", e); }
    paintPrices();
    if (stack.includes("book") && S.step === "datas") renderBook();
  }
  async function loadCitinBasics() {
    try {
      const [a, p] = await Promise.all([api("/acomodacoes"), api("/propriedade")]);
      if (a.ok) for (const u of Object.keys(C.citin.acomodacoes)) { const xs = a.body.dados.filter((d) => ACMS(u).includes(d.id)); if (xs.length) CAP[u] = Math.max(...xs.map((x) => x.capacidade.maxima)); }
      if (p.ok) {
        PROP = p.body.dados;
        const h = (s) => (s || "").replace(/^0?(\d+):00$/, "$1h").replace(/^0?(\d+):(\d+)$/, "$1h$2");
        $$("[data-checkin]").forEach((e) => (e.textContent = h(PROP.checkinHora) || C.checkin));
        $$("[data-checkout]").forEach((e) => (e.textContent = h(PROP.checkoutHora) || C.checkout));
      }
    } catch (e) { console.warn("[citin] dados básicos", e); }
  }

  function rate(u, k) {
    if (CITIN) {
      const n = calReady(u) ? CAL[u].get(k) : null;
      if (!n) return { price: null, min: 1, max: 0, high: false, noIn: false, noOut: false };
      return { price: n.diaria, min: n.minimoNoites || 1, max: n.maximoNoites || 0,
        high: !!(n.diaria && CAL[u].base && n.diaria > CAL[u].base * 1.25), noIn: !!n.semEntrada, noOut: !!n.semSaida };
    }
    const U = C.unidades[u], md = k.slice(5);
    const t = (U.temporadas || []).find((t) => inSeason(md, t));
    return t ? { price: t[2], min: t[3] || U.minNoites, max: 0, high: true, noIn: false, noOut: false }
             : { price: U.diaria, min: U.minNoites, max: 0, high: false, noIn: false, noOut: false };
  }
  const fromPrice = (u) => CITIN ? (calReady(u) ? CAL[u].base : null)
    : Math.min(C.unidades[u].diaria, ...(C.unidades[u].temporadas || []).map((t) => t[2]));
  const fmtFrom = (u) => { const p = fromPrice(u); return p == null ? (CITIN && !citinDown ? "…" : "consulte") : brl(p); };
  const isBlocked = (u, k) => CITIN ? (calReady(u) ? !(CAL[u].get(k) && CAL[u].get(k).disponivel) : false)
    : (C.unidades[u].ocupado || []).some(([a, b]) => k >= a && k < b);
  const capacity = (u) => CAP[u] || C.unidades[u].hospedes;

  // total calculado no site: só para motores sem Citin
  function quote(u, ci, co) {
    const lines = {}; let sum = 0;
    for (let d = parse(ci); key(d) < co; d = addDays(d, 1)) {
      const p = rate(u, key(d)).price; sum += p; lines[p] = (lines[p] || 0) + 1;
    }
    const limpeza = C.unidades[u].limpeza || 0;
    return { lines: Object.entries(lines).sort((a, b) => b[0] - a[0]), sum, limpeza, total: sum + limpeza, n: nightsBetween(ci, co) };
  }
  function paintPrices() {
    $$("[data-from]").forEach((e) => (e.textContent = fmtFrom(e.dataset.from)));
    if (READY) syncBar();
  }

  // =================================================================
  //  ESTADO
  // =================================================================
  const S = { unit: "cobertura", ci: null, co: null, hover: null, g: { ad: 2, ages: [] }, view: null,
              step: "datas", cot: null, idem: null, done: null, form: {} };

  // =================================================================
  //  APLICAR CONTEÚDO (textos com *itálico* e **negrito**, listas, fotos)
  // =================================================================
  const escH = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const md = (t, em = "text-wave", strong = "", br = "") => escH(t)
    .replace(/\*\*(.+?)\*\*/g, `<strong${strong ? ` class="${strong}"` : ""}>$1</strong>`)
    .replace(/\*(.+?)\*/g, `<em class="${em}">$1</em>`)
    .replace(/\n/g, br === "sm" ? '<br class="hidden sm:block"/> ' : "<br/>");
  const getPath = (o, path) => path.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
  const fill = (t) => String(t || "").replace(/\{checkin\}/g, C.checkin).replace(/\{checkout\}/g, C.checkout)
    .replace(/\{praia\}/g, String(C.distanciaPraia || "").toLowerCase()).replace(/\{taxa\}/g, Math.round((C.taxaPlataforma || 0) * 100));
  if (CT) {
    $$("[data-c]").forEach((el) => {
      const v = getPath(CT, el.dataset.c);
      if (typeof v === "string") el.innerHTML = md(v, el.dataset.em || "text-wave", el.dataset.strong || "", el.dataset.br || "");
    });
    $$("[data-c-img]").forEach((im) => { const v = getPath(CT, im.dataset.cImg); if (v) im.src = imgUrl(v); });
    $$("[data-unit-img]").forEach((im) => { const d = DESTAQUE[im.dataset.unitImg]; if (d && d[0]) im.src = imgUrl(d[0]); });
    $$("[data-unit-curto]").forEach((e) => { const u = C.unidades[e.dataset.unitCurto]; if (u) e.textContent = u.curto; });
    const ck = (t) => `<li class="flex items-center gap-1.5"><span class="ms text-[#9be3c1]">check_circle</span>${t}</li>`;
    if (CT.destaques_topo) $("#heroPerks").innerHTML = CT.destaques_topo.map((t) => ck(md(t))).join("") + ck('<span data-praia></span> da praia');
    if (CT.beneficios) $("#perksList").innerHTML = CT.beneficios.map((b) => `<div class="perk"><span class="ms">${escH(b.icone || "check")}</span><div><b>${md(fill(b.titulo))}</b><p>${md(fill(b.texto))}</p></div></div>`).join("");
    if (CT.comparativo) {
      const cell = (v) => { const t = String(v || "").trim(), m = t.match(/^(sim|não|nao)\s*:?\s*(.*)$/i);
        if (!m) return `<div>${md(t)}</div>`;
        return /^sim/i.test(m[1]) ? `<div><span class="ms yes">check_circle</span>${m[2] ? " " + md(m[2]) : ""}</div>` : `<div><span class="ms no">remove</span>${m[2] ? " " + md(m[2]) : ""}</div>`; };
      $("#cmpRows").innerHTML = CT.comparativo.map((r) => `<div class="cmp-row"><div class="cmp-k">${md(r.item)}</div>${cell(r.cobertura)}${cell(r.apartamento)}</div>`).join("");
    }
    const av = CT.avaliacoes || {};
    if (av.categorias) $("#ratingBars").innerHTML = av.categorias.map((c) => `<div class="bar"><span>${escH(c.nome)}</span><i style="--w:${Math.max(0, Math.min(100, (c.nota / 5) * 100))}%"></i><b>${Number(c.nota).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b></div>`).join("");
    $("#reviewsExample").style.display = av.exemplo ? "" : "none";
    if (av.depoimentos) $("#reviewsList").innerHTML = av.depoimentos.map((d) => `<figure class="review"><blockquote>“${escH(d.texto)}”</blockquote><figcaption><span class="avatar">${escH((d.nome || "?").trim()[0] || "?")}</span><div><b>${escH(d.nome)}</b><small>${escH([d.unidade, d.data].filter(Boolean).join(" · "))}</small></div></figcaption></figure>`).join("");
    if (CT.comodidades) $("#amenList").innerHTML = CT.comodidades.map((c) => `<div class="amen"><span class="ms">${escH(c.icone || "check")}</span>${escH(c.texto)}</div>`).join("");
    if (CT.proximidades) $("#nearList").innerHTML = `<li class="near"><span class="ms">beach_access</span><span>Praia</span><b data-praia></b></li>` + CT.proximidades.map((x) => `<li class="near"><span class="ms">${escH(x.icone || "place")}</span><span>${escH(x.nome)}</span><b>${escH(x.tempo)}</b></li>`).join("");
  }

  // =================================================================
  //  DADOS GLOBAIS
  // =================================================================
  $$("[data-nome]").forEach((e) => (e.textContent = C.nome));
  $$("[data-cidade]").forEach((e) => (e.textContent = C.cidade));
  $$("[data-wa]").forEach((a) => (a.href = wa(a.dataset.wa)));
  $$("[data-ig]").forEach((a) => (a.href = C.instagram));
  $$("[data-endereco]").forEach((e) => (e.textContent = C.endereco));
  $$("[data-praia]").forEach((e) => (e.textContent = C.distanciaPraia));
  $$("[data-checkin]").forEach((e) => (e.textContent = C.checkin));
  $$("[data-checkout]").forEach((e) => (e.textContent = C.checkout));
  $$("[data-fone]").forEach((e) => (e.textContent = C.whatsapp.replace(/^55(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3")));
  $$("[data-route]").forEach((a) => (a.href = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(C.endereco)));
  $$("[data-taxa]").forEach((e) => (e.textContent = Math.round(C.taxaPlataforma * 100)));
  paintPrices();
  $("#yr").textContent = new Date().getFullYear();
  if (C.mapsEmbed) $("#mapBox").innerHTML = `<iframe src="${C.mapsEmbed}" class="w-full h-full border-0" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
  if (C.avaliacao?.nota) {
    const n = C.avaliacao.nota.toLocaleString("pt-BR", { minimumFractionDigits: 1 });
    $$("[data-rating-text]").forEach((e) => (e.textContent = `${n} · ${C.avaliacao.total} avaliações`));
    $$("[data-rating-nota]").forEach((e) => (e.textContent = n));
    $$("[data-rating-total]").forEach((e) => (e.textContent = `${C.avaliacao.total} avaliações no ${C.avaliacao.fonte}`));
  } else $$("[data-rating-badge],[data-rating-block]").forEach((e) => e.remove());

  // toast
  let tt; const toast = (m, ms = 2600) => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), ms); };

  // header + barra mobile
  const hdr = $("#hdr"), mbar = $("#mbar");
  const onScroll = () => {
    hdr.classList.toggle("scrolled", scrollY > 40);
    mbar.style.transform = scrollY > innerHeight * 0.7 ? "translateY(0)" : "";
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  $("#menuBtn").onclick = () => openModal("menu");
  $$("#menu a, #menu [data-open-cal]").forEach((a) => a.addEventListener("click", () => closeModal("menu")));

  // =================================================================
  //  CARDS DAS UNIDADES
  // =================================================================
  $("#units").innerHTML = Object.keys(FOTOS).map((u) => {
    const U = C.unidades[u], T = TEXTO[u], imgs = DESTAQUE[u];
    return `
    <article class="unit reveal" data-unit="${u}">
      <div class="car">
        <div class="car-track">${imgs.map((f, i) => `<img src="${imgUrl(f)}" alt="${U.nome} — foto ${i + 1}" loading="${i ? "lazy" : "eager"}" data-view="${u}" data-id="${f}"/>`).join("")}</div>
        <span class="car-tag">${T.tag}</span>
        <span class="car-count">1/${imgs.length}</span>
        <button class="car-btn left-3 ms" data-car="-1" aria-label="Anterior">chevron_left</button>
        <button class="car-btn right-3 ms" data-car="1" aria-label="Próxima">chevron_right</button>
        <div class="car-dots">${imgs.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div>
        <button class="car-all" data-gallery="${u}"><span class="ms text-base">grid_view</span>${total(u)} fotos</button>
      </div>
      <div class="p-6 md:p-8 flex flex-col gap-5 flex-1">
        <div>
          <h3 class="font-serif text-3xl text-primary">${U.nome}</h3>
          <p class="text-muted mt-2 leading-relaxed">${T.desc}</p>
        </div>
        <div class="chips flex flex-wrap gap-2">${T.chips.map(([i, t]) => `<span class="chip"><span class="ms">${i}</span>${t}</span>`).join("")}</div>
        <div class="mt-auto pt-5 border-t border-black/5 flex flex-wrap items-center justify-between gap-4">
          <div><p class="text-xs text-muted">a partir de</p><p class="text-2xl font-extrabold text-primary"><span data-from="${u}">${fmtFrom(u)}</span><span class="text-sm font-medium text-muted"> /noite</span></p></div>
          <div class="flex gap-2 w-full sm:w-auto">
            <button data-gallery="${u}" class="px-5 py-3 rounded-full border border-black/15 font-semibold text-sm hover:bg-black/5">Fotos</button>
            <button data-book-unit="${u}" class="btn-accent flex-1 sm:flex-none !py-3 !text-sm">Ver datas e preço</button>
          </div>
        </div>
      </div>
    </article>`;
  }).join("");

  // carrossel
  $$(".car").forEach((car) => {
    const tr = $(".car-track", car), dots = $$(".car-dots i", car), [prev, next] = $$("[data-car]", car);
    const idx = () => Math.round(tr.scrollLeft / tr.clientWidth);
    const cnt = $(".car-count", car);
    const upd = () => { const i = idx(); cnt.textContent = `${i + 1}/${dots.length}`; dots.forEach((d, j) => d.classList.toggle("on", i === j)); prev.disabled = i === 0; next.disabled = i === dots.length - 1; };
    tr.addEventListener("scroll", () => requestAnimationFrame(upd), { passive: true });
    $$("[data-car]", car).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); tr.scrollTo({ left: (idx() + +b.dataset.car) * tr.clientWidth }); }));
    upd();
  });

  // thumbs extras: nada — a galeria cobre

  // =================================================================
  //  MODAIS (pilha)
  // =================================================================
  const stack = [];
  function openModal(id) { const m = $("#" + id); m.classList.add("open"); m.setAttribute("aria-hidden", "false"); stack.push(id); document.body.classList.add("lock"); }
  function closeModal(id = stack[stack.length - 1]) {
    if (!id) return; const m = $("#" + id); m.classList.remove("open"); m.setAttribute("aria-hidden", "true");
    stack.splice(stack.indexOf(id), 1); if (!stack.length) document.body.classList.remove("lock");
  }
  $$("[data-close]").forEach((b) => b.addEventListener("click", () => closeModal(b.closest(".modal").id)));
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
    if (stack[stack.length - 1] === "viewer") { if (e.key === "ArrowRight") vGo(1); if (e.key === "ArrowLeft") vGo(-1); }
  });

  // =================================================================
  //  GALERIA
  // =================================================================
  let galUnit = "cobertura";
  function openGallery(u, cat) {
    galUnit = u;
    $("#galTitle").textContent = `${C.unidades[u].nome} · ${total(u)} fotos`;
    const cats = Object.keys(FOTOS[u]);
    const catsHtml = cats.map((c, i) => `<button data-cat="${i}" class="${i ? "" : "on"}">${c}</button>`).join("");
    $("#galCats").innerHTML = catsHtml; $("#galCatsM").innerHTML = catsHtml;
    $("#galGrid").innerHTML = cats.map((c, i) => `
      <section class="gal-sec" id="gs${i}"><h4>${c}</h4>
        <div class="gal-grid">${FOTOS[u][c].map((f) => `<button data-view="${u}" data-id="${f}"><img src="${imgUrl(f)}" loading="lazy" alt="${c}"/></button>`).join("")}</div>
      </section>`).join("");
    $$(".gal-cats button").forEach((b) => (b.onclick = () => {
      $$(".gal-cats button").forEach((x) => x.classList.toggle("on", x.dataset.cat === b.dataset.cat));
      $("#gs" + b.dataset.cat).scrollIntoView({ behavior: "smooth" });
    }));
    $(".gal-panel").scrollTop = 0;
    openModal("gal");
  }
  $(".gal-panel").addEventListener("scroll", () => {
    const secs = $$(".gal-sec"); let cur = 0;
    secs.forEach((s, i) => { if (s.getBoundingClientRect().top < 140) cur = i; });
    $$(".gal-cats button").forEach((b) => { const on = +b.dataset.cat === cur; b.classList.toggle("on", on); if (on && b.parentElement.id === "galCatsM") b.scrollIntoView({ inline: "center", block: "nearest" }); });
  }, { passive: true });
  $("[data-gal-book]").onclick = () => { closeModal("gal"); openBook({ unit: galUnit }); };

  // =================================================================
  //  VIEWER (tela cheia)
  // =================================================================
  let V = { list: [], i: 0 };
  function openViewer(u, id) {
    V.list = flat(u); V.i = Math.max(0, V.list.findIndex((p) => p.id === id));
    $("#vThumbs").innerHTML = V.list.map((p, i) => `<button data-vi="${i}"><img src="${p.src}" loading="lazy" alt=""/></button>`).join("");
    $$("#vThumbs button").forEach((b) => (b.onclick = () => vShow(+b.dataset.vi)));
    vShow(V.i); openModal("viewer");
  }
  function vShow(i) {
    $("#vImg").style.transform = ""; $("#vImg").style.transformOrigin = "";
    V.i = (i + V.list.length) % V.list.length;
    const p = V.list[V.i], img = $("#vImg");
    img.style.opacity = 0;
    const pre = new Image(); pre.onload = pre.onerror = () => { img.src = p.src; img.style.opacity = 1; }; pre.src = p.src;
    [1, -1].forEach((d) => (new Image().src = V.list[(V.i + d + V.list.length) % V.list.length].src));
    $("#vCount").textContent = `${V.i + 1} / ${V.list.length}`;
    $("#vCap").textContent = p.cap;
    $$("#vThumbs button").forEach((b, j) => b.classList.toggle("on", j === V.i));
    $$("#vThumbs button")[V.i]?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }
  const vGo = (d) => vShow(V.i + d);
  $("#vPrev").onclick = () => vGo(-1); $("#vNext").onclick = () => vGo(1);
  // swipe
  (() => {
    const st = $("#vStage"), img = $("#vImg"); let x0 = null, dx = 0;
    let zoomed = false, lastTap = 0;
    const unzoom = () => { zoomed = false; img.style.transform = ""; img.style.cursor = ""; };
    st.addEventListener("pointerdown", (e) => {
      const now = Date.now();
      if (now - lastTap < 280) { // duplo toque = zoom
        const r = img.getBoundingClientRect();
        if (zoomed) unzoom(); else { zoomed = true; img.style.transformOrigin = `${e.clientX - r.left}px ${e.clientY - r.top}px`; img.style.transform = "scale(2.2)"; }
        lastTap = 0; x0 = null; return;
      }
      lastTap = now; if (zoomed) return; x0 = e.clientX; dx = 0; img.style.transition = "none";
    });
    st.addEventListener("pointermove", (e) => { if (x0 === null || zoomed) return; dx = e.clientX - x0; img.style.transform = `translateX(${dx}px)`; });
    const end = () => {
      if (x0 === null) return; img.style.transition = ""; img.style.transform = "";
      if (Math.abs(dx) > 50) vGo(dx < 0 ? 1 : -1); else if (Math.abs(dx) < 5) { /* tap */ }
      x0 = null;
    };
    st.addEventListener("pointerup", end); st.addEventListener("pointercancel", end); st.addEventListener("pointerleave", end);
  })();

  // =================================================================
  //  RESERVA: painel, calendário, hóspedes, resumo, dados e confirmação
  // =================================================================
  function openBook({ unit, focus } = {}) {
    if (S.step === "done") resetBooking();
    if (unit && unit !== S.unit) { S.unit = unit; S.cot = null; S.idem = null; }
    S.step = "datas";
    clampGuests();
    if (!S.view) { const b = S.ci ? parse(S.ci) : new Date(); S.view = new Date(b.getFullYear(), b.getMonth(), 1); }
    if (focus === "ci") { S.ci = null; S.co = null; S.cot = null; }
    if (focus === "co" && S.ci) { S.co = null; S.cot = null; }
    loadCal(S.unit);
    renderStep(); openModal("book");
    if (CITIN && S.ci && S.co && (!S.cot || S.cot.state !== "ok")) fetchQuote();
  }
  function resetBooking() { S.ci = S.co = S.hover = null; S.cot = null; S.idem = null; S.done = null; S.step = "datas"; }

  function renderTabs() {
    $("#unitTabs").innerHTML = Object.keys(FOTOS).map((u) => `
      <button class="unit-tab ${S.unit === u ? "on" : ""}" data-tab="${u}">
        <img src="${imgUrl(DESTAQUE[u][0])}" alt=""/><span><b>${C.unidades[u].curto}</b><small><span class="tab-desde">desde </span>${fmtFrom(u)}/noite</small></span>
      </button>`).join("");
    $$("[data-tab]").forEach((b) => (b.onclick = () => {
      if (S.unit === b.dataset.tab) return;
      S.unit = b.dataset.tab; S.cot = null; S.idem = null;
      loadCal(S.unit);
      if (S.ci && S.co && !validRange(S.ci, S.co)) { S.co = null; toast("Ajustamos o check-out para esta acomodação."); }
      clampGuests(); renderBook();
      if (CITIN && S.ci && S.co) fetchQuote();
    }));
  }

  function validRange(ci, co) {
    const r = rate(S.unit, ci), n = nightsBetween(ci, co);
    if (n < r.min || (r.max && n > r.max) || rate(S.unit, co).noOut) return false;
    for (let d = parse(ci); key(d) < co; d = addDays(d, 1)) if (isBlocked(S.unit, key(d))) return false;
    return true;
  }

  const isMobile = () => matchMedia("(max-width:640px)").matches;
  function calBanner() {
    if (!CITIN) return "";
    if (citinDown) return `<div class="cal-banner warn"><span class="ms">wifi_off</span><span>Não conseguimos consultar a disponibilidade agora. Escolha as datas e peça pelo WhatsApp, ou <button data-retry class="underline font-semibold">tente de novo</button>.</span></div>`;
    if (!calReady(S.unit)) return `<div class="cal-banner"><span class="spin"></span><span>Consultando disponibilidade em tempo real…</span></div>`;
    return "";
  }
  function renderCal() {
    const v = S.view, now = new Date(), firstMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const mob = isMobile();
    // celular: meses empilhados (rolagem vertical); desktop: 2 meses com setas
    const months = mob ? [...Array(12)].map((_, o) => new Date(firstMonth.getFullYear(), firstMonth.getMonth() + o, 1))
                       : [0, 1].map((o) => new Date(v.getFullYear(), v.getMonth() + o, 1));
    const end = S.co || (S.ci && S.hover && S.hover > S.ci ? S.hover : null);
    const minN = S.ci ? rate(S.unit, S.ci).min : 0;
    const loading = CITIN && !calReady(S.unit) && !citinDown;
    const html = months.map((m) => {
      const y = m.getFullYear(), mo = m.getMonth(), days = new Date(y, mo + 1, 0).getDate(), off = m.getDay();
      let start = 1;
      if (mob && y === now.getFullYear() && mo === now.getMonth()) start = Math.max(1, now.getDate() - now.getDay());
      const lead = start === 1 ? off : (new Date(y, mo, start).getDay());
      let cells = (mob ? "" : "DSTQQSS".split("").map((d) => `<div class="cal-dow">${d}</div>`).join("")) + "<div></div>".repeat(lead);
      for (let d = start; d <= days; d++) {
        const k = `${y}-${pad(mo + 1)}-${pad(d)}`, r = rate(S.unit, k);
        const past = k < todayK, blocked = isBlocked(S.unit, k);
        const choosingOut = S.ci && !S.co && k > S.ci;
        let cls = "cal-d";
        if (past || (blocked && !choosingOut)) cls += " off";
        if (!choosingOut && r.noIn && !past) cls += " noin";
        if (k === todayK) cls += " today";
        if (r.high) cls += " high";
        if (choosingOut && nightsBetween(S.ci, k) < minN) cls += " nomin";
        if (k === S.ci) cls += " start" + (end ? " has-end" : "");
        if (end && k === end) cls += " end";
        if (S.ci && end && k > S.ci && k < end) cls += " in";
        const price = past ? "" : loading ? "<i class='sk'></i>" : (r.price != null && !blocked ? Math.round(r.price) : (CITIN && !citinDown && !blocked ? "—" : ""));
        cells += `<button class="${cls}" data-k="${k}" ${past ? "disabled" : ""}>${d}<small>${price}</small></button>`;
      }
      return `<div class="cal-m"><h4>${MESES[mo]} ${y}</h4><div class="cal-grid">${cells}</div></div>`;
    }).join("");
    const legend = `<div class="cal-legend !mt-0"><span><i style="background:#6c5b4d"></i>diária em R$</span><span><i style="background:#e07b00"></i>alta temporada</span>${CITIN ? `<span class="hidden sm:inline"><i style="background:#c3c5c9"></i>ocupado</span>` : ""}</div>`;
    const body = $(".book-body"), keep = body.scrollTop;
    $("#cal").innerHTML = calBanner() + (mob ? `
      <div class="cal-sticky">${legend}
      <div class="cal-grid">${"DSTQQSS".split("").map((d) => `<div class="cal-dow">${d}</div>`).join("")}</div></div>
      <div class="cal-months">${html}</div>` : `
      <div class="cal-head"><button data-nav="-1" class="ms" ${v <= firstMonth ? "disabled" : ""} aria-label="Mês anterior">chevron_left</button><button data-nav="1" class="ms" aria-label="Próximo mês">chevron_right</button></div>
      <div class="cal-months">${html}</div>
      <div class="mt-2">${legend.replace("!mt-0", "")}</div>`);
    body.scrollTop = keep;
    const retry = $("[data-retry]"); if (retry) retry.onclick = () => { citinDown = false; loadCal(S.unit, true); renderCal(); };
    $$("[data-nav]").forEach((b) => (b.onclick = () => {
      S.view = new Date(v.getFullYear(), v.getMonth() + +b.dataset.nav, 1); renderCal();
    }));
    $$(".cal-d:not([disabled])").forEach((b) => {
      b.onclick = () => pickDay(b.dataset.k);
      b.onmouseenter = () => { if (S.ci && !S.co) { S.hover = b.dataset.k; paintHover(); } };
    });
  }
  // hover leve (sem re-render)
  function paintHover() {
    $$(".cal-d").forEach((b) => {
      const k = b.dataset.k, e = S.hover > S.ci ? S.hover : null;
      b.classList.toggle("in", !!e && k > S.ci && k < e);
      b.classList.toggle("end", !!e && k === e);
      if (k === S.ci) b.classList.toggle("has-end", !!e);
    });
  }

  function pickDay(k) {
    if (CITIN && !calReady(S.unit) && !citinDown) return toast("Só um instante: consultando a disponibilidade…");
    if (!S.ci || S.co || k <= S.ci) {
      if (isBlocked(S.unit, k)) return toast("Essa data já está ocupada.");
      if (rate(S.unit, k).noIn) return toast("Não há check-in nesse dia.");
      S.ci = k; S.co = null; S.hover = null;
    } else {
      const r = rate(S.unit, S.ci), n = nightsBetween(S.ci, k);
      if (n < r.min) return toast(`Nesse período o mínimo é de ${r.min} noites.`);
      if (r.max && n > r.max) return toast(`O máximo é de ${r.max} noites.`);
      if (rate(S.unit, k).noOut) return toast("Não há check-out nesse dia.");
      if (!validRange(S.ci, k)) return toast("Há datas ocupadas nesse intervalo.");
      S.co = k;
    }
    S.cot = null; S.idem = null;
    navigator.vibrate && navigator.vibrate(8);
    renderBook();
    if (CITIN && S.ci && S.co) fetchQuote();
  }

  const fmtShort = (k) => { const d = parse(k); return `${d.getDate()} ${MES3[d.getMonth()]}`; };
  const fmtLong = (k) => { const d = parse(k); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const guestsTxt = () => {
    const ad = S.g.ad, cr = S.g.ages.length; let t = `${ad} adulto${ad > 1 ? "s" : ""}`;
    if (cr) t += `, ${cr} criança${cr > 1 ? "s" : ""}`; return t;
  };
  const agesTxt = () => S.g.ages.length ? ` (idades: ${S.g.ages.map((a) => (a === null ? "?" : a)).join(", ")})` : "";

  // ---------- hóspedes (adultos + crianças com idade, como o Citin pede) ----------
  function clampGuests() {
    const max = capacity(S.unit);
    while (S.g.ad + S.g.ages.length > max) S.g.ages.length ? S.g.ages.pop() : S.g.ad--;
  }
  function renderGuests() {
    const max = capacity(S.unit), tot = S.g.ad + S.g.ages.length;
    const ageSel = (i, a) => `<label class="age"><span>Criança ${i + 1}</span><select data-age="${i}">
      <option value="" ${a === null ? "selected" : ""} disabled>idade</option>
      ${[...Array(18)].map((_, n) => `<option value="${n}" ${a === n ? "selected" : ""}>${n === 0 ? "menos de 1 ano" : n + (n === 1 ? " ano" : " anos")}</option>`).join("")}
    </select></label>`;
    $("#guestsBox").innerHTML = `
      <div class="flex justify-between items-center"><div><b>Adultos</b><p class="text-xs text-muted">18 anos ou mais</p></div>
        <div class="stepper"><button data-g="ad" data-d="-1" ${S.g.ad <= 1 ? "disabled" : ""} aria-label="Menos adultos">−</button><span>${S.g.ad}</span><button data-g="ad" data-d="1" ${tot >= max ? "disabled" : ""} aria-label="Mais adultos">+</button></div></div>
      <div class="flex justify-between items-center"><div><b>Crianças</b><p class="text-xs text-muted">0 a 17 anos</p></div>
        <div class="stepper"><button data-g="cr" data-d="-1" ${!S.g.ages.length ? "disabled" : ""} aria-label="Menos crianças">−</button><span>${S.g.ages.length}</span><button data-g="cr" data-d="1" ${tot >= max ? "disabled" : ""} aria-label="Mais crianças">+</button></div></div>
      ${S.g.ages.length ? `<div class="ages">${S.g.ages.map((a, i) => ageSel(i, a)).join("")}</div>` : ""}
      <p class="cap-note">Até ${max} hóspedes nesta acomodação.</p>`;
    $$("#guestsBox [data-g]").forEach((b) => (b.onclick = () => {
      const d = +b.dataset.d;
      if (b.dataset.g === "ad") S.g.ad += d; else d > 0 ? S.g.ages.push(null) : S.g.ages.pop();
      guestsChanged();
    }));
    $$("#guestsBox [data-age]").forEach((s) => (s.onchange = () => { S.g.ages[+s.dataset.age] = +s.value; guestsChanged(); }));
  }
  function guestsChanged() {
    S.cot = null; S.idem = null;
    renderGuests(); renderSummary(); renderFoot(); syncBar();
    if (CITIN && S.ci && S.co) fetchQuote();
  }

  // ---------- cotação (Citin) ----------
  let qTimer, qSeq = 0;
  function fetchQuote() {
    if (!CITIN || !S.ci || !S.co || citinDown) return;
    if (S.g.ages.some((a) => a === null)) { S.cot = { state: "ages" }; return refreshQuoteUI(); }
    S.cot = { state: "loading" }; refreshQuoteUI();
    clearTimeout(qTimer); const seq = ++qSeq;
    qTimer = setTimeout(async () => {
      const qs = new URLSearchParams({ acomodacao: ACM(S.unit), entrada: S.ci, saida: S.co, adultos: S.g.ad });
      if (S.g.ages.length) qs.set("criancas", S.g.ages.join(","));
      let r; try { r = await api("/cotacao?" + qs); } catch (e) { r = { ok: false, body: { codigo: "rede" } }; }
      if (seq !== qSeq) return;
      if (r.ok && r.body.dados.disponivel) S.cot = { state: "ok", data: r.body.dados };
      else if (r.ok) S.cot = { state: "unavail", msg: (r.body.dados.mensagens || []).join(" ") || "Essas datas não estão disponíveis." };
      else S.cot = { state: "error", code: r.body.codigo, msg: r.body.codigo === "rede" ? "Sem conexão com o sistema de reservas." : (r.body.erro || "Não foi possível calcular o valor agora.") };
      refreshQuoteUI();
    }, 280);
  }
  function refreshQuoteUI() { renderSummary(); renderFoot(); syncBar(); }

  // resumo único usado no painel, rodapé e barras
  function currentQuote() {
    if (!S.ci || !S.co) return null;
    if (!CITIN) return { state: "ok", ...quote(S.unit, S.ci, S.co) };
    if (citinDown) return { state: "down", n: nightsBetween(S.ci, S.co) };
    if (!S.cot || S.cot.state !== "ok") return { ...(S.cot || { state: "loading" }), n: nightsBetween(S.ci, S.co) };
    const d = S.cot.data, lines = {};
    d.diarias.forEach((x) => (lines[x.valor] = (lines[x.valor] || 0) + 1));
    return { state: "ok", lines: Object.entries(lines).sort((a, b) => b[0] - a[0]), limpeza: d.taxaLimpeza || 0, total: d.total, n: d.noites };
  }

  const prazoH = () => (PROP && PROP.prazoPreReservaHoras) || 24;
  function renderSummary() {
    const U = C.unidades[S.unit], el = $("#summary");
    $("[data-book-title]").textContent = !S.ci ? "Quando você vem?" : !S.co ? "E quando vai embora?" : `${nightsBetween(S.ci, S.co)} noites em ${U.curto.toLowerCase()}`;
    $("[data-book-sub]").textContent = !S.ci ? "Escolha a data de check-in" : !S.co ? `Check-in em ${fmtShort(S.ci)} · escolha o check-out` : `${fmtShort(S.ci)} → ${fmtShort(S.co)} · ${guestsTxt()}`;
    $("[data-min-info]").textContent = S.ci ? `Mínimo de ${rate(S.unit, S.ci).min} noites a partir desta data` : CITIN ? "Datas riscadas já estão ocupadas" : `Mínimo de ${U.minNoites} noites (mais na alta temporada)`;

    if (!S.ci || !S.co) {
      el.innerHTML = `
        <div class="rounded-2xl bg-white border border-black/5 p-5 text-center">
          <span class="ms text-4xl text-accent">calendar_month</span>
          <p class="font-semibold mt-2">${!S.ci ? "Escolha o check-in" : "Agora o check-out"}</p>
          <p class="text-sm text-muted mt-1">O valor de cada noite aparece no calendário. O total aparece aqui.</p>
        </div>
        <a href="${wa("Olá! Vim pelo site e quero ajuda para escolher as datas.")}" target="_blank" rel="noopener" class="block text-center text-sm font-semibold text-primary mt-4 underline underline-offset-4">Prefiro falar no WhatsApp</a>`;
      return;
    }
    const q = currentQuote();
    const dates = `<div class="grid grid-cols-2 gap-2 text-sm mb-4">
          <button data-refocus="ci" class="text-left rounded-xl border border-black/10 p-2.5"><b class="block text-[11px] uppercase tracking-wider">Check-in</b>${fmtShort(S.ci)}</button>
          <button data-refocus="co" class="text-left rounded-xl border border-black/10 p-2.5"><b class="block text-[11px] uppercase tracking-wider">Check-out</b>${fmtShort(S.co)}</button>
        </div>`;
    const box = (inner) => `<div class="rounded-2xl bg-white border border-black/5 p-5">${dates}${inner}</div>`;
    if (q.state === "loading") el.innerHTML = box(`<div class="q-loading"><span class="spin"></span>Calculando o valor no sistema da pousada…</div><div class="sk-line"></div><div class="sk-line w-2/3"></div>`);
    else if (q.state === "ages") el.innerHTML = box(`<div class="q-alert"><span class="ms">child_care</span><span>Informe a idade de cada criança para calcularmos o valor.</span></div>`);
    else if (q.state === "unavail" || q.state === "error") el.innerHTML = box(`<div class="q-alert err"><span class="ms">event_busy</span><span>${esc(q.msg)}</span></div>
        <button data-change-dates class="btn-primary w-full mt-3 !py-3 !text-sm">Escolher outras datas</button>
        <a href="${bookingUrlWa()}" target="_blank" rel="noopener" class="block text-center text-sm font-semibold text-primary mt-3 underline underline-offset-4">Falar no WhatsApp</a>`);
    else if (q.state === "down") el.innerHTML = box(`<div class="q-alert"><span class="ms">chat</span><span>Envie seu pedido pelo WhatsApp: a Eliane confirma a disponibilidade e o valor.</span></div>
        <a href="${bookingUrlWa()}" target="_blank" rel="noopener" class="btn-accent w-full mt-3">Pedir pelo WhatsApp</a>`);
    else {
      const save = Math.round(q.total * C.taxaPlataforma);
      const cta = CITIN ? "Continuar" : C.motor === "whatsapp" ? "Solicitar reserva" : "Reservar agora";
      const note = CITIN ? `Você não paga nada agora. É uma pré-reserva: as datas ficam seguras por até ${prazoH()}h enquanto a pousada confirma.`
        : C.motor === "whatsapp" ? "Você ainda não paga nada. Confirmamos a disponibilidade pelo WhatsApp e enviamos o Pix/link de pagamento."
        : "Você será levado ao pagamento seguro.";
      el.innerHTML = box(`
        ${q.lines.map(([p, n]) => `<div class="sum-row"><u>${brl(+p)} × ${n} noite${n > 1 ? "s" : ""}</u><span>${brl(p * n)}</span></div>`).join("")}
        ${q.limpeza ? `<div class="sum-row"><u>Taxa de limpeza</u><span>${brl(q.limpeza)}</span></div>` : ""}
        <div class="sum-row"><u>Taxa de serviço</u><span class="text-ok font-semibold">R$ 0</span></div>
        <div class="sum-total"><span>Total</span><span>${brl(q.total)}</span></div>
        ${CITIN ? `<p class="text-[11.5px] text-muted mt-1 flex items-center gap-1"><span class="ms text-[15px] text-ok">verified</span>Valor oficial da pousada, em tempo real</p>` : ""}
        ${save > 0 ? `<div class="save"><span class="ms">savings</span><span>Reservando direto você economiza <b>~${brl(save)}</b> em relação às plataformas.</span></div>` : ""}`) + `
      <div class="book-cta">
        <button data-confirm class="btn-accent w-full">${cta} · ${brl(q.total)} <span class="ms">arrow_forward</span></button>
        <p class="text-[11.5px] text-muted text-center mt-2 leading-snug">${note}</p>
      </div>`;
      $("[data-confirm]").onclick = confirmBooking;
    }
    const ch = $("[data-change-dates]"); if (ch) ch.onclick = () => { S.co = null; S.cot = null; renderBook(); };
    $$("[data-refocus]").forEach((b) => (b.onclick = () => { if (b.dataset.refocus === "ci") { S.ci = S.co = null; } else S.co = null; S.cot = null; renderBook(); }));
  }

  function renderFoot() {
    const f = $("#bookFoot"); if (!f) return;
    const q = currentQuote();
    const left = (t, s) => `<button data-to-guests class="text-left leading-tight min-w-0"><b class="block text-[17px] truncate">${t}</b><span class="block text-xs text-muted underline underline-offset-2 truncate">${s}</span></button>`;
    if (S.step === "form" && q && q.state === "ok") {
      f.innerHTML = left(brl(q.total), `${q.n} noites · ${guestsTxt()}`) + `<button data-submit-foot class="btn-accent !py-3.5 !px-5 shrink-0">Fazer pré-reserva</button>`;
      $("[data-submit-foot]").onclick = () => $("#guestForm") && $("#guestForm").requestSubmit();
    } else if (S.step === "done") {
      f.innerHTML = `<span class="text-sm text-muted">Pré-reserva registrada ✓</span><button data-done-close class="btn-primary !py-3.5 !px-6">Fechar</button>`;
      $("[data-done-close]").onclick = () => { closeModal("book"); resetBooking(); syncBar(); };
      return;
    } else if (q && q.state === "ok") {
      f.innerHTML = left(brl(q.total), `${q.n} noites · ${guestsTxt()}`) + `<button data-confirm2 class="btn-accent !py-3.5 !px-6 shrink-0">${CITIN ? "Continuar" : C.motor === "whatsapp" ? "Solicitar reserva" : "Reservar"}</button>`;
      $("[data-confirm2]").onclick = confirmBooking;
    } else if (q && q.state === "down") {
      f.innerHTML = left(`${q.n} noites`, guestsTxt()) + `<a href="${bookingUrlWa()}" target="_blank" rel="noopener" class="btn-accent !py-3.5 !px-6 shrink-0">Pedir no WhatsApp</a>`;
    } else if (q && q.state === "loading") {
      f.innerHTML = left("Calculando…", `${q.n} noites · ${guestsTxt()}`) + `<button class="btn-accent !py-3.5 !px-6 opacity-40" disabled>Continuar</button>`;
    } else if (q && q.state === "ages") {
      f.innerHTML = left("Idade das crianças", "toque para informar") + `<button class="btn-accent !py-3.5 !px-6 opacity-40" disabled>Continuar</button>`;
    } else if (q) {
      f.innerHTML = left("Datas indisponíveis", "escolha outras datas") + `<button class="btn-accent !py-3.5 !px-6 opacity-40" disabled>Continuar</button>`;
    } else {
      f.innerHTML = left(!S.ci ? "Escolha o check-in" : "Escolha o check-out", guestsTxt()) + `<button class="btn-accent !py-3.5 !px-6 opacity-40" disabled>Continuar</button>`;
    }
    const tg = $("[data-to-guests]"); if (tg) tg.onclick = () => { if (S.step !== "datas") return; $("#guestsBox").scrollIntoView({ behavior: "smooth", block: "center" }); };
  }
  function renderBook() { renderTabs(); renderCal(); renderGuests(); renderSummary(); renderFoot(); syncBar(); }
  $("[data-clear]").onclick = () => { S.ci = S.co = S.hover = null; S.cot = null; renderBook(); };

  // ---------- passos: datas → dados → pronto ----------
  function renderStep() {
    const body = $(".book-body"), st = $("#bookStep");
    if (S.step === "datas") { body.classList.remove("hidden"); st.classList.add("hidden"); st.innerHTML = ""; renderBook(); return; }
    body.classList.add("hidden"); st.classList.remove("hidden"); st.scrollTop = 0;
    if (S.step === "form") renderForm(); else renderDone();
    renderFoot();
  }
  const newIdem = () => "br-" + ((crypto.randomUUID && crypto.randomUUID()) || (Date.now().toString(36) + Math.random().toString(36).slice(2))).replace(/[^A-Za-z0-9_-]/g, "");
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const maskTel = (v) => {
    const d = v.replace(/\D/g, "").slice(0, 11);
    if (v.trim().startsWith("+")) return v;
    return d.length > 10 ? d.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3") : d.length > 6 ? d.replace(/(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3") : d.length > 2 ? d.replace(/(\d{2})(\d+)/, "($1) $2") : d;
  };

  function openForm() { S.step = "form"; if (!S.idem) S.idem = newIdem(); renderStep(); }
  function renderForm(msg) {
    const q = currentQuote(), U = C.unidades[S.unit];
    $("[data-book-title]").textContent = "Seus dados";
    $("[data-book-sub]").textContent = "Falta pouco para garantir suas datas";
    $("#bookStep").innerHTML = `
      <div class="step-wrap">
        <button data-back class="step-back"><span class="ms">arrow_back</span>Alterar datas ou hóspedes</button>
        <div class="step-sum">
          <img src="${imgUrl(DESTAQUE[S.unit][0])}" alt=""/>
          <div class="min-w-0"><b>${U.nome}</b><span>${fmtShort(S.ci)} → ${fmtShort(S.co)} · ${q.n} noites · ${guestsTxt()}</span></div>
          <b class="step-total">${brl(q.total)}</b>
        </div>
        <form id="guestForm" novalidate>
          <label class="fld"><span>Nome completo</span><input name="nome" autocomplete="name" required maxlength="120" value="${esc(S.form.nome)}" placeholder="Como está no documento"/></label>
          <label class="fld"><span>WhatsApp</span><input name="telefone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="20" value="${esc(S.form.telefone)}" placeholder="(48) 99999-9999"/></label>
          <label class="fld"><span>E-mail <small>(opcional)</small></span><input name="email" type="email" inputmode="email" autocomplete="email" maxlength="160" value="${esc(S.form.email)}" placeholder="voce@email.com"/></label>
          <label class="fld"><span>Observações <small>(opcional)</small></span><textarea name="obs" maxlength="500" rows="2" placeholder="Ex.: chegamos à noite, viajamos com pet…">${esc(S.form.obs)}</textarea></label>
          <input name="site" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true"/>
          <div class="step-note"><span class="ms">verified_user</span><p><b>É uma pré-reserva.</b> As datas ficam seguras por até ${prazoH()} horas enquanto a pousada confirma. Você não paga nada agora: o pagamento é combinado direto com a Eliane.</p></div>
          <div id="formMsg">${msg || ""}</div>
          <button class="btn-accent w-full form-submit" type="submit">Fazer pré-reserva · ${brl(q.total)}</button>
        </form>
      </div>`;
    $("[data-back]").onclick = () => { S.step = "datas"; renderStep(); };
    const tel = $("#guestForm [name=telefone]"); tel.oninput = () => (tel.value = maskTel(tel.value));
    $("#guestForm").onsubmit = submitForm;
  }
  const formMsg = (text, kind = "err", withWa = false) => `<div class="form-msg ${kind}"><span class="ms">${kind === "warn" ? "info" : "error"}</span><div><p>${text}</p>${withWa ? `<a href="${bookingUrlWa()}" target="_blank" rel="noopener" class="font-semibold underline">Enviar pelo WhatsApp</a>` : ""}</div></div>`;
  function showFormMsg(text, kind, withWa) { const m = $("#formMsg"); if (m) { m.innerHTML = formMsg(text, kind, withWa); m.scrollIntoView({ behavior: "smooth", block: "center" }); } }

  let sending = false;
  async function submitForm(e) {
    e.preventDefault(); if (sending) return;
    const f = e.target, fd = new FormData(f);
    S.form = { nome: (fd.get("nome") || "").trim(), telefone: (fd.get("telefone") || "").trim(), email: (fd.get("email") || "").trim(), obs: (fd.get("obs") || "").trim() };
    const bad = (name, text) => { showFormMsg(text); const i = f.querySelector(`[name=${name}]`); i.classList.add("bad"); i.focus(); return true; };
    f.querySelectorAll(".bad").forEach((i) => i.classList.remove("bad"));
    if (S.form.nome.length < 3 || !/\s/.test(S.form.nome)) return bad("nome", "Informe seu nome completo.");
    if (S.form.telefone.replace(/\D/g, "").length < 10) return bad("telefone", "Informe um WhatsApp com DDD.");
    if (S.form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(S.form.email)) return bad("email", "Confira o e-mail.");
    const q = S.cot && S.cot.data; if (!q) { S.step = "datas"; return renderStep(); }
    const payload = { idempotencyKey: S.idem, acomodacao: q.acomodacao || ACMS(S.unit)[0], entrada: S.ci, saida: S.co, adultos: S.g.ad, criancas: S.g.ages,
      hospede: { nome: S.form.nome, telefone: S.form.telefone, email: S.form.email || undefined }, observacoes: S.form.obs || undefined,
      totalEsperado: q.total, site: fd.get("site") || undefined };
    sending = true; setBusy(true);
    let r = null;
    for (let tent = 0; tent < 2 && !r; tent++) { // falha de rede: repete com a MESMA chave (não duplica)
      try { r = await api("/reservas", { method: "POST", body: JSON.stringify(payload) }); } catch (err) { await new Promise((ok) => setTimeout(ok, 900)); }
    }
    sending = false; setBusy(false);
    if (!r) return showFormMsg("Sem conexão no momento. Tente de novo: seu pedido não será duplicado.", "err", true);
    if (r.ok) { S.done = r.body.dados; S.step = "done"; CAL[S.unit] = undefined; renderStep(); loadCal(S.unit, true); return; }
    const c = r.body.codigo;
    if (c === "preco_mudou" && r.body.dados && r.body.dados.cotacao) {
      S.cot = { state: "ok", data: r.body.dados.cotacao }; S.idem = newIdem();
      return renderForm(formMsg(`O valor foi atualizado pela pousada para <b>${brl(S.cot.data.total)}</b>. Confira e toque em “Fazer pré-reserva” para confirmar.`, "warn"));
    }
    if (c === "indisponivel") {
      S.co = null; S.cot = null; S.idem = null; S.step = "datas"; CAL[S.unit] = undefined;
      renderStep(); loadCal(S.unit, true);
      return toast("Essas datas acabaram de ser reservadas. Escolha outras, por favor.", 4500);
    }
    if (["regra_estadia", "capacidade", "datas_invalidas", "sem_preco"].includes(c))
      return showFormMsg(esc([r.body.erro, ...(r.body.mensagens || [])].filter(Boolean).join(" ")), "err");
    if (c === "requisicao_invalida") return showFormMsg(esc(r.body.erro || "Confira os dados."), "err");
    if (c === "limite_excedido" || c === "limite_pre_reservas") return showFormMsg("Muitos pedidos neste momento. Tente em alguns minutos ou envie pelo WhatsApp.", "err", true);
    return showFormMsg(esc(r.body.erro || "Não conseguimos registrar agora."), "err", true);
  }
  function setBusy(on) {
    $$(".form-submit, [data-submit-foot]").forEach((b) => { b.disabled = on; b.classList.toggle("opacity-60", on); if (on) { b.dataset.t = b.innerHTML; b.innerHTML = `<span class="spin light"></span>Enviando…`; } else if (b.dataset.t) b.innerHTML = b.dataset.t; });
  }

  function renderDone() {
    const r = S.done, U = C.unidades[S.unit], cod = String(r.id || "").slice(0, 8).toUpperCase();
    const exp = r.expiraEm ? new Date(r.expiraEm).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : null;
    const total = r.valores && r.valores.total;
    $("[data-book-title]").textContent = "Tudo certo!";
    $("[data-book-sub]").textContent = "Sua pré-reserva foi registrada";
    const msg = `Olá, Eliane! Acabei de fazer uma pré-reserva pelo site 😊\n\n🔖 Código: ${cod}\n🏠 ${U.nome}\n📅 ${fmtLong(r.entrada || S.ci)} a ${fmtLong(r.saida || S.co)}\n👥 ${guestsTxt()}${agesTxt()}\n💰 Total: ${brl(total)}\n\nComo faço o pagamento?`;
    $("#bookStep").innerHTML = `
      <div class="done">
        <div class="done-ico"><span class="ms">check</span></div>
        <h3>Pré-reserva feita! 🎉</h3>
        <p>As datas estão seguras${exp ? ` até <b>${exp}</b>` : ""}. A pousada confirma e combina o pagamento com você pelo WhatsApp.</p>
        <div class="done-card">
          <div><span>Código</span><b class="tracking-wider">${cod}</b></div>
          <div><span>Acomodação</span><b>${U.nome}</b></div>
          <div><span>Datas</span><b>${fmtShort(r.entrada || S.ci)} → ${fmtShort(r.saida || S.co)}</b></div>
          <div><span>Hóspedes</span><b>${guestsTxt()}</b></div>
          <div class="tot"><span>Total</span><b>${brl(total)}</b></div>
        </div>
        <a href="${wa(msg)}" target="_blank" rel="noopener" class="done-wa"><span class="ms">chat</span>Falar com a Eliane agora</a>
        <p class="text-xs text-muted mt-3">Guarde o código ${cod}. Se a pousada não confirmar no prazo, as datas voltam a ficar livres.</p>
      </div>`;
  }

  matchMedia("(max-width:640px)").addEventListener("change", () => { if (stack.includes("book") && S.step === "datas") renderCal(); });

  // arrastar para fechar o painel no celular
  (() => {
    const panel = $(".book-panel"), grip = $(".book-grip"); let y0 = null, dy = 0;
    grip.addEventListener("pointerdown", (e) => { y0 = e.clientY; dy = 0; panel.style.transition = "none"; grip.setPointerCapture(e.pointerId); });
    grip.addEventListener("pointermove", (e) => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); panel.style.transform = `translateY(${dy}px)`; });
    const end = () => { if (y0 === null) return; panel.style.transition = ""; panel.style.transform = ""; if (dy > 110) closeModal("book"); y0 = null; };
    grip.addEventListener("pointerup", end); grip.addEventListener("pointercancel", end);
  })();

  // barra do hero + barra mobile
  function syncBar() {
    const ci = $("[data-ci-label]"), co = $("[data-co-label]");
    ci.textContent = S.ci ? fmtShort(S.ci) : "Adicionar data"; ci.classList.toggle("set", !!S.ci);
    co.textContent = S.co ? fmtShort(S.co) : "Adicionar data"; co.classList.toggle("set", !!S.co);
    const gl = $("[data-guests-label]"); gl.textContent = guestsTxt(); gl.classList.add("set");
    $("[data-m-dates]").textContent = S.ci && S.co ? `${fmtShort(S.ci)} → ${fmtShort(S.co)}` : S.ci ? `${fmtShort(S.ci)} → ?` : "Escolha as datas";
    $("[data-m-guests]").textContent = (S.ci && S.co ? `${nightsBetween(S.ci, S.co)} noites · ` : "") + guestsTxt();
    const q = currentQuote();
    if (q && q.state === "ok") {
      $("[data-mbar-price]").textContent = `${brl(q.total)} total`;
      $("[data-mbar-sub]").textContent = `${q.n} noites · ${fmtShort(S.ci)} – ${fmtShort(S.co)}`;
      $("[data-mbar-btn]").textContent = "Reservar";
    } else {
      const ps = Object.keys(FOTOS).map(fromPrice).filter((p) => p != null);
      $("[data-mbar-price]").textContent = ps.length ? `${brl(Math.min(...ps))} /noite` : "Reserve direto";
      $("[data-mbar-sub]").textContent = ps.length ? (C.avaliacao && C.avaliacao.nota ? `a partir de · ★ ${C.avaliacao.nota.toLocaleString("pt-BR")}` : "a partir de") : "sem taxa de plataforma";
      $("[data-mbar-btn]").textContent = "Ver datas";
    }
  }

  // gatilhos
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-open-cal],[data-open-guests],[data-go-book],[data-book-unit],[data-gallery],[data-view]");
    if (!t) return;
    if (t.matches("[data-view]")) { e.preventDefault(); return openViewer(t.dataset.view, t.dataset.id); }
    if (t.matches("[data-gallery]")) { e.stopPropagation(); return openGallery(t.dataset.gallery); }
    if (t.matches("[data-book-unit]")) return openBook({ unit: t.dataset.bookUnit });
    if (t.matches("[data-open-guests]")) { openBook(); return setTimeout(() => $("#guestsBox").scrollIntoView({ behavior: "smooth", block: "center" }), 250); }
    if (t.matches("[data-open-cal]")) return openBook({ focus: t.dataset.openCal || undefined });
    if (t.matches("[data-go-book]")) return openBook();
  });

  // =================================================================
  //  MOTOR DE RESERVA
  // =================================================================
  function bookingUrlWa() {
    const U = C.unidades[S.unit], q = currentQuote();
    return wa(
`Olá! Vim pelo site e quero reservar:

🏠 ${U.nome}
📅 ${S.ci ? fmtLong(S.ci) : "?"} a ${S.co ? fmtLong(S.co) : "?"}${q ? ` (${q.n} noites)` : ""}
👥 ${guestsTxt()}${agesTxt()}${q && q.state === "ok" ? `\n💰 Total: ${brl(q.total)}` : ""}

Está disponível?`);
  }
  function bookingUrl() {
    const U = C.unidades[S.unit];
    switch (C.motor) {
      case "cloudbeds": {
        const rid = U.cloudbedsRid ? `?rid=${U.cloudbedsRid}` : "";
        return `https://${C.cloudbeds.host}/reservation/${C.cloudbeds.codigo}${rid}#checkin=${S.ci}&checkout=${S.co}`;
      }
      case "seazone":
        return `https://seazone.com.br/s/${U.seazone}`; // formato a confirmar com a Seazone
      case "custom":
        return C.customUrl.replace("{checkin}", S.ci).replace("{checkout}", S.co).replace("{adultos}", S.g.ad).replace("{criancas}", S.g.ages.length).replace("{unidade}", S.unit);
      default:
        return bookingUrlWa();
    }
  }
  function confirmBooking() {
    if (CITIN && !citinDown) { const q = currentQuote(); if (q && q.state === "ok") return openForm(); return; }
    window.open(bookingUrl(), "_blank", "noopener");
  }

  // =================================================================
  //  FAQ (respostas EXEMPLO — validar com o anfitrião)
  // =================================================================
  const faq = CT && CT.faq ? CT.faq.map((f) => [f.pergunta, f.resposta]) : [
    ["Como funciona a reserva direta? É seguro?", CITIN
      ? "Você escolhe as datas, vê o valor oficial na hora e faz uma pré-reserva aqui mesmo: as datas ficam seguras enquanto a pousada confirma (em até 24 horas). Você não paga nada no site: a Eliane combina o pagamento com você pelo WhatsApp e envia o comprovante."
      : "Você escolhe as datas aqui, envia o pedido e a Eliane confirma a disponibilidade pelo WhatsApp. Para garantir, pedimos um sinal via Pix ou cartão e enviamos o comprovante de reserva. O restante é pago antes do check-in."],
    ["Qual a política de cancelamento?", "Cancelamento com reembolso integral até 30 dias antes do check-in; 50% de reembolso entre 30 e 7 dias. Menos de 7 dias, o sinal não é devolvido, mas você pode remarcar a estadia (sujeito à disponibilidade)."],
    ["Quais os horários de check-in e check-out?", `Check-in a partir das ${C.checkin} e check-out até as ${C.checkout}. Precisa chegar antes ou sair mais tarde? Fale com a gente — sempre que possível a gente ajusta.`],
    ["Roupa de cama e toalhas estão incluídas?", "Sim. Os apartamentos são entregues com camas feitas, toalhas de banho e itens básicos de cozinha. Só traga as toalhas de praia."],
    ["Cabem 5 pessoas mesmo?", "Sim. Cada apartamento tem 2 quartos e sofá-cama na sala. Bebês (até 2 anos) não contam no limite."],
    ["Tem estacionamento?", "Sim! A Beach Route tem estacionamento para hóspedes — chegue de carro sem preocupação."],
    ["Aceitam pets?", "A confirmar com o anfitrião."],
    ["A que distância fica da praia?", `A ${C.distanciaPraia.toLowerCase()} da praia de Canasvieiras. Mercado, padaria e restaurantes também ficam a poucos minutos.`],
  ];
  $("#faqList").innerHTML = faq.map(([q, a], i) => `<details class="faq" ${i === 0 ? "open" : ""}><summary>${md(fill(q))}<span class="ms">add</span></summary><p>${md(fill(a))}</p></details>`).join("");

  // =================================================================
  //  ANIMAÇÕES DE ENTRADA
  // =================================================================
  const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))), { threshold: 0.1, rootMargin: "0px 0px -40px" });
  $$(".reveal").forEach((el) => io.observe(el));

  READY = true;
  syncBar();
  if (CITIN) { loadCitinBasics(); Object.keys(FOTOS).forEach((u) => loadCal(u)); }
})();
