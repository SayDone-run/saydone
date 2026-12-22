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
    <div className="ext-layout">
      {/* Left column: Installed Extensions + Tool Policies */}
      <div className="ext-col">
        <div className="settings-card">
          <div className="section-label">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Blocks size={13} /> Connected extensions
            </span>
            <span className="prov-badge">
              {connectedCount} active, {totalTools} tool{totalTools === 1 ? "" : "s"}
            </span>
          </div>

          <div className="ext-safety-note">
            <ShieldCheck size={12} />
            <span>
              New extensions confirm every call by default. Send, delete, pay, and write tools
              always require Confirm.
            </span>
          </div>

          {snapshot.servers.length === 0 ? (
            <div className="ext-empty">
              No extensions configured yet. Pick a verified starter on the right, add a custom
              server, or import a standard <code>mcpServers</code> JSON file.
            </div>
          ) : (
            <div className="ext-server-list">
              {snapshot.servers.map((srv) => {
                const isExpanded = Boolean(expandedServers[srv.id]);
                const cmdPreview = formatCommandPreview(
                  srv.transport,
                  srv.command,
                  srv.args,
                  srv.url,
                );
                return (
                  <div key={srv.id} className="ext-server-item">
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
                        {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        <span className="ext-server-name">{srv.name}</span>
                        <span className={`ext-status ext-status-${srv.runtime.status}`}>
                          {srv.runtime.status.charAt(0).toUpperCase() + srv.runtime.status.slice(1)}
                        </span>
                      </button>

                      <div className="ext-server-actions">
                        <span className="ext-tool-count">
                          {srv.runtime.tools.length} tool{srv.runtime.tools.length === 1 ? "" : "s"}
                        </span>
                        {srv.enabled && (
                          <button
                            type="button"
                            className="ext-icon-mini"
                            onClick={() => void handleReconnect(srv.id)}
                            title="Reconnect"
                          >
                            <RefreshCw size={11} />
                          </button>
                        )}
                        <button
                          type="button"
                          className={`ext-switch ${srv.enabled ? "on" : ""}`}
                          onClick={() => void handleToggleServer(srv.id, !srv.enabled)}
                          aria-pressed={srv.enabled}
                          title={srv.enabled ? "Disable extension" : "Enable extension"}
                        />
                        <button
                          type="button"
                          className="ext-icon-mini danger"
                          onClick={() => void handleRemoveServer(srv.id)}
                          title="Remove extension"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>

                    <div className="ext-cmd-line" title={cmdPreview}>
                      <Terminal size={10} />
                      <code>{cmdPreview}</code>
                    </div>

                    {srv.runtime.error && (
                      <div className="ext-error-line">
                        <ShieldAlert size={11} />
                        <span>{srv.runtime.error}</span>
                      </div>
                    )}

                    {isExpanded && (
                      <div className="ext-tools-box">
                        {srv.runtime.tools.length === 0 ? (
                          <div className="ext-tools-empty">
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
                                    <span className="ext-pill ext-pill-warn">Asks every time</span>
                                  ) : t.serverClaimedReadOnly ? (
                                    <span
                                      className="ext-pill"
                                      title="Reported by server — SayDone waits for your choice before auto-allowing."
                                    >
                                      Server says read-only
                                    </span>
                                  ) : null}
                                </div>
                                <span className="ext-tool-desc">
                                  {t.description.replace(/^\[Extension: [^\]]+\]\s*/, "")}
                                </span>
                              </div>
                              <div className="ext-policy-toggle">
                                {t.detectedWriteRisk ? (
                                  <span
                                    className="ext-locked-confirm"
                                    title="Write, send, delete, and pay tools always go through Confirm."
                                  >
                                    <Lock size={10} /> Confirm
                                  </span>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className={`ext-pol-btn ${t.effectivePolicy === "confirm" ? "active" : ""}`}
                                      onClick={() =>
                                        void handleSetToolPolicy(srv.id, t.rawName, "confirm")
                                      }
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      className={`ext-pol-btn ${t.effectivePolicy === "allow" ? "active" : ""}`}
                                      onClick={() =>
                                        void handleSetToolPolicy(srv.id, t.rawName, "allow")
                                      }
                                    >
                                      Allow
                                    </button>
                                  </>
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

          <div className="ext-toolbar">
            <button
              type="button"
              className={`prov-chip ${addMode === "custom" ? "active" : ""}`}
              onClick={() => setAddMode(addMode === "custom" ? "none" : "custom")}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "0 10px" }}
            >
              <Plus size={12} /> Custom server
            </button>
            <button
              type="button"
              className={`prov-chip ${addMode === "import" ? "active" : ""}`}
              onClick={() => setAddMode(addMode === "import" ? "none" : "import")}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "0 10px" }}
            >
              <FileJson size={12} /> Import mcpServers JSON
            </button>
          </div>

          {addMode === "custom" && (
            <div className="ext-subform">
              <div className="field-row">
                <div className="field">
                  <label>Name</label>
                  <input
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="My Extension"
                  />
                </div>
                <div className="field">
                  <label>Transport</label>
                  <select
                    value={customTransport}
                    onChange={(e) => setCustomTransport(e.target.value as "stdio" | "http")}
                  >
                    <option value="stdio">Local stdio command</option>
                    <option value="http">Remote HTTP / SSE</option>
                  </select>
                </div>
              </div>

              {customTransport === "stdio" ? (
                <div className="field-row">
                  <div className="field">
                    <label>Command</label>
                    <input
                      value={customCommand}
                      onChange={(e) => setCustomCommand(e.target.value)}
                      placeholder="npx"
                    />
                  </div>
                  <div className="field">
                    <label>Arguments</label>
                    <input
                      value={customArgs}
                      onChange={(e) => setCustomArgs(e.target.value)}
                      placeholder="-y @org/mcp-server"
                    />
                  </div>
                </div>
              ) : (
                <div className="field">
                  <label>Server URL</label>
                  <input
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="https://example.com/mcp"
                  />
                </div>
              )}

              <div className="field-row">
                <div className="field">
                  <label>Secret {customTransport === "stdio" ? "Env Key" : "Header"} (optional)</label>
                  <input
                    value={customSecretKey}
                    onChange={(e) => setCustomSecretKey(e.target.value)}
                    placeholder={customTransport === "stdio" ? "API_TOKEN" : "Authorization"}
                  />
                </div>
                <div className="field">
                  <label>Secret Value (stored via OS safeStorage)</label>
                  <input
                    type="password"
                    value={customSecretVal}
                    onChange={(e) => setCustomSecretVal(e.target.value)}
                    placeholder="Encrypted locally"
                  />
                </div>
              </div>

              <div className="ext-cmd-preview">
                <span className="ext-cmd-preview-lbl">Exact command to run:</span>
                <code>{customCommandPreview}</code>
              </div>

              <div className="ext-form-actions">
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={() => void handleAddCustom(false)}
                >
                  Add (Off)
                </button>
                <button
                  type="button"
                  className="btn-approve"
                  onClick={() => void handleAddCustom(true)}
                >
                  Add & Enable
                </button>
              </div>
            </div>
          )}

          {addMode === "import" && (
            <div className="ext-subform">
              <div className="field">
                <label>Paste standard mcpServers JSON</label>
                <textarea
                  className="ext-textarea"
                  rows={4}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={'{\n  "mcpServers": {\n    "memory": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-memory"] }\n  }\n}'}
                />
              </div>
              {importPreview && (
                <div className="ext-import-preview">
                  {importPreview.items.map((item) => (
                    <div key={item.id} className="ext-import-row">
                      <strong>{item.name}</strong>
                      <code>{item.commandPreview}</code>
                      {item.secretKeys.length > 0 && (
                        <span className="ext-pill">
                          safeStorage: {item.secretKeys.join(", ")}
                        </span>
                      )}
                    </div>
                  ))}
                  {importPreview.errors.map((err, i) => (
                    <div key={i} className="ext-error-line">
                      <ShieldAlert size={11} />
                      <span>{err}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="ext-form-actions">
                <button
                  type="button"
                  className="btn-approve"
                  disabled={!importPreview || importPreview.items.length === 0}
                  onClick={() => void handleImportJson()}
                >
                  Import (Disabled until enabled)
                </button>
              </div>
            </div>
          )}

          {feedback && <div className="ext-feedback">{feedback}</div>}
        </div>
      </div>

      {/* Right column: Verified Starter List + SayDone as MCP server */}
      <div className="ext-col">
        <div className="settings-card">
          <div className="section-label">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Terminal size={13} /> Verified starter servers
            </span>
            <span className="prov-badge">5 verified</span>
          </div>

          <div className="ext-preset-list">
            {snapshot.starterPresets.map((preset) => {
              const isPicked = selectedPreset?.id === preset.id;
              const alreadyAdded = snapshot.servers.some((s) => s.id === preset.id);
              return (
                <div key={preset.id} className={`ext-preset-item ${isPicked ? "picked" : ""}`}>
                  <div className="ext-preset-top">
                    <div>
                      <div className="ext-preset-name">
                        {preset.name}
                        <span className="ext-preset-ver">v{preset.verifiedVersion}</span>
                      </div>
                      <div className="ext-preset-desc">{preset.description}</div>
                    </div>
                    <button
                      type="button"
                      className={`prov-chip ${isPicked ? "active" : ""}`}
                      style={{ padding: "0 10px", flexShrink: 0 }}
                      onClick={() => {
                        setSelectedPreset(isPicked ? null : preset);
                        setPresetPathArg("");
                        setPresetSecrets({});
                      }}
                    >
                      {alreadyAdded ? "Configure" : isPicked ? "Close" : "Inspect"}
                    </button>
                  </div>

                  {isPicked && (
                    <div className="ext-preset-setup">
                      {preset.requiresPathArg && (
                        <div className="field">
                          <label>Allowed folder path</label>
                          <input
                            value={presetPathArg}
                            onChange={(e) => setPresetPathArg(e.target.value)}
                            placeholder={preset.defaultPathPlaceholder}
                          />
                        </div>
                      )}
                      {(preset.secretEnvFields ?? []).map((sf) => (
                        <div key={sf.key} className="field">
                          <label>{sf.label} (encrypted via safeStorage)</label>
                          <input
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
                      <div className="ext-cmd-preview">
                        <span className="ext-cmd-preview-lbl">
                          Nothing runs until you click. Exact command:
                        </span>
                        <code>{presetCommandPreview}</code>
                      </div>
                      <div className="ext-form-actions">
                        <button
                          type="button"
                          className="btn-cancel"
                          onClick={() => void handleAddPreset(false)}
                        >
                          Add (Off)
                        </button>
                        <button
                          type="button"
                          className="btn-approve"
                          onClick={() => void handleAddPreset(true)}
                        >
                          Add & Run
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="settings-card">
          <div className="section-label">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Server size={13} /> SayDone as MCP server
            </span>
            <span className="prov-badge">
              {snapshot.host.running ? "Listening locally" : "Off by default"}
            </span>
          </div>

          <div className="ext-toggle-row">
            <div>
              <strong>Expose safe browser tools locally</strong>
              <span>127.0.0.1 only · Bearer token + Confirm Guard enforced</span>
            </div>
            <button
              type="button"
              className={`ext-switch ${snapshot.host.enabled ? "on" : ""}`}
              onClick={() => void handleToggleHost(!snapshot.host.enabled)}
              aria-pressed={snapshot.host.enabled}
            />
          </div>

          <div className="ext-host-meta">
            <div className="ext-cmd-line">
              <Server size={10} />
              <code>{snapshot.host.url}</code>
            </div>
            <div className="ext-host-token-row">
              <span className="ext-token-mask">
                <KeyRound size={11} />
                {hostToken ? `${hostToken.slice(0, 12)}…` : "Bearer token (stored in safeStorage)"}
              </span>
              <div style={{ display: "flex", gap: 5 }}>
                <button
                  type="button"
                  className="prov-chip"
                  style={{ height: 24, padding: "0 8px", fontSize: 11, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 4 }}
                  onClick={() => void handleCopyToken()}
                >
                  {copiedToken ? <Check size={11} /> : <Copy size={11} />}{" "}
                  {copiedToken ? "Copied" : "Copy token"}
                </button>
                <button
                  type="button"
                  className="prov-chip"
                  style={{ height: 24, padding: "0 8px", fontSize: 11, whiteSpace: "nowrap" }}
                  onClick={() => void handleRegenerateToken()}
                >
                  Rotate
                </button>
              </div>
            </div>
            <div className="ext-host-tools">
              {snapshot.host.exposedTools.map((t) => (
                <span key={t} className="ext-pill">
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
