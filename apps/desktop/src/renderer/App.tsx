import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AppSettings,
  EmergencyStopStatus,
  PermissionSnapshot,
  ProviderId,
  SayDoneBridge,
  VoiceSessionSnapshot,
} from "../shared/types";
import { VoiceAudioClient } from "./audio/voiceClient";
import { ConfirmCard } from "./components/ConfirmCard";
import { HudPill } from "./components/HudPill";
import { SettingsDrawer } from "./components/SettingsDrawer";

declare global {
  interface Window {
    saydone?: SayDoneBridge;
  }
}

const DEFAULT_SETTINGS: AppSettings = {
  provider: {
    provider: "ollama",
    model: "llama3.2",
    baseUrl: "http://127.0.0.1:11434/api/chat",
    hasStoredKey: false,
  },
  voiceSlug: "nova",
  language: "auto",
  toneMode: "direct",
  hotkey: "⌥ Space",
  bargeInThresholdMs: 120,
  followActiveTarget: true,
  guardrails: {
    alwaysConfirmSend: true,
    alwaysConfirmDelete: true,
    alwaysConfirmPay: true,
    alwaysConfirmShell: true,
    maskPasswordFields: true,
  },
};

const DEFAULT_PERMISSIONS: PermissionSnapshot = {
  microphone: "prompt",
  accessibility: "prompt",
  screenRecording: "prompt",
  hotkeyRegistered: false,
  hotkey: "⌥ Space",
};

const DEMO_CONFIRM_SESSION: VoiceSessionSnapshot = {
  state: "confirm",
  transcript: "Send Q4.pdf to Alex in Telegram and say we're ready for 8 PM.",
  assistantReply: "Draft locked in Telegram · Awaiting your Confirm",
  waveform: [0.22, 0.45, 0.72, 0.56, 0.84, 0.63, 0.39, 0.78, 0.92, 0.61, 0.44, 0.71, 0.48, 0.34, 0.25, 0.18],
  bargeInLatencyMs: 68,
  activeTier: "tier4_confirm_guard",
  pendingConfirm: {
    id: "confirm_demo_1",
    createdAt: Date.now(),
    action: {
      id: "confirm_demo_1",
      tool: "telegram_send",
      title: "Send Telegram message + attachment",
      target: "Telegram · Alex (@alex_k)",
      summary: "Send message and Q4.pdf to Alex",
      payload: {
        recipient: "Alex (@alex_k)",
        attachment: "~/Documents/Q4.pdf (1.4 MB)",
        message: "Hey Alex — Q4 numbers attached. We're all set for 8 PM.",
      },
      tier: "tier4_confirm_guard",
      risk: "high",
      requiresConfirm: true,
    },
  },
};

const DEFAULT_SESSION: VoiceSessionSnapshot = {
  state: "listening",
  transcript: "Group my 47 Chrome tabs into 3 pinned workspaces and tidy Downloads.",
  assistantReply: "Native Browser & FS APIs ready · Speak anytime to interrupt",
  waveform: [0.18, 0.34, 0.62, 0.88, 0.52, 0.94, 0.76, 0.44, 0.82, 0.68, 0.49, 0.85, 0.59, 0.38, 0.27, 0.16],
  bargeInLatencyMs: 74,
  activeTier: "tier2_fs_browser",
  pendingConfirm: null,
};

export const App: React.FC = () => {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const previewMode = params.get("preview");
  const isElectron = Boolean(window.saydone);

  const [settings, setSettings] = useState<AppSettings>(() =>
    previewMode === "settings"
      ? {
          ...DEFAULT_SETTINGS,
          provider: {
            provider: "xai",
            model: "grok-4.3",
            hasStoredKey: true,
          },
          voiceSlug: "nova",
          toneMode: "direct",
        }
      : DEFAULT_SETTINGS,
  );
  const [permissions, setPermissions] = useState<PermissionSnapshot>(DEFAULT_PERMISSIONS);
  const [settingsOpen, setSettingsOpen] = useState(previewMode === "settings" || previewMode === "extensions" || previewMode === "photos");
  const [stopStatus, setStopStatus] = useState<EmergencyStopStatus | null>(null);
  const [session, setSession] = useState<VoiceSessionSnapshot>(() =>
    previewMode === "hud-confirm" ? DEMO_CONFIRM_SESSION : DEFAULT_SESSION,
  );

  const voiceClientRef = useRef<VoiceAudioClient | null>(null);

  useEffect(() => {
    const client = new VoiceAudioClient({
      onWaveform: (levels) => {
        setSession((prev) => ({ ...prev, waveform: levels }));
        if (window.saydone) void window.saydone.updateWaveform(levels);
      },
      onPhraseMaybeReady: (id, audioBase64, mimeType) => {
        void window.saydone?.transcribeEarly(id, audioBase64, mimeType);
      },
      onUtteranceReady: (audioBase64, mimeType, earlyId) => {
        if (window.saydone) {
          void window.saydone.submitAudio(audioBase64, mimeType, earlyId).then(setSession);
        }
      },
      onNoSpeech: () => {
        if (window.saydone) void window.saydone.stopListening().then(setSession);
      },
    });
    voiceClientRef.current = client;
    return () => {
      client.stopCapture({ discard: true });
      client.stopPlayback();
    };
  }, []);

  const sessionRef = useRef(session);
  sessionRef.current = session;

  const beginListening = useCallback((start: "startListening" | "triggerBargeIn") => {
    const client = voiceClientRef.current;
    client?.stopPlayback();
    if (window.saydone) {
      void window.saydone[start]().then(setSession);
    } else {
      setSession((prev) => ({ ...prev, state: "listening" }));
    }
    void client?.startCapture().catch((err: unknown) => {
      // Without a microphone the app must not look as if it were listening.
      client.stopCapture({ discard: true });
      if (window.saydone) void window.saydone.stopListening().then(setSession);
      console.error("Microphone unavailable", err);
    });
  }, []);

  useEffect(() => window.saydone?.onBeginVoice?.(() => beginListening("startListening")), [beginListening]);

  useEffect(() => {
    const confirmId = session.listenForConfirm;
    const listen = () => {
      const now = sessionRef.current;
      if (confirmId && now.state === "confirm" && now.pendingConfirm?.id === confirmId) {
        beginListening("startListening");
      }
    };
    if (session.ttsAudioBase64) {
      voiceClientRef.current?.playBase64Audio(session.ttsAudioBase64, listen);
    } else {
      listen();
    }
  }, [session.ttsAudioBase64, session.listenForConfirm, beginListening]);

  useEffect(() => {
    const api = window.saydone;
    if (!api) return;
    void api.getSettings().then(setSettings);
    void api.getPermissions().then(setPermissions);
    void api.getEmergencyStopStatus?.().then(setStopStatus);
    void api.getSession().then(setSession);
    return api.onSessionUpdate(setSession);
  }, []);

  const handleToggleMic = useCallback(() => {
    if (session.state === "listening") {
      voiceClientRef.current?.stopCapture();
      if (window.saydone) {
        void window.saydone.stopListening().then(setSession);
      } else {
        setSession((prev) => ({ ...prev, state: "idle" }));
      }
      return;
    }

    beginListening("startListening");
  }, [session.state, beginListening]);

  const handleEmergencyStop = useCallback(() => {
    voiceClientRef.current?.stopPlayback();
    voiceClientRef.current?.stopCapture({ discard: true });
    if (window.saydone?.emergencyStop) {
      void window.saydone.emergencyStop().then(async () => {
        const st = await window.saydone?.getEmergencyStopStatus?.();
        if (st) setStopStatus(st);
        const next = await window.saydone?.getSession();
        if (next) setSession(next);
      });
      return;
    }
    setSession((prev) => ({
      ...prev,
      state: "idle",
      pendingConfirm: null,
      assistantReply: "Stopped.",
    }));
  }, []);

  const handleBargeIn = useCallback(() => {
    if (window.saydone) {
      voiceClientRef.current?.stopCapture({ discard: true });
      beginListening("triggerBargeIn");
      return;
    }
    setSession((prev) => ({
      ...prev,
      state: "listening",
      pendingConfirm: null,
      bargeInLatencyMs: 62,
      assistantReply: "Interrupted in 62ms — listening live.",
    }));
  }, [beginListening]);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    if (window.saydone) {
      void window.saydone.updateSettings(patch).then(setSettings);
      return;
    }
    setSettings((prev) => ({
      ...prev,
      ...patch,
      provider: patch.provider ? { ...prev.provider, ...patch.provider } : prev.provider,
    }));
  }, []);

  const handleSaveKey = useCallback((provider: ProviderId, key: string) => {
    if (window.saydone) {
      void window.saydone.saveApiKey(provider, key);
    }
    setSettings((prev) => ({
      ...prev,
      provider: prev.provider.provider === provider ? { ...prev.provider, hasStoredKey: true } : prev.provider,
    }));
  }, []);

  const handleApproveConfirm = useCallback((id: string) => {
    voiceClientRef.current?.stopPlayback();
    voiceClientRef.current?.stopCapture({ discard: true });
    if (window.saydone) {
      void window.saydone.resolveConfirm(id, true).then(setSession);
      return;
    }
    setSession((prev) => ({
      ...prev,
      state: "done",
      pendingConfirm: null,
      activeTier: "tier1_native_api",
      assistantReply: "Done — message & Q4.pdf sent to Alex.",
    }));
  }, []);

  const handleRequestPermission = useCallback(
    (kind: "microphone" | "accessibility" | "screenRecording") => {
      if (window.saydone?.requestPermission) {
        void window.saydone.requestPermission(kind).then(setPermissions);
      }
    },
    [],
  );

  const handleCancelConfirm = useCallback((id: string) => {
    voiceClientRef.current?.stopPlayback();
    voiceClientRef.current?.stopCapture({ discard: true });
    if (window.saydone) {
      void window.saydone.resolveConfirm(id, false).then(setSession);
      return;
    }
    setSession((prev) => ({
      ...prev,
      state: "idle",
      pendingConfirm: null,
      assistantReply: "Cancelled — nothing was sent.",
    }));
  }, []);

  const stageRef = useRef<HTMLDivElement | null>(null);

  // Settings opens in a larger, resizable window; main clamps it to the display.
  useEffect(() => {
    if (!isElectron || previewMode) return;
    void window.saydone?.setSettingsOpen?.(settingsOpen);
  }, [settingsOpen]);

  // While settings is open, report the height its content needs (main clamps it).
  useEffect(() => {
    const stage = stageRef.current;
    if (!isElectron || previewMode || !settingsOpen || !stage || typeof ResizeObserver === "undefined") return;
    let last = 0;
    const measure = () => {
      const drawer = stage.querySelector<HTMLElement>(".settings-drawer");
      const pill = stage.querySelector<HTMLElement>(".hud-pill");
      if (!drawer) return;
      const ds = getComputedStyle(drawer);
      const ss = getComputedStyle(stage);
      const kids = Array.from(drawer.children) as HTMLElement[];
      const gap = parseFloat(ds.rowGap) || 0;
      const inner = kids.reduce((a, k) => a + k.offsetHeight, 0) + gap * Math.max(0, kids.length - 1);
      const h = Math.ceil(
        inner + parseFloat(ds.paddingTop) + parseFloat(ds.paddingBottom) +
        (pill?.offsetHeight ?? 0) + (parseFloat(ss.rowGap) || 0) +
        parseFloat(ss.paddingTop) + parseFloat(ss.paddingBottom),
      );
      if (Math.abs(h - last) < 2) return;
      last = h;
      void window.saydone?.resizeWindow?.(0, h);
    };
    const ro = new ResizeObserver(measure);
    const drawer = stage.querySelector<HTMLElement>(".settings-drawer");
    if (drawer) Array.from(drawer.children).forEach((k) => ro.observe(k));
    const mo = new MutationObserver(() => {
      ro.disconnect();
      const d = stage.querySelector<HTMLElement>(".settings-drawer");
      if (d) Array.from(d.children).forEach((k) => ro.observe(k));
      measure();
    });
    if (drawer) mo.observe(drawer, { childList: true });
    const t = setTimeout(measure, 50);
    return () => { ro.disconnect(); mo.disconnect(); clearTimeout(t); };
  }, [settingsOpen]);

  // The HUD grows in height for longer answers and confirmations (main clamps to the work area).
  useEffect(() => {
    const el = stageRef.current;
    if (!isElectron || previewMode || settingsOpen || !el || typeof ResizeObserver === "undefined") return;
    let last = 0;
    const report = () => {
      const h = Math.ceil(el.scrollHeight);
      if (Math.abs(h - last) < 2) return;
      last = h;
      void window.saydone?.resizeWindow?.(660, h);
    };
    const ro = new ResizeObserver(report);
    ro.observe(el);
    report();
    return () => ro.disconnect();
  }, [settingsOpen]);

  const hudContent = (
    <div ref={stageRef} className={`hud-stage ${settingsOpen ? "settings-open" : ""}`}>
      <HudPill
        session={session}
        hotkey={settings.hotkey}
        settingsOpen={settingsOpen}
        onToggleMic={handleToggleMic}
        onBargeIn={handleBargeIn}
        onEmergencyStop={handleEmergencyStop}
        onToggleSettings={() => setSettingsOpen((v) => !v)}
        onPoint={() => void window.saydone?.startPointing?.().then(setSession)}
        onUnpoint={() => void window.saydone?.clearPointed?.().then(setSession)}
        onType={(text) => {
          voiceClientRef.current?.stopPlayback();
          void window.saydone?.submitTextCommand(text).then(setSession);
        }}
      />

      {!settingsOpen && session.pendingConfirm && (
        <ConfirmCard
          request={session.pendingConfirm}
          onApprove={handleApproveConfirm}
          onCancel={handleCancelConfirm}
        />
      )}

      {settingsOpen && (
        <SettingsDrawer
          settings={settings}
          permissions={permissions}
          stopStatus={stopStatus}
          onUpdate={handleUpdateSettings}
          onSaveKey={handleSaveKey}
          onRequestPermission={handleRequestPermission}
          onClearBrowserData={async () => {
            await window.saydone?.clearBrowserData?.();
          }}
          initialTab={previewMode === "extensions" ? "extensions" : previewMode === "photos" ? "photos" : "general"}
          previewExtensionsDemo={previewMode === "extensions"}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );

  if (isElectron && !previewMode) {
    return hudContent;
  }

  return (
    <div className="preview-backdrop">
      <div className="preview-menubar">
        <div className="preview-menubar-left">
          <span style={{ fontWeight: 600, color: "#F5F6F8" }}>SayDone</span>
          <span>Telegram</span>
          <span>Finder</span>
          <span>Chrome</span>
        </div>
        <div className="preview-menubar-right">
          <span>⌥ Space</span>
          <span>Nova · 48kHz</span>
          <span>Tue 03:25</span>
        </div>
      </div>

      <div className="preview-ambient-window" aria-hidden="true">
        <div className="ambient-dots">
          <span className="ambient-dot" />
          <span className="ambient-dot" />
          <span className="ambient-dot" />
        </div>
        <div className="ambient-grid">
          <div className="ambient-sidebar">
            <div className="ambient-line active" />
            <div className="ambient-line med" />
            <div className="ambient-line short" />
            <div className="ambient-line med" />
            <div className="ambient-line short" />
          </div>
          <div className="ambient-main">
            <div className="ambient-bubble">
              Alex: Hey, can you drop the Q4 PDF before tonight's dinner?
            </div>
            <div className="ambient-bubble self">
              Draft queued by SayDone · Awaiting Confirm approval...
            </div>
          </div>
        </div>
      </div>

      {hudContent}
    </div>
  );
};

export default App;
