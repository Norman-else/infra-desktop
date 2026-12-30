import type { AppState, EnvState, ToolKind } from '../shared/types';

export const TOOL_NAMES: Record<ToolKind, string> = { radar: 'Radar', vault: 'Vault' };

export const IDLE_ENV_COLOR = '#50525a';

export interface BarRenderOptions {
  menuOpen: boolean;
  appMenuOpen: boolean;
  shortcut: string;
  isMac: boolean;
  now?: number;
}

const ICONS = {
  chev: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.5 8 10l3.5-3.5"/></svg>',
  radar: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><circle cx="8" cy="8" r="2.7"/><path d="M8 8l4.1-4.1"/></svg>',
  vault: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="7" width="11" height="7" rx="1.6"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7"/></svg>',
  clock: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.2 1.4"/></svg>',
  warn: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2 14 13H2L8 2.2Z"/><path d="M8 6.4v2.8"/><circle cx="8" cy="11.2" r="0.6" fill="currentColor" stroke="none"/></svg>',
  gear: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
  arrowUp: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12.5V3.5M4 7l4-4 4 4"/></svg>',
  arrowDown: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5v9M4 9l4 4 4-4"/></svg>',
} as const;

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Compact remaining credential duration: 'expired', '45m', '2h', or '7h 56m'. */
export function formatRemaining(ms?: number, now = Date.now()): string | undefined {
  if (!ms) return undefined;
  const min = Math.round((ms - now) / 60_000);
  if (min <= 0) return 'expired';
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function barEnvColor(state: AppState): string {
  return state.envs.find((e) => e.name === state.active)?.color ?? IDLE_ENV_COLOR;
}

function shortHealthLabel(text: string): string {
  if (text === 'Cluster connected') return 'Connected';
  if (text === 'Vault signed in') return 'Vault ready';
  return text;
}

function envTriggerHtml(e: EnvState | undefined, opts: BarRenderOptions): string {
  const cls = `env-trigger${opts.menuOpen ? ' open' : ''}${e ? '' : ' idle'}`;
  const pill = e
    ? `<span class="env-pill"><span class="env-dot${e.status === 'ready' ? ' live-dot' : ''}"></span>${esc(e.label)}</span><span class="cluster">${esc(e.clusterName)}</span>`
    : '<span class="env-pill idle">NO ENV</span><span class="cluster muted">Choose an environment</span>';
  return `<button type="button" class="${cls}" data-act="menu" aria-expanded="${opts.menuOpen ? 'true' : 'false'}" title="Switch environment (${esc(opts.shortcut)})">${pill}<span class="chev">${ICONS.chev}</span><kbd class="kbd-cap">${esc(opts.shortcut)}</kbd></button>`;
}

/** `Radar | Vault` segmented control; an unavailable tool is disabled with its reason as tooltip. */
function toolSwitchHtml(state: AppState, active: EnvState | undefined, isMac: boolean): string {
  const avail = active?.tools ?? state.envs[0]?.tools;
  const seg = (kind: ToolKind, key: string) => {
    const a = avail?.[kind];
    const off = a && !a.available;
    const on = state.activeTool === kind;
    const title = off ? a.reason ?? '' : `${TOOL_NAMES[kind]} (${isMac ? '⇧⌘' : 'Ctrl+Shift+'}${key})`;
    return `<button type="button" class="seg${on ? ' on' : ''}" data-tool="${kind}" aria-pressed="${on ? 'true' : 'false'}"${off ? ' disabled' : ''} title="${esc(title)}">${ICONS[kind]}<span>${TOOL_NAMES[kind]}</span></button>`;
  };
  return `<div class="tool-switch" role="group" aria-label="Active tool">${seg('radar', 'R')}${seg('vault', 'V')}</div>`;
}

function healthSegment(e: EnvState, tool: ToolKind): { html: string; isPill: boolean } | undefined {
  if (e.tools[tool].status !== 'ready') return undefined;
  const h = e.tools[tool].health;
  if (!h) return { html: '<span class="status-pending"><span class="s-dot-pending"></span><span>Checking…</span></span>', isPill: false };
  if (h.state === 'ok') {
    return {
      html: `<span class="status-ok" title="${esc(h.text)}"><span class="s-dot-ok"></span><span>${esc(shortHealthLabel(h.text))}</span></span>`,
      isPill: false,
    };
  }
  if (h.state === 'pending') {
    return {
      html: `<span class="status-pending" title="${esc(h.detail ?? h.text)}"><span class="s-dot-pending"></span><span>${esc(h.text)}…</span></span>`,
      isPill: false,
    };
  }
  const tip = h.detail ? `${h.detail} — Click to reconnect` : 'Click to reconnect';
  return {
    html: `<button type="button" class="alert-pill bad" data-act="reconnect-tool" title="${esc(tip)}">${ICONS.warn}<span>${esc(h.text)}</span></button>`,
    isPill: true,
  };
}

function credSegment(e: EnvState, now?: number): { html: string; isPill: boolean } | undefined {
  const r = formatRemaining(e.credsExpiresAt, now);
  if (r === 'expired') {
    return {
      html: `<button type="button" class="alert-pill bad" data-act="renew" title="AWS credentials expired — click to enter MFA">${ICONS.warn}<span>Expired · Renew MFA</span></button>`,
      isPill: true,
    };
  }
  if (e.renewNeedsMfa) {
    return {
      html: `<button type="button" class="alert-pill warn" data-act="renew" title="AWS credentials expire in ${esc(r ?? '')} — click to enter MFA">${ICONS.warn}<span class="tabular">Renew MFA${r ? ` · ${esc(r)}` : ''}</span></button>`,
      isPill: true,
    };
  }
  if (r) {
    return {
      html: `<span class="cred-time tabular" title="AWS credentials: ${esc(r)} left">${ICONS.clock}<span>${esc(r)}</span></span>`,
      isPill: false,
    };
  }
  return undefined;
}

function envTelemetryHtml(e: EnvState, state: AppState, now?: number): string {
  if (e.status !== 'ready') {
    if (e.prompt === 'mfa') return `<span class="alert-pill warn">${ICONS.warn}<span>Waiting for MFA</span></span>`;
    if (e.prompt === 'passphrase') return `<span class="alert-pill warn">${ICONS.warn}<span>Waiting for password</span></span>`;
    if (e.status === 'error') return `<span class="alert-pill bad" title="${esc(e.message ?? '')}">${ICONS.warn}<span>Error</span></span>`;
    if (e.status === 'checking') return '<span class="status-pending"><span class="s-dot-pending"></span><span>Connecting…</span></span>';
    return '<span class="status-muted">Not connected</span>';
  }
  const parts: string[] = [];
  const health = healthSegment(e, state.activeTool);
  const cred = credSegment(e, now);
  if (health) parts.push(health.html);
  if (health && cred && !health.isPill && !cred.isPill) parts.push('<span class="bar-sep"></span>');
  if (cred) parts.push(cred.html);
  if (e.message) {
    parts.push(`<span class="alert-pill warn" title="${esc(e.message)}">${ICONS.warn}<span>Renewal failed</span></span>`);
  }
  return parts.join('');
}

function updateHtml(state: AppState): string {
  const u = state.update;
  if (u.status === 'ready') {
    return `<button type="button" class="alert-pill upd" data-act="install-update" title="Restart to update to v${esc(u.version ?? '')}">${ICONS.arrowUp}<span>Update v${esc(u.version ?? '')}</span></button>`;
  }
  if (u.status === 'downloading') {
    return `<span class="status-muted tabular" title="Downloading update ${u.progress ?? 0}%">${ICONS.arrowDown}<span>${u.progress ?? 0}%</span></span>`;
  }
  return '';
}

function gearHtml(state: AppState, appMenuOpen: boolean): string {
  const dot = state.update.status === 'ready' || state.radar.status === 'outdated' || state.problems.length ? '<span class="dot"></span>' : '';
  return `<button type="button" class="gear-btn${appMenuOpen ? ' open' : ''}" data-act="app-menu" aria-expanded="${appMenuOpen ? 'true' : 'false'}" aria-label="Settings and updates" title="Settings and updates">${ICONS.gear}${dot}</button>`;
}

export function renderBarHtml(state: AppState, opts: BarRenderOptions): string {
  const active = state.envs.find((e) => e.name === state.active);
  const telemetry = active ? envTelemetryHtml(active, state, opts.now) : '';
  const upd = updateHtml(state);
  const rightLead = [telemetry, upd].filter(Boolean).join('');
  const gearSep = rightLead ? '<span class="bar-sep"></span>' : '';
  return `<div class="bar-left">${envTriggerHtml(active, opts)}</div>`
    + `<div class="bar-center">${toolSwitchHtml(state, active, opts.isMac)}</div>`
    + `<div class="bar-right">${rightLead}${gearSep}${gearHtml(state, opts.appMenuOpen)}</div>`;
}
