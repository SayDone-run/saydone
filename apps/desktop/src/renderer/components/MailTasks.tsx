import React, { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import type { AppSettings } from "../../shared/types";
import { FeedbackBanner, PillButton, SurfaceCard } from "./ui";

const SERVICES = [
  { name: "Gmail", host: "imap.gmail.com" },
  { name: "iCloud", host: "imap.mail.me.com" },
  { name: "Yahoo", host: "imap.mail.yahoo.com" },
  { name: "GMX", host: "imap.gmx.net" },
  { name: "WEB.DE", host: "imap.web.de" },
  { name: "Other", host: "" },
];

interface MailTasksProps {
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  /** Called after the mailbox was connected or forgotten, so that the settings are read again. */
  onChanged: () => void;
}

/** Off until the person ticks it: SayDone then reads new letters and can start a task from them. */
export const MailTasks: React.FC<MailTasksProps> = ({ settings, onUpdate, onChanged }) => {
  const mail = settings.mail;
  const [wanted, setWanted] = useState(false);
  const [service, setService] = useState(SERVICES[0].name);
  const [host, setHost] = useState("");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!mail?.enabled) return;
    const look = () => void window.saydone?.getMailStatus?.().then((s) => setProblem(s.error));
    look();
    const timer = setInterval(look, 30_000);
    return () => clearInterval(timer);
  }, [mail?.enabled]);

  const connect = async () => {
    setBusy(true);
    setProblem(null);
    const res = await window.saydone?.connectMail?.({
      host: (SERVICES.find((s) => s.name === service)?.host || host).trim(),
      port: 993,
      user: user.trim(),
      password,
    });
    setBusy(false);
    setPassword("");
    if (!res?.ok) return setProblem(res?.error ?? "Could not connect.");
    setWanted(false);
    onChanged();
  };

  const forget = async () => {
    await window.saydone?.forgetMail?.();
    setProblem(null);
    onChanged();
  };

  return (
    <SurfaceCard title={<><Mail size={16} strokeWidth={1.6} /> Tasks from new mail</>}>
      <label className="profile-consent">
        <input
          type="checkbox"
          checked={mail ? mail.enabled : wanted}
          onChange={(e) => (mail ? onUpdate({ mail: { ...mail, enabled: e.target.checked } }) : setWanted(e.target.checked))}
        />
        <span>
          <strong>Start a task when a letter arrives</strong>
          Off unless you tick it. SayDone only reads new letters and never changes your mailbox. In such a task every
          step that changes something waits for your yes.
        </span>
      </label>

      {mail && (
        <div className="sd-row">
          <div className="sd-row-main">
            <span className="sd-row-title">{mail.user}</span>
            <span className="sd-row-desc">
              {mail.enabled ? "Looks for new letters once a minute while a mail task exists." : "Switched off. Nothing is read."}
            </span>
          </div>
          <PillButton size="sm" variant="secondary" onClick={() => void forget()}>
            Forget this mailbox
          </PillButton>
        </div>
      )}

      {!mail && wanted && (
        <>
          <div className="sd-field-row">
            <div className="sd-field">
              <label htmlFor="sd-mail-service">Mail service</label>
              <select id="sd-mail-service" className="sd-select" value={service} onChange={(e) => setService(e.target.value)}>
                {SERVICES.map((s) => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="sd-field">
              <label htmlFor="sd-mail-user">Mail address</label>
              <input id="sd-mail-user" className="sd-input" type="email" autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} />
            </div>
          </div>
          {service === "Other" && (
            <div className="sd-field">
              <label htmlFor="sd-mail-host">IMAP server</label>
              <input id="sd-mail-host" className="sd-input" type="text" placeholder="imap.example.com" value={host} onChange={(e) => setHost(e.target.value)} />
            </div>
          )}
          <div className="sd-field">
            <label htmlFor="sd-mail-pass">App password</label>
            <input id="sd-mail-pass" className="sd-input" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="sd-note">
            <span>
              Make an app password in your mail account's security settings; your normal password is not needed. It is
              kept encrypted on this computer. Outlook and Microsoft 365 mailboxes cannot be connected yet.
            </span>
          </div>
          <div className="ext-form-actions">
            <PillButton variant="primary" disabled={busy || !user.trim() || !password} onClick={() => void connect()}>
              {busy ? "Checking…" : "Connect"}
            </PillButton>
          </div>
        </>
      )}

      {problem && <FeedbackBanner message={problem} />}
    </SurfaceCard>
  );
};
