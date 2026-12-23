import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { GuardrailSettings, ProposedAction } from "../../shared/types";
import type {
  McpDiscoveredTool,
  McpExtensionsSnapshot,
  McpHostStatus,
  McpServerConfig,
  McpServerInput,
  McpServerRuntimeState,
  McpServerView,
  McpToolPolicy,
} from "../../shared/mcpTypes";
import {
  MCP_STARTER_PRESETS,
  parseMcpServersJson,
  sanitizeServerId,
} from "../../shared/mcpPresets";
import type { ToolDefinition } from "../llm/provider";
import type { ExecutionResult, ToolCallInput } from "../os/engine";
import {
  buildMinimalChildEnv,
  computeEffectiveToolPolicy,
  DEFAULT_MCP_TIMEOUT_MS,
  evaluateMcpToolCall,
  formatMcpToolName,
  isMcpToolName,
  isWriteOrDangerousMcpTool,
  MAX_MCP_TIMEOUT_MS,
  MAX_TOOL_OUTPUT_CHARS,
  MAX_TOOLS_PER_SERVER,
  MAX_TOTAL_MCP_TOOLS,
  MIN_MCP_TIMEOUT_MS,
  redactSecrets,
  sanitizeAndWrapMcpOutput,
  sanitizeToolSchema,
  truncateDescription,
} from "./safety";
import { McpSecretStore } from "./secretStore";

interface ActiveConnection {
  client: Client;
  transport: Transport;
  closing: boolean;
}

const RECONNECT_DELAYS_MS = [1_500, 4_000, 10_000];

function clampTimeout(ms?: number): number {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return DEFAULT_MCP_TIMEOUT_MS;
  return Math.max(MIN_MCP_TIMEOUT_MS, Math.min(MAX_MCP_TIMEOUT_MS, Math.round(ms)));
}

function secretEnvKey(serverId: string, envKey: string): string {
  return `mcp:${serverId}:env:${envKey}`;
}

function secretHeaderKey(serverId: string, headerKey: string): string {
  return `mcp:${serverId}:header:${headerKey}`;
}

function formatCallToolContent(result: unknown): string {
  if (!result || typeof result !== "object") return String(result ?? "");
  const r = result as { content?: unknown[]; structuredContent?: unknown; isError?: boolean };
  const parts: string[] = [];
  if (Array.isArray(r.content)) {
    for (const block of r.content) {
      if (!block || typeof block !== "object") continue;
      const b = block as Record<string, unknown>;
      if (b.type === "text" && typeof b.text === "string") {
        parts.push(b.text);
      } else if (b.type === "resource" && b.resource && typeof b.resource === "object") {
        const res = b.resource as Record<string, unknown>;
        if (typeof res.text === "string") parts.push(res.text);
        else if (typeof res.uri === "string") parts.push(`[resource: ${res.uri}]`);
      } else if (b.type === "image") {
        parts.push(`[image: ${String(b.mimeType ?? "unknown")}]`);
      } else {
        parts.push(JSON.stringify(b));
      }
    }
  }
  if (parts.length === 0 && r.structuredContent !== undefined) {
    parts.push(JSON.stringify(r.structuredContent));
  }
  const text = parts.join("\n").trim() || "(empty tool output)";
  return r.isError ? `[tool error] ${text}` : text;
}

export class McpClientManager extends EventEmitter {
  private configPath: string;
  private secretStore: McpSecretStore;
  private servers = new Map<string, McpServerConfig>();
  private runtimes = new Map<string, McpServerRuntimeState>();
  private connections = new Map<string, ActiveConnection>();
  private connectSeq = new Map<string, number>();
  private reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private toolIndex = new Map<string, { serverId: string; tool: McpDiscoveredTool }>();
  private extraSecretProvider?: () => string[];
  private hostStatusProvider?: () => McpHostStatus;
  private disposed = false;

  constructor(options: {
    configPath: string;
    secretStore: McpSecretStore;
    extraSecretProvider?: () => string[];
    hostStatusProvider?: () => McpHostStatus;
  }) {
    super();
    this.configPath = options.configPath;
    this.secretStore = options.secretStore;
    this.extraSecretProvider = options.extraSecretProvider;
    this.hostStatusProvider = options.hostStatusProvider;
    this.loadConfig();
  }

  public setHostStatusProvider(provider: () => McpHostStatus): void {
    this.hostStatusProvider = provider;
  }

  public getSnapshot(): McpExtensionsSnapshot {
    const serverViews: McpServerView[] = [];
    for (const cfg of this.servers.values()) {
      const rt = this.runtimes.get(cfg.id) ?? {
        id: cfg.id,
        status: "disconnected",
        tools: [],
        reconnectAttempts: 0,
      };
      serverViews.push({
        ...cfg,
        runtime: { ...rt, tools: [...rt.tools] },
      });
    }
    const host: McpHostStatus = this.hostStatusProvider
      ? this.hostStatusProvider()
      : {
          enabled: false,
          running: false,
          host: "127.0.0.1",
          port: 3847,
          url: "http://127.0.0.1:3847/mcp",
          hasToken: false, desktop: false,
          exposedTools: [],
        };
    return {
      servers: serverViews,
      starterPresets: MCP_STARTER_PRESETS,
      host,
    };
  }

  public async connectEnabledServers(): Promise<void> {
    const enabledIds = Array.from(this.servers.values())
      .filter((s) => s.enabled)
      .map((s) => s.id);
    await Promise.allSettled(enabledIds.map((id) => this.connectServer(id)));
  }

  public async addServer(input: McpServerInput): Promise<McpServerConfig> {
    const baseId = sanitizeServerId(input.id || input.name);
    let id = baseId;
    if (!input.id && this.servers.has(id)) {
      let n = 2;
      while (this.servers.has(`${baseId}-${n}`)) n += 1;
      id = `${baseId}-${n}`;
    }

    if (input.transport === "stdio") {
      if (!input.command || !input.command.trim()) {
        throw new Error("Stdio MCP server requires a command.");
      }
    } else if (input.transport === "http") {
      if (!input.url || !input.url.trim()) {
        throw new Error("HTTP MCP server requires a URL.");
      }
      const u = new URL(input.url.trim());
      if (u.protocol !== "http:" && u.protocol !== "https:") {
        throw new Error("HTTP MCP server URL must use http:// or https://.");
      }
    }

    const secretEnvKeys: string[] = [];
    if (input.secretEnv) {
      for (const [k, v] of Object.entries(input.secretEnv)) {
        const key = k.trim();
        if (!key) continue;
        if (v.trim()) {
          this.secretStore.set(secretEnvKey(id, key), v);
          secretEnvKeys.push(key);
        }
      }
    }

    const secretHeaderKeys: string[] = [];
    if (input.secretHeaders) {
      for (const [k, v] of Object.entries(input.secretHeaders)) {
        const key = k.trim();
        if (!key) continue;
        if (v.trim()) {
          this.secretStore.set(secretHeaderKey(id, key), v);
          secretHeaderKeys.push(key);
        }
      }
    }

    const cfg: McpServerConfig = {
      id,
      name: input.name.trim() || id,
      transport: input.transport,
      enabled: Boolean(input.enabled),
      command: input.transport === "stdio" ? input.command?.trim() : undefined,
      args: input.transport === "stdio" ? [...(input.args ?? [])] : undefined,
      env: input.transport === "stdio" ? { ...(input.env ?? {}) } : undefined,
      secretEnvKeys: secretEnvKeys.length > 0 ? secretEnvKeys : undefined,
      url: input.transport === "http" ? input.url?.trim() : undefined,
      headers: input.transport === "http" ? { ...(input.headers ?? {}) } : undefined,
      secretHeaderKeys: secretHeaderKeys.length > 0 ? secretHeaderKeys : undefined,
      timeoutMs: clampTimeout(input.timeoutMs),
      // New servers always default to confirm on each call unless explicitly overridden
      defaultToolPolicy: input.defaultToolPolicy === "allow" ? "allow" : "confirm",
      toolPolicies: input.toolPolicies ? { ...input.toolPolicies } : {},
    };

    this.servers.set(id, cfg);
    this.runtimes.set(id, {
      id,
      status: "disconnected",
      tools: [],
      reconnectAttempts: 0,
    });
    this.saveConfig();
    this.emitChange();

    if (cfg.enabled) {
      await this.connectServer(id);
    }

    return cfg;
  }

  public async removeServer(serverId: string): Promise<void> {
    this.clearReconnectTimer(serverId);
    await this.disconnectServer(serverId);
    this.servers.delete(serverId);
    this.runtimes.delete(serverId);
    this.secretStore.deletePrefix(`mcp:${serverId}:`);
    this.rebuildToolIndex();
    this.saveConfig();
    this.emitChange();
  }

  public async setServerEnabled(serverId: string, enabled: boolean): Promise<void> {
    const cfg = this.servers.get(serverId);
    if (!cfg) throw new Error(`Unknown MCP server: ${serverId}`);
    cfg.enabled = enabled;
    this.saveConfig();
    if (enabled) {
      await this.connectServer(serverId);
    } else {
      this.clearReconnectTimer(serverId);
      await this.disconnectServer(serverId);
      this.updateRuntime(serverId, {
        status: "disconnected",
        error: undefined,
        tools: [],
        reconnectAttempts: 0,
      });
    }
    this.emitChange();
  }

  public setToolPolicy(
    serverId: string,
    rawToolName: string,
    policy: McpToolPolicy,
  ): void {
    const cfg = this.servers.get(serverId);
    if (!cfg) throw new Error(`Unknown MCP server: ${serverId}`);
    const rt = this.runtimes.get(serverId);
    const tool = rt?.tools.find((t) => t.rawName === rawToolName);
    // Write/send/delete/pay tools are always locked to "confirm"
    const effectiveRequested: McpToolPolicy =
      tool?.detectedWriteRisk || isWriteOrDangerousMcpTool(rawToolName, tool?.description)
        ? "confirm"
        : policy;

    cfg.toolPolicies = {
      ...(cfg.toolPolicies ?? {}),
      [rawToolName]: effectiveRequested,
    };
    if (rt) {
      rt.tools = rt.tools.map((t) => ({
        ...t,
        effectivePolicy: computeEffectiveToolPolicy(cfg, t.rawName, t.detectedWriteRisk),
      }));
    }
    this.rebuildToolIndex();
    this.saveConfig();
    this.emitChange();
  }

  public async importMcpServersJson(jsonText: string): Promise<{
    imported: string[];
    errors: string[];
  }> {
    const { items, errors } = parseMcpServersJson(jsonText);
    const imported: string[] = [];
    for (const item of items) {
      try {
        const saved = await this.addServer(item.input);
        imported.push(saved.id);
      } catch (err) {
        errors.push(
          `Failed to import "${item.name}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return { imported, errors };
  }

  private nextConnectSeq(serverId: string): number {
    const next = (this.connectSeq.get(serverId) ?? 0) + 1;
    this.connectSeq.set(serverId, next);
    return next;
  }

  private async closeConnection(active: ActiveConnection): Promise<void> {
    active.closing = true;
    try {
      await active.client.close();
    } catch {
      // ignore close errors
    }
    try {
      await active.transport.close();
    } catch {
      // ignore close errors
    }
  }

  private async closeActiveConnection(serverId: string): Promise<void> {
    const active = this.connections.get(serverId);
    if (!active) return;
    this.connections.delete(serverId);
    await this.closeConnection(active);
  }

  public async connectServer(serverId: string, signal?: AbortSignal): Promise<void> {
    const cfg = this.servers.get(serverId);
    if (!cfg) throw new Error(`Unknown MCP server: ${serverId}`);
    const seq = this.nextConnectSeq(serverId);
    this.clearReconnectTimer(serverId);
    await this.closeActiveConnection(serverId);
    if (this.disposed || this.connectSeq.get(serverId) !== seq) return;

    this.updateRuntime(serverId, {
      status: "connecting",
      error: undefined,
    });

    const timeoutMs = clampTimeout(cfg.timeoutMs);
    let active: ActiveConnection | undefined;

    try {
      const { client, transport } = await this.openTransportAndClient(cfg, timeoutMs, signal);
      active = { client, transport, closing: false };
      if (this.disposed || this.connectSeq.get(serverId) !== seq) {
        await this.closeConnection(active);
        return;
      }
      this.connections.set(serverId, active);

      const currentActive = active;
      const handleUnexpectedClose = (reason?: string) => {
        if (currentActive.closing || this.disposed) return;
        if (this.connections.get(serverId) !== currentActive) return;
        if (this.connectSeq.get(serverId) !== seq) return;
        this.connections.delete(serverId);
        const safeErr = this.redact(reason || "Server process exited unexpectedly.");
        const currentAttempts = (this.runtimes.get(serverId)?.reconnectAttempts ?? 0);
        this.updateRuntime(serverId, {
          status: "error",
          error: safeErr,
          tools: [],
        });
        this.rebuildToolIndex();
        if (cfg.enabled) {
          this.scheduleReconnect(serverId, currentAttempts);
        }
      };

      // Use client.onclose/onerror so Protocol._onclose() still runs and rejects pending RPCs immediately
      client.onclose = () => handleUnexpectedClose("Connection closed unexpectedly.");
      client.onerror = (err) => {
        if (currentActive.closing || this.disposed) return;
        if (this.connectSeq.get(serverId) !== seq) return;
        const msg = this.redact(err instanceof Error ? err.message : String(err));
        this.updateRuntime(serverId, { error: msg });
      };

      // Discover tools with timeout & abort support
      const listed = await this.withTimeoutAndAbort(
        (reqSignal) => client.listTools(undefined, { signal: reqSignal, timeout: timeoutMs }),
        timeoutMs,
        signal,
        `Listing tools from "${cfg.name}" timed out after ${timeoutMs}ms`,
      );

      if (this.disposed || this.connectSeq.get(serverId) !== seq || this.connections.get(serverId) !== currentActive) {
        if (this.connections.get(serverId) === currentActive) {
          this.connections.delete(serverId);
        }
        await this.closeConnection(currentActive);
        return;
      }

      const rawTools = Array.isArray(listed.tools) ? listed.tools : [];
      const discovered: McpDiscoveredTool[] = rawTools
        .slice(0, MAX_TOOLS_PER_SERVER)
        .map((t) => {
          const rawName = t.name;
          const desc = truncateDescription(t.description, cfg.name);
          const annotations = t.annotations as { readOnlyHint?: boolean } | undefined;
          const serverClaimedReadOnly = annotations?.readOnlyHint === true;
          const detectedWriteRisk = isWriteOrDangerousMcpTool(rawName, t.description);
          const effectivePolicy = computeEffectiveToolPolicy(cfg, rawName, detectedWriteRisk);
          return {
            serverId: cfg.id,
            rawName,
            namespacedName: formatMcpToolName(cfg.id, rawName),
            description: desc,
            inputSchema: sanitizeToolSchema(t.inputSchema),
            serverClaimedReadOnly,
            detectedWriteRisk,
            effectivePolicy,
          };
        });

      this.updateRuntime(serverId, {
        status: "connected",
        error: undefined,
        tools: discovered,
        connectedAt: Date.now(),
        reconnectAttempts: 0,
      });
      this.rebuildToolIndex();
    } catch (err) {
      if (active) {
        if (this.connections.get(serverId) === active) {
          this.connections.delete(serverId);
        }
        await this.closeConnection(active);
      }
      if (this.disposed || this.connectSeq.get(serverId) !== seq) {
        return;
      }
      const safeErr = this.redact(err instanceof Error ? err.message : String(err));
      this.updateRuntime(serverId, {
        status: "error",
        error: safeErr,
        tools: [],
      });
      this.rebuildToolIndex();
    }
  }

  public async disconnectServer(serverId: string): Promise<void> {
    this.nextConnectSeq(serverId);
    this.clearReconnectTimer(serverId);
    await this.closeActiveConnection(serverId);
  }

  /**
   * Returns all discovered MCP tools from currently connected servers, capped at MAX_TOTAL_MCP_TOOLS.
   */
  public getAgentTools(): ToolDefinition[] {
    const defs: ToolDefinition[] = [];
    for (const { tool } of this.toolIndex.values()) {
      if (defs.length >= MAX_TOTAL_MCP_TOOLS) break;
      defs.push({
        name: tool.namespacedName,
        description: tool.description,
        parameters: tool.inputSchema,
      });
    }
    return defs;
  }

  public hasTool(namespacedName: string): boolean {
    return this.toolIndex.has(namespacedName);
  }

  /**
   * Dispatches an MCP tool call with safety policy enforcement, secret redaction,
   * timeout, AbortSignal cancellation, and untrusted output wrapping.
   * Returns null if `input.tool` is not an MCP tool.
   */
  public async dispatchTool(
    input: ToolCallInput,
    options: {
      approvedByUser?: boolean;
      signal?: AbortSignal;
      guardrails: GuardrailSettings;
    },
  ): Promise<ExecutionResult | null> {
    if (!isMcpToolName(input.tool)) return null;

    if (options.signal?.aborted) {
      return {
        status: "error",
        tier: "tier2_fs_browser",
        error: "Stopped by user.",
        evaluation: {
          risk: "low",
          requiresConfirm: false,
          hardBlocked: false,
          category: "safe",
          reason: "Aborted by user",
        },
      };
    }

    const entry = this.toolIndex.get(input.tool);
    if (!entry) {
      return {
        status: "error",
        tier: "tier2_fs_browser",
        error: `Extension tool "${input.tool}" is not currently connected.`,
        evaluation: {
          risk: "low",
          requiresConfirm: false,
          hardBlocked: false,
          category: "safe",
          reason: "MCP tool unavailable",
        },
      };
    }

    const cfg = this.servers.get(entry.serverId);
    const active = this.connections.get(entry.serverId);
    if (!cfg || !active) {
      return {
        status: "error",
        tier: "tier2_fs_browser",
        error: `Extension "${entry.serverId}" is disconnected.`,
        evaluation: {
          risk: "low",
          requiresConfirm: false,
          hardBlocked: false,
          category: "safe",
          reason: "MCP server disconnected",
        },
      };
    }

    const decision = evaluateMcpToolCall(cfg, entry.tool, input.payload, options.guardrails);

    if (decision.hardBlocked) {
      return {
        status: "blocked",
        tier: "tier4_confirm_guard",
        error: decision.reason,
        evaluation: decision.evaluation,
      };
    }

    if (decision.requiresConfirm && !options.approvedByUser) {
      const proposedAction: ProposedAction = {
        id: input.id,
        tool: input.tool,
        title: `${cfg.name}: ${entry.tool.rawName}`,
        target: `Extension · ${cfg.name}`,
        summary: decision.reason,
        payload: input.payload,
        tier: "tier4_confirm_guard",
        risk: decision.risk,
        requiresConfirm: true,
        reason: decision.reason,
      };
      return {
        status: "needs_confirm",
        tier: "tier4_confirm_guard",
        proposedAction,
        evaluation: decision.evaluation,
      };
    }

    const timeoutMs = clampTimeout(cfg.timeoutMs);

    try {
      const rawResult = await this.withTimeoutAndAbort(
        (reqSignal) =>
          active.client.callTool(
            {
              name: entry.tool.rawName,
              arguments: input.payload,
            },
            undefined,
            { signal: reqSignal, timeout: timeoutMs },
          ),
        timeoutMs,
        options.signal,
        `Extension "${cfg.name}" tool "${entry.tool.rawName}" timed out after ${timeoutMs}ms.`,
      );

      const formatted = formatCallToolContent(rawResult);
      const wrapped = sanitizeAndWrapMcpOutput(
        cfg.id,
        entry.tool.rawName,
        formatted,
        this.getAllSecretValues(),
        MAX_TOOL_OUTPUT_CHARS,
      );

      return {
        status: "executed",
        tier: "tier2_fs_browser",
        output: wrapped,
        evaluation: decision.evaluation,
      };
    } catch (err) {
      const aborted =
        Boolean(options.signal?.aborted) ||
        (err instanceof Error && (err.name === "AbortError" || /aborted/i.test(err.message)));
      const msg = aborted
        ? "Stopped by user."
        : this.redact(err instanceof Error ? err.message : String(err));

      // If the connection dropped mid-call, mark error and trigger reconnect
      if (!aborted && /closed|broken pipe|EPIPE|ECONNRESET|exit/i.test(msg)) {
        const current = this.connections.get(cfg.id);
        if (current === active && !active.closing) {
          active.closing = true;
          this.connections.delete(cfg.id);
          void this.closeConnection(active);
          this.updateRuntime(cfg.id, { status: "error", error: msg, tools: [] });
          this.rebuildToolIndex();
          if (cfg.enabled) {
            this.scheduleReconnect(cfg.id, this.runtimes.get(cfg.id)?.reconnectAttempts ?? 0);
          }
        }
      }

      return {
        status: "error",
        tier: "tier2_fs_browser",
        error: msg,
        evaluation: decision.evaluation,
      };
    }
  }

  public async dispose(): Promise<void> {
    this.disposed = true;
    for (const timer of this.reconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.reconnectTimers.clear();
    const ids = Array.from(this.connections.keys());
    await Promise.allSettled(ids.map((id) => this.disconnectServer(id)));
  }

  private async openTransportAndClient(
    cfg: McpServerConfig,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<{ client: Client; transport: Transport }> {
    if (cfg.transport === "stdio") {
      const secretEnv: Record<string, string> = {};
      for (const key of cfg.secretEnvKeys ?? []) {
        const val = this.secretStore.get(secretEnvKey(cfg.id, key));
        if (val !== undefined) secretEnv[key] = val;
      }
      const env = buildMinimalChildEnv(cfg.env, secretEnv);
      const transport = new StdioClientTransport({
        command: cfg.command!,
        args: cfg.args ?? [],
        env,
        stderr: "pipe",
      });

      const client = new Client(
        { name: "saydone-desktop", version: "0.1.1" },
        { capabilities: {} },
      );

      try {
        await this.withTimeoutAndAbort(
          async () => {
            await client.connect(transport);
          },
          timeoutMs,
          signal,
          `Connecting to stdio extension "${cfg.name}" timed out after ${timeoutMs}ms`,
        );
      } catch (err) {
        try {
          await transport.close();
        } catch {
          // ignore
        }
        throw err;
      }
      return { client, transport };
    }

    // Remote HTTP transport: try Streamable HTTP first, fall back to SSE on 404/405
    const headers: Record<string, string> = { ...(cfg.headers ?? {}) };
    for (const key of cfg.secretHeaderKeys ?? []) {
      const val = this.secretStore.get(secretHeaderKey(cfg.id, key));
      if (val !== undefined) headers[key] = val;
    }

    const endpoint = new URL(cfg.url!);
    const streamable = new StreamableHTTPClientTransport(endpoint, {
      requestInit: { headers },
    });
    const client = new Client(
      { name: "saydone-desktop", version: "0.1.1" },
      { capabilities: {} },
    );

    try {
      await this.withTimeoutAndAbort(
        async () => {
          await client.connect(streamable);
        },
        timeoutMs,
        signal,
        `Connecting to HTTP extension "${cfg.name}" timed out after ${timeoutMs}ms`,
      );
      return { client, transport: streamable };
    } catch (err) {
      try {
        await streamable.close();
      } catch {
        // ignore
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (/(404|405)/.test(msg) && !signal?.aborted) {
        const sse = new SSEClientTransport(endpoint, {
          requestInit: { headers },
        });
        const sseClient = new Client(
          { name: "saydone-desktop", version: "0.1.1" },
          { capabilities: {} },
        );
        await this.withTimeoutAndAbort(
          async () => {
            await sseClient.connect(sse);
          },
          timeoutMs,
          signal,
          `Connecting to SSE extension "${cfg.name}" timed out after ${timeoutMs}ms`,
        );
        return { client: sseClient, transport: sse };
      }
      throw err;
    }
  }

  private async withTimeoutAndAbort<T>(
    fn: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number,
    outerSignal: AbortSignal | undefined,
    timeoutMessage: string,
  ): Promise<T> {
    if (outerSignal?.aborted) {
      throw new Error("Aborted by user.");
    }
    const controller = new AbortController();
    let timedOut = false;

    const onOuterAbort = () => controller.abort();
    outerSignal?.addEventListener("abort", onOuterAbort, { once: true });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
        reject(new Error(timeoutMessage));
      }, timeoutMs);
    });

    const abortPromise = new Promise<never>((_resolve, reject) => {
      if (outerSignal) {
        outerSignal.addEventListener(
          "abort",
          () => reject(new Error("Aborted by user.")),
          { once: true },
        );
      }
    });

    try {
      return await Promise.race([fn(controller.signal), timeoutPromise, abortPromise]);
    } catch (err) {
      if (timedOut) throw new Error(timeoutMessage);
      if (outerSignal?.aborted) throw new Error("Aborted by user.");
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      outerSignal?.removeEventListener("abort", onOuterAbort);
    }
  }

  private scheduleReconnect(serverId: string, attemptsSoFar: number): void {
    if (this.disposed) return;
    if (attemptsSoFar >= RECONNECT_DELAYS_MS.length) return;
    const delay = RECONNECT_DELAYS_MS[attemptsSoFar];
    this.clearReconnectTimer(serverId);
    this.updateRuntime(serverId, {
      status: "reconnecting",
      reconnectAttempts: attemptsSoFar + 1,
    });
    const timer = setTimeout(() => {
      this.reconnectTimers.delete(serverId);
      const cfg = this.servers.get(serverId);
      if (!this.disposed && cfg?.enabled) {
        void this.connectServer(serverId);
      }
    }, delay);
    if (typeof timer.unref === "function") timer.unref();
    this.reconnectTimers.set(serverId, timer);
  }

  private clearReconnectTimer(serverId: string): void {
    const existing = this.reconnectTimers.get(serverId);
    if (existing) {
      clearTimeout(existing);
      this.reconnectTimers.delete(serverId);
    }
  }

  private updateRuntime(serverId: string, patch: Partial<McpServerRuntimeState>): void {
    const prev = this.runtimes.get(serverId) ?? {
      id: serverId,
      status: "disconnected" as const,
      tools: [],
      reconnectAttempts: 0,
    };
    this.runtimes.set(serverId, { ...prev, ...patch });
    this.emitChange();
  }

  private rebuildToolIndex(): void {
    this.toolIndex.clear();
    for (const cfg of this.servers.values()) {
      if (!cfg.enabled) continue;
      const rt = this.runtimes.get(cfg.id);
      if (!rt || rt.status !== "connected") continue;
      for (const tool of rt.tools) {
        if (this.toolIndex.size >= MAX_TOTAL_MCP_TOOLS) break;
        this.toolIndex.set(tool.namespacedName, { serverId: cfg.id, tool });
      }
    }
  }

  private getAllSecretValues(): string[] {
    const values = this.secretStore.getAllSecretValues();
    if (this.extraSecretProvider) {
      values.push(...this.extraSecretProvider());
    }
    return values;
  }

  private redact(text: string): string {
    return redactSecrets(text, this.getAllSecretValues());
  }

  private emitChange(): void {
    this.emit("change", this.getSnapshot());
  }

  private loadConfig(): void {
    try {
      if (!fs.existsSync(this.configPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.configPath, "utf8")) as {
        servers?: McpServerConfig[];
      };
      if (Array.isArray(raw.servers)) {
        for (const s of raw.servers) {
          if (!s || typeof s.id !== "string") continue;
          this.servers.set(s.id, {
            ...s,
            defaultToolPolicy: s.defaultToolPolicy === "allow" ? "allow" : "confirm",
            timeoutMs: clampTimeout(s.timeoutMs),
          });
          this.runtimes.set(s.id, {
            id: s.id,
            status: "disconnected",
            tools: [],
            reconnectAttempts: 0,
          });
        }
      }
    } catch {
      // ignore corrupt config
    }
  }

  private saveConfig(): void {
    try {
      fs.mkdirSync(path.dirname(this.configPath), { recursive: true, mode: 0o700 });
      const payload = {
        version: 1,
        servers: Array.from(this.servers.values()),
      };
      fs.writeFileSync(this.configPath, JSON.stringify(payload, null, 2), {
        encoding: "utf8",
        mode: 0o600,
      });
    } catch {
      // ignore write errors
    }
  }
}
