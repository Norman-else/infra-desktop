import type { EnvInfo, ToolKind, ToolState } from '../../shared/types';
import type { Settings } from '../settings';
import type { VaultEnvConfig } from '../vault-config';
import type { VaultMcpReady } from '../vault-mcp';

/** What an environment hands to each of its tools. */
export interface ToolContext {
  env: EnvInfo;
  /** Process env carrying the environment's AWS credentials (via the local credential endpoint). */
  credentialEnv(): NodeJS.ProcessEnv;
  /** Path of the env's single-context kubeconfig (written on demand). */
  kubeconfig(): string;
  settings: Settings;
  /** Commands as argv: executable followed by leading arguments. */
  binaries: { radar?: string[] };
  /** Vault tool only: how to run vault-mcp (checkout or uvx) and this env's Vault settings. */
  vault?: { mcp: VaultMcpReady; config: VaultEnvConfig };
  /** The tool's state changed; push app state. */
  onChange(): void;
  /** Ask the window to reload this tool's page, or tell the env its AWS credentials were rejected. */
  emit(event: 'reload-view' | 'credentials-expired'): void;
}

/** A per-environment app shown in the window (Radar, Vault). */
export interface Tool {
  readonly kind: ToolKind;
  readonly state: ToolState;
  /** Start (or restart after an error); resolves once ready or failed — never rejects. */
  start(): Promise<void>;
  stop(): void;
  /** The environment's AWS credentials were renewed. */
  onCredentialsRenewed(): Promise<void>;
  /** User-requested reconnect / re-login without disconnecting the environment. */
  reconnect?(): Promise<void>;
}
