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
import { PROVIDER_SETUP } from "../../shared/providerSetup";
import { BusinessPanel } from "./BusinessPanel";
import { ExtensionsPanel } from "./ExtensionsPanel";
import { MemoryPanel } from "./MemoryPanel";
import { PhotosPanel } from "./PhotosPanel";
import { ProfilePanel } from "./ProfilePanel";
import { RecordingsPanel } from "./RecordingsPanel";
import { SchedulesPanel } from "./SchedulesPanel";
import { CallTranslationCard } from "./CallTranslationCard";
import { ProviderSetupCard } from "./ProviderSetupCard";
import { SpeechPicker } from "./SpeechPicker";
import { PillButton, SurfaceCard, ToggleSwitch } from "./ui";

interface SettingsDrawerProps {
  settings: AppSettings;
  permissions: PermissionSnapshot;
  stopStatus?: EmergencyStopStatus | null;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onSaveKey: (provider: ProviderId, key: string) => void;
  onRequestPermission?: (kind: "microphone" | "accessibility" | "screenRecording") => void;
  onClearBrowserData?: () => Promise<void> | void;
  initialTab?: "profile" | "general" | "extensions" | "business" | "photos";
  previewExtensionsDemo?: boolean;
  onClose: () => void;
}

type SettingsTab = "profile" | "general" | "extensions" | "business" | "photos" | "memory" | "recordings" | "schedules";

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
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [browserDataCleared, setBrowserDataCleared] = useState(false);
  const activePreset = getProviderPreset(settings.provider.provider);
  const showEndpointField =
    activePreset.isLocal === true || activePreset.id === "custom";
  const activeSetup = PROVIDER_SETUP[activePreset.id];
  const showApiKeyField = activePreset.requiresKey || activePreset.id === "custom";

  return (
    <div className="settings-drawer" role="region" aria-label="SayDone Settings">
      <header className="settings-top">
        <div className="settings-top-main">
          <h1 className="settings-title">SayDone</h1>
          <span className="settings-ver">v0.1.1 · Open Source</span>
        </div>

        <div className="settings-top-right">
          <div className="settings-tabs" role="tablist" aria-label="Settings Sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "profile"}
              className={activeTab === "profile" ? "settings-tab active" : "settings-tab"}
              onClick={() => setActiveTab("profile")}
            >
              Profile
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "general"}
              className={activeTab === "general" ? "settings-tab active" : "settings-tab"}
              onClick={() => setActiveTab("general")}
            >
              General
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "extensions"}
              className={activeTab === "extensions" ? "settings-tab active" : "settings-tab"}
              onClick={() => setActiveTab("extensions")}
            >
              <Blocks size={14} strokeWidth={1.6} /> Extensions
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "business"}
              className={activeTab === "business" ? "settings-tab active" : "settings-tab"}
              onClick={() => setActiveTab("business")}
            >
              Business
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "photos"}
              className={activeTab === "photos" ? "settings-tab active" : "settings-tab"}
              onClick={() => setActiveTab("photos")}
            >
              Photos
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "memory"}
              className={activeTab === "memory" ? "settings-tab active" : "settings-tab"}
              onClick={() => setActiveTab("memory")}
            >
              Memory
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "recordings"}
              className={activeTab === "recordings" ? "settings-tab active" : "settings-tab"}
              onClick={() => setActiveTab("recordings")}
            >
              Recordings
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "schedules"}
              className={activeTab === "schedules" ? "settings-tab active" : "settings-tab"}
              onClick={() => setActiveTab("schedules")}
            >
              Schedules
            </button>
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Close Settings"
            aria-label="Close Settings"
          >
            <X size={16} strokeWidth={1.6} />
          </button>
        </div>
      </header>

      <div className="settings-body">
        {activeTab === "profile" ? (
          <ProfilePanel />
        ) : activeTab === "extensions" ? (
          <ExtensionsPanel previewDemo={previewExtensionsDemo} />
        ) : activeTab === "business" ? (
          <BusinessPanel providerId={settings.provider.provider} />
        ) : activeTab === "photos" ? (
          <PhotosPanel />
        ) : activeTab === "memory" ? (
          <MemoryPanel />
        ) : activeTab === "recordings" ? (
          <RecordingsPanel />
        ) : activeTab === "schedules" ? (
          <SchedulesPanel settings={settings} onUpdate={onUpdate} onSettingsChanged={() => onUpdate({})} />
        ) : (
          <div className="sd-grid">
            <SurfaceCard
              title={<><Cpu size={16} strokeWidth={1.6} /> Model provider</>}
              meta={activePreset.badge}
            >
              <div className="provider-groups">
                {PROVIDER_GROUPS.map((grp) => (
                  <div key={grp.id} className="provider-group">
                    <div className="provider-group-label">{grp.label}</div>
                    <div className="pill-wrap">
                      {PROVIDER_PRESETS.filter((p) => p.group === grp.id).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={settings.provider.provider === p.id ? "choice-pill active" : "choice-pill"}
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

              {activeSetup && <ProviderSetupCard key={activePreset.id} name={activePreset.label} setup={activeSetup} />}

              {activePreset.quickModels.length > 0 && (
                <div className="provider-group">
                  <div className="provider-group-label">Quick models</div>
                  <div className="pill-wrap">
                    {activePreset.quickModels.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={settings.provider.model === m ? "choice-pill active" : "choice-pill"}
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
                </div>
              )}

              <div className="sd-field-row">
                <div className="sd-field">
                  <label htmlFor="sd-model-input">Model</label>
                  <input
                    id="sd-model-input"
                    className="sd-input"
                    value={settings.provider.model}
                    onChange={(e) =>
                      onUpdate({
                        provider: { ...settings.provider, model: e.target.value },
                      })
                    }
                  />
                </div>

                {showEndpointField && (
                  <div className="sd-field">
                    <label htmlFor="sd-endpoint-input">
                      {activePreset.id === "custom" ? "OpenAI-compatible base URL" : "Local endpoint"}
                    </label>
                    <input
                      id="sd-endpoint-input"
                      className="sd-input"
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
                    className="sd-field"
                    style={showEndpointField ? { gridColumn: "1 / -1" } : undefined}
                  >
                    <label htmlFor="sd-apikey-input">
                      {activePreset.id === "custom"
                        ? "API key (optional · stored locally)"
                        : "API key (stored locally)"}
                    </label>
                    <input
                      id="sd-apikey-input"
                      className="sd-input"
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
            </SurfaceCard>

            <SurfaceCard
              title={<><Volume2 size={16} strokeWidth={1.6} /> Voices &amp; tone</>}
              meta="48 kHz studio"
            >
              <SpeechPicker settings={settings} onUpdate={onUpdate} />

              <div className="sd-field-row">
                <div className="sd-field">
                  <label htmlFor="sd-lang-select">Language</label>
                  <select
                    id="sd-lang-select"
                    className="sd-select"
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

                <div className="sd-field">
                  <label>Tone mode</label>
                  <div className="sd-segmented">
                    {TONE_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={settings.toneMode === m.id ? "sd-seg-btn active" : "sd-seg-btn"}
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
                    className={settings.voiceSlug === voice.slug ? "voice-tile active" : "voice-tile"}
                    onClick={() => onUpdate({ voiceSlug: voice.slug })}
                  >
                    <div className="voice-name-row">
                      <span>{voice.name}</span>
                      <span className="voice-age">{voice.ageProfile}</span>
                    </div>
                    <span className="voice-meta">{voice.gender} · 48 kHz</span>
                  </button>
                ))}
              </div>
            </SurfaceCard>

            <CallTranslationCard settings={settings} />

            <SurfaceCard
              title={<><ShieldCheck size={16} strokeWidth={1.6} /> OS control &amp; guardrails</>}
              meta="4-tier engine"
            >
              <div className="sd-list">
                <div className="sd-row">
                  <div className="sd-row-main">
                    <span className="sd-row-title"><Mic size={14} strokeWidth={1.6} /> Microphone &amp; barge-in</span>
                  </div>
                  {permissions.microphone === "granted" ? (
                    <span className="sd-status-text is-ready">Ready</span>
                  ) : (
                    <PillButton
                      size="sm"
                      variant="secondary"
                      onClick={() => onRequestPermission?.("microphone")}
                    >
                      Grant
                    </PillButton>
                  )}
                </div>

                <div className="sd-row">
                  <div className="sd-row-main">
                    <span className="sd-row-title"><Lock size={14} strokeWidth={1.6} /> Accessibility / UIA</span>
                  </div>
                  {permissions.accessibility === "granted" ? (
                    <span className="sd-status-text is-ready">Active</span>
                  ) : (
                    <PillButton
                      size="sm"
                      variant="secondary"
                      onClick={() => onRequestPermission?.("accessibility")}
                    >
                      Enable
                    </PillButton>
                  )}
                </div>

                <div className="sd-row">
                  <div className="sd-row-main">
                    <span className="sd-row-title"><Eye size={14} strokeWidth={1.6} /> Screen recording</span>
                  </div>
                  {permissions.screenRecording === "granted" ? (
                    <span className="sd-status-text is-ready">Ready</span>
                  ) : (
                    <PillButton
                      size="sm"
                      variant="secondary"
                      onClick={() => onRequestPermission?.("screenRecording")}
                    >
                      Optional
                    </PillButton>
                  )}
                </div>

                <div className="sd-row">
                  <div className="sd-row-main">
                    <span className="sd-row-title"><Keyboard size={14} strokeWidth={1.6} /> Global hotkey</span>
                  </div>
                  <span className={permissions.hotkeyRegistered ? "sd-status-text is-ready" : "sd-status-text"}>
                    {permissions.hotkey}
                  </span>
                </div>

                <div className="sd-row">
                  <div className="sd-row-main">
                    <span className="sd-row-title"><Eye size={14} strokeWidth={1.6} /> Follow active target</span>
                    <span className="sd-row-desc">Orbit Core glides to active browser elements</span>
                  </div>
                  <ToggleSwitch
                    checked={settings.followActiveTarget}
                    label="Follow active target"
                    onChange={() => onUpdate({ followActiveTarget: !settings.followActiveTarget })}
                  />
                </div>

                <div className="sd-row">
                  <div className="sd-row-main">
                    <span className="sd-row-title"><Eye size={14} strokeWidth={1.6} /> Dry run mode</span>
                    <span className="sd-row-desc">
                      Plan and highlight targets without clicking, typing, or changing data
                    </span>
                  </div>
                  <ToggleSwitch
                    checked={Boolean(settings.dryRun)}
                    label="Dry run mode"
                    onChange={() => onUpdate({ dryRun: !settings.dryRun })}
                  />
                </div>

                <div className="sd-row">
                  <div className="sd-row-main">
                    <span className="sd-row-title"><Lock size={14} strokeWidth={1.6} /> Browser profile</span>
                    <span className="sd-row-desc">Isolated cookies &amp; logins stored locally</span>
                  </div>
                  <PillButton
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await onClearBrowserData?.();
                      setBrowserDataCleared(true);
                      setTimeout(() => setBrowserDataCleared(false), 2500);
                    }}
                  >
                    {browserDataCleared ? "Cleared" : "Clear data"}
                  </PillButton>
                </div>
              </div>

              {stopStatus && (
                <div className="sd-note">
                  <ShieldCheck size={14} strokeWidth={1.6} />
                  <span>Emergency stop: {stopStatus.note}</span>
                </div>
              )}

              <div className="sd-note">
                <ShieldCheck size={14} strokeWidth={1.6} />
                <span>
                  Always confirms before send, delete, pay, overwrites, bulk moves, or mutating shell commands.
                </span>
              </div>

              <div className="sd-note">
                <Lock size={14} strokeWidth={1.6} />
                <span>
                  {activePreset.isLocal
                    ? "Document privacy: " + activePreset.label + " runs locally, so file and document text stays on this computer."
                    : "Document privacy: When reading files, document text is sent to " + activePreset.label + ". Switch to a local model (Ollama, LM Studio or QVAC) to keep document text on this computer."}
                </span>
              </div>
            </SurfaceCard>
          </div>
        )}
      </div>
    </div>
  );
};
