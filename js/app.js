{
  const A = window.Agenda, P = window.PLATAFORMA;
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = n => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const diasTxt = l => { const s = [...new Set(l || [])].sort(); if (!s.length || s.length === 7) return "todos os dias";
    const k = s.join(); if (k === "1,2,3,4,5") return "segunda a sexta"; if (k === "1,2,3,4,5,6") return "segunda a sábado"; if (k === "0,6") return "sábado e domingo";
    return s.map(i => DIAS[i].slice(0, 3).toLowerCase()).join(", "); };
  const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
               set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const fmtData = (s, longo) => A.parseYMD(s).toLocaleDateString("pt-BR", longo ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "2-digit", month: "2-digit" });
  const cap = s => s.replace(/^./, c => c.toUpperCase());
  const durTxt = m => m >= 60 ? Math.floor(m / 60) + "h" + (m % 60 ? String(m % 60).padStart(2, "0") : "") : m + " min";
  const soDig = s => String(s || "").replace(/\D/g, "");
  const wa = (num, txt) => { let n = soDig(num); if (n && n.length <= 11) n = "55" + n; return "https://wa.me/" + n + (txt ? "?text=" + encodeURIComponent(txt) : ""); };
  const slugify = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const hoje = () => A.ymd(new Date());
  const BASE = window.BASE || "/";
  const url = p => p.startsWith("/") ? BASE + p.slice(1) : p;
  const abs = p => location.origin + url(p);
  const dominioRaiz = () => (P.dominioRaiz || location.hostname.replace(/^www\./i, "")).toLowerCase();
  function subdominioSlug() {
    const host = location.hostname.toLowerCase();
    const raiz = dominioRaiz();
    if (!host.endsWith("." + raiz)) return "";
    const sub = host.slice(0, -(raiz.length + 1));
    if (!sub || sub === "www" || sub.includes(".")) return "";
    return sub;
  }
  function linkBarbearia(slug, caminho = "") {
    const s = String(slug || "").trim().toLowerCase();
    const sufixo = caminho ? (caminho.startsWith("/") ? caminho : "/" + caminho) : "";
    return `https://${s}.${dominioRaiz()}${sufixo}`;
  }
  const iniciais = n => String(n || "?").trim().split(/\s+/).slice(0, 2).map(p => p[0]).join("").toUpperCase();

  let toastT;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3000); }
  function modal(html) { $("#modalBox").innerHTML = html; $("#modal").hidden = false; const f = $("#modalBox").querySelector("input,select,button"); return $("#modalBox"); }
  function fecharModal() { $("#modal").hidden = true; $("#modalBox").innerHTML = ""; }
  $("#modal").addEventListener("click", e => { if (e.target.id === "modal" || e.target.closest("[data-fechar]")) fecharModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#modal").hidden) fecharModal(); });

  function baixar(nome, conteudo, tipo) {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo })); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
  }
  function ics(ag, nomeLocal, endereco) {
    const d = ag.data.replace(/-/g, ""), h = ag.hora.replace(":", "") + "00", f = A.toHM(A.toMin(ag.hora) + ag.dur).replace(":", "") + "00";
    baixar("agendamento.ics", ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//LKBarber//PT", "BEGIN:VEVENT", "UID:" + ag.id,
      "DTSTART:" + d + "T" + h, "DTEND:" + d + "T" + f, "SUMMARY:" + ag.servico + " - " + nomeLocal, "LOCATION:" + (endereco || ""),
      "BEGIN:VALARM", "TRIGGER:-PT1H", "ACTION:DISPLAY", "DESCRIPTION:Lembrete", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n"), "text/calendar");
  }
  async function copiar(txt) { try { await navigator.clipboard.writeText(txt); toast("Copiado!"); } catch { toast("Não foi possível copiar. Selecione e copie manualmente."); } }

  const ICON = {
    inicio: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    agendar: '<path d="M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM12 11v6M9 14h6"/>',
    meus: '<path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z"/>',
    info: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/>',
    agenda: '<path d="M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 12h3M8 16h6"/>',
    bloq: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8"/>',
    rel: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    cli: '<path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM22 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8"/>',
    mais: '<path d="M4 6h16M4 12h16M4 18h16"/>'
  };
  function moldura({ marca, marcaHref = "/", acoes = "", tabs = null, ativo = "", rodape = true, logo = null }) {
    $("#topo").innerHTML = `<a class="marca" href="${esc(marcaHref)}" data-link>${logo ? `<img src="${esc(logo)}" alt="" width="30" height="30">` : `<img src="icons/icon-192.png" alt="" width="30" height="30">`}<span>${esc(marca)}</span></a>
      <div class="topo-acoes"><button id="btnInstalar" class="btn-inst" ${promptInst ? "" : "hidden"}>Instalar app</button>${acoes}</div>`;
    $("#btnInstalar").onclick = instalar;
    const tb = $("#tabbar");
    if (tabs) {
      tb.hidden = false; tb.style.gridTemplateColumns = `repeat(${tabs.length},1fr)`;
      tb.innerHTML = tabs.map(t => `<a href="${esc(t.href || "#")}" ${t.href ? "data-link" : ""} data-tab="${t.id}" class="${t.id === ativo ? "ativo" : ""}"><svg viewBox="0 0 24 24">${ICON[t.icon || t.id]}</svg>${esc(t.txt)}</a>`).join("");
    } else { tb.hidden = true; tb.innerHTML = ""; }
    document.body.classList.toggle("com-tabs", !!tabs);
    $("#rodape").hidden = !rodape;
  }
  function rodapeHTML(extra = "") {
    $("#rodape").innerHTML = `${extra}<small class="lukdev">Feito por LukDev</small>`;
  }

  // cor da barbearia: gera uma versão para fundo claro e outra para fundo escuro, com contraste de leitura
  const hexRgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || "").trim()); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const rgbHex = c => "#" + c.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("");
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const contraste = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const mistura = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  function variantesCor(hex) {
    const c = hexRgb(hex); if (!c) return null;
    const BR = [255, 255, 255], ES = [28, 28, 28];
    let cl = c, ce = c;
    for (let t = 0; t <= 1 && contraste(cl, BR) < 4.6; t += .05) cl = mistura(c, [0, 0, 0], t);
    for (let t = 0; t <= 1 && contraste(ce, ES) < 4.6; t += .05) ce = mistura(c, BR, t);
    return { claro: rgbHex(cl), escuro: rgbHex(ce), tintaClaro: rgbHex(mistura(c, BR, .86)), tintaEscuro: rgbHex(mistura(c, [32, 32, 32], .78)), rgb: c.join(",") };
  }
  const VARS_TEMA = ["--verm", "--verm-tx", "--tinta", "--tema-d", "--tema-tinta-d", "--noite"];
  function aplicarTema(hex) {
    const r = document.documentElement, v = hex ? variantesCor(hex) : null;
    VARS_TEMA.forEach(k => r.style.removeProperty(k));
    r.classList.toggle("tema-proprio", !!v);
    if (!v) return;
    r.style.setProperty("--verm", `light-dark(${v.claro},${v.escuro})`);
    r.style.setProperty("--verm-tx", "light-dark(#ffffff,#161616)");
    r.style.setProperty("--tinta", `light-dark(${v.tintaClaro},${v.tintaEscuro})`);
    r.style.setProperty("--tema-d", v.escuro); r.style.setProperty("--tema-tinta-d", v.tintaEscuro);
    r.style.setProperty("--noite", `radial-gradient(70% 90% at 88% 0%,rgba(${v.rgb},.32),transparent 60%),radial-gradient(60% 80% at 0% 100%,rgba(${v.rgb},.16),transparent 62%),#161616`);
  }

  function partes() {
    let cam = decodeURIComponent(location.pathname); if (cam.startsWith(BASE)) cam = "/" + cam.slice(BASE.length);
    const p = cam.split("/").filter(Boolean);
    if (p[0] === "index.html") p.shift();
    const sub = subdominioSlug();
    if (sub) return [sub, ...p];
    return p;
  }
  function go(path, substituir) {
    try { history[substituir ? "replaceState" : "pushState"]({}, "", url(path)); } catch { location.href = url(path); return; }
    rota();
  }
  document.addEventListener("click", e => {
    const a = e.target.closest("a[data-link]");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || a.target === "_blank") return;
    const href = a.dataset.raw || a.getAttribute("href"); if (!href || !href.startsWith("/")) return;
    e.preventDefault(); go(href);
  });
  function ajustarLinks(raiz) {
    if (BASE === "/") return;
    raiz.querySelectorAll('a[href^="/"]:not([data-raw])').forEach(a => { const h = a.getAttribute("href"); a.dataset.raw = h; a.setAttribute("href", url(h)); });
  }
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && ajustarLinks(n.parentNode || n)))).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener("popstate", rota);

  function rota() {
    fecharModal(); window.scrollTo(0, 0); aplicarTema(null);
    if (window.Chat) window.Chat.esconder();
    const sub = subdominioSlug();
    const p = partes(), r = sub ? (p[1] || "") : (p[0] || "");
    if (sub && r === "painel") {
    location.replace(`https://${dominioRaiz()}/painel${location.search}${location.hash}`);
    return;
    }
    document.body.dataset.area = sub ? "cliente" : (r === "painel" ? "painel" : r === "admin" ? "admin" : !r || r === "cadastro" ? "site" : "cliente");
    if (window.Painel) window.Painel.parar && window.Painel.parar();
    if (window.Movimento) window.Movimento.parar();
    if (!window.Store.configurado) return naoConfigurado();
    if (!sub && !r && /access_token=|error_description=/.test(location.hash)) { history.replaceState({}, "", url("/painel") + location.hash); return window.Painel.render(); }
    if (sub) {
      return window.Cliente.render(sub, r || "inicio");
    }
    if (!r) {
      if (standalone()) {
        if (window.Store.logado() && ls.get("bb_ultimo_painel", false)) return go("/painel", true);
        const u = ls.get("bb_ultima", ""); if (u) { location.replace(linkBarbearia(u)); return; }
      }
      return window.Landing.inicio();
    }
    if (r === "cadastro") return window.Landing.cadastro();
    if (r === "painel") return window.Painel.render();
    if (r === "admin") return window.Admin.render();
    if (!P.reservados.includes(r.toLowerCase())) {
      const resto = p.slice(1).join("/");
      location.replace(linkBarbearia(r.toLowerCase(), resto));
      return;
    }
    return window.Cliente.render(r.toLowerCase(), p[1] || "inicio");
  }

  function naoConfigurado() {
    moldura({ marca: P.nome }); rodapeHTML("");
    $("#app").innerHTML = `<div class="form-pag"><h1>Quase lá</h1><p>O ${esc(P.nome)} ainda não está conectado ao banco de dados.</p>
      <p class="sub">Preencha <code>SUPABASE_URL</code> e <code>SUPABASE_PUBLISHABLE_KEY</code> em <code>js/config.js</code>. O passo a passo está no LEIAME.md.</p></div>`;
  }
  const iconesDe = (bid, logo) => logo && logo.v && window.Store.logoURL
    ? { i192: window.Store.logoURL(bid, logo, "icon-192.png"), i512: window.Store.logoURL(bid, logo, "icon-512.png"), mask: window.Store.logoURL(bid, logo, "maskable-512.png") } : null;
  let planosCache = null;
  async function planos(forcar) {
    if (!forcar && planosCache && Date.now() - planosCache.t < 300000) return planosCache.l;
    try { const l = await window.Store.planos(); planosCache = { t: Date.now(), l }; ls.set("lk_planos", l); return l; }
    catch (e) { const c = ls.get("lk_planos", null); if (c) return c; throw e; }
  }

  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  let promptInst = null;
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); promptInst = e; const b = $("#btnInstalar"); if (b) b.hidden = false; });
  async function instalar() { if (!promptInst) return; promptInst.prompt(); await promptInst.userChoice; promptInst = null; const b = $("#btnInstalar"); if (b) b.hidden = true; }
  addEventListener("appinstalled", () => { const b = $("#btnInstalar"); if (b) b.hidden = true; toast("App instalado!"); });
  let manifestURL = null;
  function manifestPara(nome, startPath, icones) {
    const o = location.origin + BASE.slice(0, -1), m = { name: nome, short_name: nome.slice(0, 24), start_url: o + startPath, scope: o + "/", id: o + startPath,
      display: "standalone", orientation: "portrait", background_color: "#f3f3f3", theme_color: "#f3f3f3", lang: "pt-BR",
      icons: icones ? [{ src: icones.i192, sizes: "192x192", type: "image/png" }, { src: icones.i512, sizes: "512x512", type: "image/png" },
        { src: icones.mask, sizes: "512x512", type: "image/png", purpose: "maskable" }]
      : [{ src: o + "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: o + "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: o + "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }] };
    $("link[rel=icon]").href = icones ? icones.i192 : url("/icons/icon-192.png");
    $("link[rel=apple-touch-icon]").href = icones ? icones.i192 : url("/icons/apple-touch-icon.png");
    if (manifestURL) URL.revokeObjectURL(manifestURL);
    manifestURL = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: "application/manifest+json" }));
    $("link[rel=manifest]").href = manifestURL;
    $("meta[name=apple-mobile-web-app-title]").content = nome;
  }
  function manifestPadrao() {
    $("link[rel=manifest]").href = url("/manifest.webmanifest"); $("meta[name=apple-mobile-web-app-title]").content = P.nome;
    $("link[rel=icon]").href = url("/icons/icon-192.png"); $("link[rel=apple-touch-icon]").href = url("/icons/apple-touch-icon.png");
  }
  if ("serviceWorker" in navigator) { try { navigator.serviceWorker.register(url("/sw.js")).catch(() => {}); } catch {} }

  window.UI = { $, esc, money, DIAS, diasTxt, ls, fmtData, cap, durTxt, soDig, wa, slugify, hoje, iniciais, toast, modal, fecharModal, baixar, ics, copiar,
    moldura, rodapeHTML, aplicarTema, variantesCor, go, rota, partes, url, abs, dominioRaiz, subdominioSlug, linkBarbearia, BASE, standalone, manifestPara, manifestPadrao, ICON, planos, iconesDe };
  addEventListener("DOMContentLoaded", rota);
}