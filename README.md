# MudaOS — Sistema Operacional Corporativo de IA (SaaS B2B)

O **MudaOS** é um Sistema Operacional de IA multi-empresa desenvolvido em **Next.js (App Router) + TypeScript + Prisma**, onde cada empresa opera em um tenant isolado com:

- **Cadastro de Empresa, Times & Colaboradores (RBAC)** com cotas mensais de créditos.
- **Brain Corporativo em 3 Camadas + Google Drive (BYOS — Estrutura PMARIA)** personalizável por empresa.
- **Chat Multi-Modelo** com menção `@agente`, anexo de `/skill` e inspetor de contexto ativo.
- **Agentes Autônomos (Gerenciados e Personalizados)** com atribuição individual de **LLMs Gratuitas (`0 créditos`: OpenRouter `:free`, Groq Free, Gemini Flash Free, Ollama Local)** e **LLMs Pagas (OpenAI, Anthropic Claude, xAI Grok, Gemini Pro)** + **Fallback Automático** + trava de **Leitura Livre vs. Escrita com Aprovação Humana**.
- **Fluxos de Trabalho, Rotinas & Vigias 24/7** multi-etapas com alertas.
- **Biblioteca Compartilhada da Equipe** (Skills, Habilidades, Playbooks, Templates de Rotinas e Agentes).
- **Apps & Conectores de Terceiros** (Google Drive, Workspace, WhatsApp, Slack, HubSpot, Notion, GitHub, Webhooks e servidores **MCP**).
- **Cofre Criptografado (AES-256-GCM)** por empresa com abertura auditada (*break-glass*) mediante justificativa formal.
- **Auditoria Imutável & Governança de Créditos** com exportação CSV.

---

## Como rodar localmente

```bash
pnpm install
pnpm db:setup
pnpm dev
```

Acesse `http://localhost:3000`.

### Conta Demo pré-populada (`Muda Labs Tecnologia`)
- **E-mail:** `admin@mudalabs.com`
- **Senha:** `mudaos123`
- Você também pode clicar em **Criar MudaOS da Empresa** para provisionar instantaneamente um novo tenant isolado.

### Configurando LLMs Gratuitas e Pagas
1. Acesse **Cofre (AES-256)** no menu lateral.
2. Cadastre chaves de provedores gratuitos (**OpenRouter**, **Groq**, **Google Gemini**, **Ollama Local**) ou pagos (**OpenAI**, **Anthropic**, **xAI Grok**).
3. Sem chaves cadastradas, o **Muda AI Gateway** opera automaticamente em **Modo Demo**, consultando o Brain PMARIA real da empresa para testes completos ponta a ponta.

### PostgreSQL em Produção
O projeto já inclui `docker-compose.yml` com PostgreSQL 16. Para usar PostgreSQL em produção, ajuste `provider = "postgresql"` em `prisma/schema.prisma` e aponte `DATABASE_URL` no `.env`.
