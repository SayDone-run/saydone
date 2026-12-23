import tls from "node:tls";
import { simpleParser } from "mailparser";

export interface MailLogin {
  host: string;
  port: number;
  user: string;
  password: string;
}

export interface NewMail {
  uid: number;
  from: string;
  subject: string;
  text: string;
}

/** Where the mailbox was read to. A new `validity` means the server has numbered the mails anew. */
export interface MailPosition {
  validity: string;
  uid: number;
}

const MAX_BYTES = 200_000;
const quote = (value: string) => `"${value.replace(/[\\"]/g, "\\$&")}"`;

/** A very small mail reader: it signs in over an encrypted connection and only ever reads. */
class ImapReader {
  private buffer = Buffer.alloc(0);
  private wake: (() => void) | null = null;
  private failed: Error | null = null;
  private tag = 0;

  constructor(private readonly socket: tls.TLSSocket) {
    socket.on("data", (d) => {
      this.buffer = Buffer.concat([this.buffer, d]);
      this.wake?.();
    });
    const fail = (err?: Error) => {
      this.failed ??= err ?? new Error("The mail server closed the connection.");
      this.wake?.();
    };
    socket.on("error", fail);
    socket.on("close", () => fail());
    socket.setTimeout(20_000, () => socket.destroy(new Error("The mail server does not answer.")));
  }

  private async more(): Promise<void> {
    if (this.failed) throw this.failed;
    await new Promise<void>((resolve) => (this.wake = resolve));
    this.wake = null;
  }

  /** One answer line. Long parts (letters) come after a {length} mark and are returned separately. */
  public async line(): Promise<{ text: string; parts: Buffer[] }> {
    let text = "";
    const parts: Buffer[] = [];
    for (;;) {
      const end = this.buffer.indexOf("\r\n");
      if (end < 0) {
        if (this.buffer.length > 1_000_000) throw new Error("The mail server sends something unexpected.");
        await this.more();
        continue;
      }
      const piece = this.buffer.toString("utf8", 0, end);
      this.buffer = this.buffer.subarray(end + 2);
      text += piece;
      const size = /\{(\d+)\}$/.exec(piece);
      if (!size) return { text, parts };
      const length = Number(size[1]);
      if (length > 4 * MAX_BYTES) throw new Error("The mail server sends something unexpected.");
      while (this.buffer.length < length) await this.more();
      parts.push(Buffer.from(this.buffer.subarray(0, length)));
      this.buffer = this.buffer.subarray(length);
    }
  }

  public async ask(command: string, what: string): Promise<{ text: string; parts: Buffer[] }[]> {
    if (/[\r\n\0]/.test(command)) throw new Error("The mail address or password holds a line break.");
    const tag = `s${++this.tag}`;
    this.socket.write(`${tag} ${command}\r\n`);
    const lines: { text: string; parts: Buffer[] }[] = [];
    for (;;) {
      const line = await this.line();
      if (!line.text.startsWith(`${tag} `)) {
        lines.push(line);
        continue;
      }
      // The server's own words could repeat the sign-in, so they are not passed on.
      if (!/^\S+ OK/i.test(line.text)) throw new Error(what);
      return lines;
    }
  }
}

/** New letters since `since`. The first time nothing is returned, only the position: old mail starts no task. */
export async function readNewMail(
  login: MailLogin,
  since: MailPosition | null,
  options: { limit?: number; connect?: () => tls.TLSSocket } = {},
): Promise<{ position: MailPosition; mails: NewMail[] }> {
  const socket = options.connect?.() ?? tls.connect({ host: login.host, port: login.port, servername: login.host });
  const imap = new ImapReader(socket);
  try {
    if (!/^\* (?:OK|PREAUTH)/i.test((await imap.line()).text)) throw new Error("This is not a mail server.");
    // Non-ASCII passwords need a longer way of signing in, which app passwords never do.
    await imap.ask(`LOGIN ${quote(login.user)} ${quote(login.password)}`, "The mail server did not accept the address or the app password.");
    // EXAMINE opens the inbox for reading only: letters stay unread.
    const box = (await imap.ask("EXAMINE INBOX", "The inbox cannot be opened.")).map((l) => l.text).join("\n");
    const validity = /UIDVALIDITY (\d+)/i.exec(box)?.[1] ?? "0";
    const next = Number(/UIDNEXT (\d+)/i.exec(box)?.[1] ?? 0);
    if (!since || since.validity !== validity) {
      // A few servers do not say the next number; then the last letter there is counts.
      const last = next > 0 ? next - 1 : Math.max(0, ...(await imap.ask("UID SEARCH UID *", "The inbox cannot be searched.")).flatMap((l) => (l.text.match(/\d+/g) ?? []).map(Number)));
      return { position: { validity, uid: last }, mails: [] };
    }

    const found = (await imap.ask(`UID SEARCH UID ${since.uid + 1}:*`, "The inbox cannot be searched."))
      .flatMap((l) => (/^\* SEARCH/i.test(l.text) ? (l.text.match(/\d+/g) ?? []).map(Number) : []))
      .filter((uid) => uid > since.uid)
      .sort((a, b) => a - b)
      .slice(0, options.limit ?? 5);
    const mails: NewMail[] = [];
    for (const uid of found) {
      const raw = (await imap.ask(`UID FETCH ${uid} (BODY.PEEK[]<0.${MAX_BYTES}>)`, "A letter cannot be read.")).find((l) => l.parts.length)?.parts[0];
      if (!raw) continue;
      const mail = await simpleParser(raw, { skipImageLinks: true, skipTextLinks: true });
      mails.push({
        uid,
        from: (mail.from?.text ?? "").slice(0, 200),
        subject: (mail.subject ?? "").slice(0, 300),
        text: (mail.text ?? "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 6000),
      });
    }
    return { position: { validity, uid: found.at(-1) ?? since.uid }, mails };
  } finally {
    socket.destroy();
  }
}
