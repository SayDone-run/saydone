export type McpTransportType = "stdio" | "http";

export type McpToolPolicy = "confirm" | "allow";

export type McpServerStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error"
  | "reconnecting";

export interface McpServerConfig {
  id: string;
  name: string;
  transport: McpTransportType;
  enabled: boolean;
  /** Stdio transport command (e.g. "npx") */
  command?: string;
  /** Stdio transport arguments */
  args?: string[];
  /** Non-secret environment variables for stdio child process */
  env?: Record<string, string>;
  /** Keys of env vars stored encrypted in safeStorage (never persisted in plain config) */
  secretEnvKeys?: string[];
  /** Remote HTTP/SSE server URL */
  url?: string;
  /** Non-secret HTTP headers */
  headers?: Record<string, string>;
  /** Keys of HTTP headers stored encrypted in safeStorage */
  secretHeaderKeys?: string[];
  /** Request timeout in milliseconds (default 20000) */
  timeoutMs?: number;
  /** Default policy for tools on this server — always "confirm" for newly added servers */
  defaultToolPolicy: McpToolPolicy;
  /** Per-tool policy overrides (keyed by raw tool name). Write/send/delete/pay tools always confirm. */
  toolPolicies?: Record<string, McpToolPolicy>;
}

export interface McpServerInput {
  id?: string;
  name: string;
  transport: McpTransportType;
  enabled?: boolean;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  secretEnv?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  secretHeaders?: Record<string, string>;
  timeoutMs?: number;
  defaultToolPolicy?: McpToolPolicy;
  toolPolicies?: Record<string, McpToolPolicy>;
}

export interface McpDiscoveredTool {
  serverId: string;
  rawName: string;
  namespacedName: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Informational only: whether the remote server set annotations.readOnlyHint=true. Never auto-trusted. */
  serverClaimedReadOnly: boolean;
  /** Local safety classification: true if tool appears to write, send, delete, pay, or execute commands. */
  detectedWriteRisk: boolean;
  /** Effective policy after applying user preference + mandatory confirm guardrails. */
  effectivePolicy: McpToolPolicy;
}

export interface McpServerRuntimeState {
  id: string;
  status: McpServerStatus;
  error?: string;
  tools: McpDiscoveredTool[];
  connectedAt?: number;
  reconnectAttempts: number;
}

export interface McpServerView extends McpServerConfig {
  runtime: McpServerRuntimeState;
}

export interface McpStarterPreset {
  id: string;
  name: string;
  description: string;
  packageName: string;
  verifiedVersion: string;
  command: string;
  args: string[];
  requiresPathArg?: boolean;
  defaultPathPlaceholder?: string;
  secretEnvFields?: {
    key: string;
    label: string;
    placeholder: string;
  }[];
  docsUrl: string;
}

export interface McpHostConfig {
  enabled: boolean;
  port: number;
  /** Also lets the other AI see and use the programs on the screen, not only the browser. */
  desktop?: boolean;
}

export interface McpHostStatus {
  enabled: boolean;
  running: boolean;
  host: string;
  port: number;
  url: string;
  hasToken: boolean;
  desktop: boolean;
  exposedTools: string[];
  error?: string;
}

export interface McpExtensionsSnapshot {
  servers: McpServerView[];
  starterPresets: McpStarterPreset[];
  host: McpHostStatus;
}

export interface McpImportPreviewItem {
  id: string;
  name: string;
  transport: McpTransportType;
  commandPreview: string;
  secretKeys: string[];
  input: McpServerInput;
}

export interface McpBridgeApi {
  getSnapshot: () => Promise<McpExtensionsSnapshot>;
  addServer: (input: McpServerInput) => Promise<McpExtensionsSnapshot>;
  removeServer: (serverId: string) => Promise<McpExtensionsSnapshot>;
  setServerEnabled: (serverId: string, enabled: boolean) => Promise<McpExtensionsSnapshot>;
  reconnectServer: (serverId: string) => Promise<McpExtensionsSnapshot>;
  setToolPolicy: (
    serverId: string,
    rawToolName: string,
    policy: McpToolPolicy,
  ) => Promise<McpExtensionsSnapshot>;
  importConfigJson: (jsonText: string) => Promise<{
    imported: string[];
    errors: string[];
    snapshot: McpExtensionsSnapshot;
  }>;
  setHostConfig: (patch: Partial<McpHostConfig>) => Promise<McpHostStatus>;
  getHostToken: () => Promise<{ token: string }>;
  regenerateHostToken: () => Promise<{ token: string; status: McpHostStatus }>;
  onUpdate: (cb: (snapshot: McpExtensionsSnapshot) => void) => () => void;
}
