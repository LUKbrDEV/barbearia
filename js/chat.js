// Atendente virtual da página da barbearia (botão flutuante).
// Agendamento rápido por botões funciona sempre; perguntas livres vão para a IA (função "chatbot" no Supabase)
// e, se ela não estiver configurada ou cair, o atendente responde com as regras locais abaixo.
{
  const U = window.UI, S = window.Store, A = window.Agenda;
  const { esc, money, ls, fmtData, durTxt, wa, DIAS } = U;
  let ctx = null, ajuda = null, iaDesligada = false, ocupado = false;
  const conversas = {}; // por slug: { msgs: [{ de, html, chips }], hist: [{ role, content }], fluxo }

  const ICO_CHAT = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z"/><path d="M8.5 9.5h.01M12 9.5h.01M15.5 9.5h.01"/></svg>`;
  const ICO_X = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
  const ICO_ENVIAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-2.5-6.5z"/></svg>`;

  function montar() {
    if (document.getElementById("chatBtn")) return;
    document.body.insertAdjacentHTML("beforeend", `<button class="chat-btn" id="chatBtn" hidden aria-expanded="false" aria-controls="chatPainel"><span class="chat-btn-ic">${ICO_CHAT}</span><span class="chat-btn-txt">Atendimento</span></button>
      <section class="chat-painel" id="chatPainel" hidden role="dialog" aria-modal="false" aria-labelledby="chatTit">
        <header class="chat-cab"><span class="chat-av" id="chatAv"></span><div><b id="chatTit"></b><small id="chatSub">Responde na hora e marca seu horário</small></div>
          <button class="chat-x" id="chatFechar" aria-label="Fechar atendimento">${ICO_X}</button></header>
        <div class="chat-msgs" id="chatMsgs" aria-live="polite"></div>
        <form class="chat-form" id="chatForm"><label class="sr" for="chatIn">Escreva sua mensagem</label>
          <input id="chatIn" autocomplete="off" maxlength="400" placeholder="Pergunte ou peça um horário"><button class="chat-enviar" aria-label="Enviar">${ICO_ENVIAR}</button></form>
      </section>`);
    const btn = document.getElementById("chatBtn");
    btn.onclick = () => abrir(!painel().hidden ? false : true);
    document.getElementById("chatFechar").onclick = () => abrir(false);
    document.getElementById("chatForm").onsubmit = e => { e.preventDefault(); const i = document.getElementById("chatIn"), t = i.value.trim(); if (!t || ocupado) return; i.value = ""; recebeuTexto(t); };
    document.getElementById("chatMsgs").addEventListener("click", e => {
      const c = e.target.closest("[data-chip]"); if (!c || c.disabled || ocupado) return;
      const ch = (conv().ultChips || [])[+c.dataset.chip]; if (!ch) return;
      eu(ch.txt); desativarChips(); ch.fn();
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !painel().hidden && document.getElementById("modal").hidden) abrir(false); });
  }
  const painel = () => document.getElementById("chatPainel");
  const msgsEl = () => document.getElementById("chatMsgs");
  const conv = () => conversas[ctx.atual.slug];

  function mostrar(atual, aux) {
    montar();
    ctx = { atual, aux };
    const btn = document.getElementById("chatBtn");
    if (atual.cfg.chat === false) { esconder(); return; }
    btn.hidden = false; document.body.classList.add("tem-chat");
    const ic = U.iconesDe(atual.b.id, atual.cfg.logo);
    document.getElementById("chatAv").innerHTML = ic ? `<img src="${esc(ic.i192)}" alt="" width="36" height="36">` : esc(U.iniciais(atual.b.nome));
    document.getElementById("chatTit").textContent = atual.b.nome;
    if (!conversas[atual.slug]) { conversas[atual.slug] = { msgs: [], hist: [], fluxo: null }; }
    desenharTudo();
    if (!ls.get("bb_chat_dica", false)) { btn.classList.add("chat-btn-largo"); clearTimeout(ajuda); ajuda = setTimeout(() => btn.classList.remove("chat-btn-largo"), 7000); }
  }
  function esconder() {
    const b = document.getElementById("chatBtn"); if (!b) return;
    b.hidden = true; painel().hidden = true; document.body.classList.remove("chat-aberto", "tem-chat");
  }
  function abrir(sim) {
    const p = painel(), b = document.getElementById("chatBtn");
    p.hidden = !sim; b.setAttribute("aria-expanded", String(sim)); document.body.classList.toggle("chat-aberto", sim);
    if (!sim) return b.focus();
    ls.set("bb_chat_dica", true); b.classList.remove("chat-btn-largo");
    if (!conv().msgs.length) boasVindas();
    rolar(); if (matchMedia("(pointer:fine)").matches) document.getElementById("chatIn").focus();
  }

  // ---------- mensagens ----------
  function desenharTudo() {
    const c = conv(); if (!c) return;
    msgsEl().innerHTML = c.msgs.map((m, i) => bolha(m, i === c.msgs.length - 1)).join("");
    rolar();
  }
  function bolha(m, ultima) {
    const chips = m.chips && m.chips.length ? `<div class="chat-chips">${m.chips.map((c, i) => `<button type="button" class="chat-chip${c.forte ? " forte" : ""}" data-chip="${i}" ${ultima ? "" : "disabled"}>${esc(c.txt)}</button>`).join("")}</div>` : "";
    return `<div class="chat-m ${m.de}">${m.html ? `<div class="chat-b">${m.html}</div>` : ""}${chips}</div>`;
  }
  function add(m) {
    const c = conv(); c.msgs.push(m); if (c.msgs.length > 60) c.msgs.splice(0, c.msgs.length - 60);
    c.ultChips = m.chips || null;
    msgsEl().querySelectorAll(".chat-chip").forEach(b => b.disabled = true);
    msgsEl().insertAdjacentHTML("beforeend", bolha(m, true)); rolar();
  }
  const eu = txt => { add({ de: "eu", html: esc(txt) }); conv().hist.push({ role: "user", content: txt }); };
  const bot = (html, chips, semHist) => { add({ de: "bot", html, chips }); if (!semHist && html) conv().hist.push({ role: "assistant", content: html.replace(/<br>/g, "\n").replace(/<[^>]+>/g, "") }); };
  const desativarChips = () => { msgsEl().querySelectorAll(".chat-chip").forEach(b => b.disabled = true); conv().ultChips = null; };
  const rolar = () => { const m = msgsEl(); if (m) requestAnimationFrame(() => m.scrollTop = m.scrollHeight); };
  function digitando(sim) {
    ocupado = sim; const ex = msgsEl().querySelector(".chat-dig");
    if (sim && !ex) { msgsEl().insertAdjacentHTML("beforeend", `<div class="chat-m bot chat-dig"><div class="chat-b"><i></i><i></i><i></i></div></div>`); rolar(); }
    if (!sim && ex) ex.remove();
  }

  // ---------- atalhos de informação ----------
  const cfg = () => ctx.atual.cfg, b = () => ctx.atual.b;
  const liberada = () => A.liberada(b(), U.hoje());
  const mapsDe = c => c.mapsUrl || (c.endereco ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(c.endereco) : "");
  function menu() {
    const l = [];
    if (liberada()) l.push({ txt: "Agendar horário", fn: iniciarAgendamento, forte: true });
    l.push({ txt: "Preços", fn: precos }, { txt: "Horário de funcionamento", fn: horarios });
    if (cfg().endereco || cfg().mapsUrl) l.push({ txt: "Endereço", fn: endereco });
    if ((ctx.atual.pacotes || []).length) l.push({ txt: "Planos mensais", fn: planos });
    if (meusProximos().length) l.push({ txt: "Meus horários", fn: meus });
    if (cfg().whatsapp) l.push({ txt: "Falar com a barbearia", fn: whats });
    return l;
  }
  function boasVindas() {
    const nome = ls.get("bb_nome", ""), primeiro = nome ? nome.split(" ")[0] : "";
    bot(`Oi${primeiro ? ", " + esc(primeiro) : ""}! Aqui é o atendimento da ${esc(b().nome)}. ${liberada() ? "Posso marcar seu horário agora ou tirar suas dúvidas." : "A agenda online está pausada, mas posso tirar suas dúvidas."}`, menu(), true);
  }
  const depois = () => menu().slice(0, 4);
  function precos() {
    const l = cfg().servicos.map(s => `<li><span>${esc(s.nome)}<small>${esc(durTxt(s.dur))}</small></span><b>${money(s.preco)}</b></li>`).join("");
    bot(`<ul class="chat-lista">${l}</ul>`, liberada() ? cfg().servicos.slice(0, 4).map(s => ({ txt: "Agendar " + s.nome, fn: () => iniciarAgendamento({ serv: s.id }) })).concat({ txt: "Outra dúvida", fn: () => bot("Pode perguntar.", depois(), true) }) : depois());
  }
  function horarios() {
    const hj = new Date().getDay();
    const l = [1, 2, 3, 4, 5, 6, 0].map(i => { const h = cfg().horarios[i];
      return `<li class="${i === hj ? "hoje" : ""}"><span>${DIAS[i]}</span><b>${h && h.aberto ? esc(h.abre) + " às " + esc(h.fecha) : "Fechado"}</b></li>`; }).join("");
    bot(`<ul class="chat-lista">${l}</ul>`, depois());
  }
  function endereco() {
    const c = cfg(), m = mapsDe(c);
    bot(`${c.endereco ? esc(c.endereco) : "Veja a localização no mapa."}${m ? `<br><a href="${esc(m)}" target="_blank" rel="noopener">Abrir no mapa</a>` : ""}`, depois());
  }
  function planos() {
    const ps = ctx.atual.pacotes || [];
    bot(`<ul class="chat-lista">${ps.map(p => `<li><span>${esc(p.nome)}<small>${p.cortes} ${p.cortes === 1 ? "atendimento" : "atendimentos"} por mês</small></span><b>${money(p.preco)}</b></li>`).join("")}</ul>Para assinar, toque em <b>Quero assinar</b> na página inicial. O pagamento é feito direto na barbearia.`, depois());
  }
  function whats() {
    const c = cfg();
    bot(`Fale direto com a barbearia: <a href="${esc(wa(c.whatsapp, "Olá! Vim pelo app da " + b().nome + "."))}" target="_blank" rel="noopener">abrir o WhatsApp</a>.`, depois());
  }
  const meusProximos = () => { const n = new Date(), ag = U.hoje() + " " + A.toHM(n.getHours() * 60 + n.getMinutes());
    return ls.get("bb_meus", []).filter(m => m.slug === ctx.atual.slug && (m.status || "agendado") === "agendado" && (m.data + " " + m.hora) >= ag).sort((x, y) => (x.data + x.hora).localeCompare(y.data + y.hora)); };
  function meus() {
    const l = meusProximos();
    if (!l.length) return bot("Você não tem horário marcado neste celular.", depois());
    bot(`<ul class="chat-lista">${l.map(m => `<li><span>${esc(m.servico)}<small>${m.prof ? "com " + esc(m.prof) : ""}</small></span><b>${esc(fmtData(m.data))} ${esc(m.hora)}</b></li>`).join("")}</ul>Para cancelar, abra <b>Meus</b> no menu de baixo.`,
      [{ txt: "Abrir meus agendamentos", fn: () => { abrir(false); U.go(ctx.aux.rotaHref("/meus")); } }].concat(depois()));
  }

  // ---------- agendamento rápido ----------
  let ocupadosCache = null;
  async function ocupados(forcar) {
    if (!forcar && ocupadosCache && ocupadosCache.slug === ctx.atual.slug && Date.now() - ocupadosCache.t < 60000) return ocupadosCache.l;
    const h0 = U.hoje(), l = await S.ocupados(ctx.atual.slug, h0, A.addDays(h0, cfg().diasAgenda - 1));
    ocupadosCache = { slug: ctx.atual.slug, t: Date.now(), l }; return l;
  }
  const servDe = id => cfg().servicos.find(s => s.id === id);
  const profDe = id => ctx.atual.profs.find(p => p.id === id);
  function slots(f, data, busy) {
    const s = servDe(f.serv), dur = s ? s.dur : Math.min(...cfg().servicos.map(x => x.dur));
    const r = f.prof ? A.slotsDoDia(cfg(), data, dur, busy, null, profDe(f.prof)) : A.slotsEquipe(cfg(), data, dur, busy, null, ctx.atual.profs);
    return r.fechado ? [] : r.slots.filter(x => x.livre).map(x => x.hora);
  }
  const quando = d => { const r = diaRel(d), l = fmtData(d, true); return r === "hoje" || r === "amanhã" ? r + ", " + l : l; };
  const diaRel = d => d === U.hoje() ? "hoje" : d === A.addDays(U.hoje(), 1) ? "amanhã" : fmtData(d);

  function iniciarAgendamento(pre) {
    if (!liberada()) return bot("A agenda online está pausada agora.", depois());
    conv().fluxo = Object.assign({ serv: null, prof: "", data: null, hora: null }, pre || {});
    passo();
  }
  async function passo() {
    const f = conv().fluxo; if (!f) return;
    if (!f.serv || !servDe(f.serv)) {
      return bot("Qual serviço?", cfg().servicos.map(s => ({ txt: `${s.nome} · ${money(s.preco)}`, fn: () => { f.serv = s.id; passo(); } })));
    }
    if (f.prof == null || (f.prof === "" && ctx.atual.profs.length > 1 && !f.profOk)) {
      if (ctx.atual.profs.length > 1) return bot("Com quem?", [{ txt: "Qualquer um", fn: () => { f.prof = ""; f.profOk = true; passo(); } }]
        .concat(ctx.atual.profs.map(p => ({ txt: p.nome, fn: () => { f.prof = p.id; f.profOk = true; passo(); } }))));
      f.profOk = true;
    }
    if (!f.hora) return escolherHora();
    if (!f.nome) {
      const n = ls.get("bb_nome", "");
      return bot("Em qual nome eu marco?" + (n ? "" : " Escreva aqui embaixo."), n ? [{ txt: "Pode ser " + n, fn: () => { f.nome = n; passo(); } }, { txt: "Outro nome", fn: () => bot("Escreva o nome aqui embaixo.", null, true) }] : null, true);
    }
    if (!f.tel) {
      const t = ls.get("bb_tel", "");
      const msg = `Qual o seu WhatsApp com DDD?${cfg().lembreteWhats ? " Mando um lembrete 15 minutos antes." : ""}${t ? "" : " Escreva aqui embaixo."}`;
      return bot(msg, U.soDig(t).length >= 10 ? [{ txt: "Usar " + t, fn: () => { f.tel = t; passo(); } }, { txt: "Outro número", fn: () => bot("Escreva o número aqui embaixo.", null, true) }] : null, true);
    }
    const s = servDe(f.serv), p = profDe(f.prof);
    bot(`<div class="chat-resumo"><b>${esc(s.nome)}</b><span>${esc(quando(f.data))} às ${esc(f.hora)}</span><span>${p ? "com " + esc(p.nome) : ctx.atual.profs.length > 1 ? "com qualquer barbeiro" : ""}</span><span>${money(s.preco)} · ${esc(durTxt(s.dur))} · em nome de ${esc(f.nome)}</span>${f.tel ? `<span>WhatsApp ${esc(f.tel)}</span>` : ""}</div>`,
      [{ txt: "Confirmar horário", fn: confirmar, forte: true }, { txt: "Trocar horário", fn: () => { f.hora = null; f.data = null; passo(); } }, { txt: "Cancelar", fn: () => { conv().fluxo = null; bot("Tudo bem, não marquei nada.", depois(), true); } }], true);
  }
  async function escolherHora(diaFixo) {
    const f = conv().fluxo; digitando(true);
    let busy; try { busy = await ocupados(); } catch { digitando(false); return bot("Estou sem conexão agora. Tente de novo em instantes.", [{ txt: "Tentar de novo", fn: () => escolherHora(diaFixo) }], true); }
    digitando(false);
    const h0 = U.hoje(), dias = cfg().diasAgenda;
    if (diaFixo) {
      const l = slots(f, diaFixo, busy);
      if (!l.length) return bot(`Não sobrou horário ${esc(diaRel(diaFixo))}.`, [{ txt: "Ver outros dias", fn: () => outrosDias(busy) }], true);
      return bot(`Horários livres ${esc(diaRel(diaFixo))}:`, l.slice(0, 16).map(h => ({ txt: h, fn: () => { f.data = diaFixo; f.hora = h; passo(); } })).concat({ txt: "Outro dia", fn: () => outrosDias(busy) }), true);
    }
    const sug = [];
    for (let i = 0; i < dias && sug.length < 6; i++) { const d = A.addDays(h0, i), l = slots(f, d, busy); l.slice(0, sug.length ? 2 : 4).forEach(h => sug.length < 6 && sug.push({ d, h })); }
    if (!sug.length) return bot("Não encontrei horário livre nos próximos dias.", cfg().whatsapp ? [{ txt: "Falar com a barbearia", fn: whats }] : null, true);
    bot("Os próximos horários livres:", sug.map(x => ({ txt: `${diaRel(x.d)} ${x.h}`, fn: () => { f.data = x.d; f.hora = x.h; passo(); } })).concat({ txt: "Outro dia", fn: () => outrosDias(busy) }), true);
  }
  function outrosDias(busy) {
    const f = conv().fluxo, h0 = U.hoje(), l = [];
    for (let i = 0; i < cfg().diasAgenda && l.length < 10; i++) { const d = A.addDays(h0, i); if (slots(f, d, busy).length) l.push(d); }
    if (!l.length) return bot("Não encontrei dia com horário livre.", depois(), true);
    bot("Qual dia?", l.map(d => ({ txt: diaRel(d) === fmtData(d) ? fmtData(d) : diaRel(d) + " " + fmtData(d).replace(/^.*?,\s*/, ""), fn: () => escolherHora(d) })), true);
  }
  async function confirmar() {
    const f = conv().fluxo, s = servDe(f.serv); digitando(true);
    try {
      const r = await S.agendar(ctx.atual.slug, { servico_id: f.serv, prof_id: f.prof || null, nome: f.nome, telefone: f.tel || "", data: f.data, hora: f.hora });
      const ag = { id: r.id, token: r.token, slug: ctx.atual.slug, data: f.data, hora: f.hora, dur: s.dur, servico: s.nome, servico_id: s.id, preco: s.preco, plano: false, nome: f.nome, prof: r.prof_nome || "", prof_id: f.prof || "" };
      ctx.aux.guardarAgendamento(ag); ocupadosCache = null; conv().fluxo = null; digitando(false);
      bot(`Pronto, está marcado: <b>${esc(s.nome)}</b> ${esc(diaRel(ag.data))} às <b>${esc(ag.hora)}</b>${ag.prof ? " com " + esc(ag.prof) : ""}. Se não puder vir, cancele em <b>Meus</b>.`,
        [{ txt: "Salvar na agenda do celular", fn: () => { U.ics(ag, b().nome, cfg().endereco); bot("Lembrete salvo.", depois(), true); } }, { txt: "Ver meus agendamentos", fn: () => { abrir(false); U.go(ctx.aux.rotaHref("/meus")); } }]);
    } catch (er) {
      digitando(false);
      if (/ocupado/i.test(er.message)) { f.hora = null; f.data = null; ocupadosCache = null; bot("Esse horário acabou de ser ocupado. Escolha outro:", null, true); return escolherHora(); }
      bot(esc(er.message), [{ txt: "Tentar de novo", fn: confirmar }, { txt: "Escolher outro horário", fn: () => { f.hora = null; passo(); } }], true);
    }
  }

  // ---------- texto livre ----------
  const norm = t => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  async function recebeuTexto(t) {
    eu(t); desativarChips();
    const f = conv().fluxo;
    if (f && f.hora && !f.nome) {
      if (t.length < 2 || t.length > 60) return bot("Digite só o seu nome, por favor.", null, true);
      f.nome = t; ls.set("bb_nome", t); return passo();
    }
    if (f && f.nome && !f.tel) {
      if (U.soDig(t).length < 10 || U.soDig(t).length > 13) return bot("Digite o número com DDD, por exemplo 38 99999-0000.", null, true);
      f.tel = t; ls.set("bb_tel", t); return passo();
    }
    if (!iaDesligada) {
      digitando(true);
      try {
        const r = await S.chat(ctx.atual.slug, conv().hist.slice(-12), await contextoIA());
        digitando(false);
        return respostaIA(r);
      } catch (er) { digitando(false); if (er.message !== "offline") iaDesligada = /indisponivel|nao configurad|404|not found/i.test(er.message) || iaDesligada; }
    }
    respostaLocal(t);
  }
  async function contextoIA() {
    const n = new Date(), livres = {};
    try {
      const busy = await ocupados(), h0 = U.hoje();
      for (let i = 0, k = 0; i < cfg().diasAgenda && k < 7; i++) { const d = A.addDays(h0, i), l = slots({ serv: null, prof: "" }, d, busy); if (l.length) { livres[d] = l.slice(0, 24); k++; } }
    } catch {}
    return { hoje: U.hoje(), agora: A.toHM(n.getHours() * 60 + n.getMinutes()), livres, nome: ls.get("bb_nome", ""), meus: meusProximos().slice(0, 3).map(m => ({ data: m.data, hora: m.hora, servico: m.servico })) };
  }
  function respostaIA(r) {
    const chips = (r.botoes || []).slice(0, 5).map(txt => ({ txt, fn: () => recebeuTexto(txt) }));
    const ac = r.acao && r.acao.agendar;
    if (ac && servDe(ac.servico_id) && liberada()) {
      bot(esc(r.texto).replace(/\n/g, "<br>"), null);
      conv().fluxo = { serv: ac.servico_id, prof: profDe(ac.prof_id) ? ac.prof_id : "", profOk: true, data: /^\d{4}-\d{2}-\d{2}$/.test(ac.data || "") ? ac.data : null, hora: null };
      const f = conv().fluxo;
      if (f.data && /^\d{2}:\d{2}$/.test(ac.hora || "")) return ocupados().then(busy => { if (slots(f, f.data, busy).includes(ac.hora)) { f.hora = ac.hora; passo(); } else escolherHora(f.data); }).catch(() => escolherHora());
      return f.data ? escolherHora(f.data) : passo();
    }
    bot(esc(r.texto).replace(/\n/g, "<br>"), chips.length ? chips : null);
  }
  function respostaLocal(t) {
    const n = norm(t), achaServ = cfg().servicos.find(s => n.includes(norm(s.nome)));
    if (/agend|marc|vaga|horario livre|tem horario|encaix|reserv|quero cortar|cortar o cabelo|fazer a barba/.test(n) || (achaServ && /quero|queria|da pra|pode/.test(n)))
      return iniciarAgendamento(achaServ ? { serv: achaServ.id } : null);
    if (/preco|quanto|valor|custa|tabela|cobra/.test(n)) return precos();
    if (/cancel|desmarc|remarc|meu horario|meus horario/.test(n)) return meus();
    if (/endereco|onde fica|localiza|como cheg|mapa|rua/.test(n)) return (cfg().endereco || cfg().mapsUrl) ? endereco() : bot("A barbearia ainda não colocou o endereço aqui.", depois());
    if (/abre|fecha|funciona|horario de|aberto|domingo|sabado|feriado/.test(n)) return horarios();
    if (/plano|mensal|assin|pacote/.test(n) && (ctx.atual.pacotes || []).length) return planos();
    if (/produto|pomada|oleo|vende|bebida/.test(n) && (ctx.atual.produtos || []).length)
      return bot(`<ul class="chat-lista">${ctx.atual.produtos.map(p => `<li><span>${esc(p.nome)}${p.esgotado ? "<small>esgotado</small>" : ""}</span><b>${money(p.preco)}</b></li>`).join("")}</ul>`, depois());
    if (/pix|cartao|dinheiro|pagamento|pagar/.test(n)) return bot("O pagamento é feito na barbearia, depois do atendimento." + (cfg().whatsapp ? " Para confirmar as formas aceitas, fale com eles." : ""), depois());
    if (/whats|falar com|atendente|humano|telefone|contato|ligar/.test(n) && cfg().whatsapp) return whats();
    if (/^(oi|ola|bom dia|boa tarde|boa noite|e ai|opa)\b/.test(n)) return bot("Oi! Como posso ajudar?", menu());
    if (/obrigad|valeu|vlw|show|top/.test(n)) return bot("Por nada! Se precisar, é só chamar.", null);
    bot("Não entendi bem. Posso ajudar com isto:", menu(), true);
  }

  window.Chat = { mostrar, esconder };
}
