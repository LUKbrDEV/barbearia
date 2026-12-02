# LKBarber — agenda online para barbearias (PWA + assinatura)

HTML, CSS e JavaScript puro, sem build. Um único código atende todas as barbearias assinantes.
Banco, login e arquivos no **Supabase**; cobrança recorrente no **Asaas**.

## Endereços

| Caminho | Quem usa | O que é |
|---|---|---|
| `/` | Donos de barbearia | Site de vendas com os planos (vêm do banco) |
| `/cadastro` | Dono novo | Cria conta + barbearia (14 dias grátis) |
| `/cadastro?convite=CODIGO` | Barbeiro convidado | Cria a senha e já entra vendo só a agenda dele |
| `/nome-da-barbearia` | Cliente final | Agenda sem login (`/agendar`, `/meus`, `/info`) |
| `/painel` | Dono e barbeiro | Mesmo login; o menu muda pelo papel |
| `/admin` | Você | Barbearias, cobrança, preços dos planos |

---

## Configuração (uma vez só, ~30 minutos)

### 1. Supabase (banco e login)
1. Crie um projeto em **supabase.com** (região São Paulo).
2. **SQL Editor** → cole todo o `supabase/schema.sql` → **Run**. Pode rodar de novo quando eu atualizar o arquivo; ele não apaga dados.
3. **Project Settings → API Keys**: copie a **Project URL** e a **chave publicável** (`sb_publishable_...`) para `js/config.js`.
   *Nunca* coloque no site a chave secreta (`sb_secret_...`) nem a `service_role`.
4. **Authentication → URL Configuration**:
   - Site URL: `https://lukbrdev.github.io/barbearia/` (ou seu domínio)
   - Redirect URLs: adicione `https://lukbrdev.github.io/barbearia/painel`
   (é para onde voltam os links de "confirmar e-mail" e "esqueci a senha").
5. **Authentication → Sign In / Providers → Email**: cadastro de usuários **ligado**. "Confirm email" pode ficar ligado: o dono confirma pelo e-mail e entra direto.
6. Cadastre-se no próprio site (`/cadastro`) e torne-se super admin no SQL Editor:
   ```sql
   insert into plataforma_admins (user_id) select id from auth.users where email = 'SEU-EMAIL';
   ```
   Depois disso `/admin` abre para você. (Sua barbearia de teste pode ficar; ou apague em Table Editor → barbearias.)

### 2. Asaas (cobrança) — comece no Sandbox
1. Crie uma conta de testes em **sandbox.asaas.com**.
2. **Integrações → Chaves de API** → gere a chave (`$aact_...`).
3. Gere um token aleatório para o webhook, com 32 caracteres ou mais (exemplo no PowerShell):
   `-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | % {[char]$_})`

### 3. Funções de servidor (Edge Functions)
São 2: `assinatura` (o painel pede cobrança) e `asaas-webhook` (o Asaas avisa pagamentos).

**Pelo navegador (mais fácil):** Supabase → **Edge Functions → Deploy a new function → Via Editor**
- Nome `assinatura` → cole `supabase/functions/assinatura/index.ts` → Deploy.
- Nome `asaas-webhook` → cole `supabase/functions/asaas-webhook/index.ts` → Deploy.
- Em cada função, abra **Details/Settings** e **desligue "Verify JWT"** (o login é conferido dentro da função; o Asaas não manda login).

**Ou pelo terminal**, na pasta do projeto:
```powershell
npx supabase login
npx supabase init            # só na primeira vez (responda "n" às perguntas)
npx supabase link --project-ref SEU_PROJECT_REF
npx supabase functions deploy assinatura --no-verify-jwt
npx supabase functions deploy asaas-webhook --no-verify-jwt
```

**Segredos:** Edge Functions → **Secrets** → adicione:
| Nome | Valor |
|---|---|
| `ASAAS_API_KEY` | a chave do Asaas (`$aact_...`) |
| `ASAAS_URL` | `https://api-sandbox.asaas.com/v3` (no Sandbox) |
| `ASAAS_WEBHOOK_TOKEN` | o token de 32+ caracteres do passo 2.3 |

> No PowerShell, a chave começa com `$`: use **aspas simples** se for pelo terminal:
> `npx supabase secrets set 'ASAAS_API_KEY=$aact_...'`

### 4. Webhook no Asaas
Asaas → **Integrações → Webhooks → Adicionar**:
- URL: `https://SEU-PROJETO.supabase.co/functions/v1/asaas-webhook`
- Token de autenticação: o mesmo `ASAAS_WEBHOOK_TOKEN`
- Tipo de envio: **sequencial**
- Eventos: `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `PAYMENT_DELETED`,
  `PAYMENT_CHARGEBACK_REQUESTED`, `SUBSCRIPTION_DELETED`, `SUBSCRIPTION_INACTIVATED`

### 5. Testar a cobrança
Entre como dono → Mais → **Assinatura** → escolha plano, cartão, CPF de teste → "Ir para o pagamento".
No Sandbox use os cartões de teste do Asaas. Em segundos a assinatura muda para **Ativa** (webhook).
Em Supabase → Edge Functions → asaas-webhook → **Logs** você vê cada evento.

### 6. Produção
Com a conta Asaas de produção aprovada: gere a chave de produção, troque `ASAAS_API_KEY` e
`ASAAS_URL=https://api.asaas.com/v3`, e crie o mesmo webhook na conta de produção.

---

## Como a assinatura funciona
- Barbearia nova: **14 dias grátis** no plano Solo.
- O dono assina pelo painel (cartão com cobrança automática, Pix ou boleto). O pagamento acontece na
  **página segura do Asaas**: o LKBarber nunca vê dados de cartão. O CPF/CNPJ vai só para o Asaas.
- A 1ª mensalidade vence no fim do teste. Se pagar antes (o cartão é cobrado na hora), os dias de teste não se perdem.
- Cada pagamento confirmado soma **1 mês** (o "confirmado" e o "recebido" da mesma cobrança contam uma vez só; estorno tira o mês).
- Atrasou: **3 dias de carência** com aviso no painel; depois a agenda online pausa (o painel continua acessível).
- Trocar de plano: vale para as faturas em aberto e as próximas. Não deixa escolher plano menor que a equipe ativa.
- Cancelar: sem novas cobranças; a agenda funciona até o fim do período pago.
- **Preços**: em `/admin → Preços dos planos` (valem para novas assinaturas e trocas; quem já assina mantém o valor).
- Exceções manuais em `/admin`: "Ativar +30 dias", "Teste +7 dias", bloquear/desbloquear.

## Página de vendas, prévia de links e páginas legais
- O conteúdo da página de vendas está escrito no `index.html` (o Google e a prévia do WhatsApp leem sem JavaScript).
  Para mudar textos, edite lá e **copie o `index.html` para o `404.html`**.
- Prévia de link (WhatsApp/Instagram/Facebook): tags `og:` no `index.html`, imagem `img/og.png` (1200×630).
  Se mudar de domínio, troque `https://lukbrdev.github.io/barbearia/` nas tags `og:url`, `og:image`, `twitter:image` e `canonical`.
- Telas do app em `img/tela-*.webp/.jpg` (capturas reais com dados ilustrativos).
- **Barbearia de exemplo:** cadastre uma barbearia com o endereço `demo` (é o `demoSlug` do `config.js`), configure serviços,
  logo e alguns horários. O link "Ver uma barbearia de exemplo" aparece sozinho no site quando ela existe.
- **Termos de Uso** (`/termos/`) e **Política de Privacidade** (`/privacidade/`): preencha `responsavel`, `documento`,
  `email` e `foro` no `config.js`. São um ponto de partida alinhado ao que o app faz; vale revisar com um advogado.

## Atendente virtual (chatbot com IA)

Cada barbearia ganha um botão **Atendimento** na página do cliente. Ele faz agendamento rápido por botões
(serviço → barbeiro → horário → nome → confirmar) e responde preço, horário, endereço, planos e produtos.
O dono liga/desliga e escreve informações extras em **Mais → Cor do tema e atendente virtual**.

Sem IA configurada, o atendente já funciona com respostas automáticas. Para ele entender perguntas livres
("tem horário amanhã de manhã com o Léo?"), publique a função `chatbot`:

- Supabase → **Edge Functions → Deploy a new function → Via Editor** → nome `chatbot` → cole `supabase/functions/chatbot/index.ts` → Deploy → desligue **Verify JWT**.
  Ou: `npx supabase functions deploy chatbot --no-verify-jwt`
- **Secrets**: adicione UMA das chaves:
  | Nome | Valor |
  |---|---|
  | `ANTHROPIC_API_KEY` | chave da Anthropic (console.anthropic.com), usa o Claude |
  | `GEMINI_API_KEY` | chave do Google AI Studio (tem cota grátis), usa o Gemini |
  | `IA_MODELO` | opcional: troca o modelo (padrão `claude-haiku-5-5` ou `gemini-2.5-flash`) |

A IA nunca grava nada sozinha: ela sugere o horário e o cliente confirma pelo app, que usa a mesma
função `agendar` do banco (com as mesmas travas de horário ocupado). Limite de 40 mensagens a cada 10 min por IP.

## Avisos e lembretes

Três coisas, todas no painel em **Mais → Avisos no celular e lembretes**:

1. **Aviso no celular do barbeiro** a cada agendamento feito pelo cliente (Web Push). Chega no dono e no barbeiro escolhido, mesmo com o app fechado. Cada pessoa ativa no próprio aparelho. No iPhone só funciona com o app instalado na tela inicial (iOS 16.4+).
2. **Mensagem de WhatsApp para o cliente** a partir da marcação: no detalhe do agendamento (e no card do próximo cliente) há modelos prontos (confirmar, lembrete, atraso, remarcar, agradecer, livre) que abrem o WhatsApp do barbeiro com o texto pronto.
3. **Lembrete automático 15 min antes** pelo WhatsApp, enviado pelo número oficial do LKBarber (API da Meta). Cada barbearia liga ou desliga. O WhatsApp do cliente é obrigatório ao agendar (o banco recusa agendamento sem número válido).

### Configuração (uma vez)

**a) Chaves VAPID (avisos no celular).** No PowerShell, na pasta do projeto:
```powershell
npx web-push generate-vapid-keys
```
- A **Public Key** vai em `js/config.js` → `VAPID_PUBLIC_KEY`.
- As duas vão nos Secrets do Supabase: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_CONTATO` (ex.: `mailto:seu@email.com`).

**b) Token interno** (o banco usa para chamar a função): gere 40 caracteres aleatórios, como no passo 2.3, e grave como Secret `AVISOS_TOKEN`.

**c) Função `notificar`:** publique `supabase/functions/notificar/index.ts` com o nome `notificar` e **Verify JWT desligado**
(ou `npx supabase functions deploy notificar --no-verify-jwt`).

**d) Banco:** rode o `supabase/schema.sql` de novo (ele liga `pg_net` e `pg_cron`, cria a tabela de inscrições e agenda a checagem de lembretes a cada minuto). Depois, no SQL Editor:
```sql
insert into servidor_config (chave, valor) values
  ('functions_url', 'https://SEU-PROJETO.supabase.co/functions/v1'),
  ('avisos_token',  'O-MESMO-AVISOS_TOKEN')
on conflict (chave) do update set valor = excluded.valor;
```
Se o `pg_net` ou o `pg_cron` não ligarem pelo SQL, ative em **Database → Extensions** e rode o schema de novo.

**e) WhatsApp oficial (lembretes):**
1. Em **developers.facebook.com** crie um app do tipo *Business* e adicione o produto **WhatsApp**. Cadastre e verifique o número que vai enviar.
2. Em **WhatsApp Manager → Modelos de mensagem**, crie um modelo:
   - Nome: `lembrete_horario` · Categoria: **Utilidade** · Idioma: **Português (BR)**
   - Corpo: `Olá, {{1}}! Passando para lembrar do seu horário na {{2}} hoje às {{3}} ({{4}}). Se não puder vir, avise a barbearia. Até já!`
   - Exemplos: `João`, `Barbearia Navalha`, `15:00`, `Corte`
3. Crie um **usuário do sistema** no Business Manager com acesso ao app e gere um **token permanente** com `whatsapp_business_messaging`.
4. Secrets do Supabase:
   | Nome | Valor |
   |---|---|
   | `WHATSAPP_TOKEN` | token permanente |
   | `WHATSAPP_PHONE_ID` | "Phone number ID" (não é o número) |
   | `WHATSAPP_MODELO` | opcional, padrão `lembrete_horario` |
   | `WHATSAPP_VERSAO` | opcional, padrão `v21.0` |

Custo: a Meta cobra cada mensagem de modelo de **Utilidade** (centavos no Brasil); a conta é sua, da plataforma.
O lembrete só sai para agendamentos marcados com mais de 20 min de antecedência e nunca repete.

**Testar:** no painel, ative os avisos e toque em **Enviar aviso de teste**. Para o lembrete, marque um horário daqui a ~30 min com o seu número e espere.
Os registros ficam em Edge Functions → `notificar` → Logs.

## Cor do tema e fotos dos serviços

- **Cor**: o dono escolhe em **Mais → Cor do tema e atendente virtual**. Fica em `config.cor`; o app gera um tom
  para fundo claro e outro para fundo escuro, com contraste de leitura. Vale na página do cliente e no painel.
- **Fotos**: até 6 por serviço (`config.servicos[].fotos = [{k, v}]`, arquivos `serv-ID-K.webp` no bucket `logos`).
  A foto única antiga (`foto`) continua funcionando e vira a primeira da lista quando o dono edita.

## Ícone de cada barbearia
Dono → Mais → **Ícone, dados, link e QR Code** → Enviar ícone. O app recorta e gera 3 PNGs (512, 192 e
"maskable" para Android) e salva no Storage (bucket `logos`, criado pelo `schema.sql`). O ícone aparece no
topo, na página da barbearia e no **app instalado pelo cliente**. Só o dono grava na pasta da barbearia dele.

## Hospedar
- **GitHub Pages:** `404.html` e `.nojekyll` inclusos. O app detecta `usuario.github.io/barbearia/` sozinho.
  Repositório com outro nome? Troque `REPO = "barbearia"` no topo do `index.html` **e** do `404.html`.
- **Vercel / Netlify / Cloudflare Pages:** `vercel.json` e `_redirects` inclusos.
- **No PC:** `npx serve -s .` (abrir o `index.html` direto não funciona).
- A cada atualização: troque `VERSAO` em `sw.js`. Se mudar o `index.html`, copie para o `404.html`.

## Estrutura
```
index.html / 404.html        casca do app
css/style.css                visual (claro/escuro automático, mobile first)
js/config.js                 conexão Supabase, nome e WhatsApp de suporte, padrão de barbearia nova
js/agenda.js                 horários livres por barbeiro e status da assinatura (carência)
js/store.js                  Supabase: REST, login, Storage (ícones), função de assinatura
js/app.js                    roteador por caminho, utilidades, PWA e ícones por barbearia
js/landing.js                site de vendas e cadastros
js/cliente.js                página pública da barbearia
js/painel.js                 painel do dono e do barbeiro (horários, assinatura, ícone…)
js/admin.js                  super admin
termos/, privacidade/        páginas legais (HTML estático)
img/                         imagem de prévia (og.png) e telas do app
supabase/schema.sql          tabelas, RLS, planos, cobrança, Storage
supabase/functions/          Edge Functions: assinatura e asaas-webhook
sw.js, manifest.webmanifest, icons/, vercel.json, _redirects
```
