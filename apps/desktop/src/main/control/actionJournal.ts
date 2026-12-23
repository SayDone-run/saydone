import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface JournaledAction {
  tool: string;
  target: string;
  payload: Record<string, unknown>;
  /** The site it happens on, for clicks on a page. */
  place?: string;
}

interface JournalEntry {
  id: string;
  /** Hashes only: what a message said is not kept here. */
  spot: string;
  exact: string;
  label: string;
  at: number;
  state: "started" | "unclear" | "done";
}

export type Earlier = { state: "unclear" | "done"; at: number; label: string };

const KEEP_MS = 3 * 24 * 60 * 60_000;
const REPEAT_MS = 10 * 60_000;
/** Such an answer says for certain that nothing went out. */
const NOT_DONE = /nothing was (?:sent|done|saved|changed|paid|repeated)|was not sent|no message was sent|not available yet|not found|^Blocked/i;

const hash = (value: unknown) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 24);
const sorted = (o: Record<string, unknown>) => Object.keys(o).sort().map((k) => [k, o[k]]);

/**
 * Remembers approved actions from the moment before they start. If the app, the program or the connection
 * breaks in the middle, the next attempt says so instead of sending or paying a second time.
 */
export class ActionJournal {
  private entries: JournalEntry[] = [];

  constructor(
    private readonly filePath: string,
    private readonly now: () => number = Date.now,
  ) {
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as { entries?: JournalEntry[] };
      if (Array.isArray(raw.entries)) this.entries = raw.entries;
    } catch {
      /* first start */
    }
    // Still marked as started: the app was closed or crashed before the end.
    for (const e of this.entries) if (e.state === "started") e.state = "unclear";
  }

  public begin(action: JournaledAction): string {
    const id = crypto.randomBytes(6).toString("hex");
    // The person has just decided about the earlier attempt.
    const { spot, exact } = this.keys(action);
    this.entries = this.entries.filter((e) => !(e.spot === spot && e.state === "unclear"));
    this.entries.push({ id, spot, exact, label: action.target.slice(0, 120), at: this.now(), state: "started" });
    this.save();
    return id;
  }

  /** `result` is missing when the action was cut off and nobody knows how it ended. */
  public finish(id: string, result?: { status: string; error?: string; output?: unknown }): void {
    const entry = this.entries.find((e) => e.id === id);
    if (!entry || entry.state !== "started") return;
    const verified = (result?.output as { verified?: unknown } | undefined)?.verified;
    if (result?.status === "executed") entry.state = verified === false ? "unclear" : "done";
    else if (result?.status === "needs_confirm" || (result?.error && NOT_DONE.test(result.error))) {
      this.entries = this.entries.filter((e) => e !== entry);
    } else entry.state = "unclear";
    this.save();
  }

  /** What is known about the same action from before, if it matters now. */
  public earlier(action: JournaledAction): Earlier | null {
    const { spot, exact } = this.keys(action);
    const now = this.now();
    const hit = [...this.entries].reverse().find(
      (e) =>
        (e.state === "unclear" && e.spot === spot && now - e.at < KEEP_MS) ||
        (e.state === "done" && e.exact === exact && now - e.at < REPEAT_MS),
    );
    return hit ? { state: hit.state === "done" ? "done" : "unclear", at: hit.at, label: hit.label } : null;
  }

  public unclear(): Earlier[] {
    return this.entries
      .filter((e) => e.state === "unclear" && this.now() - e.at < KEEP_MS)
      .map((e) => ({ state: "unclear" as const, at: e.at, label: e.label }));
  }

  private keys(action: JournaledAction) {
    const spot = [action.tool.toLowerCase(), action.target.toLowerCase().trim(), action.place ?? ""];
    return { spot: hash(spot), exact: hash([spot, sorted(action.payload)]) };
  }

  private save(): void {
    this.entries = this.entries.filter((e) => this.now() - e.at < KEEP_MS).slice(-200);
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
      const tmp = `${this.filePath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify({ entries: this.entries }), { mode: 0o600 });
      fs.renameSync(tmp, this.filePath);
    } catch {
      /* A full disk must not stop the action the person has approved. */
    }
  }
}
