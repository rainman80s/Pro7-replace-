You're taking over development of **Reach Presenter**, a from-scratch replacement for ProPresenter 7 built for a church's Sunday services. The goal: everything ProPresenter does, at least as well, but simpler for volunteers, plus built-in integrations. Copy ProPresenter's look and behaviour closely unless told otherwise.

## Repo
- GitHub: https://github.com/rainman80s/Pro7-replace- (branch `main`, public — never commit secrets, API keys or people's names).
- Read `docs/ARCHITECTURE.md` first, then `docs/research/` (ProPresenter notes, incl. a recorded slide-building session), `docs/decklink.md`, `docs/network-displays.md`, `docs/integrations/`.
- Latest commit at handoff: `c84f353` "Off-size slides go on the top screen of a multi-screen canvas".

## Stack & architecture
- Electron 45 + electron-vite + React 19 + TypeScript + zustand. Tests: vitest (`npm test`, ~493 passing) and Playwright-Electron end-to-end scripts `tests/e2e-*.mjs` (run with `node tests/e2e-show.mjs`; on Linux wrap in `xvfb-run -a`). Also `npm run typecheck`, `npm run build`, `npm run dev`.
- The main process owns live state (`src/main/core/live.ts`). Typed RPC: renderer calls `window.reachBridge.invoke(method, params)`; handlers registered with `api.handle(...)` with access levels public / control / local.
- Features (`src/renderer/src/features/*`) and services (`src/main/services/*`) are auto-discovered (`defineFeature` / `defineService`).
- Shared model in `src/shared/model.ts`: Presentation → slides, groups, arrangements; Slide has label, actions, exitActions, service ('1st'|'2nd'|'both'), enabled, destination, variants per canvas, `ext` (imported extras like `ext.labelColor`).
- Canvases (screens) have regions; Outputs map a canvas/region to a target (display, DeckLink port, network, NDI…). Looks = which screens are on and which layers show. `regionForSlide()` decides where a slide lands on a multi-screen canvas.
- Storage: workspace folder `~/Documents/Reach Presenter` (`workspace.json`, `library/*.reach`, `playlists/*.json`, `media/`). Per-computer settings (outputs, known displays, secrets) in `~/Library/Application Support/Reach Presenter/local.json`. Secrets only via `local.setSecret`, never in the repo.
- ProPresenter importer: `src/main/services/importers/pp7/` (decodes .pro files, playlists, media bin, screen config).
- DeckLink native addon: `native/decklink/` (`npm run build:decklink`; Blackmagic Desktop Video installed on the Mac).

## What exists (built so far)
Show / Edit / Media / Bible / Displays / Connectors / Settings screens; ProPresenter-style UI (neutral greys, icon-over-label toolbar, flat slide tiles with grey label bar, number left, label right in its ProPresenter label colour, white action glyphs top-left, orange outline = live, blue = selected, macOS translucent menus with submenus); iOS-style motion (`src/renderer/src/ui/motion.css`, `pp-grid.css`, `pro-skin.css`); ProPresenter file + playlist + media-bin import; Planning Center sync (playlists from plans); Notion, Figma, MIDI, OBS, Bible (API-key search in the search box), QR slides, Pexels backgrounds; phone remote (`/remote`, PIN) and network output screens (`/output.html`); motion-background media bin; ASCII motion background generator; lyric formatter/corrector; arrangements ("Reach" is the default arrangement name; insert blanks between sections; match group colours); 1st/2nd service tagging + filter; Looks, slide destinations, stage layouts, clear groups (CLEAR ALL, Clear to logo), exit actions, timers on slides; disabled slides stay visible dimmed and are skipped; async library loading (iCloud "Optimize Storage" placeholders used to freeze the app).

## The church's real screen setup (copied from their ProPresenter)
- **Front LED** edit canvas 1920×1200 = LED LYRICS strip (top, ~1920×320 — the user says it may really be ~380) above the LED WALL (bottom) 1920×880. Images built 1920×1200 span both; a slide built exactly for one screen fills it; anything else (1920×1080 songs, the 2304×384 Call to Worship banner) goes on the biggest screen (the wall).
- Songs are restyled for the LED by a **Lyrics look**: Displays → Screens → Front LED → Arrangement → "Lyrics look…" makes a theme (words on the strip, the song's background media on the wall) and a "Lyrics" look that uses it. Song files stay 1920×1080.
- Note: a workspace imported before Dec 21 has the wall on top. Fix it once on the church Mac: Displays → Screens → Front LED → "Swap top / bottom".
- Outputs: DeckLink Duo 2 port 1 → top LED, port 3 → bottom LED, port 2 → Key (1920×1080 plain feed, no announcements/messages), all 1080p29.97 (mode `Hp29`); Stage Display on the HDMI "Blackmagic" display (1080p60).
- Looks: SHOW ALL, BLANK KEY. This was set up on the church MacBook Pro for a Dec 20 display test (not yet verified with the DeckLink plugged in).

## Running it on the church Mac
```
cd ~/reach-presenter && git pull && npm install && npm run dev
```
Quit with Cmd+Q. Media library (~14.6 GB) is still in iCloud, not downloaded; songs/playlists are downloaded.

## Open items / next up
1. Verify the DeckLink outputs and stage display with real hardware (never tested on the card).
2. Bug: status bar says "4 screens connected" when none are.
3. An empty duplicate "Sunday, December 20" playlist shadows the real Planning Center one in the service picker.
4. ProPresenter look still missing: continuous scroll through the whole service in Show with coloured section bars (e.g. blue "Worship & Greeting"), ProPresenter-style service list on the left, menu items Quick Edit / Transitions / Hot Key / Group ▸ / Label ▸.
5. ~~Decide where 1080 songs go~~ — decided: a Lyrics look/theme puts lyrics on the top strip and media on the wall (done Dec 21). Without the look, off-size slides go on the biggest screen.
6. Lines in brackets like "(Oh oh oh)" are hidden as stage directions — confirm with the user whether echo lines should stay.
7. Package as a real Mac app (`npm run dist:mac`) so volunteers don't need Terminal.
8. UI built but not yet checked by eye in the real app: clear-group settings, timer element, "when leaving this slide" actions, Looks editor.

9. Screen arrangement (Displays → Screens → Arrangement) done Dec 21: drag screens, swap, add detected displays / SDI ports / network TVs as screens, Lyrics look. Not yet tried on the church Mac or with the real DeckLink.
10. Tests: `npm run build && npm run test:e2e` runs every end-to-end script, 3 at a time (`-- show editor` picks some). GitHub runs everything on each pull request (`.github/workflows/ci.yml`). On macOS, `e2e-displays.mjs` hangs near the end (simulated outputs keep Electron from quitting); `e2e-arrange.mjs` force-quits after 5 s for that reason.

## How to work with this user
- Short, plain-language updates; they're a church production lead, not a developer. Give Terminal commands in their own code blocks.
- Be frugal with usage; don't spin up lots of parallel agents unless asked.
- Read-only on connected accounts (Planning Center etc.) unless told otherwise.
- Show screenshots of UI changes when you can; say plainly what was and wasn't checked.
- Commit with clear messages and push to `main` when work is tested (typecheck, vitest, the relevant e2e scripts).
