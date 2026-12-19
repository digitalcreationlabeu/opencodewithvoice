# OpenCodeWithVoice (Windows)

An OpenCode Desktop fork with built-in **Gemini Live voice**, packaged as a Windows installer.  
Use **your own Gemini API key** (no key is included).

> Upstream: [anomalyco/opencode](https://github.com/anomalyco/opencode) (AGPL-3.0 license retained)

## Download (recommended)

1. Open Releases:
   - https://github.com/digitalcreationlabeu/opencodewithvoice/releases
2. Download **`opencodewithvoice.exe`** from Assets.
3. Run the installer and open the app.

If the release build is still running, check:
- https://github.com/digitalcreationlabeu/opencodewithvoice/actions

## Set your Gemini API key (required)

The installer **does NOT include any API key**.

Set one of these environment variables before launching the app:

- `GEMINI_API_KEY` (recommended)
- `GOOGLE_API_KEY`
- `GOOGLE_GENERATIVE_AI_API_KEY`

PowerShell example (current session only):
```powershell
$env:GEMINI_API_KEY="YOUR_KEY_HERE"
```

For a permanent Windows setting: *System Properties → Environment Variables*.

## Build locally (optional)

Requirements: Bun + Node.js (see workflow).

```powershell
bun install
cd packages/desktop
bun run build
bunx electron-builder --win --x64 --publish never --config electron-builder.config.ts
```

Output: `packages/desktop/dist/*.exe`

## GitHub build

Workflow: `.github/workflows/build-opencodewithvoice-windows.yml`

- manual run from Actions (`workflow_dispatch`)
- or automatic on `v*` tags
- publishes `opencodewithvoice.exe` as a build artifact / release asset

## Security

- Do not commit API keys.
- Do not share keys in issues, logs, or screenshots.
- The voice integration reads the key at runtime (env/local storage), not hardcoded.

## License

AGPL-3.0 (inherited from OpenCode). See [LICENSE](./LICENSE).
