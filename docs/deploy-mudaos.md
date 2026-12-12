# Deploy do MudaOS Full-Stack no Coolify (Imagem Pré-Compilada)

Para não consumir memória RAM compilando o frontend Vite na VPS, o **GitHub Actions** ([mudaos-docker.yml](../.github/workflows/mudaos-docker.yml)) compila o [Dockerfile.mudaos](../Dockerfile.mudaos) e publica a imagem pronta em:

```text
ghcr.io/rogeriobelmiro/mudaos:latest
```

---

## Configuração no Coolify (Hostinger)

1. No painel do **Coolify**, clique em **+ New Resource** e escolha **Docker Image**.
2. Em **Image**, informe:
   - `ghcr.io/rogeriobelmiro/mudaos:latest`
   *(Se o pacote no GitHub Packages ainda estiver privado, deixe-o como **Public** em `github.com/rogeriobelmiro?tab=packages` → `mudaos` → Package settings → Change visibility, ou autentique o Docker no Coolify com um PAT `read:packages`.)*
3. Configure:
   - **Domains:** `https://mudaos.mudadigital.net` *(DNS tipo A apontando para o IP da VPS)*
   - **Ports Exposes:** `8799`
   - **Healthcheck Path:** `/api/health`
4. Em **Storages (Persistent Storage)**, adicione 1 volume:
   - **Destination Path:** `/data`
5. Em **Environment Variables**, adicione:

```env
PORT=8799
OMB_PORT=8798
OMB_DEV_TRUST_LOCAL_BROWSER=1
MUDAOS_DATA_DIR=/data/.mudaos
MUDAOS_CORS_ORIGIN=https://mudaos.mudadigital.net
DATABASE_URL=postgresql://USUARIO:SENHA@HOST:5432/BANCO
```

6. Clique em **Deploy**. O Coolify apenas baixa a imagem pronta e sobe o sistema em segundos.
