// @ts-nocheck
// Avisos no celular (Web Push) e lembrete por WhatsApp (API oficial da Meta).
// deploy: supabase functions deploy notificar --no-verify-jwt
//
// Quem chama:
//   - o banco (gatilho de novo agendamento e o pg_cron dos lembretes), com o cabeçalho x-avisos-token
//   - o painel, com o login do usuário, para mandar um aviso de teste ({ tipo: "teste" })
//
// Segredos (Edge Functions → Secrets):
//   AVISOS_TOKEN          mesmo valor gravado em servidor_config.avisos_token
//   VAPID_PUBLIC_KEY      chave pública VAPID (a mesma do js/config.js)
//   VAPID_PRIVATE_KEY     chave privada VAPID
//   VAPID_CONTATO         ex.: mailto:voce@email.com
//   WHATSAPP_TOKEN        token permanente do app na Meta (lembretes)
//   WHATSAPP_PHONE_ID     "Phone number ID" do número que envia
//   WHATSAPP_MODELO       nome do modelo aprovado (padrão: lembrete_horario)
//   WHATSAPP_IDIOMA       padrão: pt_BR
//   WHATSAPP_VERSAO       versão da Graph API (padrão: v21.0)

const env = k => (typeof Deno !== "undefined" ? Deno.env.get(k) : process.env[k]) ?? "";
const SB_URL = env("SUPABASE_URL");
const SB_KEY = (() => {
  try { const k = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default; if (k) return k; } catch (_) { }
  return env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY") || env("LK_SECRET_KEY");
})();

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const resp = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// ---------- banco ----------
function sbHeaders(extra = {}) {
  const h = { apikey: SB_KEY, "Content-Type": "application/json", ...extra };
  if (!SB_KEY.startsWith("sb_")) h.Authorization = "Bearer " + SB_KEY;
  return h;
}
async function db(path, opt = {}) {
  const r = await fetch(SB_URL + "/rest/v1" + path, { method: opt.method ?? "GET", headers: sbHeaders(opt.headers), body: opt.body ? JSON.stringify(opt.body) : undefined });
  const t = await r.text(); const j = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error((j && (j.message || j.hint)) || "Erro no banco.");
  return j;
}
const q = encodeURIComponent;

// ---------- Web Push (RFC 8291 aes128gcm + VAPID RFC 8292), só com WebCrypto ----------
const enc = new TextEncoder();
const b64u = buf => { let s = ""; new Uint8Array(buf).forEach(c => s += String.fromCharCode(c)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const deB64u = s => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; const b = atob(s); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const junta = (...ps) => { const n = ps.reduce((a, p) => a + p.length, 0), o = new Uint8Array(n); let i = 0; for (const p of ps) { o.set(p, i); i += p.length; } return o; };
async function hkdf(salt, ikm, info, bytes) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}

async function cifrar(payload, p256dh, authSecret, fixos = {}) {
  const uaPub = deB64u(p256dh), auth = deB64u(authSecret);
  const par = fixos.par || await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, par.privateKey, 256));
  const ikm = await hkdf(auth, ecdh, junta(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = fixos.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const chave = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const texto = junta(enc.encode(payload), new Uint8Array([2]));
  const cifra = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, chave, texto));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return junta(salt, rs, new Uint8Array([asPub.length]), asPub, cifra);
}

let vapidChave = null;
async function jwtVapid(aud) {
  const pub = deB64u(env("VAPID_PUBLIC_KEY"));
  if (!vapidChave) vapidChave = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: env("VAPID_PRIVATE_KEY"), x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true },
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const cab = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const corpo = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env("VAPID_CONTATO") || "mailto:suporte@agendalk.shop" })));
  const ass = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, vapidChave, enc.encode(cab + "." + corpo));
  return cab + "." + corpo + "." + b64u(ass);
}

async function enviarPush(insc, dados) {
  const corpo = await cifrar(JSON.stringify(dados), insc.p256dh, insc.auth);
  const aud = new URL(insc.endpoint).origin;
  const r = await fetch(insc.endpoint, {
    method: "POST", body: corpo,
    headers: { "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high",
      Authorization: `vapid t=${await jwtVapid(aud)}, k=${env("VAPID_PUBLIC_KEY")}` },
  });
  if (r.status === 404 || r.status === 410) { await db(`/push_inscricoes?endpoint=eq.${q(insc.endpoint)}`, { method: "DELETE" }).catch(() => {}); return "removida"; }
  if (!r.ok) return "erro " + r.status + " " + (await r.text()).slice(0, 120);
  return "ok";
}

// ---------- textos ----------
const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const hojeBR = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
function quando(data, hora) {
  const h = String(hora).slice(0, 5), hj = hojeBR(), am = new Date(Date.parse(hj + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
  if (data === hj) return "hoje às " + h;
  if (data === am) return "amanhã às " + h;
  const [y, m, d] = data.split("-").map(Number); return `${DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")} às ${h}`;
}

async function avisarNovo(id) {
  const [ag] = await db(`/agendamentos?id=eq.${q(id)}&select=id,barbearia_id,prof_id,data,hora,nome,servico_nome,status`);
  if (!ag || ag.status !== "agendado") return { enviados: 0 };
  const [membros, profs] = await Promise.all([
    db(`/membros?barbearia_id=eq.${q(ag.barbearia_id)}&select=user_id,papel,prof_id`),
    db(`/profissionais?barbearia_id=eq.${q(ag.barbearia_id)}&select=id,nome`)]);
  const alvo = membros.filter(m => m.papel === "dono" || (ag.prof_id && m.prof_id === ag.prof_id)).map(m => m.user_id);
  if (!alvo.length) return { enviados: 0 };
  const inscs = await db(`/push_inscricoes?barbearia_id=eq.${q(ag.barbearia_id)}&user_id=in.(${alvo.map(q).join(",")})&select=endpoint,p256dh,auth`);
  const prof = profs.find(p => p.id === ag.prof_id), varios = profs.length > 1;
  const dados = { title: "Novo agendamento", body: `${ag.nome} · ${ag.servico_nome}\n${quando(ag.data, ag.hora)}${varios && prof ? " com " + prof.nome : ""}`, tag: "ag-" + ag.id, url: "/painel" };
  const res = await Promise.all(inscs.map(i => enviarPush(i, dados).catch(e => "erro " + e.message)));
  return { enviados: res.filter(r => r === "ok").length, res };
}

// ---------- WhatsApp (Cloud API) ----------
const telBR = t => { let d = String(t || "").replace(/\D/g, ""); if (d.startsWith("0")) d = d.replace(/^0+/, ""); if (d.length <= 11) d = "55" + d; return d; };
async function whatsLembrete(l) {
  const versao = env("WHATSAPP_VERSAO") || "v21.0";
  const r = await fetch(`https://graph.facebook.com/${versao}/${env("WHATSAPP_PHONE_ID")}/messages`, {
    method: "POST", headers: { Authorization: "Bearer " + env("WHATSAPP_TOKEN"), "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: telBR(l.telefone), type: "template",
      template: { name: env("WHATSAPP_MODELO") || "lembrete_horario", language: { code: env("WHATSAPP_IDIOMA") || "pt_BR" },
        components: [{ type: "body", parameters: [
          { type: "text", text: String(l.nome).split(" ")[0].slice(0, 40) },
          { type: "text", text: String(l.barbearia).slice(0, 60) },
          { type: "text", text: String(l.hora).slice(0, 5) },
          { type: "text", text: String(l.servico).slice(0, 60) + (l.prof ? " com " + l.prof : "") }] }] },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "WhatsApp " + r.status);
  return "ok";
}
async function enviarLembretes() {
  if (!env("WHATSAPP_TOKEN") || !env("WHATSAPP_PHONE_ID")) return { erro: "WhatsApp não configurado" };
  const l = await db("/rpc/lembretes_devidos", { method: "POST", body: {} });
  const res = [];
  for (const x of l || []) res.push(await whatsLembrete(x).catch(e => (console.error("lembrete", x.id, e.message), "erro " + e.message)));
  return { lembretes: res.length, ok: res.filter(r => r === "ok").length, res };
}

// ---------- teste pelo painel ----------
async function usuario(req) {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt || jwt.startsWith("sb_")) return null;
  const r = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: SB_KEY, Authorization: "Bearer " + jwt } });
  return r.ok ? await r.json() : null;
}
async function teste(user, endpoint) {
  const filtro = `/push_inscricoes?user_id=eq.${q(user.id)}${endpoint ? "&endpoint=eq." + q(endpoint) : ""}&select=endpoint,p256dh,auth`;
  const inscs = await db(filtro);
  if (!inscs.length) return { enviados: 0, erro: "Este aparelho ainda não está inscrito." };
  const res = await Promise.all(inscs.map(i => enviarPush(i, { title: "Avisos ativados", body: "Assim chega cada novo agendamento.", tag: "teste", url: "/painel" }).catch(e => "erro " + e.message)));
  return { enviados: res.filter(r => r === "ok").length, res };
}

async function atender(req) {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ erro: "método" }, 405);
  if (!env("VAPID_PUBLIC_KEY") || !env("VAPID_PRIVATE_KEY")) console.warn("VAPID não configurado: avisos no celular desligados");
  try {
    const body = await req.json().catch(() => ({}));
    const interno = env("AVISOS_TOKEN") && req.headers.get("x-avisos-token") === env("AVISOS_TOKEN");
    if (interno && body.tipo === "novo") return resp(env("VAPID_PRIVATE_KEY") ? await avisarNovo(String(body.id)) : { enviados: 0 });
    if (interno && body.tipo === "lembretes") return resp(await enviarLembretes());
    if (body.tipo === "teste") {
      const u = await usuario(req); if (!u) return resp({ erro: "Entre na sua conta." }, 401);
      if (!env("VAPID_PRIVATE_KEY")) return resp({ erro: "Avisos ainda não configurados no servidor." }, 503);
      return resp(await teste(u, body.endpoint));
    }
    return resp({ erro: "não autorizado" }, 401);
  } catch (e) {
    console.error(e);
    return resp({ erro: e.message || "erro" }, 500);
  }
}

if (typeof Deno !== "undefined") Deno.serve(atender);
export { cifrar, jwtVapid, b64u, deB64u, telBR, quando };
