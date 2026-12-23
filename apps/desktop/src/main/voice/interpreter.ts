import {
  cleanTranslation,
  overlap,
  plain,
  type InterpreterEvent,
  type InterpreterOptions,
} from "../../shared/interpreter";

export interface InterpreterDeps {
  transcribe(wav: Uint8Array, language: string, signal: AbortSignal): Promise<string>;
  translate(text: string, to: string, signal: AbortSignal): Promise<string>;
  /** Returns the spoken translation as base64 audio, or null when it cannot be spoken. */
  speak(text: string, signal: AbortSignal): Promise<string | null>;
  emit(event: InterpreterEvent): void;
  now?: () => number;
}

/** Phrases being worked on at once. More than this means the program is behind the speaker. */
export const MAX_BEHIND = 3;
/** For this long after speaking a translation, the same words heard back are taken for an echo. */
const ECHO_MS = 20_000;

/**
 * Turns the phrases of the other side of a call into subtitles, and into speech if asked.
 * Several phrases are worked on at once, yet the lines always come out in the order they were said.
 * Nothing heard here can start an action: the text only goes to be translated and shown.
 */
export class CallInterpreter {
  private options: InterpreterOptions | null = null;
  private abort: AbortController | null = null;
  private nextId = 1;
  private waiting = 0;
  private tail: Promise<void> = Promise.resolve();
  private spoken: Array<{ at: number; text: string }> = [];
  private readonly now: () => number;

  constructor(private readonly deps: InterpreterDeps) {
    this.now = deps.now ?? Date.now;
  }

  public get running(): boolean {
    return this.options !== null;
  }

  public start(options: InterpreterOptions): void {
    this.stop(false);
    this.options = { ...options };
    this.abort = new AbortController();
    this.deps.emit({ type: "status", on: true });
  }

  public stop(tell = true, message?: string): void {
    const was = this.options !== null;
    this.abort?.abort();
    this.abort = null;
    this.options = null;
    this.waiting = 0;
    this.tail = Promise.resolve();
    this.spoken = [];
    if (tell && (was || message)) this.deps.emit({ type: "status", on: false, message });
  }

  /** One phrase of the other person, as a WAV recording. Resolves when its line has been shown. */
  public phrase(wav: Uint8Array): Promise<void> {
    const options = this.options;
    const signal = this.abort?.signal;
    if (!options || !signal) return Promise.resolve();
    // Too far behind: this phrase is skipped so the lines stay close to what is being said now.
    if (this.waiting >= MAX_BEHIND) return Promise.resolve();
    this.waiting += 1;
    const id = this.nextId++;

    const work = (async () => {
      const heard = (await this.deps.transcribe(wav, options.from === "auto" ? "auto" : options.from, signal)).trim();
      if (plain(heard).length < 2 || this.isOwnEcho(heard)) return null;
      const translated = cleanTranslation(await this.deps.translate(heard, options.to, signal));
      const same = !translated || plain(translated) === plain(heard);
      return { heard, translated: same ? "" : translated };
    })();
    // A failure must not surface as an unhandled rejection while earlier lines are still in the queue.
    work.catch(() => undefined);

    const shown = this.tail.then(async () => {
      try {
        const result = await work;
        if (!result || signal.aborted) return;
        this.deps.emit({ type: "line", line: { id, original: result.heard, translated: result.translated } });
        if (options.voice && result.translated) {
          this.spoken.push({ at: this.now(), text: result.translated });
          const audio = await this.deps.speak(result.translated, signal).catch(() => null);
          if (audio && !signal.aborted) this.deps.emit({ type: "speech", id, audioBase64: audio });
        }
      } catch (err) {
        if (signal.aborted) return;
        this.stop(true, err instanceof Error ? err.message : String(err));
      } finally {
        if (!signal.aborted) this.waiting = Math.max(0, this.waiting - 1);
      }
    });
    this.tail = shown;
    return shown;
  }

  /** The program's own spoken translation, picked up again from the computer's sound. */
  private isOwnEcho(heard: string): boolean {
    const now = this.now();
    this.spoken = this.spoken.filter((s) => now - s.at < ECHO_MS);
    return this.spoken.some((s) => overlap(heard, s.text) >= 0.8);
  }
}
