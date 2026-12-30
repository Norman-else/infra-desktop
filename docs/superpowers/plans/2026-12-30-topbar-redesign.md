# Top Bar Redesign (Option B: Dark Chrome + Env Accent) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the Infra Desktop top environment bar (`#bar`) into a sleek 40px dark-chrome console with a full-width 2px environment accent line, solid environment switcher pill on the left, centered `Radar | Vault` icon segmented control, semantic status/countdown telemetry on the right, and left-anchored environment switcher dropdown.

**Architecture:** Extract pure, DOM-free bar markup and time-formatting helpers into `src/renderer/bar.ts` (bundled by esbuild into `dist/renderer/renderer.js`), wire `src/renderer/renderer.ts` to use it and mark the environment switcher dropdown with `.env-menu`, update `src/renderer/styles.css` for the 40px dark-chrome theme and responsive fallback, and sync `BAR_HEIGHT = 40` in `src/main/index.ts`.

**Tech Stack:** Electron 44 (`chrome130`), TypeScript (strict), CSS (`color-mix(in oklch, ...)`), esbuild, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-topbar-redesign-design.md`

## Global Constraints

- `BAR_HEIGHT` in `src/main/index.ts` and `--bar-h` in `src/renderer/styles.css` must both equal `40` (`40px`).
- All environment-derived tints must derive from `var(--env)` via CSS `color-mix(in oklch, ...)` so arbitrary user colors in `settings.json` work without JS color math.
- Inline `<svg>` icons only (no external fonts/assets; obeys `default-src 'self'` CSP in `src/renderer/index.html`).
- All interpolated dynamic strings (`label`, `clusterName`, `message`, `health.text`, `health.detail`, `update.version`, `tool.reason`) must be HTML-escaped.
- Keyboard shortcuts, IPC handlers, MFA/passphrase flows, and tool availability logic remain unchanged.

## Review Focus

- **Disconnected state (`active: null`)**: renders neutral `NO ENV` badge + `Choose an environment`, does not render health or credential countdown, still lets the user open the switcher and toggle tools/settings.
- **Simultaneous alert states at min window width (900px)**: `Auth rejected` + `Renew MFA` + `Update ready` + long cluster name must stay on one 40px line via responsive flex fallback (`<= 1040px`) and ellipsis truncation on `.cluster`, without clipping action buttons.
- **Exact-hour and expired credential durations**: `formatRemaining` formats `0` / negative as `'expired'`, `< 60m` as `'45m'`, exact multiples of 60m as `'2h'` (no `'2h 0m'`), and mixed as `'7h 56m'`.
- **Left vs right dropdown anchoring**: `.menu.env-menu` anchors to `left: 10px` below the left `.env-trigger`; `.menu.app-menu` stays anchored to `right: 10px` below `.gear-btn`.
- **XSS / special characters in cluster/error strings**: `<`, `>`, `"`, `'`, `&` in env labels, cluster names, health details, or renewal messages are escaped in HTML and `title` attributes.

---

### Task 1: Pure Bar Rendering Module (`src/renderer/bar.ts`) + Unit Tests (`test/bar.test.ts`)

**Files:**
- Create: `src/renderer/bar.ts`
- Create: `test/bar.test.ts`

**Interfaces:**
- Consumes: `AppState`, `EnvState`, `ToolKind` from `../shared/types`
- Produces:
  - `esc(s: string): string`
  - `formatRemaining(ms?: number, now?: number): string | undefined`
  - `barEnvColor(state: AppState): string`
  - `renderBarHtml(state: AppState, opts: { menuOpen: boolean; appMenuOpen: boolean; shortcut: string; isMac: boolean; now?: number }): string`

- [ ] **Step 1: Write failing tests in `test/bar.test.ts`**
  Cover `formatRemaining` (undefined, expired, minutes, exact hours, hours+minutes), `barEnvColor` (active vs idle), and `renderBarHtml` across: disconnected state, connected Radar (`Connected` + `title="Cluster connected"` + `7h 56m`), connected Vault (`Vault ready` + `title="Vault signed in"`), pending/missing health, failed health with `detail` tooltip, expiring (`renewNeedsMfa`), expired credentials, non-fatal `e.message` (`Renewal failed`), connecting/MFA/error non-ready env statuses, update downloading & ready, gear notification dot triggers (`update.status === 'ready'`, `radar.status === 'outdated'`, `problems.length > 0`), disabled tool state + reason tooltip, open menu `aria-expanded="true"` + `.open` class, and HTML escaping.
- [ ] **Step 2: Run `npx vitest run test/bar.test.ts`**
  Expected: FAIL (`Cannot find module '../src/renderer/bar'`).
- [ ] **Step 3: Implement `src/renderer/bar.ts`**
  Export `esc`, `formatRemaining`, `barEnvColor`, `renderBarHtml`, and clean 1.5–1.75px inline SVG icons (`chev`, `radar`, `vault`, `clock`, `warn`, `gear`, `arrowUp`, `arrowDown`). Structure `#bar` inner HTML into `.bar-left` (`.env-trigger[data-act="menu"]` with `.env-pill`, `.cluster`, chevron, `.kbd-cap`), `.bar-center` (`.tool-switch` with `Radar | Vault` buttons), and `.bar-right` (semantic status/health, `.bar-sep`, credential time or renew pill, update pill, `.bar-sep`, `.gear-btn[data-act="app-menu"]`).
- [ ] **Step 4: Run `npx vitest run test/bar.test.ts`**
  Expected: PASS (all cases green).

---

### Task 2: Wire Renderer, Styles, and Electron `BAR_HEIGHT`

**Files:**
- Modify: `src/main/index.ts:10`
- Modify: `src/renderer/renderer.ts`
- Modify: `src/renderer/styles.css`

**Interfaces:**
- Consumes: `esc`, `formatRemaining`, `barEnvColor`, `renderBarHtml` from `./bar`

- [ ] **Step 1: Update `BAR_HEIGHT` in `src/main/index.ts`**
  Change `const BAR_HEIGHT = 44;` to `const BAR_HEIGHT = 40;`.
- [ ] **Step 2: Update `src/renderer/renderer.ts`**
  - Import `barEnvColor`, `esc`, `formatRemaining`, `renderBarHtml` from `./bar`.
  - Use `formatRemaining` in `remaining()` (or replace `remaining` calls directly with `formatRemaining`).
  - Simplify `renderBar()` to set `--env` via `barEnvColor(state)`, toggle `#bar.idle` class when `!activeEnv()`, and set `bar.innerHTML = renderBarHtml(state, { menuOpen, appMenuOpen, shortcut, isMac })`.
  - Add `env-menu` class to `menuHtml()` (`<div class="menu env-menu">...`) so it anchors to the left underneath `.env-trigger`.
- [ ] **Step 3: Rewrite `#bar` styles & menu alignment in `src/renderer/styles.css`**
  - Set `--bar-h: 40px;`.
  - Implement Option B dark-chrome `#bar` styling (`#15161b` tinted with `var(--env)` via `color-mix(in oklch, ...)`, 2px top accent bar via `#bar::before`, subtle left ambient radial wash, `.env-trigger` + `.env-pill` + `.live-dot` + rotating `.chev` on `.open` + `.kbd-cap`, centered `.tool-switch` + `.seg`, right `.status-ok`/`.status-pending`/`.status-muted`, `.cred-time` with `tabular-nums`, `.alert-pill.bad`/`.warn`/`.upd`, `.bar-sep`, `.gear-btn` + `.dot`, `:focus-visible` outlines, `@media (max-width: 1040px)` flex fallback, and `@media (prefers-reduced-motion: reduce)`).
  - Add `.menu.env-menu { left: 10px; right: auto; }` and tighten `.menu` top/right offset (`top: 6px; right: 10px;`).

---

### Task 3: Full Verification & Visual Smoke Check

- [ ] **Step 1: Run full typecheck, unit tests, and production build**
  Run: `npm run typecheck && npm test && npm run build`
  Expected: All exit 0 with 0 errors and all Vitest suites passing.
- [ ] **Step 2: Visual check of built `dist/renderer/`**
  Verify built `dist/renderer/styles.css` and `dist/renderer/renderer.js` render cleanly across PROD / SAT / DEV / Idle / Alert states and at 900px vs 1440px widths without overflow or clipping.
