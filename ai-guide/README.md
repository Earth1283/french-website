# AI collaborator guide

Read this before touching the repo. It covers what the code won't tell you: the
traps, the duplicated sources of truth, and the docs that no longer match reality.

Last verified against commit `48fe62d` (2026-10-22).

See [classroom redesign](classroom-redesign.md) for the isolated preview, current navigation and database recovery.

## The ten things most likely to bite you

1. **Pushing to `main` deploys.** `.github/workflows/deploy.yml` runs the typecheck, frontend and server tests, and Chromium end-to-end tests on PRs and pushes to `main`. A successful run on `main` publishes the site.
2. **One lesson spans several files.** Keep the explicit vocabulary and exercise IDs stable when editing content. See [content.md](content.md).
3. **Each unit has one level.** The curriculum catalog defines the level and lesson order. See [content.md](content.md#levels).
4. **The server needs Node 22.** `better-sqlite3@11` won't compile on Node 26 (this machine's default). **Never run `npm rebuild` under Node 26**: it deletes the working binary and then fails. See [classroom-server.md](classroom-server.md).
5. **Web builds use the root by default.** GitHub Pages sets `SITE_BASE_PATH=/french-website/` in CI. See [build-and-deploy.md](build-and-deploy.md).
6. **`index.html` reads Zustand’s localStorage directly** to theme the boot screen. See [state.md](state.md).
7. **The Gemini key lives in `useConversationStore`**, even though DELF writing marking and TTS also use it. Model IDs are hardcoded string literals. Gemini calls cost the owner money, so never hit the real API in tests. See [gemini-and-speech.md](gemini-and-speech.md).
8. **Grading rules are shared.** The browser and server use the same French answer matching and DELF writing scores from `server/src/shared/`. See [classroom-server.md](classroom-server.md#shared-grading).
9. **`tsc -b` rewrites committed files** (`tsconfig.app.tsbuildinfo`). Revert them before you commit.
10. **The product has three names**: "Oh Non!", "Bonjour Survival" and "french-website". See [stale-docs.md](stale-docs.md).

## Files in this guide

| File | Read it when |
|---|---|
| [map.md](map.md) | You're new. Layout, commands, routes, where things live |
| [content.md](content.md) | Adding or editing lessons, units, test items, or levels |
| [state.md](state.md) | Touching a Zustand store, localStorage, or persisted shapes |
| [gemini-and-speech.md](gemini-and-speech.md) | Anything AI, TTS, speech recognition, or the API key |
| [classroom-server.md](classroom-server.md) | Working in `server/` or `src/pages/classroom/` |
| [build-and-deploy.md](build-and-deploy.md) | Vite config, service worker, PWA, Tauri, CI |
| [testing.md](testing.md) | Running or writing tests, and what is actually covered |
| [stale-docs.md](stale-docs.md) | Before trusting the README or a code comment |

## House rules (from the owner)

- **Lead with one recommended answer.** The owner usually accepts sensible defaults wholesale, so don't present option menus.
- **No comment banners** (`// ─── Section ───`). Write self-documenting code and match the surrounding comment density. `src/lib/gemini.ts` has one banner; don't copy it.
- **Use shell tools (sed/awk/grep) for bulk mechanical edits** across the 88 lessons and 340 Markdown chapters.
- **Minimize paid API calls.** Cache or replay Gemini responses and rehearse offline.
- **Commit messages are short, lowercase and imperative**: `add say it in french, and use gemini voices for dictation`.
- **Tone is deliberately anti-Duolingo**: jokey unit titles, honest feedback, "No confetti", "No streak guilt". Don't add guilt mechanics, streak-loss warnings, or celebratory fluff.
