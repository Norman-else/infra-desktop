import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import YAML from 'yaml';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ToolKind, ToolState } from '../src/shared/types';
import type { Tool, ToolContext } from '../src/main/tools/tool';
import { EnvManager } from '../src/main/sessions';

const fake = join(__dirname, 'fake-aws-vault', process.platform === 'win32' ? 'fake-aws-vault.exe' : 'fake-aws-vault');
// Own fake aws-vault state per test file: files run in parallel workers.
process.env.FAKE_AWS_VAULT_DIR = mkdtempSync(join(tmpdir(), 'fake-aws-vault-'));
const session = join(process.env.FAKE_AWS_VAULT_DIR, 'fake-aws-vault-session');
const usedCodes = join(process.env.FAKE_AWS_VAULT_DIR, 'fake-aws-vault-used');

/** Records calls; `failNext` makes the next start end in error. */
class FakeTool implements Tool {
  state: ToolState = { status: 'stopped' };
  starts = 0;
  stops = 0;
  renewals = 0;
  reconnects = 0;
  failNext = false;
  constructor(readonly kind: ToolKind, readonly ctx: ToolContext) {}
  async start() {
    this.starts++;
    this.state = this.failNext ? { status: 'error', message: 'boom' } : { status: 'ready', url: `http://127.0.0.1:1/${this.kind}` };
    this.failNext = false;
    this.ctx.onChange();
  }
  stop() {
    this.stops++;
    this.state = { status: 'stopped' };
  }
  async onCredentialsRenewed() {
    this.renewals++;
  }
  async reconnect() {
    this.reconnects++;
  }
}

describe.skipIf(!existsSync(fake))('EnvManager with tools', () => {
  let dir: string;
  let manager: EnvManager;
  let made: Record<string, FakeTool>;
  let discovered: { addr?: string; header?: string; role?: string };
  let lookups: number;
  let release: string;
  let forced: boolean[];
  const oldAwsConfig = process.env.AWS_CONFIG_FILE;

  beforeEach(async () => {
    rmSync(session, { force: true });
    rmSync(usedCodes, { force: true });
    dir = mkdtempSync(join(tmpdir(), 'sessions-'));
    writeFileSync(join(dir, 'aws-config'), '[default]\nregion = us-west-2\n[profile root]\n[profile dev]\nsource_profile = root\nrole_arn = arn:aws:iam::222222222222:role/ops\n');
    const cluster = 'arn:aws:eks:us-west-2:222222222222:cluster/acme-dev';
    writeFileSync(
      join(dir, 'kubeconfig'),
      YAML.stringify({
        contexts: [{ name: 'acme-dev', context: { cluster, user: cluster } }],
        clusters: [{ name: cluster, cluster: { server: 'https://example.invalid' } }],
        users: [{ name: cluster, user: {} }],
      }),
    );
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ awsVaultPath: fake, kubeconfig: join(dir, 'kubeconfig') }));
    process.env.AWS_CONFIG_FILE = join(dir, 'aws-config');
    made = {};
    discovered = {};
    lookups = 0;
    release = 'v0.2.0';
    forced = [];
    manager = new EnvManager(dir, {
      radar: (ctx) => (made[`radar:${ctx.env.name}`] = new FakeTool('radar', ctx)),
      vault: (ctx) => (made[`vault:${ctx.env.name}`] = new FakeTool('vault', ctx)),
    }, {
      detectVault: async (_s, force) => {
        forced.push(force);
        return { ok: true, command: ['uvx'], env: {}, startTimeoutMs: 60_000, ref: release };
      },
      claudeJsonPath: join(dir, 'claude.json'),
      discoverVault: async () => {
        lookups++;
        return discovered;
      },
    });
    writeFileSync(join(dir, 'claude.json'), JSON.stringify({ mcpServers: { vault: { env: { VAULT_ADDR_DEV: 'https://vault.dev.example' } } } }));
    await manager.init();
    await manager.vaultReady();
  });

  afterEach(() => {
    manager.shutdown();
    process.env.AWS_CONFIG_FILE = oldAwsConfig;
  });

  const env = () => manager.getState().envs.find((e) => e.name === 'dev')!;
  const connectWithMfa = async () => {
    await manager.switchTo('dev');
    if (env().prompt === 'mfa') await manager.session('dev').submitMfa('123456');
  };

  it('connect obtains credentials and starts only the active tool', async () => {
    await connectWithMfa();
    expect(env().status).toBe('ready');
    expect(made['radar:dev']?.starts).toBe(1);
    expect(made['vault:dev']?.starts ?? 0).toBe(0);
    expect(env().tools.radar.status).toBe('ready');
  });

  it('starts the active tool after MFA completes', async () => {
    await manager.switchTo('dev');
    expect(env().prompt).toBe('mfa');
    expect(made['radar:dev']?.starts ?? 0).toBe(0);
    await manager.session('dev').submitMfa('123456');
    expect(made['radar:dev'].starts).toBe(1);
  });

  it('renewal notifies only ready tools', async () => {
    await connectWithMfa();
    manager.session('dev').state.credsExpiresAt = Date.now() - 1000; // force a real renewal
    manager.session('dev').renew();
    await manager.session('dev').submitMfa('234567');
    expect(made['radar:dev'].renewals).toBe(1);
    expect(made['vault:dev']?.renewals ?? 0).toBe(0);
  });

  it('tool failure keeps credentials and retry restarts the tool', async () => {
    await connectWithMfa();
    made['radar:dev'].failNext = true;
    await manager.session('dev').retryTool('radar');
    expect(env().status).toBe('ready');
    expect(env().tools.radar.status).toBe('error');
    await manager.session('dev').retryTool('radar');
    expect(env().tools.radar.status).toBe('ready');
    expect(env().prompt).toBeUndefined();
  });

  it('disconnect stops all tools', async () => {
    await connectWithMfa();
    await manager.session('dev').ensureTool('vault');
    manager.session('dev').disconnect();
    expect(made['radar:dev'].stops).toBeGreaterThan(0);
    expect(made['vault:dev'].stops).toBeGreaterThan(0);
    expect(env().status).toBe('idle');
  });

  it('switching tool starts it for the active env', async () => {
    await connectWithMfa();
    await manager.setTool('vault');
    expect(manager.activeTool).toBe('vault');
    expect(made['vault:dev'].starts).toBe(1);
    expect(manager.getState().activeTool).toBe('vault');
  });

  it('without a configured address, Vault is looked up in the cluster and saved', async () => {
    writeFileSync(join(dir, 'claude.json'), '{}');
    manager.reload();
    await manager.vaultReady();
    discovered = { addr: 'https://vault.found.example', header: 'vault.found', role: 'vault_admin' };
    await connectWithMfa();
    await manager.setTool('vault');
    expect(made['vault:dev'].starts).toBe(1);
    expect(env().tools.vault.setup).toBeUndefined();
    expect(JSON.parse(readFileSync(manager.settingsPath, 'utf8')).envs.dev.vault).toEqual(discovered);
    await manager.setTool('vault');
    expect(lookups).toBe(1);
  });

  it('shows the setup form when the cluster has no Vault', async () => {
    writeFileSync(join(dir, 'claude.json'), '{}');
    manager.reload();
    await manager.vaultReady();
    await connectWithMfa();
    await manager.setTool('vault');
    expect(made['vault:dev']).toBeUndefined();
    expect(env().tools.vault.setup).toBe('vault');
  });

  it('a configured address skips the cluster lookup', async () => {
    await connectWithMfa();
    await manager.setTool('vault');
    expect(lookups).toBe(0);
  });

  it('shows the vault-mcp version in use', () => {
    expect(manager.getState().vault).toEqual({ status: 'idle', ref: 'v0.2.0' });
  });

  it('manual Vault update check without a new release keeps Vault running', async () => {
    await connectWithMfa();
    await manager.setTool('vault');
    await manager.checkVaultUpdate();
    expect(forced.at(-1)).toBe(true);
    expect(manager.getState().vault).toMatchObject({ status: 'latest', ref: 'v0.2.0' });
    expect(made['vault:dev'].stops).toBe(0);
  });

  it('manual Vault update check moves running Vault to the new release', async () => {
    await connectWithMfa();
    await manager.setTool('vault');
    const old = made['vault:dev'];
    release = 'v0.3.0';
    await manager.checkVaultUpdate();
    expect(manager.getState().vault).toMatchObject({ status: 'updated', ref: 'v0.3.0' });
    expect(old.stops).toBe(1);
    expect(made['vault:dev']).not.toBe(old);
    expect(made['vault:dev'].starts).toBe(1);
    expect(made['radar:dev'].stops).toBe(0);
  });

  it('a new release does not start Vault where it was never opened', async () => {
    await connectWithMfa();
    release = 'v0.3.0';
    await manager.checkVaultUpdate();
    expect(made['vault:dev']).toBeUndefined();
  });

  it('switching env keeps the active tool', async () => {
    await connectWithMfa();
    await manager.setTool('vault');
    manager.session('dev').disconnect();
    await manager.switchTo('dev');
    expect(manager.activeTool).toBe('vault');
  });
});

describe('EnvManager default tools', () => {
  it('ignores switching to an unavailable tool', async () => {
    const m = new EnvManager(mkdtempSync(join(tmpdir(), 'sessions-default-')), undefined, {
      detectVault: async () => ({ ok: false, reason: 'Vault needs uv. Install it from https://docs.astral.sh/uv/ and reload the config.' }),
    });
    await m.init();
    await m.setTool('vault');
    expect(m.activeTool).toBe('radar');
    expect(m.availability('vault')).toEqual({ available: false, reason: 'Vault needs uv. Install it from https://docs.astral.sh/uv/ and reload the config.' });
    m.shutdown();
  });
});

describe('Vault availability', () => {
  const savedAwsConfig = process.env.AWS_CONFIG_FILE;
  afterEach(() => {
    process.env.AWS_CONFIG_FILE = savedAwsConfig;
  });
  const setup = async (detect: () => Promise<import('../src/main/vault-mcp').VaultMcp>) => {
    const dir = mkdtempSync(join(tmpdir(), 'vault-avail-'));
    const ctx = (acct: string, name: string) => {
      const arn = `arn:aws:eks:us-west-2:${acct}:cluster/${name}`;
      return { context: { name, context: { cluster: arn, user: arn } }, cluster: { name: arn, cluster: { server: 'https://x.invalid' } }, user: { name: arn, user: {} } };
    };
    const d = ctx('222222222222', 'acme-dev');
    const s = ctx('333333333333', 'acme-sat');
    writeFileSync(join(dir, 'kubeconfig'), YAML.stringify({ contexts: [d.context, s.context], clusters: [d.cluster, s.cluster], users: [d.user, s.user] }));
    writeFileSync(join(dir, 'aws-config'), '[default]\nregion = us-west-2\n[profile dev]\nrole_arn = arn:aws:iam::222222222222:role/ops\n[profile sat]\nrole_arn = arn:aws:iam::333333333333:role/ops\n');
    writeFileSync(join(dir, 'claude.json'), JSON.stringify({ mcpServers: { vault: { env: { VAULT_ADDR_DEV: 'https://vault.dev.example' } } } }));
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ kubeconfig: join(dir, 'kubeconfig') }));
    process.env.AWS_CONFIG_FILE = join(dir, 'aws-config');
    const m = new EnvManager(dir, undefined, { detectVault: detect, claudeJsonPath: join(dir, 'claude.json') });
    await m.init();
    await m.vaultReady();
    return m;
  };

  const uvx = async () => ({ ok: true as const, command: ['uvx'], env: {}, startTimeoutMs: 300_000 });

  it('missing address means setup, not unavailable', async () => {
    const m = await setup(uvx);
    expect(m.availability('vault', 'dev')).toEqual({ available: true });
    expect(m.availability('vault', 'sat')).toEqual({ available: true, setup: 'vault' });
    expect(m.getState().envs.find((e) => e.name === 'sat')!.tools.vault.setup).toBe('vault');
    m.shutdown();
  });

  it('rejects an address without a scheme', async () => {
    const m = await setup(uvx);
    const before = readFileSync(m.settingsPath, 'utf8');
    expect(await m.saveVaultConfig('sat', { addr: 'vault.sat.example' })).toEqual({ ok: false, error: 'Address must start with https:// or http://' });
    expect(readFileSync(m.settingsPath, 'utf8')).toBe(before);
    m.shutdown();
  });

  it('after saving, Vault becomes available for that env', async () => {
    const m = await setup(uvx);
    expect(await m.saveVaultConfig('sat', { addr: 'https://vault.sat.example', role: 'vault_admin' })).toEqual({ ok: true });
    expect(m.availability('vault', 'sat')).toEqual({ available: true });
    expect(m.vaultConfig(m.getState().envs.find((e) => e.name === 'sat')!).role).toBe('vault_admin');
    m.shutdown();
  });

  it('vault unavailable when vault-mcp is missing', async () => {
    const m = await setup(async () => ({ ok: false, reason: 'Vault needs uv. Install it from https://docs.astral.sh/uv/ and reload the config.' }));
    expect(m.availability('vault', 'dev')).toEqual({ available: false, reason: 'Vault needs uv. Install it from https://docs.astral.sh/uv/ and reload the config.' });
    m.shutdown();
  });
});

describe('EnvSession reconnect and credentials-expired recovery', () => {
  const savedAwsConfig = process.env.AWS_CONFIG_FILE;
  afterEach(() => {
    process.env.AWS_CONFIG_FILE = savedAwsConfig;
  });

  async function setupReady() {
    const dir = mkdtempSync(join(tmpdir(), 'sessions-reconn-'));
    const arn = 'arn:aws:eks:us-west-2:222222222222:cluster/acme-dev';
    writeFileSync(
      join(dir, 'kubeconfig'),
      YAML.stringify({
        contexts: [{ name: 'acme-dev', context: { cluster: arn, user: arn } }],
        clusters: [{ name: arn, cluster: { server: 'https://x.invalid' } }],
        users: [{ name: arn, user: {} }],
      }),
    );
    writeFileSync(join(dir, 'aws-config'), '[default]\nregion = us-west-2\n[profile dev]\nrole_arn = arn:aws:iam::222222222222:role/ops\n');
    writeFileSync(join(dir, 'claude.json'), JSON.stringify({ mcpServers: { vault: { env: { VAULT_ADDR_DEV: 'https://vault.dev.example' } } } }));
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ kubeconfig: join(dir, 'kubeconfig') }));
    process.env.AWS_CONFIG_FILE = join(dir, 'aws-config');

    const made: Record<string, FakeTool> = {};
    const m = new EnvManager(
      dir,
      {
        radar: (ctx) => (made[`radar:${ctx.env.name}`] = new FakeTool('radar', ctx)),
        vault: (ctx) => (made[`vault:${ctx.env.name}`] = new FakeTool('vault', ctx)),
      },
      {
        detectVault: async () => ({ ok: true, command: ['uvx'], env: {}, startTimeoutMs: 60_000, ref: 'v0.4.5' }),
        claudeJsonPath: join(dir, 'claude.json'),
      },
    );
    await m.init();
    await m.vaultReady();
    const s = m.session('dev');
    // Simulate an already-authenticated env with valid credentials.
    (s as unknown as { cred?: { uri: string; token: string } }).cred = m.credServer.register('dev');
    s.state.status = 'ready';
    s.state.credsExpiresAt = Date.now() + 3600_000;
    m.active = 'dev';
    m.activeTool = 'vault';
    await s.ensureTool('vault');
    return { m, s, made };
  }

  it('reconnectTool prompts for MFA without disconnecting when AWS credentials have expired', async () => {
    const { m, s, made } = await setupReady();
    s.state.credsExpiresAt = Date.now() - 1000;
    await s.reconnectTool('vault');
    expect(s.state.status).toBe('ready');
    expect(s.state.prompt).toBe('mfa');
    expect(made['vault:dev'].stops).toBe(0);
    expect(made['vault:dev'].reconnects).toBe(0);
    m.shutdown();
  });

  it('reconnectTool calls tool.reconnect when credentials are still valid', async () => {
    const { m, s, made } = await setupReady();
    await s.reconnectTool('vault');
    expect(made['vault:dev'].reconnects).toBe(1);
    expect(s.state.prompt).toBeUndefined();
    m.shutdown();
  });

  it('credentials-expired event from a tool marks renewNeedsMfa and emits renew-needed', async () => {
    const { m, s, made } = await setupReady();
    const events: string[] = [];
    m.on('renew-needed', (name: string) => events.push(name));
    made['vault:dev'].ctx.emit('credentials-expired');
    expect(s.state.renewNeedsMfa).toBe(true);
    expect(events).toEqual(['dev']);
    // Subsequent reconnect when Vault is still unhealthy opens MFA prompt directly.
    made['vault:dev'].state.health = { state: 'failed', text: 'Vault sign-in failed' };
    await s.reconnectTool('vault');
    expect(s.state.prompt).toBe('mfa');
    m.shutdown();
  });
});
