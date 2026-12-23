import { FeedbackBanner, PillButton, SurfaceCard, ToggleSwitch } from "./ui";
import React, { useEffect, useMemo, useState } from "react";
import {
  Blocks,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileJson,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
} from "lucide-react";
import type {
  McpExtensionsSnapshot,
  McpServerInput,
  McpStarterPreset,
  McpToolPolicy,
} from "../../shared/mcpTypes";
import {
  formatCommandPreview,
  MCP_STARTER_PRESETS,
  parseMcpServersJson,
} from "../../shared/mcpPresets";

interface ExtensionsPanelProps {
  previewDemo?: boolean;
}

const DEMO_SNAPSHOT: McpExtensionsSnapshot = {
  servers: [
    {
      id: "filesystem",
      name: "Filesystem",
      transport: "stdio",
      enabled: true,
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", "/Users/demo/Documents"],
      defaultToolPolicy: "confirm",
      toolPolicies: { read_text_file: "allow", list_directory: "allow" },
      runtime: {
        id: "filesystem",
        status: "connected",
        connectedAt: Date.now(),
        reconnectAttempts: 0,
        tools: [
          {
            serverId: "filesystem",
            rawName: "read_text_file",
            namespacedName: "mcp__filesystem__read_text_file",
            description: "[Extension: Filesystem] Read complete contents of a file as text.",
            inputSchema: { type: "object", properties: { path: { type: "string" } } },
            serverClaimedReadOnly: true,
            detectedWriteRisk: false,
            effectivePolicy: "allow",
          },
          {
            serverId: "filesystem",
            rawName: "list_directory",
            namespacedName: "mcp__filesystem__list_directory",
            description: "[Extension: Filesystem] List files and folders inside an allowed path.",
            inputSchema: { type: "object", properties: { path: { type: "string" } } },
            serverClaimedReadOnly: true,
            detectedWriteRisk: false,
            effectivePolicy: "allow",
          },
          {
            serverId: "filesystem",
            rawName: "write_file",
            namespacedName: "mcp__filesystem__write_file",
            description: "[Extension: Filesystem] Create or overwrite a file in an allowed path.",
            inputSchema: { type: "object", properties: { path: { type: "string" } } },
            serverClaimedReadOnly: false,
            detectedWriteRisk: true,
            effectivePolicy: "confirm",
          },
        ],
      },
    },
    {
      id: "memory",
      name: "Memory Graph",
      transport: "stdio",
      enabled: true,
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-memory"],
      defaultToolPolicy: "confirm",
      toolPolicies: {},
      runtime: {
        id: "memory",
        status: "connected",
        connectedAt: Date.now(),
        reconnectAttempts: 0,
        tools: [
          {
            serverId: "memory",
            rawName: "read_graph",
            namespacedName: "mcp__memory__read_graph",
            description: "[Extension: Memory Graph] Read the entire local knowledge graph.",
            inputSchema: { type: "object", properties: {} },
            serverClaimedReadOnly: true,
            detectedWriteRisk: false,
            effectivePolicy: "confirm",
          },
          {
            serverId: "memory",
            rawName: "create_entities",
            namespacedName: "mcp__memory__create_entities",
            description: "[Extension: Memory Graph] Create multiple new entities in the graph.",
            inputSchema: { type: "object", properties: {} },
            serverClaimedReadOnly: false,
            detectedWriteRisk: true,
            effectivePolicy: "confirm",
          },
        ],
      },
    },
  ],
  starterPresets: MCP_STARTER_PRESETS,
  host: {
    enabled: false,
    running: false,
    host: "127.0.0.1",
    port: 3847,
    url: "http://127.0.0.1:3847/mcp",
    hasToken: true,
    desktop: false,
    exposedTools: [
      "browser_open",
      "browser_snapshot",
      "browser_read_page",
      "browser_click",
      "browser_type",
      "browser_scroll",
    ],
  },
};

const EMPTY_SNAPSHOT: McpExtensionsSnapshot = {
  servers: [],
  starterPresets: MCP_STARTER_PRESETS,
  host: {
    enabled: false,
    running: false,
    host: "127.0.0.1",
    port: 3847,
    url: "http://127.0.0.1:3847/mcp",
    hasToken: false,
    desktop: false,
    exposedTools: [
      "browser_open",
      "browser_snapshot",
      "browser_read_page",
      "browser_click",
      "browser_type",
      "browser_scroll",
    ],
  },
};

interface AiClient {
  id: string;
  label: string;
  command: (url: string, token: string) => string;
}

/** Programs that run on this computer, so they reach SayDone without opening it to the internet. */
const AI_CLIENTS: AiClient[] = [
  {
    id: "claude",
    label: "Claude Code",
    command: (url, token) => `claude mcp add --transport http --scope user saydone ${url} --header "Authorization: Bearer ${token}"`,
  },
  {
    id: "grok",
    label: "Grok Build",
    command: (url, token) => `grok mcp add --transport http saydone ${url} --header "Authorization: Bearer ${token}"`,
  },
  {
    id: "antigravity",
    label: "Google Antigravity",
    command: (url, token) => `agy mcp add --type http -H "Authorization: Bearer ${token}" saydone ${url}`,
  },
];

export const ExtensionsPanel: React.FC<ExtensionsPanelProps> = ({ previewDemo }) => {
  const mcpApi = window.saydone?.mcp;
  const [snapshot, setSnapshot] = useState<McpExtensionsSnapshot>(() =>
    previewDemo && !mcpApi ? DEMO_SNAPSHOT : EMPTY_SNAPSHOT,
  );
  const [expandedServers, setExpandedServers] = useState<Record<string, boolean>>({
    filesystem: Boolean(previewDemo && !mcpApi),
  });
  const [selectedPreset, setSelectedPreset] = useState<McpStarterPreset | null>(null);
  const [presetPathArg, setPresetPathArg] = useState("");
  const [presetSecrets, setPresetSecrets] = useState<Record<string, string>>({});
  const [addMode, setAddMode] = useState<"none" | "custom" | "import">("none");

  // Custom server form state
  const [customName, setCustomName] = useState("");
  const [customTransport, setCustomTransport] = useState<"stdio" | "http">("stdio");
  const [customCommand, setCustomCommand] = useState("npx");
  const [customArgs, setCustomArgs] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [customSecretKey, setCustomSecretKey] = useState("");
  const [customSecretVal, setCustomSecretVal] = useState("");

  // Import JSON state
  const [importText, setImportText] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  // Host MCP server token state
  const [copiedClient, setCopiedClient] = useState<string | null>(null);
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    if (!mcpApi) return;
    void mcpApi.getSnapshot().then(setSnapshot);
    return mcpApi.onUpdate((next) => setSnapshot(next));
  }, [mcpApi]);

  const importPreview = useMemo(() => {
    if (!importText.trim()) return null;
    return parseMcpServersJson(importText);
  }, [importText]);

  const customArgsList = useMemo(
    () =>
      customArgs
        .trim()
        .split(/\s+/)
        .filter(Boolean),
    [customArgs],
  );

  const customCommandPreview = formatCommandPreview(
    customTransport,
    customCommand,
    customArgsList,
    customUrl,
  );

  const presetCommandPreview = useMemo(() => {
    if (!selectedPreset) return "";
    const args = selectedPreset.requiresPathArg
      ? [...selectedPreset.args, presetPathArg.trim() || selectedPreset.defaultPathPlaceholder || "<folder>"]
      : selectedPreset.args;
    return formatCommandPreview("stdio", selectedPreset.command, args);
  }, [selectedPreset, presetPathArg]);

  const handleAddServer = async (input: McpServerInput) => {
    setFeedback(null);
    if (mcpApi) {
      try {
        const next = await mcpApi.addServer(input);
        setSnapshot(next);
        setFeedback(`Added "${input.name}".`);
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : String(err));
      }
      return;
    }
    // Browser preview fallback
    const id = (input.id || input.name).toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
    setSnapshot((prev) => ({
      ...prev,
      servers: [
        ...prev.servers,
        {
          id,
          name: input.name,
          transport: input.transport,
          enabled: Boolean(input.enabled),
          command: input.command,
          args: input.args,
          url: input.url,
          defaultToolPolicy: "confirm",
          toolPolicies: {},
          runtime: {
            id,
            status: input.enabled ? "connected" : "disconnected",
            tools: [],
            reconnectAttempts: 0,
          },
        },
      ],
    }));
    setFeedback(`Added "${input.name}" (preview mode).`);
  };

  const handleAddPreset = async (enableNow: boolean) => {
    if (!selectedPreset) return;
    if (selectedPreset.requiresPathArg && !presetPathArg.trim()) {
      setFeedback("Enter an allowed folder path before adding Filesystem.");
      return;
    }
    const args = selectedPreset.requiresPathArg
      ? [...selectedPreset.args, presetPathArg.trim()]
      : [...selectedPreset.args];
    const secretEnv: Record<string, string> = {};
    for (const f of selectedPreset.secretEnvFields ?? []) {
      if (presetSecrets[f.key]?.trim()) {
        secretEnv[f.key] = presetSecrets[f.key].trim();
      }
    }
    await handleAddServer({
      id: selectedPreset.id,
      name: selectedPreset.name,
      transport: "stdio",
      enabled: enableNow,
      command: selectedPreset.command,
      args,
      secretEnv,
      defaultToolPolicy: "confirm",
    });
    setSelectedPreset(null);
    setPresetPathArg("");
    setPresetSecrets({});
  };

  const handleAddCustom = async (enableNow: boolean) => {
    if (!customName.trim()) {
      setFeedback("Enter a name for the extension.");
      return;
    }
    const input: McpServerInput =
      customTransport === "stdio"
        ? {
            name: customName.trim(),
            transport: "stdio",
            enabled: enableNow,
            command: customCommand.trim(),
            args: customArgsList,
            secretEnv:
              customSecretKey.trim() && customSecretVal.trim()
                ? { [customSecretKey.trim()]: customSecretVal.trim() }
                : undefined,
            defaultToolPolicy: "confirm",
          }
        : {
            name: customName.trim(),
            transport: "http",
            enabled: enableNow,
            url: customUrl.trim(),
            secretHeaders:
              customSecretKey.trim() && customSecretVal.trim()
                ? { [customSecretKey.trim()]: customSecretVal.trim() }
                : undefined,
            defaultToolPolicy: "confirm",
          };
    await handleAddServer(input);
    setCustomName("");
    setCustomArgs("");
    setCustomUrl("");
    setCustomSecretKey("");
    setCustomSecretVal("");
    setAddMode("none");
  };

  const handleImportJson = async () => {
    if (!importText.trim()) return;
    if (mcpApi) {
      const res = await mcpApi.importConfigJson(importText);
      setSnapshot(res.snapshot);
      setFeedback(
        res.imported.length > 0
          ? `Imported ${res.imported.length} extension(s) (disabled until you enable them).${res.errors.length ? " " + res.errors.join(" ") : ""}`
          : res.errors.join(" ") || "Nothing imported.",
      );
      if (res.imported.length > 0) {
        setImportText("");
        setAddMode("none");
      }
      return;
    }
    const parsed = parseMcpServersJson(importText);
    for (const item of parsed.items) {
      await handleAddServer(item.input);
    }
    setImportText("");
    setAddMode("none");
  };

  const handleToggleServer = async (id: string, enabled: boolean) => {
    if (mcpApi) {
      setSnapshot(await mcpApi.setServerEnabled(id, enabled));
      return;
    }
    setSnapshot((prev) => ({
      ...prev,
      servers: prev.servers.map((s) =>
        s.id === id
          ? {
              ...s,
              enabled,
              runtime: { ...s.runtime, status: enabled ? "connected" : "disconnected" },
            }
          : s,
      ),
    }));
  };

  const handleRemoveServer = async (id: string) => {
    if (mcpApi) {
      setSnapshot(await mcpApi.removeServer(id));
      return;
    }
    setSnapshot((prev) => ({
      ...prev,
      servers: prev.servers.filter((s) => s.id !== id),
    }));
  };

  const handleReconnect = async (id: string) => {
    if (mcpApi) {
      setSnapshot(await mcpApi.reconnectServer(id));
    }
  };

  const handleSetToolPolicy = async (
    serverId: string,
    rawToolName: string,
    policy: McpToolPolicy,
  ) => {
    if (mcpApi) {
      setSnapshot(await mcpApi.setToolPolicy(serverId, rawToolName, policy));
      return;
    }
    setSnapshot((prev) => ({
      ...prev,
      servers: prev.servers.map((s) =>
        s.id === serverId
          ? {
              ...s,
              toolPolicies: { ...(s.toolPolicies ?? {}), [rawToolName]: policy },
              runtime: {
                ...s.runtime,
                tools: s.runtime.tools.map((t) =>
                  t.rawName === rawToolName && !t.detectedWriteRisk
                    ? { ...t, effectivePolicy: policy }
                    : t,
                ),
              },
            }
          : s,
      ),
    }));
  };

  const handleToggleHost = async (enabled: boolean) => {
    if (mcpApi) {
      const status = await mcpApi.setHostConfig({ enabled });
      setSnapshot((prev) => ({ ...prev, host: status }));
      return;
    }
    setSnapshot((prev) => ({
      ...prev,
      host: { ...prev.host, enabled, running: enabled },
    }));
  };

  const handleToggleDesktop = async (desktop: boolean) => {
    if (mcpApi) {
      const status = await mcpApi.setHostConfig({ desktop });
      setSnapshot((prev) => ({ ...prev, host: status }));
      return;
    }
    setSnapshot((prev) => ({ ...prev, host: { ...prev.host, desktop } }));
  };

  /** One command to paste: it holds the token, so it goes only to the clipboard. */
  const handleCopyClient = async (client: AiClient) => {
    const token = mcpApi ? (await mcpApi.getHostToken()).token : "sd_mcp_preview_local_token";
    await navigator.clipboard.writeText(client.command(snapshot.host.url, token)).catch(() => undefined);
    setCopiedClient(client.id);
    setTimeout(() => setCopiedClient(null), 1800);
  };

  const handleCopyToken = async () => {
    let token = hostToken;
    if (!token && mcpApi) {
      const res = await mcpApi.getHostToken();
      token = res.token;
      setHostToken(token);
    }
    if (!token) token = "sd_mcp_preview_local_token";
    try {
      await navigator.clipboard.writeText(token);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 1800);
    } catch {
      setHostToken(token);
    }
  };

  const handleRegenerateToken = async () => {
    if (!mcpApi) return;
    const res = await mcpApi.regenerateHostToken();
    setHostToken(res.token);
    setSnapshot((prev) => ({ ...prev, host: res.status }));
  };

  const connectedCount = snapshot.servers.filter((s) => s.runtime.status === "connected").length;
  const totalTools = snapshot.servers.reduce((acc, s) => acc + s.runtime.tools.length, 0);

    return (
    <div className="sd-grid">
      <SurfaceCard
        title={<><Blocks size={16} strokeWidth={1.6} /> Connected extensions</>}
        meta={connectedCount + " active · " + totalTools + " tool" + (totalTools === 1 ? "" : "s")}
      >
        <div className="sd-note">
          <ShieldCheck size={14} strokeWidth={1.6} />
          <span>
            New extensions confirm every call by default. Send, delete, pay, and write tools always require Confirm.
          </span>
        </div>

        {snapshot.servers.length === 0 ? (
          <div className="sd-empty">
            No extensions configured yet. Pick a verified starter server, add a custom server, or import a standard mcpServers JSON file.
          </div>
        ) : (
          <div className="sd-list">
            {snapshot.servers.map((srv) => {
              const isExpanded = Boolean(expandedServers[srv.id]);
              const cmdPreview = formatCommandPreview(
                srv.transport,
                srv.command,
                srv.args,
                srv.url,
              );
              const statusLabel =
                srv.runtime.status.charAt(0).toUpperCase() + srv.runtime.status.slice(1);
              return (
                <div key={srv.id} className="sd-row sd-row-stack">
                  <div className="ext-server-head">
                    <button
                      type="button"
                      className="ext-expand-btn"
                      onClick={() =>
                        setExpandedServers((prev) => ({
                          ...prev,
                          [srv.id]: !prev[srv.id],
                        }))
                      }
                      title="Show tools"
                    >
                      {isExpanded ? <ChevronDown size={14} strokeWidth={1.6} /> : <ChevronRight size={14} strokeWidth={1.6} />}
                      <span>{srv.name}</span>
                      <span className={srv.runtime.status === "connected" ? "sd-status-text is-ready" : "sd-status-text"}>
                        {statusLabel}
                      </span>
                    </button>

                    <div className="ext-server-actions">
                      <span className="sd-card-meta">
                        {srv.runtime.tools.length} tool{srv.runtime.tools.length === 1 ? "" : "s"}
                      </span>
                      {srv.enabled && (
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm"
                          onClick={() => void handleReconnect(srv.id)}
                          title="Reconnect"
                          aria-label="Reconnect extension"
                        >
                          <RefreshCw size={13} strokeWidth={1.6} />
                        </button>
                      )}
                      <ToggleSwitch
                        checked={srv.enabled}
                        label={srv.enabled ? "Disable " + srv.name : "Enable " + srv.name}
                        onChange={() => void handleToggleServer(srv.id, !srv.enabled)}
                      />
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        onClick={() => void handleRemoveServer(srv.id)}
                        title="Remove extension"
                        aria-label="Remove extension"
                      >
                        <Trash2 size={13} strokeWidth={1.6} />
                      </button>
                    </div>
                  </div>

                  <div className="ext-cmd-line" title={cmdPreview}>
                    <Terminal size={12} strokeWidth={1.6} />
                    <code>{cmdPreview}</code>
                  </div>

                  {srv.runtime.error && (
                    <div className="sd-alert" role="alert">
                      <ShieldAlert size={14} strokeWidth={1.6} />
                      <span>{srv.runtime.error}</span>
                    </div>
                  )}

                  {isExpanded && (
                    <div className="ext-tools-box">
                      {srv.runtime.tools.length === 0 ? (
                        <div className="sd-row-desc">
                          {srv.enabled
                            ? "No tools reported yet."
                            : "Enable this extension to discover its tools."}
                        </div>
                      ) : (
                        srv.runtime.tools.map((t) => (
                          <div key={t.namespacedName} className="ext-tool-row">
                            <div className="ext-tool-info">
                              <div className="ext-tool-title">
                                <code>{t.rawName}</code>
                                {t.detectedWriteRisk ? (
                                  <span className="sd-card-meta">Asks every time</span>
                                ) : t.serverClaimedReadOnly ? (
                                  <span
                                    className="sd-card-meta"
                                    title="Reported by server — SayDone waits for your choice before auto-allowing."
                                  >
                                    Server says read-only
                                  </span>
                                ) : null}
                              </div>
                              <span className="sd-row-desc">
                                {t.description.replace(/^\[Extension: [^\]]+\]\s*/, "")}
                              </span>
                            </div>
                            <div>
                              {t.detectedWriteRisk ? (
                                <span
                                  className="sd-status-text is-ready"
                                  style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                                  title="Write, send, delete, and pay tools always go through Confirm."
                                >
                                  <Lock size={12} strokeWidth={1.6} /> Confirm
                                </span>
                              ) : (
                                <div className="sd-segmented sd-segmented-compact">
                                  <button
                                    type="button"
                                    className={t.effectivePolicy === "confirm" ? "sd-seg-btn active" : "sd-seg-btn"}
                                    onClick={() => void handleSetToolPolicy(srv.id, t.rawName, "confirm")}
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    className={t.effectivePolicy === "allow" ? "sd-seg-btn active" : "sd-seg-btn"}
                                    onClick={() => void handleSetToolPolicy(srv.id, t.rawName, "allow")}
                                  >
                                    Allow
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="pill-wrap">
          <PillButton
            size="sm"
            variant={addMode === "custom" ? "primary" : "secondary"}
            onClick={() => setAddMode(addMode === "custom" ? "none" : "custom")}
          >
            <Plus size={14} strokeWidth={1.6} /> Custom server
          </PillButton>
          <PillButton
            size="sm"
            variant={addMode === "import" ? "primary" : "secondary"}
            onClick={() => setAddMode(addMode === "import" ? "none" : "import")}
          >
            <FileJson size={14} strokeWidth={1.6} /> Import mcpServers JSON
          </PillButton>
        </div>

        {addMode === "custom" && (
          <div className="ext-subform">
            <div className="sd-field-row">
              <div className="sd-field">
                <label>Name</label>
                <input
                  className="sd-input"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="My Extension"
                />
              </div>
              <div className="sd-field">
                <label>Transport</label>
                <select
                  className="sd-select"
                  value={customTransport}
                  onChange={(e) => setCustomTransport(e.target.value as "stdio" | "http")}
                >
                  <option value="stdio">Local stdio command</option>
                  <option value="http">Remote HTTP / SSE</option>
                </select>
              </div>
            </div>

            {customTransport === "stdio" ? (
              <div className="sd-field-row">
                <div className="sd-field">
                  <label>Command</label>
                  <input
                    className="sd-input"
                    value={customCommand}
                    onChange={(e) => setCustomCommand(e.target.value)}
                    placeholder="npx"
                  />
                </div>
                <div className="sd-field">
                  <label>Arguments</label>
                  <input
                    className="sd-input"
                    value={customArgs}
                    onChange={(e) => setCustomArgs(e.target.value)}
                    placeholder="-y @org/mcp-server"
                  />
                </div>
              </div>
            ) : (
              <div className="sd-field">
                <label>Server URL</label>
                <input
                  className="sd-input"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://example.com/mcp"
                />
              </div>
            )}

            <div className="sd-field-row">
              <div className="sd-field">
                <label>Secret {customTransport === "stdio" ? "env key" : "header"} (optional)</label>
                <input
                  className="sd-input"
                  value={customSecretKey}
                  onChange={(e) => setCustomSecretKey(e.target.value)}
                  placeholder={customTransport === "stdio" ? "API_TOKEN" : "Authorization"}
                />
              </div>
              <div className="sd-field">
                <label>Secret value (stored locally)</label>
                <input
                  className="sd-input"
                  type="password"
                  value={customSecretVal}
                  onChange={(e) => setCustomSecretVal(e.target.value)}
                  placeholder="Encrypted locally"
                />
              </div>
            </div>

            <div className="sd-row-desc">
              Exact command: <code>{customCommandPreview}</code>
            </div>

            <div className="ext-form-actions">
              <PillButton size="sm" variant="secondary" onClick={() => void handleAddCustom(false)}>
                Add (Off)
              </PillButton>
              <PillButton size="sm" variant="primary" onClick={() => void handleAddCustom(true)}>
                Add &amp; enable
              </PillButton>
            </div>
          </div>
        )}

        {addMode === "import" && (
          <div className="ext-subform">
            <div className="sd-field">
              <label>Paste standard mcpServers JSON</label>
              <textarea
                className="sd-textarea"
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'{\n  "mcpServers": {\n    "memory": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-memory"] }\n  }\n}'}
              />
            </div>
            {importPreview && (
              <div className="sd-list">
                {importPreview.items.map((item) => (
                  <div key={item.id} className="sd-row sd-row-stack">
                    <span className="sd-row-title">{item.name}</span>
                    <span className="sd-row-desc">{item.commandPreview}</span>
                    {item.secretKeys.length > 0 && (
                      <span className="sd-card-meta">safeStorage: {item.secretKeys.join(", ")}</span>
                    )}
                  </div>
                ))}
                {importPreview.errors.map((err, i) => (
                  <div key={i} className="sd-alert" role="alert">
                    <ShieldAlert size={14} strokeWidth={1.6} />
                    <span>{err}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="ext-form-actions">
              <PillButton
                size="sm"
                variant="primary"
                disabled={!importPreview || importPreview.items.length === 0}
                onClick={() => void handleImportJson()}
              >
                Import (disabled until enabled)
              </PillButton>
            </div>
          </div>
        )}

        {feedback && <FeedbackBanner message={feedback} />}
      </SurfaceCard>

      <SurfaceCard
        title={<><Terminal size={16} strokeWidth={1.6} /> Verified starter servers</>}
        meta={snapshot.starterPresets.length + " verified"}
      >
        <div className="sd-list">
          {snapshot.starterPresets.map((preset) => {
            const isPicked = selectedPreset?.id === preset.id;
            const alreadyAdded = snapshot.servers.some((s) => s.id === preset.id);
            return (
              <div key={preset.id} className="ext-preset-item">
                <div className="ext-preset-top">
                  <div className="sd-row-main">
                    <span className="sd-row-title">
                      {preset.name}
                      <span className="sd-card-meta">v{preset.verifiedVersion}</span>
                    </span>
                    <span className="sd-row-desc">{preset.description}</span>
                  </div>
                  <PillButton
                    size="sm"
                    variant={isPicked ? "primary" : "secondary"}
                    onClick={() => {
                      setSelectedPreset(isPicked ? null : preset);
                      setPresetPathArg("");
                      setPresetSecrets({});
                    }}
                  >
                    {alreadyAdded ? "Configure" : isPicked ? "Close" : "Inspect"}
                  </PillButton>
                </div>

                {isPicked && (
                  <div className="sd-list" style={{ paddingTop: 10, borderTop: "1px solid var(--hairline-soft)" }}>
                    {preset.requiresPathArg && (
                      <div className="sd-field">
                        <label>Allowed folder path</label>
                        <input
                          className="sd-input"
                          value={presetPathArg}
                          onChange={(e) => setPresetPathArg(e.target.value)}
                          placeholder={preset.defaultPathPlaceholder}
                        />
                      </div>
                    )}
                    {(preset.secretEnvFields ?? []).map((sf) => (
                      <div key={sf.key} className="sd-field">
                        <label>{sf.label} (encrypted locally)</label>
                        <input
                          className="sd-input"
                          type="password"
                          value={presetSecrets[sf.key] ?? ""}
                          onChange={(e) =>
                            setPresetSecrets((prev) => ({
                              ...prev,
                              [sf.key]: e.target.value,
                            }))
                          }
                          placeholder={sf.placeholder}
                        />
                      </div>
                    ))}
                    <div className="sd-row-desc">
                      Nothing runs until you click. Exact command: <code>{presetCommandPreview}</code>
                    </div>
                    <div className="ext-form-actions">
                      <PillButton size="sm" variant="secondary" onClick={() => void handleAddPreset(false)}>
                        Add (Off)
                      </PillButton>
                      <PillButton size="sm" variant="primary" onClick={() => void handleAddPreset(true)}>
                        Add &amp; run
                      </PillButton>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SurfaceCard>

      <SurfaceCard
        title={<><Server size={16} strokeWidth={1.6} /> Let other AIs use this computer</>}
        meta={snapshot.host.running ? "Listening locally" : "Off by default"}
      >
        <div className="sd-row">
          <div className="sd-row-main">
            <span className="sd-row-title">Let them use SayDone's browser</span>
            <span className="sd-row-desc">Only from this computer · sending, deleting and paying wait for your yes</span>
          </div>
          <ToggleSwitch
            checked={snapshot.host.enabled}
            label="Let them use SayDone's browser"
            onChange={() => void handleToggleHost(!snapshot.host.enabled)}
          />
        </div>

        <div className="sd-row">
          <div className="sd-row-main">
            <span className="sd-row-title">Let them see and use open programs</span>
            <span className="sd-row-desc">They read what is in the window in front, click and type. Passwords stay hidden.</span>
          </div>
          <ToggleSwitch
            checked={snapshot.host.desktop}
            label="Let them see and use open programs"
            onChange={() => void handleToggleDesktop(!snapshot.host.desktop)}
          />
        </div>

        <div className="sd-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
          <div className="sd-row-main">
            <span className="sd-row-title">Connect an AI</span>
            <span className="sd-row-desc">Copy the line, paste it into the terminal once. It holds your secret token: do not share it.</span>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {AI_CLIENTS.map((c) => (
              <PillButton key={c.id} size="sm" variant="secondary" onClick={() => void handleCopyClient(c)}>
                {copiedClient === c.id ? "Copied" : c.label}
              </PillButton>
            ))}
          </div>
        </div>

        <div className="sd-list">
          <div className="ext-cmd-line">
            <Server size={12} strokeWidth={1.6} />
            <code>{snapshot.host.url}</code>
          </div>

          <div className="sd-row">
            <span className="sd-row-desc" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <KeyRound size={13} strokeWidth={1.6} />
              {hostToken ? hostToken.slice(0, 12) + "…" : "Bearer token (stored locally)"}
            </span>
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              <PillButton size="sm" variant="secondary" onClick={() => void handleCopyToken()}>
                {copiedToken ? <Check size={12} strokeWidth={1.6} /> : <Copy size={12} strokeWidth={1.6} />}
                {copiedToken ? "Copied" : "Copy"}
              </PillButton>
              <PillButton size="sm" variant="secondary" onClick={() => void handleRegenerateToken()}>
                Rotate
              </PillButton>
            </div>
          </div>

          <div className="ext-host-tools">
            {snapshot.host.exposedTools.map((t) => (
              <span key={t} className="ext-tool-chip">
                {t}
              </span>
            ))}
          </div>
        </div>
      </SurfaceCard>
    </div>
  );
};
