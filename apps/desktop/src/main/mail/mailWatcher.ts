import fs from "node:fs";
import type { MailSettings } from "../../shared/types";
import { readNewMail, type MailPosition, type NewMail } from "./imap";

/** Looks for new letters once a minute, and only while the person has switched it on and has a task for it. */
export class MailWatcher {
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private position: { user: string; at: MailPosition } | null = null;
  public lastError: string | null = null;

  constructor(
    private readonly options: {
      filePath: string;
      settings: () => MailSettings | undefined;
      password: () => string | undefined;
      wanted: () => boolean;
      onMail: (mail: NewMail) => void;
      read?: typeof readNewMail;
    },
  ) {
    try {
      this.position = JSON.parse(fs.readFileSync(options.filePath, "utf8"));
    } catch {
      /* first time */
    }
  }

  public start(everyMs = 60_000): void {
    this.timer ??= setInterval(() => void this.check().catch(() => undefined), everyMs);
  }

  public stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  public async check(): Promise<void> {
    const s = this.options.settings();
    if (this.busy) return;
    if (!s?.enabled || !this.options.wanted()) {
      // Nothing waits for mail. When a task appears later, only letters from then on count.
      if (this.position) this.forget();
      return;
    }
    const password = this.options.password();
    if (!password) return;
    this.busy = true;
    try {
      const since = this.position?.user === s.user ? this.position.at : null;
      const { position, mails } = await (this.options.read ?? readNewMail)({ host: s.host, port: s.port, user: s.user, password }, since);
      this.lastError = null;
      // Written down first: a crash in the middle must not run the same task twice.
      this.position = { user: s.user, at: position };
      fs.writeFileSync(this.options.filePath, JSON.stringify(this.position), { mode: 0o600 });
      if (this.options.settings()?.enabled) for (const mail of mails) this.options.onMail(mail);
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
    } finally {
      this.busy = false;
    }
  }

  /** Off means off: after it is switched on again only newer letters count. */
  public forget(): void {
    this.position = null;
    this.lastError = null;
    fs.rmSync(this.options.filePath, { force: true });
  }
}
