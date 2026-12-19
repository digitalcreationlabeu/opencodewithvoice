# OpenCodeWithVoice (Windows)

Fork OpenCode (desktop) cu suport voice Gemini Live integrat în aplicație.

## Ce include
- OpenCode Desktop (bază open source, upstream: `anomalyco/opencode`)
- Integrare voice/Gemini Live în desktop (buton/flow voice în UI)
- Build Windows (installer `.exe`)

## Descărcare
- Cea mai simplă: descarcă `opencodewithvoice.exe` din **GitHub Releases** (Assets).
- Alternativ: din **GitHub Actions** (artifact `opencodewithvoice-windows`).

## Instalare
1. Rulează `opencodewithvoice.exe`
2. Deschide aplicația
3. Configurează propria cheie Gemini (nu este inclusă în installer)

## Cheie Gemini (obligatoriu să o pui tu)
Installerul **nu conține chei API**.

Poți seta cheia prin variabile de mediu:
- `GEMINI_API_KEY` (recomandat)
- `GOOGLE_API_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`

Sau prin configurarea locală folosită de integrarea voice (fără a comite chei în repo).

## Build local (Windows)
```powershell
bun install
cd packages/desktop
bun run build
bunx electron-builder --win --x64 --publish never --config electron-builder.config.ts
```

Workflow GitHub: `.github/workflows/build-opencodewithvoice-windows.yml` (generează `opencodewithvoice.exe`).

## Securitate
- Nu include chei API în cod, în workflow, sau în release.
- Verifică înainte de push că nu ai fișiere locale cu secrete.

## Licență
Acest proiect păstrează licența upstream (AGPL-3.0). Vezi `LICENSE`. 

## Autor / repo
- GitHub: `digitalcreationlabeu/opencodewithvoice` (recomandat)
- Upstream: https://github.com/anomalyco/opencode
