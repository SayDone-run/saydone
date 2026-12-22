/**
 * Continuous speech session for iOS Safari / home-screen web apps.
 * - Keeps listening through pauses; restarts when iOS ends recognition early.
 * - Submits only after a silence window following speech (longer if the phrase is unfinished).
 * - Collapses duplicated / cumulative results that WebKit sometimes repeats.
 * - Always releases the microphone (stop, error, page hide).
 */
export interface RecResultLike { isFinal?: boolean; 0: { transcript: string }; length?: number }
export interface RecEventLike { results: ArrayLike<RecResultLike>; resultIndex?: number }
export interface RecLike {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives?: number;
  onresult: ((ev: RecEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort?: () => void;
}
export type VoiceState = "listening" | "paused" | "idle";

export interface VoiceOptions {
  create: () => RecLike;
  lang: string;
  initialText?: string;
  isIncomplete: (t: string) => boolean;
  onText: (t: string) => void;
  onState: (s: VoiceState) => void;
  onSubmit: (t: string) => void;
  onIncomplete: (t: string) => void;
  onNeedTap: (t: string) => void;
  onError: (code: string) => void;
  silenceMs?: number;
  incompleteMs?: number;
  noSpeechMs?: number;
  maxRestarts?: number;
  isSpeaking?: () => boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
}

export function collapseSegments(segs: string[]): string {
  const out: string[] = [];
  for (const raw of segs) {
    const s = String(raw || "").replace(/\s+/g, " ").trim();
    if (!s) continue;
    const last = out[out.length - 1];
    if (last !== undefined) {
      const a = last.toLowerCase(), b = s.toLowerCase();
      if (a === b || a.startsWith(b)) continue;
      if (b.startsWith(a)) { out[out.length - 1] = s; continue; }
    }
    out.push(s);
  }
  return out.join(" ");
}

export class VoiceSession {
  private o: Required<Omit<VoiceOptions, "initialText" | "isSpeaking">> & Pick<VoiceOptions, "isSpeaking">;
  private committed: string;
  private session = "";
  private rec: RecLike | null = null;
  private active = false;
  private restarts = 0;
  private timer: unknown = null;

  constructor(opts: VoiceOptions) {
    this.o = {
      silenceMs: 1900, incompleteMs: 4200, noSpeechMs: 9000, maxRestarts: 6,
      setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (id) => clearTimeout(id as number),
      ...opts,
    } as typeof this.o;
    this.committed = (opts.initialText || "").trim();
  }

  get text(): string {
    const c = this.committed, s = this.session;
    if (!c) return s;
    if (!s) return c;
    if (s.toLowerCase().startsWith(c.toLowerCase())) return s;
    return c + " " + s;
  }
  get isActive(): boolean { return this.active; }

  start(): void {
    this.active = true;
    this.restarts = 0;
    this.spawn();
    this.arm();
  }

  private spawn(): void {
    let rec: RecLike;
    try { rec = this.o.create(); } catch { this.needTap(); return; }
    rec.lang = this.o.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => this.handle(rec, ev);
    rec.onerror = (ev) => this.error(rec, ev?.error || "");
    rec.onend = () => this.ended(rec);
    this.rec = rec;
    try {
      rec.start();
      this.o.onState("listening");
    } catch {
      this.rec = null;
      this.needTap();
    }
  }

  private handle(rec: RecLike, ev: RecEventLike): void {
    if (rec !== this.rec || !this.active) return;
    if (this.o.isSpeaking && this.o.isSpeaking()) return;
    const segs: string[] = [];
    for (let i = 0; i < ev.results.length; i++) segs.push(ev.results[i][0]?.transcript || "");
    this.session = collapseSegments(segs);
    this.o.onText(this.text);
    this.arm();
  }

  private arm(): void {
    if (this.timer !== null) this.o.clearTimer(this.timer);
    const t = this.text;
    const ms = !t ? this.o.noSpeechMs : this.o.isIncomplete(t) ? this.o.incompleteMs : this.o.silenceMs;
    this.timer = this.o.setTimer(() => this.silence(), ms);
  }

  private silence(): void {
    this.timer = null;
    if (!this.active) return;
    const t = this.text;
    this.finish("idle");
    if (!t) return;
    if (this.o.isIncomplete(t)) this.o.onIncomplete(t);
    else this.o.onSubmit(t);
  }

  private ended(rec: RecLike): void {
    if (rec !== this.rec) return;
    this.rec = null;
    if (!this.active) return;
    this.committed = this.text;
    this.session = "";
    if (this.restarts >= this.o.maxRestarts) { this.needTap(); return; }
    this.restarts++;
    this.spawn();
  }

  private error(rec: RecLike, code: string): void {
    if (rec !== this.rec) return;
    if (code === "no-speech" || code === "aborted" || code === "network") return; // onend follows
    if (code === "not-allowed" && this.restarts > 0) { this.needTap(); return; }
    if (code === "not-allowed" || code === "service-not-allowed" || code === "audio-capture") {
      const t = this.text;
      this.finish("idle");
      this.o.onError(code);
      if (t) this.o.onText(t);
    }
  }

  private needTap(): void {
    const t = this.text;
    this.finish("paused");
    this.o.onNeedTap(t);
  }

  /** User tapped Done (submit=true) or Cancel (submit=false). */
  stop(submit: boolean): void {
    const t = this.text;
    this.finish("idle");
    if (!submit || !t) return;
    if (this.o.isIncomplete(t)) this.o.onIncomplete(t);
    else this.o.onSubmit(t);
  }

  /** Page hidden / app backgrounded: release the mic, keep the text. */
  hide(): void {
    if (!this.active) return;
    this.needTap();
  }

  private finish(state: VoiceState): void {
    this.active = false;
    if (this.timer !== null) { this.o.clearTimer(this.timer); this.timer = null; }
    const r = this.rec;
    this.rec = null;
    if (r) {
      r.onresult = null; r.onerror = null; r.onend = null;
      try { if (r.abort) r.abort(); else r.stop(); } catch { /* already stopped */ }
    }
    this.o.onState(state);
  }
}
