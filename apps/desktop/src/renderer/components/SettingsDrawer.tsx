import React, { useState } from "react";
import {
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
  PermissionSnapshot,
  ProviderId,
  ToneMode,
} from "../../shared/types";
import { COSMIC_VOICES, SUPPORTED_LANGUAGES, TONE_MODES } from "../../shared/voices";

const PROVIDERS: { id: ProviderId; label: string; defaultModel: string }[] = [
  { id: "ollama", label: "Ollama", defaultModel: "llama3.2" },
  { id: "xai", label: "Grok", defaultModel: "grok-3-mini" },
  { id: "openai", label: "OpenAI", defaultModel: "gpt-4.1-mini" },
  { id: "anthropic", label: "Claude", defaultModel: "claude-sonnet-4" },
  { id: "openrouter", label: "Router", defaultModel: "auto" },
];

interface SettingsDrawerProps {
  settings: AppSettings;
  permissions: PermissionSnapshot;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onSaveKey: (provider: ProviderId, key: string) => void;
  onClose: () => void;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  settings,
  permissions,
  onUpdate,
  onSaveKey,
  onClose,
}) => {
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const isOllama = settings.provider.provider === "ollama";

  return (
    <div className="settings-drawer" role="region" aria-label="SayDone Settings">
      <div className="settings-top">
        <div className="settings-heading">
          <span className="settings-title">SayDone Control Center</span>
          <span className="settings-ver">v0.1.0 · Open Source</span>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} title="Close Settings">
          <X size={15} />
        </button>
      </div>

      <div className="settings-grid">
        {/* Left column: Model Provider + OS Permissions */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="settings-card">
            <div className="section-label">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Cpu size={13} /> Model Provider (Offline / BYOK)
              </span>
              <span style={{ color: isOllama ? "#F5F5F7" : "#D2D2D7", fontSize: 10.5 }}>
                {isOllama ? "FREE OFFLINE" : "ENCRYPTED LOCAL KEY"}
              </span>
            </div>

            <div className="provider-row">
              {PROVIDERS.map((p) => (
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
                      },
                    })
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>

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

              {isOllama ? (
                <div className="field">
                  <label>Local Ollama Endpoint</label>
                  <input
                    value={settings.provider.baseUrl ?? "http://127.0.0.1:11434"}
                    onChange={(e) =>
                      onUpdate({
                        provider: { ...settings.provider, baseUrl: e.target.value },
                      })
                    }
                  />
                </div>
              ) : (
                <div className="field">
                  <label>API Key (Electron safeStorage)</label>
                  <input
                    type="password"
                    placeholder={
                      settings.provider.hasStoredKey ? "•••••••••••• (saved locally)" : "Paste BYOK key..."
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
                <span className={`status-pill ${permissions.microphone}`}>
                  {permissions.microphone === "granted" ? "Ready" : "Grant"}
                </span>
              </div>
              <div className="perm-item">
                <span className="perm-left"><Lock size={13} /> Accessibility / UIA (Tier 1)</span>
                <span className={`status-pill ${permissions.accessibility}`}>
                  {permissions.accessibility === "granted" ? "Active" : "Enable"}
                </span>
              </div>
              <div className="perm-item">
                <span className="perm-left"><Eye size={13} /> Screen Recording (Smart Vision)</span>
                <span className={`status-pill ${permissions.screenRecording}`}>
                  {permissions.screenRecording === "granted" ? "Ready" : "Optional"}
                </span>
              </div>
              <div className="perm-item">
                <span className="perm-left"><Keyboard size={13} /> Global Hotkey</span>
                <span className="status-pill granted">{permissions.hotkey}</span>
              </div>
            </div>

            <div className="guard-note">
              <ShieldCheck size={13} color="#8E8E93" />
              Always confirm before send, delete, pay, or mutating shell commands.
            </div>
          </div>
        </div>

        {/* Right column: 11 Cosmic Voices + Language + Tone Mode */}
        <div className="settings-card">
          <div className="section-label">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Volume2 size={13} /> 11 Cosmic Voices & Tone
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
    </div>
  );
};
