# OpenCodeWithVoice (Windows)

Fork OpenCode Desktop cu **Gemini Live voice** integrat, împachetat ca installer Windows.  
Utilizatorul își folosește **propria cheie API Gemini** (nu este inclusă).

> Upstream: [anomalyco/opencode](https://github.com/anomalyco/opencode) (licență AGPL-3.0 păstrată)

## Download (recomandat)

1. Deschide pagina de release-uri:
   - https://github.com/digitalcreationlabeu/opencodewithvoice/releases
2. Descarcă **`opencodewithvoice.exe`** (Assets).
3. Rulează installerul și deschide aplicația.

Dacă release-ul este încă în curs de build, verifică:
- https://github.com/digitalcreationlabeu/opencodewithvoice/actions

## Cum pui cheia Gemini (obligatoriu)

Installerul **NU conține chei API**.

Setează una dintre variabilele de mediu (Windows) înainte să pornești aplicația:

- `GEMINI_API_KEY` (recomandat)
- `GOOGLE_API_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`

Exemplu (PowerShell, temporar în sesiune):
```powershell
$env:GEMINI_API_KEY="CHEIA_TA_AICI"
```

Pentru setare permanentă în Windows: *System Properties → Environment Variables*.

## Build local (dacă vrei să-l construiești singur)

Cerințe: Bun + Node.js (vezi workflow-ul).

```powershell
bun install
cd packages/desktop
bun run build
bunx electron-builder --win --x64 --publish never --config electron-builder.config.ts
```

Output: `packages/desktop/dist/*.exe`

## Build automat pe GitHub

Workflow: `.github/workflows/build-opencodewithvoice-windows.yml`

- rulează manual din Actions (`workflow_dispatch`)
- sau automat la tag `v*`
- publică `opencodewithvoice.exe` ca artifact / asset la release

## Securitate

- Nu comite chei API.
- Nu include chei în issues/log-uri/screenshots.
- Codul voice citește cheia la runtime (env/local storage), nu o hardcodează.

## Licență

AGPL-3.0 (moștenită din OpenCode). Vezi [LICENSE](./LICENSE).
