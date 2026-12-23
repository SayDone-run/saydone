import React, { useEffect, useState } from "react";
import { Lock, Plug, RefreshCw, ShieldCheck, Store, Unplug } from "lucide-react";
import type {
  BusinessStatusSnapshot,
  WooCommerceTestResult,
} from "../../shared/businessTypes";
import { getProviderPreset } from "../../shared/providers";
import type { ProviderId } from "../../shared/types";
import { FeedbackBanner, PillButton, SurfaceCard, ToggleSwitch } from "./ui";

interface BusinessPanelProps {
  providerId: ProviderId;
}

const DEFAULT_SNAPSHOT: BusinessStatusSnapshot = {
  woocommerce: {
    storeUrl: "",
    username: "",
    connected: false,
    hasStoredPassword: false,
    privacyNoticeAccepted: false,
    connectionRoute: "rest_v3",
    lastError: null,
  },
};

export const BusinessPanel: React.FC<BusinessPanelProps> = ({ providerId }) => {
  const businessApi = window.saydone?.business;
  const preset = getProviderPreset(providerId);
  const isLocalModel = Boolean(preset.isLocal);

  const [snapshot, setSnapshot] = useState<BusinessStatusSnapshot>(DEFAULT_SNAPSHOT);
  const [storeUrl, setStoreUrl] = useState("");
  const [username, setUsername] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [busy, setBusy] = useState<"idle" | "testing" | "connecting" | "disconnecting">("idle");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [testInfo, setTestInfo] = useState<WooCommerceTestResult | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!businessApi) return;
      try {
        const snap = await businessApi.getStatus();
        if (!active) return;
        setSnapshot(snap);
        setStoreUrl(snap.woocommerce.storeUrl || "");
        setUsername(snap.woocommerce.username || "");
        setPrivacyAccepted(Boolean(snap.woocommerce.privacyNoticeAccepted));
      } catch {
        // ignore in preview mode
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [businessApi]);

  const woo = snapshot.woocommerce;

  const handleTogglePrivacy = async () => {
    const next = !privacyAccepted;
    setPrivacyAccepted(next);
    if (businessApi) {
      try {
        const snap = await businessApi.acknowledgePrivacy(next);
        setSnapshot(snap);
      } catch {
        // keep local toggle state
      }
    }
  };

  const handleTest = async () => {
    if (!storeUrl.trim() || !username.trim()) {
      setFeedback("Enter your store address and WordPress username first.");
      return;
    }
    if (!appPassword.trim() && !woo.hasStoredPassword) {
      setFeedback("Enter your WordPress Application Password to test the connection.");
      return;
    }
    setBusy("testing");
    setFeedback(null);
    setTestInfo(null);
    try {
      if (!businessApi) {
        setFeedback("Desktop bridge unavailable in browser preview.");
        return;
      }
      const res = await businessApi.testWooCommerce({
        storeUrl: storeUrl.trim(),
        username: username.trim(),
        applicationPassword: appPassword.trim() || undefined,
      });
      setTestInfo(res);
      if (res.ok) {
        const namePart = res.storeName ? `"${res.storeName}"` : res.storeUrl;
        const countPart =
          typeof res.orderCount === "number" ? ` · ${res.orderCount} orders visible` : "";
        setFeedback(`Connection succeeded: ${namePart}${countPart} (WooCommerce REST API v3).`);
      } else {
        setFeedback(res.error || "Connection test failed.");
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Connection test failed.");
    } finally {
      setBusy("idle");
    }
  };

  const handleConnect = async () => {
    if (!privacyAccepted) {
      setFeedback("Acknowledge the data privacy notice above before connecting your store.");
      return;
    }
    if (!storeUrl.trim() || !username.trim()) {
      setFeedback("Enter your store address and WordPress username.");
      return;
    }
    if (!appPassword.trim() && !woo.hasStoredPassword) {
      setFeedback("Enter your WordPress Application Password.");
      return;
    }
    setBusy("connecting");
    setFeedback(null);
    try {
      if (!businessApi) {
        setFeedback("Desktop bridge unavailable in browser preview.");
        return;
      }
      const { result, status } = await businessApi.connectWooCommerce({
        storeUrl: storeUrl.trim(),
        username: username.trim(),
        applicationPassword: appPassword.trim() || undefined,
        privacyNoticeAccepted: privacyAccepted,
      });
      setSnapshot(status);
      setTestInfo(result);
      if (result.ok) {
        setAppPassword("");
        setFeedback(
          `Connected to ${result.storeName || result.storeUrl}. You can now ask about orders, products, customers, and totals by voice or text.`,
        );
      } else {
        setFeedback(result.error || "Could not connect to WooCommerce.");
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not connect to WooCommerce.");
    } finally {
      setBusy("idle");
    }
  };

  const handleDisconnect = async () => {
    setBusy("disconnecting");
    setFeedback(null);
    setTestInfo(null);
    try {
      if (businessApi) {
        const snap = await businessApi.disconnectWooCommerce();
        setSnapshot(snap);
      } else {
        setSnapshot(DEFAULT_SNAPSHOT);
      }
      setAppPassword("");
      setFeedback("Disconnected WooCommerce store and removed the stored Application Password.");
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Failed to disconnect.");
    } finally {
      setBusy("idle");
    }
  };

  return (
    <div className="sd-grid">
      <SurfaceCard
        title={
          <>
            <ShieldCheck size={16} strokeWidth={1.6} /> Data privacy before first use
          </>
        }
        meta={isLocalModel ? "Active model: Local" : `Active model: Cloud (${preset.label})`}
        subtitle="Review how store data is processed with your selected AI model before connecting."
      >
        <div className="sd-list">
          <div className="sd-row">
            <div className="sd-row-main">
              <span className="sd-row-title">Cloud vs. local model data handling</span>
              <span className="sd-row-desc">
                With a cloud model, order and customer data read from your store goes to that model
                provider. With a local model (Ollama, LM Studio or QVAC), store data stays on this
                computer.
              </span>
            </div>
          </div>

          <div className="sd-row">
            <div className="sd-row-main">
              <span className="sd-row-title">I understand how store data is handled</span>
              <span className="sd-row-desc">
                {isLocalModel
                  ? `Currently using ${preset.label} (local) — order and customer data stays on this machine.`
                  : `Currently using ${preset.label} (cloud) — order and customer data will be sent to ${preset.label} when you ask about your store.`}
              </span>
            </div>
            <ToggleSwitch
              checked={privacyAccepted}
              label="Acknowledge store data privacy notice"
              onChange={handleTogglePrivacy}
            />
          </div>
        </div>
      </SurfaceCard>

      <SurfaceCard
        title={
          <>
            <Store size={16} strokeWidth={1.6} /> WooCommerce store
          </>
        }
        meta={woo.connected ? "Connected" : "Not connected"}
        subtitle="Connect via WordPress Application Passwords over HTTPS (localhost allowed for local testing). No paid plan or extra plugin required."
      >
        {feedback && <FeedbackBanner message={feedback} />}

        <div className="sd-field-row">
          <div className="sd-field" style={{ gridColumn: "1 / -1" }}>
            <label htmlFor="sd-woo-url">Store address</label>
            <input
              id="sd-woo-url"
              className="sd-input"
              type="url"
              placeholder="https://yourstore.com"
              value={storeUrl}
              onChange={(e) => setStoreUrl(e.target.value)}
            />
          </div>

          <div className="sd-field">
            <label htmlFor="sd-woo-user">WordPress username</label>
            <input
              id="sd-woo-user"
              className="sd-input"
              type="text"
              autoComplete="username"
              placeholder="shopmanager"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="sd-field">
            <label htmlFor="sd-woo-pass">Application password (OS secure storage)</label>
            <input
              id="sd-woo-pass"
              className="sd-input"
              type="password"
              autoComplete="new-password"
              placeholder={
                woo.hasStoredPassword
                  ? "•••••••••••• (stored in OS keychain)"
                  : "xxxx xxxx xxxx xxxx xxxx xxxx"
              }
              value={appPassword}
              onChange={(e) => setAppPassword(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          <PillButton
            variant="secondary"
            size="sm"
            disabled={busy !== "idle"}
            onClick={handleTest}
          >
            <RefreshCw size={14} strokeWidth={1.6} />
            {busy === "testing" ? "Testing..." : "Test connection"}
          </PillButton>

          <PillButton
            variant="primary"
            size="sm"
            disabled={busy !== "idle" || !privacyAccepted}
            onClick={handleConnect}
          >
            <Plug size={14} strokeWidth={1.6} />
            {busy === "connecting"
              ? "Connecting..."
              : woo.connected
                ? "Save & reconnect"
                : "Connect store"}
          </PillButton>

          {woo.connected && (
            <PillButton
              variant="ghost"
              size="sm"
              disabled={busy !== "idle"}
              onClick={handleDisconnect}
            >
              <Unplug size={14} strokeWidth={1.6} />
              Disconnect
            </PillButton>
          )}
        </div>

        <div className="sd-list" style={{ marginTop: 14 }}>
          <div className="sd-row">
            <div className="sd-row-main">
              <span className="sd-row-title">
                <Lock size={14} strokeWidth={1.6} /> Secret storage &amp; transport
              </span>
              <span className="sd-row-desc">
                Application Password is encrypted in your OS keychain and never written to logs,
                plain files, or model prompts. HTTPS is enforced for all remote stores.
              </span>
            </div>
            <span className={woo.connected ? "sd-status-text is-ready" : "sd-status-text"}>
              {woo.connected ? woo.storeName || "REST v3" : "Idle"}
            </span>
          </div>

          <div className="sd-row">
            <div className="sd-row-main">
              <span className="sd-row-title">Capabilities &amp; safety boundaries</span>
              <span className="sd-row-desc">
                Reads orders, details, code-computed totals (multi-currency, refunds, paging),
                product stock, and customers. Status, note, stock, and price updates show the exact
                change and require confirmation. Refunds, payments, and deletions are disabled.
              </span>
            </div>
            <span className="sd-status-text">
              {testInfo?.currency || woo.currency || "Read + Confirm"}
            </span>
          </div>
        </div>
      </SurfaceCard>
    </div>
  );
};
