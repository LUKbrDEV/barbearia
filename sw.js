// lembrar de mudar a VERSAO quando subir atualização
const VERSAO = "lkbarber-v18";
const ESCOPO = self.registration.scope;
const ARQUIVOS = ["./", "index.html", "css/style.css", "css/site.css", "js/config.js", "js/agenda.js", "js/store.js", "js/app.js", "js/landing.js",
  "js/cliente.js", "js/painel.js", "js/admin.js", "js/movimento.js", "js/chat.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", e => { e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.pathname.includes("/storage/v1/object/public/logos/")) {
    e.respondWith(caches.open(VERSAO).then(c => c.match(req).then(r => r || fetch(req).then(n => { if (n.ok) c.put(req, n.clone()); return n; }))));
    return;
  }
  if (url.hostname.endsWith("supabase.co") || url.pathname.includes("/rest/v1/") || url.pathname.includes("/auth/v1/")) return;
  if (url.hostname.includes("fonts.g") || url.hostname === "cdnjs.cloudflare.com" || url.hostname === "cdn.jsdelivr.net") {
    e.respondWith(caches.open(VERSAO).then(c => c.match(req).then(r => r || fetch(req).then(n => { c.put(req, n.clone()); return n; }))));
    return;
  }
  if (url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req, { cache: "no-cache" }).catch(() => caches.match(ESCOPO + "index.html")));
    return;
  }
  e.respondWith(fetch(req, { cache: "no-cache" }).then(n => { if (n.ok) { const cp = n.clone(); caches.open(VERSAO).then(c => c.put(req, cp)); } return n; })
    .catch(() => caches.match(req, { ignoreSearch: true })));
});
// aviso enviado pelo servidor (função "notificar")
self.addEventListener("push", e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "LKBarber", {
    body: d.body || "", tag: d.tag || undefined, renotify: !!d.tag, icon: ESCOPO + "icons/icon-192.png", badge: ESCOPO + "icons/icon-192.png",
    vibrate: [120, 60, 120], data: { url: d.url || "/painel" }
  }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const alvo = new URL(((e.notification.data && e.notification.data.url) || "/painel").replace(/^\//, ""), ESCOPO).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => {
    const ja = cs.find(c => c.url.startsWith(ESCOPO) && c.url.includes("/painel"));
    if (ja) { ja.focus(); return ja.navigate ? ja.navigate(alvo).catch(() => {}) : null; }
    return self.clients.openWindow(alvo);
  }));
});
