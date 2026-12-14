# Instaladores Desktop do MudaOS (Camada 3 · macOS `.dmg` e Windows `.exe`)

O MudaOS possui empacotamento dedicado com a marca e ícone **M** da Muda Digital em [electron-builder.mudaos.yml](../electron-builder.mudaos.yml) e esteira automatizada no GitHub Actions ([mudaos-desktop.yml](../.github/workflows/mudaos-desktop.yml)).

---

## 1. Como gerar os instaladores com 1 clique (sem gastar RAM da VPS)

1. Acesse **GitHub → `rogeriobelmiro/mudaos` → Actions**.
2. No menu esquerdo, clique em **MudaOS Desktop Installers**.
3. Clique em **Run workflow** (deixe `publish_release` marcado) → **Run workflow**.
4. O GitHub compila em paralelo:
   - **macOS (Apple Silicon `.dmg`)** em runner `macos-14`
   - **Windows 64-bit (`.exe`)** em runner `windows-latest`
5. Ao finalizar, ambos os instaladores aparecem automaticamente na aba **Releases** do repositório e nos botões de download da aba **Agentes Locais** dentro do próprio MudaOS (`MudaOS-mac-arm64.dmg` e `MudaOS-Setup-win-x64.exe`).

*(Também é possível disparar automaticamente criando uma tag `git tag mudaos-v1.0.0 && git push origin mudaos-v1.0.0`.)*

---

## 2. Como gerar localmente (opcional)

- **No Mac:** `pnpm package:mudaos:mac` *(saída em `release/`)*
- **No Windows:** `pnpm package:mudaos:win` *(saída em `release/`)*

---

## 3. Nota sobre assinatura (Apple Developer / Windows SmartScreen)

Enquanto os instaladores não tiverem certificado comercial configurado no GitHub Secrets (`CSC_LINK` / `CSC_KEY_PASSWORD`):
- **macOS:** ao abrir o `.dmg` pela primeira vez, clique com o botão direito no app **MudaOS** → **Abrir** (ou permita em *Ajustes do Sistema → Privacidade e Segurança*).
- **Windows:** na tela do Windows Defender SmartScreen, clique em **Mais informações → Executar assim mesmo**.
