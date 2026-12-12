# Deploy do MudaOS Full-Stack no Coolify (Domínio Único)

O [Dockerfile.mudaos](../Dockerfile.mudaos) gera o frontend estático (`dist/`), sobe o backend Node.js e serve tudo via Caddy (`Caddyfile.mudaos`) na mesma URL (`https://mudaos.mudadigital.net`), sem depender da Vercel nem de subdomínio separado para a API.

---

## Configuração no Coolify (Hostinger)

1. No painel do **Coolify**, clique em **+ New Resource** → repositório Git (`https://github.com/rogeriobelmiro/mudaos`, branch `main`).
2. **Build Pack:** `Dockerfile`
3. **Dockerfile Location:** `/Dockerfile.mudaos`
4. **Domains:** `https://mudaos.mudadigital.net` *(aponte o DNS tipo A de `mudaos.mudadigital.net` para o IP da VPS)*
5. **Ports Exposes:** `8799`
6. **Healthcheck Path:** `/api/health`
7. **Persistent Storage (Volume):**
   - **Destination Path:** `/data` *(persiste `.mudaos/`, tenants, cofres AES-256, PMARIA e uploads entre redeploys)*
8. **Environment Variables:**

```env
PORT=8799
OMB_PORT=8798
OMB_DEV_TRUST_LOCAL_BROWSER=1
MUDAOS_DATA_DIR=/data/.mudaos
MUDAOS_CORS_ORIGIN=https://mudaos.mudadigital.net
DATABASE_URL=postgresql://USUARIO:SENHA@HOST:5432/BANCO
```

9. Clique em **Deploy**.

---

## Opção Alternativa: Docker Compose Manual na VPS

```bash
git clone https://github.com/rogeriobelmiro/mudaos.git
cd mudaos
docker compose -f docker-compose.mudaos.yml up -d --build
```
