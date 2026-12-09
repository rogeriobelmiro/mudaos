# Deploy do Backend MudaOS 24h + Conexão com Vercel

A **Vercel** hospeda o frontend estático (`dist/`). Para que login, captcha, agentes, PMARIA, CRM e banco de dados funcionem em produção (`mudaos.mudadigital.com.br`), o backend Node.js precisa rodar 24h em um servidor compatível com Docker.

---

## Opção A: Railway (Mais rápido)

1. Crie uma conta em [railway.app](https://railway.app) e clique em **New Project → Deploy from GitHub repo** (`rogeriobelmiro/mudaos`).
2. O Railway detecta automaticamente o `railway.json` e o `Dockerfile.mudaos`.
3. Adicione um serviço **PostgreSQL** no mesmo projeto e garanta que a variável `DATABASE_URL` esteja conectada ao serviço do MudaOS.
4. Adicione um **Volume** montado em `/data` para persistir `.mudaos/` (tenants, PMARIA, cofre e uploads).
5. Em **Settings → Networking**, clique em **Generate Domain** (ex: `https://mudaos-api.up.railway.app`).

---

## Opção B: Render

1. No painel do [render.com](https://render.com), clique em **New → Blueprint** e conecte o repositório `rogeriobelmiro/mudaos`.
2. O Render lerá automaticamente o `render.yaml` (cria o serviço `mudaos-api` com disco em `/data` + banco PostgreSQL `mudaos-db`).
3. Copie a URL gerada do serviço (ex: `https://mudaos-api.onrender.com`).

---

## Opção C: VPS Própria (Docker Compose + Postgres)

No seu servidor Linux (Ubuntu/Debian com Docker instalado):

```bash
git clone https://github.com/rogeriobelmiro/mudaos.git
cd mudaos
docker compose -f docker-compose.mudaos.yml up -d --build
```

O servidor ficará disponível na porta `8799` (ex: use Nginx/Caddy/Cloudflare na frente com HTTPS apontando para `http://127.0.0.1:8799`, ex: `https://api.mudadigital.com.br`).

---

## Passo Final na Vercel (Conectar Frontend → Backend)

1. No painel da **Vercel**, abra o projeto **mudaos** → **Settings → Environment Variables**.
2. Adicione a variável:
   - **Name:** `VITE_API_BASE_URL`
   - **Value:** `https://SUA-URL-DO-BACKEND` (sem barra no final, ex: `https://api.mudadigital.com.br`)
3. Faça um **Redeploy** na Vercel.

Pronto: a interface na Vercel passará a enviar todas as requisições `/api/*` diretamente para o seu servidor backend 24h.
