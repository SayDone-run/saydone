import React, { useState } from "react";
import {
  Blocks,
  Cpu,
  Eye,
  Keyboard,
  Lock,
  Mic,
  ShieldCheck,
  Volume2,
  X,
} from "lucide-react";
import type {
  AppSettings,
  EmergencyStopStatus,
  PermissionSnapshot,
  ProviderId,
  ToneMode,
} from "../../shared/types";
import {
  getProviderPreset,
  PROVIDER_GROUPS,
  PROVIDER_PRESETS,
} from "../../shared/providers";
import { COSMIC_VOICES, SUPPORTED_LANGUAGES, TONE_MODES } from "../../shared/voices";
import { ExtensionsPanel } from "./ExtensionsPanel";
import { MemoryPanel } from "./MemoryPanel";
import { RecordingsPanel } from "./RecordingsPanel";
import { SchedulesPanel } from "./SchedulesPanel";

interface SettingsDrawerProps {
  settings: AppSettings;
  permissions: PermissionSnapshot;
  stopStatus?: EmergencyStopStatus | null;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onSaveKey: (provider: ProviderId, key: string) => void;
  onRequestPermission?: (kind: "microphone" | "accessibility" | "screenRecording") => void;
  onClearBrowserData?: () => Promise<void> | void;
  initialTab?: "general" | "extensions";
  previewExtensionsDemo?: boolean;
  onClose: () => void;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  settings,
  permissions,
  stopStatus,
  onUpdate,
  onSaveKey,
  onRequestPermission,
  onClearBrowserData,
  initialTab = "general",
  previewExtensionsDemo,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<"general" | "extensions" | "memory" | "recordings" | "schedules">(initialTab);
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [browserDataCleared, setBrowserDataCleared] = useState(false);
  const activePreset = getProviderPreset(settings.provider.provider);
  const showEndpointField =
    activePreset.id === "ollama" ||
    activePreset.id === "lmstudio" ||
    activePreset.id === "custom";
  const showApiKeyField = activePreset.requiresKey || activePreset.id === "custom";

  return (
    <div className={`settings-drawer ${activeTab !== "general" ? "settings-drawer-dark" : ""}`} role="region" aria-label="SayDone Settings">
      <div className="settings-top">
        <div className="settings-heading">
          <span className="settings-title">SayDone Control Center</span>
          <span className="settings-ver">v0.1.0 · Open Source</span>
        </div>
        <div className="settings-tabs" role="tablist" aria-label="Settings Sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "general"}
            className={`settings-tab ${activeTab === "general" ? "active" : ""}`}
            onClick={() => setActiveTab("general")}
          >
            General
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "extensions"}
            className={`settings-tab ${activeTab === "extensions" ? "active" : ""}`}
            onClick={() => setActiveTab("extensions")}
          >
            <Blocks size={12} /> Extensions (MCP)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "memory"}
            className={`settings-tab ${activeTab === "memory" ? "active" : ""}`}
            onClick={() => setActiveTab("memory")}
          >
            Memory
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "recordings"}
            className={`settings-tab ${activeTab === "recordings" ? "active" : ""}`}
            onClick={() => setActiveTab("recordings")}
          >
            Recordings
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "schedules"}
            className={`settings-tab ${activeTab === "schedules" ? "active" : ""}`}
            onClick={() => setActiveTab("schedules")}
          >
            Schedules
          </button>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} title="Close Settings">
          <X size={15} />
        </button>
      </div>

      {activeTab === "extensions" ? (
        <ExtensionsPanel previewDemo={previewExtensionsDemo} />
      ) : activeTab === "memory" ? (
        <MemoryPanel />
      ) : activeTab === "recordings" ? (
        <RecordingsPanel />
      ) : activeTab === "schedules" ? (
        <SchedulesPanel />
      ) : (
      <div className="settings-grid">
        {/* Left column: Model Provider + OS Permissions */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="settings-card">
            <div className="section-label">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Cpu size={13} /> Model Provider
              </span>
              <span className="prov-badge">{activePreset.badge}</span>
            </div>

            <div className="provider-groups">
              {PROVIDER_GROUPS.map((grp) => (
                <div key={grp.id} className="provider-group">
                  <div className="provider-group-label">{grp.label}</div>
                  <div className="provider-chips">
                    {PROVIDER_PRESETS.filter((p) => p.group === grp.id).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`prov-chip ${settings.provider.provider === p.id ? "active" : ""}`}
                        onClick={() =>
                          onUpdate({
                            provider: {
                              ...settings.provider,
                              provider: p.id,
                              model: p.defaultModel,
                              baseUrl: p.baseUrl,
                            },
                          })
                        }
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {activePreset.quickModels.length > 0 && (
              <div className="quick-models">
                {activePreset.quickModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`quick-model-chip ${settings.provider.model === m ? "active" : ""}`}
                    onClick={() =>
                      onUpdate({
                        provider: { ...settings.provider, model: m },
                      })
                    }
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}

            <div className="field-row">
              <div className="field">
                <label>Model</label>
                <input
                  value={settings.provider.model}
                  onChange={(e) =>
                    onUpdate({
                      provider: { ...settings.provider, model: e.target.value },
                    })
                  }
                />
              </div>

              {showEndpointField && (
                <div className="field">
                  <label>
                    {activePreset.id === "custom" ? "OpenAI-Compatible Base URL" : "Local Endpoint"}
                  </label>
                  <input
                    value={settings.provider.baseUrl ?? activePreset.baseUrl}
                    onChange={(e) =>
                      onUpdate({
                        provider: { ...settings.provider, baseUrl: e.target.value },
                      })
                    }
                  />
                </div>
              )}

              {showApiKeyField && (
                <div
                  className="field"
                  style={showEndpointField ? { gridColumn: "1 / -1" } : undefined}
                >
                  <label>
                    {activePreset.id === "custom"
                      ? "API Key (optional · Electron safeStorage)"
                      : "API Key (Electron safeStorage)"}
                  </label>
                  <input
                    type="password"
                    placeholder={
                      settings.provider.hasStoredKey
                        ? "•••••••••••• (saved locally)"
                        : activePreset.id === "custom"
                          ? "Optional Bearer key..."
                          : "Paste API key..."
                    }
                    value={apiKeyDraft}
                    onChange={(e) => setApiKeyDraft(e.target.value)}
                    onBlur={() => {
                      if (apiKeyDraft.trim()) {
                        onSaveKey(settings.provider.provider, apiKeyDraft);
                        setApiKeyDraft("");
                      }
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="settings-card">
            <div className="section-label">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <ShieldCheck size={13} /> OS Control & Guardrails
              </span>
              <span style={{ color: "var(--ink-3)", fontSize: 10.5 }}>4-TIER ENGINE</span>
            </div>

            <div className="perm-list">
              <div className="perm-item">
                <span className="perm-left"><Mic size={13} /> Microphone & Barge-in</span>
                <button
                  type="button"
                  className={`status-pill ${permissions.microphone}`}
                  style={{ border: "none", cursor: permissions.microphone === "granted" ? "default" : "pointer" }}
                  onClick={() => permissions.microphone !== "granted" && onRequestPermission?.("microphone")}
                >
                  {permissions.microphone === "granted" ? "Ready" : "Grant"}
                </button>
              </div>
              <div className="perm-item">
                <span className="perm-left"><Lock size={13} /> Accessibility / UIA (Tier 1)</span>
                <button
                  type="button"
                  className={`status-pill ${permissions.accessibility}`}
                  style={{ border: "none", cursor: permissions.accessibility === "granted" ? "default" : "pointer" }}
                  onClick={() => permissions.accessibility !== "granted" && onRequestPermission?.("accessibility")}
                >
                  {permissions.accessibility === "granted" ? "Active" : "Enable"}
                </button>
              </div>
              <div className="perm-item">
                <span className="perm-left"><Eye size={13} /> Screen Recording (Smart Vision)</span>
                <button
                  type="button"
                  className={`status-pill ${permissions.screenRecording}`}
                  style={{ border: "none", cursor: permissions.screenRecording === "granted" ? "default" : "pointer" }}
                  onClick={() => permissions.screenRecording !== "granted" && onRequestPermission?.("screenRecording")}
                >
                  {permissions.screenRecording === "granted" ? "Ready" : "Optional"}
                </button>
              </div>
              <div className="perm-item">
                <span className="perm-left"><Keyboard size={13} /> Global Hotkey</span>
                <span className={`status-pill ${permissions.hotkeyRegistered ? "granted" : "prompt"}`}>
                  {permissions.hotkey}
                </span>
              </div>
            </div>

            <div className="perm-item" style={{ marginTop: 10 }}>
              <span className="perm-left" style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--ink-1)" }}>
                  <Eye size={13} /> Follow active target
                </span>
                <span style={{ fontSize: 10.5, color: "var(--ink-3)" }}>
                  Orbit Core glides to active browser elements
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.followActiveTarget}
                aria-label="Follow active target"
                onClick={() =>
                  onUpdate({ followActiveTarget: !settings.followActiveTarget })
                }
                style={{
                  width: 38,
                  height: 22,
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.18)",
                  background: settings.followActiveTarget
                    ? "rgba(236, 238, 242, 0.92)"
                    : "rgba(255, 255, 255, 0.08)",
                  padding: 2,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: settings.followActiveTarget ? "flex-end" : "flex-start",
                  transition: "background 180ms ease",
                }}
              >
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: "50%",
                    background: settings.followActiveTarget ? "#0B0C0F" : "#A1A1AA",
                  }}
                />
              </button>
            </div>

            <div className="perm-item" style={{ marginTop: 10 }}>
              <span className="perm-left" style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--ink-1)" }}>
                  <Eye size={13} /> Dry run mode
                </span>
                <span style={{ fontSize: 10.5, color: "var(--ink-3)" }}>
                  Plan and highlight targets without clicking, typing, or changing data
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(settings.dryRun)}
                aria-label="Dry run mode"
                onClick={() => onUpdate({ dryRun: !settings.dryRun })}
                style={{
                  width: 38,
                  height: 22,
                  borderRadius: 999,
                  border: "1px solid rgba(255,255,255,0.18)",
                  background: settings.dryRun
                    ? "rgba(236, 238, 242, 0.92)"
                    : "rgba(255, 255, 255, 0.08)",
                  padding: 2,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: settings.dryRun ? "flex-end" : "flex-start",
                  transition: "background 180ms ease",
                }}
              >
                <span
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: "50%",
                    background: settings.dryRun ? "#0B0C0F" : "#A1A1AA",
                  }}
                />
              </button>
            </div>

            <div className="perm-item" style={{ marginTop: 10 }}>
              <span className="perm-left" style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--ink-1)" }}>
                  <Lock size={13} /> SayDone browser profile
                </span>
                <span style={{ fontSize: 10.5, color: "var(--ink-3)" }}>
                  Isolated cookies &amp; logins stored locally
                </span>
              </span>
              <button
                type="button"
                className="status-pill prompt"
                style={{ border: "none", cursor: "pointer" }}
                onClick={async () => {
                  await onClearBrowserData?.();
                  setBrowserDataCleared(true);
                  setTimeout(() => setBrowserDataCleared(false), 2500);
                }}
              >
                {browserDataCleared ? "Cleared" : "Clear SayDone browser data"}
              </button>
            </div>

            {stopStatus && (
              <div className="guard-note" style={{ alignItems: "flex-start" }}>
                <span>Emergency stop: {stopStatus.note}</span>
              </div>
            )}

            <div className="guard-note">
              <ShieldCheck size={13} color="#8E8E93" />
              Always confirm before send, delete, pay, overwrites, bulk moves, or mutating shell commands.
            </div>

            <div className="guard-note" style={{ marginTop: 8, alignItems: "flex-start" }}>
              <Lock size={13} color="#8E8E93" style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {activePreset.isLocal
                  ? `Document privacy: ${activePreset.label} runs locally, so file and document text stays on this computer.`
                  : `Document privacy: When reading files, document text is sent to ${activePreset.label}. Switch to a local model (Ollama or LM Studio) to keep document text on this computer.`}
              </span>
            </div>
          </div>
        </div>

        {/* Right column: 10 Cosmic Voices + Language + Tone Mode */}
        <div className="settings-card">
          <div className="section-label">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Volume2 size={13} /> 10 Cosmic Voices & Tone
            </span>
            <span style={{ color: "var(--ink-3)", fontSize: 10.5 }}>48 KHZ STUDIO</span>
          </div>

          <div className="field-row">
            <div className="field">
              <label>Language</label>
              <select
                value={settings.language}
                onChange={(e) => onUpdate({ language: e.target.value })}
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Tone / Censorship Mode</label>
              <div className="segmented">
                {TONE_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`seg-btn ${settings.toneMode === m.id ? "active" : ""}`}
                    onClick={() => onUpdate({ toneMode: m.id as ToneMode })}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="voice-grid">
            {COSMIC_VOICES.map((voice) => (
              <button
                key={voice.slug}
                type="button"
                className={`voice-tile ${settings.voiceSlug === voice.slug ? "active" : ""}`}
                onClick={() => onUpdate({ voiceSlug: voice.slug })}
              >
                <div className="voice-name-row">
                  <span>{voice.name}</span>
                  <span style={{ fontSize: 10, color: "var(--ink-3)" }}>
                    {voice.ageProfile}
                  </span>
                </div>
                <span className="voice-meta">{voice.gender} · 48kHz</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
