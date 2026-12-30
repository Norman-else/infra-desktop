import { describe, expect, it } from 'vitest';
import type { AppState, EnvState } from '../src/shared/types';
import { barEnvColor, formatRemaining, renderBarHtml } from '../src/renderer/bar';

const NOW = 1_700_000_000_000;
const MIN = 60_000;

function makeEnv(overrides: Partial<EnvState> = {}): EnvState {
  return {
    name: 'prod',
    label: 'PROD',
    color: '#c62828',
    profile: 'prod',
    context: 'arn:aws:eks:us-west-2:123:cluster/mercaso-prod-us-west-2',
    clusterName: 'mercaso-prod-us-west-2',
    port: 9283,
    vaultPort: 9293,
    status: 'ready',
    credsExpiresAt: NOW + (7 * 60 + 56) * MIN,
    tools: {
      radar: { status: 'ready', available: true, health: { state: 'ok', text: 'Cluster connected' } },
      vault: { status: 'ready', available: true, health: { state: 'ok', text: 'Vault signed in' } },
    },
    ...overrides,
  };
}

function makeState(overrides: Partial<AppState> = {}): AppState {
  const env = makeEnv();
  return {
    envs: [env],
    active: 'prod',
    problems: [],
    settingsPath: '/tmp/settings.json',
    update: { status: 'idle', current: '0.6.14' },
    activeTool: 'radar',
    vault: { status: 'latest' },
    radar: { status: 'latest' },
    ...overrides,
  };
}

const baseOpts = { menuOpen: false, appMenuOpen: false, shortcut: '⇧⌘E', isMac: true, now: NOW };

describe('formatRemaining', () => {
  it('handles missing, expired, minutes, exact hours, and mixed durations', () => {
    expect(formatRemaining(undefined, NOW)).toBeUndefined();
    expect(formatRemaining(NOW, NOW)).toBe('expired');
    expect(formatRemaining(NOW - 5 * MIN, NOW)).toBe('expired');
    expect(formatRemaining(NOW + 4 * MIN, NOW)).toBe('4m');
    expect(formatRemaining(NOW + 59 * MIN, NOW)).toBe('59m');
    expect(formatRemaining(NOW + 120 * MIN, NOW)).toBe('2h');
    expect(formatRemaining(NOW + (7 * 60 + 56) * MIN, NOW)).toBe('7h 56m');
  });
});

describe('barEnvColor', () => {
  it('returns active env color or neutral fallback when disconnected', () => {
    expect(barEnvColor(makeState())).toBe('#c62828');
    expect(barEnvColor(makeState({ active: null }))).toBe('#50525a');
  });
});

describe('renderBarHtml', () => {
  it('renders disconnected state with neutral NO ENV switcher and no health/credentials', () => {
    const html = renderBarHtml(makeState({ active: null }), baseOpts);
    expect(html).toContain('data-act="menu"');
    expect(html).toContain('NO ENV');
    expect(html).toContain('Choose an environment');
    expect(html).toContain('⇧⌘E');
    expect(html).toContain('data-tool="radar"');
    expect(html).toContain('data-tool="vault"');
    expect(html).toContain('data-act="app-menu"');
    expect(html).not.toContain('7h 56m');
    expect(html).not.toContain('Connected');
  });

  it('renders connected Radar state with solid env pill, centered tools, semantic ok status, and compact countdown', () => {
    const html = renderBarHtml(makeState(), baseOpts);
    expect(html).toContain('class="env-trigger"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('PROD');
    expect(html).toContain('mercaso-prod-us-west-2');
    expect(html).toContain('data-tool="radar" aria-pressed="true"');
    expect(html).toContain('data-tool="vault" aria-pressed="false"');
    expect(html).toContain('class="status-ok"');
    expect(html).toContain('title="Cluster connected"');
    expect(html).toContain('>Connected<');
    expect(html).toContain('7h 56m');
    expect(html).toContain('title="AWS credentials: 7h 56m left"');
    expect(html).not.toContain('Switch environment ▾');
  });

  it('renders connected Vault state with Vault ready short label and full tooltip', () => {
    const html = renderBarHtml(makeState({ activeTool: 'vault' }), baseOpts);
    expect(html).toContain('data-tool="vault" aria-pressed="true"');
    expect(html).toContain('title="Vault signed in"');
    expect(html).toContain('>Vault ready<');
  });

  it('renders pending, missing, and failed health states', () => {
    const pendingEnv = makeEnv({
      tools: {
        radar: { status: 'ready', available: true, health: { state: 'pending', text: 'Connecting to cluster' } },
        vault: { status: 'stopped', available: true },
      },
    });
    const pendingHtml = renderBarHtml(makeState({ envs: [pendingEnv] }), baseOpts);
    expect(pendingHtml).toContain('class="status-pending"');
    expect(pendingHtml).toContain('Connecting to cluster…');

    const checkingEnv = makeEnv({
      tools: {
        radar: { status: 'ready', available: true, health: undefined },
        vault: { status: 'stopped', available: true },
      },
    });
    expect(renderBarHtml(makeState({ envs: [checkingEnv] }), baseOpts)).toContain('Checking…');

    const failedEnv = makeEnv({
      tools: {
        radar: { status: 'ready', available: true, health: { state: 'failed', text: 'Auth rejected', detail: '401 Unauthorized' } },
        vault: { status: 'stopped', available: true },
      },
    });
    const failedHtml = renderBarHtml(makeState({ envs: [failedEnv] }), baseOpts);
    expect(failedHtml).toContain('alert-pill bad');
    expect(failedHtml).toContain('data-act="reconnect-tool"');
    expect(failedHtml).toContain('Auth rejected');
    expect(failedHtml).toContain('401 Unauthorized');
  });

  it('renders actionable renew buttons for expiring, expired, and renewal-failed credentials', () => {
    const warnEnv = makeEnv({ credsExpiresAt: NOW + 4 * MIN, renewNeedsMfa: true });
    const warnHtml = renderBarHtml(makeState({ envs: [warnEnv] }), baseOpts);
    expect(warnHtml).toContain('data-act="renew"');
    expect(warnHtml).toContain('alert-pill warn');
    expect(warnHtml).toContain('Renew MFA · 4m');

    const expEnv = makeEnv({ credsExpiresAt: NOW - MIN });
    const expHtml = renderBarHtml(makeState({ envs: [expEnv] }), baseOpts);
    expect(expHtml).toContain('data-act="renew"');
    expect(expHtml).toContain('alert-pill bad');
    expect(expHtml).toContain('Expired · Renew MFA');

    const msgEnv = makeEnv({ message: 'aws-vault exited with code 1' });
    const msgHtml = renderBarHtml(makeState({ envs: [msgEnv] }), baseOpts);
    expect(msgHtml).toContain('Renewal failed');
    expect(msgHtml).toContain('title="aws-vault exited with code 1"');
  });

  it('renders non-ready env statuses (connecting, MFA prompt, error)', () => {
    const checking = renderBarHtml(makeState({ envs: [makeEnv({ status: 'checking' })] }), baseOpts);
    expect(checking).toContain('Connecting…');
    expect(checking).not.toContain('7h 56m');

    const mfa = renderBarHtml(makeState({ envs: [makeEnv({ status: 'checking', prompt: 'mfa' })] }), baseOpts);
    expect(mfa).toContain('Waiting for MFA');

    const err = renderBarHtml(makeState({ envs: [makeEnv({ status: 'error' })] }), baseOpts);
    expect(err).toContain('alert-pill bad');
    expect(err).toContain('Error');
  });

  it('renders app update states and gear notification dot triggers', () => {
    const dlHtml = renderBarHtml(makeState({ update: { status: 'downloading', current: '0.6.14', progress: 42 } }), baseOpts);
    expect(dlHtml).toContain('42%');
    expect(dlHtml).not.toContain('class="dot"');

    const readyHtml = renderBarHtml(makeState({ update: { status: 'ready', current: '0.6.14', version: '0.6.15' } }), baseOpts);
    expect(readyHtml).toContain('data-act="install-update"');
    expect(readyHtml).toContain('Update v0.6.15');
    expect(readyHtml).toContain('class="dot"');

    const outdatedHtml = renderBarHtml(makeState({ radar: { status: 'outdated', latest: '1.2.0' } }), baseOpts);
    expect(outdatedHtml).toContain('class="dot"');

    const problemHtml = renderBarHtml(makeState({ problems: ['radar not found'] }), baseOpts);
    expect(problemHtml).toContain('class="dot"');
  });

  it('reflects menu open state, disabled tools, and escapes untrusted text', () => {
    const env = makeEnv({
      label: 'PROD<1>',
      clusterName: 'cluster-"a"&b',
      tools: {
        radar: { status: 'ready', available: true, health: { state: 'ok', text: 'Cluster connected' } },
        vault: { status: 'stopped', available: false, reason: 'uvx <missing>' },
      },
    });
    const html = renderBarHtml(makeState({ envs: [env] }), { ...baseOpts, menuOpen: true, appMenuOpen: true, isMac: false, shortcut: 'Ctrl+Shift+E' });
    expect(html).toContain('class="env-trigger open"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('class="gear-btn open"');
    expect(html).toContain('PROD&lt;1&gt;');
    expect(html).toContain('cluster-&quot;a&quot;&amp;b');
    expect(html).toContain('disabled');
    expect(html).toContain('title="uvx &lt;missing&gt;"');
    expect(html).toContain('Ctrl+Shift+E');
  });
});
