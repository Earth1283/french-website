# Build, deploy, PWA, desktop

## Deploy = push to `main`

`.github/workflows/deploy.yml` runs `npm ci && npm run build` on every push to `main` and force-pushes `dist/` to `gh-pages` (served at `https://earth1283.github.io/french-website/`). A `test` job (typecheck, frontend tests, server build and tests, and Chromium tests on Node 22) must pass first, and the same job runs on pull requests without deploying. There is no `npm run deploy` script.

`VITE_UNSPLASH_ACCESS_KEY` comes from a repo secret, and is optional because backdrops fall back to gradients. Any `VITE_*` var is baked into the public bundle, so never put a secret behind that prefix.

## Base path and offline startup

Set `SITE_BASE_PATH` for web builds and previews served beneath a directory. The Pages workflow sets it to `/french-website/`. HTML links and worker registration read the Vite base, and the manifest and service worker resolve assets relative to their own location. Tauri uses the root.

The build emits `sw.js` from `service-worker.js` and the generated bundle. It precaches the HTML shell and the scripts and styles required by the landing and Learn routes. It caches additional same-origin assets when requested. A new build gets a new cache. The manifest’s installation icons and dashboard screenshot live in `public/`. Set `SITE_ORIGIN` to emit absolute canonical and social preview URLs.

## Boot screen

`index.html` reads the persisted dark mode and accent before React renders. React calls `window.__bootReady()` to dismiss the boot screen once the shell mounts.

## Vite config oddities

- `server.allowedHosts: ['mc5.leapmotorintl.com']` is the owner's remote dev host. Leave it alone.
- `strictPort: true` on 5173 exists because Tauri's dev webview points at that exact port. If 5173 is busy, `npm run dev` fails instead of moving.
- Route imports keep charts out of the entry bundle. The landing recommendation and reading chapters each load separately.

## Committed build artefacts

`tsconfig.app.tsbuildinfo` and `tsconfig.node.tsbuildinfo` are **tracked in git**. Any `tsc -b` or `npm run build` modifies them. Run `git checkout -- '*.tsbuildinfo'` before committing unless the owner asks otherwise. (Untracking them is a reasonable cleanup to propose.)

## Local-only directories (git-ignored, don't delete)

- `dist/` holds build output.
- `demo/` is the Playwright scripts that record the marketing video (`record.mjs`, `classroom.mjs`, `gemini-cache.mjs`, `timewarp.js`…).
- `video/` holds rendered MP4s, frames, the Gemini replay cache, and a seeded classroom DB (`video/classroom-data/`).
- `test-results/` is Playwright output.
- `.env` at the root contains `GEMINI_API_KEY` for `demo/`.

## Tauri desktop (`src-tauri/`)

This is a thin Rust shell that loads `dist/` in a webview. There is no app logic in Rust. Detection is `TAURI_ENV_PLATFORM` at build time (base path `/`) and `'__TAURI_INTERNALS__' in window` at runtime (no service worker). `.github/workflows/tauri-build.yml` builds installers for 5 targets on `v*.*.*` tags into a draft release. Builds are unsigned unless signing secrets are set.
