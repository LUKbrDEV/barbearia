// @ts-nocheck
// Atendente virtual das barbearias (IA).
// deploy: supabase functions deploy chatbot --no-verify-jwt
// Segredos (Edge Functions → Secrets), use UM dos dois:
//   ANTHROPIC_API_KEY  (Claude)   – modelo em IA_MODELO, padrão claude-haiku-5-5
//   GEMINI_API_KEY     (Google)   – modelo em IA_MODELO, padrão gemini-2.5-flash
// Sem nenhuma chave a função responde 503 e o site usa as respostas automáticas.

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SB_KEY = (() => {
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default; if (k) return k; } catch (_) { }
  return Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_ANON_KEY") || "";
})();
const ANTHROPIC = Deno.env.get("ANTHROPIC_API_KEY") ?? "";
const GEMINI = Deno.env.get("GEMINI_API_KEY") ?? "";
const MODELO = Deno.env.get("IA_MODELO") || (ANTHROPIC ? "claude-haiku-5-5" : "gemini-2.5-flash");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// limite simples por IP (por instância): 40 mensagens a cada 10 minutos
const janelas = new Map();
function limite(ip) {
  const agora = Date.now(), j = (janelas.get(ip) || []).filter(t => agora - t < 600000);
  j.push(agora); janelas.set(ip, j);
  if (janelas.size > 5000) janelas.clear();
  return j.length > 40;
}

async function dadosPublicos(slug) {
  const h = { apikey: SB_KEY, "Content-Type": "application/json" };
  if (!SB_KEY.startsWith("sb_")) h.Authorization = "Bearer " + SB_KEY;
  const r = await fetch(SB_URL + "/rest/v1/rpc/dados_publicos", { method: "POST", headers: h, body: JSON.stringify({ p_slug: slug }) });
  if (!r.ok) return null;
  return await r.json();
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const brl = n => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const limpa = (v, n = 300) => String(v ?? "").replace(/[<>]/g, "").slice(0, n);
const diaSemana = ymd => { const [y, m, d] = ymd.split("-").map(Number); return DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; };

function promptSistema(d, ctx) {
  const b = d.b, c = b.config || {}, profs = d.profs || [];
  const servs = (c.servicos || []).map(s => `- ${limpa(s.nome, 60)} (id ${s.id}): ${brl(s.preco)}, ${s.dur} min${s.desc ? ". " + limpa(s.desc, 120) : ""}`).join("\n");
  const hor = [1, 2, 3, 4, 5, 6, 0].map(i => { const h = (c.horarios || {})[i];
    return `- ${DIAS[i]}: ${h && h.aberto ? `${h.abre} às ${h.fecha}${h.almocoIni && h.almocoFim ? ` (pausa ${h.almocoIni}–${h.almocoFim})` : ""}` : "fechado"}`; }).join("\n");
  const equipe = profs.length ? profs.map(p => `- ${limpa(p.nome, 40)} (id ${p.id}): atende ${(p.dias || []).map(i => DIAS[i]).join(", ") || "todos os dias"}`).join("\n") : "- só um barbeiro";
  const pacs = (d.pacotes || []).map(p => `- ${limpa(p.nome, 60)}: ${brl(p.preco)}/mês, ${p.cortes} atendimentos${p.descricao ? ". " + limpa(p.descricao, 120) : ""}`).join("\n");
  const prods = (d.produtos || []).map(p => `- ${limpa(p.nome, 60)}: ${brl(p.preco)}${p.esgotado ? " (esgotado)" : ""}`).join("\n");
  const livres = Object.entries(ctx.livres || {}).map(([dia, hs]) => `- ${dia} (${diaSemana(dia)}): ${hs.join(", ")}`).join("\n");
  return `Você é o atendente virtual da barbearia "${limpa(b.nome, 60)}", conversando com um cliente pelo app de agendamento.
Responda sempre em português do Brasil, de forma curta (1 a 3 frases), simpática e direta, como um bom atendente de barbearia. Sem emojis em excesso. Não use markdown, asteriscos nem listas com marcadores; quebras de linha são permitidas.
Use APENAS as informações abaixo. Se não souber algo (ex.: formas de pagamento não informadas, estacionamento), diga que não tem essa informação e sugira falar com a barbearia pelo WhatsApp${c.whatsapp ? "" : " ou pessoalmente"}.
Nunca invente preços, serviços, barbeiros ou horários. Não fale de assuntos fora da barbearia; se pedirem, volte educadamente ao atendimento.

Hoje é ${ctx.hoje} (${diaSemana(ctx.hoje)}), agora são ${ctx.agora} (horário de Brasília).
${b.status === "bloqueada" ? "A agenda online está PAUSADA: não ofereça agendamento, indique o WhatsApp.\n" : ""}
Serviços:
${servs || "- (nenhum)"}

Horário de funcionamento:
${hor}

Equipe:
${equipe}
${c.endereco ? `\nEndereço: ${limpa(c.endereco, 200)}` : ""}${c.instagram ? `\nInstagram: @${limpa(c.instagram, 40)}` : ""}${c.whatsapp ? "\nWhatsApp: disponível pelo botão “Falar com a barbearia”." : ""}${c.slogan ? `\nApresentação: ${limpa(c.slogan, 100)}` : ""}
${pacs ? `\nPlanos mensais (o cliente assina pelo botão “Quero assinar” na página e paga na barbearia):\n${pacs}` : ""}
${prods ? `\nProdutos à venda na barbearia:\n${prods}` : ""}
${c.chatInfo ? `\nInformações extras passadas pelo dono:\n${limpa(c.chatInfo, 800)}` : ""}

Horários livres nos próximos dias (com qualquer barbeiro, para serviços curtos; serviços longos precisam de horários seguidos livres):
${livres || "- nenhum horário livre encontrado"}
${ctx.nome ? `\nO cliente se chama ${limpa(ctx.nome, 60)}.` : ""}${(ctx.meus || []).length ? `\nHorários que ele já tem marcados: ${ctx.meus.map(m => `${limpa(m.servico, 40)} em ${m.data} às ${m.hora}`).join("; ")}. Para cancelar, ele usa a aba "Meus".` : ""}

AGENDAMENTO: você não confirma nada sozinho. Quando o cliente quiser marcar e você souber pelo menos o serviço, coloque no fim da resposta, numa linha separada, a tag:
<agendar servico="ID_DO_SERVIÇO" barbeiro="ID_DO_BARBEIRO ou vazio" data="AAAA-MM-DD ou vazio" hora="HH:MM ou vazio"/>
Use só ids da lista. Preencha data e hora só se o cliente escolheu (ou aceitou) um horário que está livre. O app mostra os horários e pede o nome para confirmar; então diga algo como "Vou separar esse horário pra você, confira abaixo".
SUGESTÕES: se ajudar, termine com no máximo 3 respostas curtas que o cliente pode tocar, numa linha separada: <botoes>opção 1|opção 2|opção 3</botoes>`;
}

function interpretar(txt) {
  let texto = String(txt || ""), acao = null, botoes = [];
  const ag = texto.match(/<agendar\b([^>]*)\/?>/i);
  if (ag) {
    const at = k => ((ag[1].match(new RegExp(k + '="([^"]*)"', "i")) || [])[1] || "").trim();
    acao = { agendar: { servico_id: at("servico"), prof_id: at("barbeiro") || null, data: at("data") || null, hora: at("hora") || null } };
    texto = texto.replace(ag[0], "");
  }
  const bt = texto.match(/<botoes>([\s\S]*?)<\/botoes>/i);
  if (bt) { botoes = bt[1].split("|").map(s => s.trim()).filter(Boolean).slice(0, 3).map(s => s.slice(0, 40)); texto = texto.replace(bt[0], ""); }
  texto = texto.replace(/<\/?[a-z][^>]*>/gi, "").replace(/\*\*/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return { texto: texto || "Pode repetir, por favor?", botoes, acao };
}

async function perguntarClaude(sistema, msgs) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO, max_tokens: 400, system: sistema, messages: msgs }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "falha na IA (" + r.status + ")");
  return (j.content || []).filter(p => p.type === "text").map(p => p.text).join("\n");
}
async function perguntarGemini(sistema, msgs) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent?key=${GEMINI}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: sistema }] },
      contents: msgs.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: 400, temperature: 0.4 } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "falha na IA (" + r.status + ")");
  return ((((j.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || "").join("\n");
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ erro: "método" }, 405);
  if (!ANTHROPIC && !GEMINI) return resp({ erro: "indisponivel: IA nao configurada" }, 503);
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
  if (limite(ip)) return resp({ erro: "Muitas mensagens seguidas. Espere um pouco." }, 429);
  try {
    const body = await req.json();
    const slug = String(body.slug || "").toLowerCase();
    if (!/^[a-z0-9-]{2,40}$/.test(slug)) return resp({ erro: "barbearia invalida" }, 400);
    const d = await dadosPublicos(slug);
    if (!d || !d.b) return resp({ erro: "barbearia invalida" }, 404);
    if (d.b.config && d.b.config.chat === false) return resp({ erro: "indisponivel" }, 403);

    // contexto vindo do app: só formatos esperados
    const c = body.contexto || {}, ymd = /^\d{4}-\d{2}-\d{2}$/, hm = /^\d{2}:\d{2}$/;
    const hojeBR = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const ctx = {
      hoje: ymd.test(c.hoje) ? c.hoje : hojeBR, agora: hm.test(c.agora) ? c.agora : "",
      livres: Object.fromEntries(Object.entries(c.livres || {}).filter(([k, v]) => ymd.test(k) && Array.isArray(v)).slice(0, 7)
        .map(([k, v]) => [k, v.filter(x => hm.test(x)).slice(0, 30)])),
      nome: typeof c.nome === "string" ? c.nome : "",
      meus: (Array.isArray(c.meus) ? c.meus : []).slice(0, 3).filter(m => m && ymd.test(m.data) && hm.test(m.hora)),
    };

    // histórico: alterna usuário/assistente, começa no usuário, no máximo 12 mensagens de até 600 caracteres
    const msgs = [];
    for (const m of (Array.isArray(body.mensagens) ? body.mensagens : []).slice(-12)) {
      const role = m && m.role === "assistant" ? "assistant" : "user", content = limpa(m && m.content, 600).trim();
      if (!content) continue;
      if (!msgs.length && role === "assistant") continue;
      if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += "\n" + content;
      else msgs.push({ role, content });
    }
    if (!msgs.length || msgs[msgs.length - 1].role !== "user") return resp({ erro: "mensagem vazia" }, 400);

    const sistema = promptSistema(d, ctx);
    const txt = ANTHROPIC ? await perguntarClaude(sistema, msgs) : await perguntarGemini(sistema, msgs);
    return resp(interpretar(txt));
  } catch (e) {
    console.error(e);
    return resp({ erro: "falha: " + (e && e.message || "erro") }, 500);
  }
});
