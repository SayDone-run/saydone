import type { InterpreterEvent, InterpreterOptions, SubtitleLine } from "../../shared/interpreter";
import { CallListener } from "./callListener";

export interface CallTranslationState {
  on: boolean;
  starting: boolean;
  problem: string;
  lines: SubtitleLine[];
}

/**
 * One for the whole window: translation keeps running while the settings are closed.
 * Off until the person switches it on, and off again when the app closes.
 */
class CallTranslation {
  private state: CallTranslationState = { on: false, starting: false, problem: "", lines: [] };
  private readonly watchers = new Set<(s: CallTranslationState) => void>();
  private readonly listener = new CallListener((wav) => void window.saydone?.interpreter.phrase(wav));
  private wired = false;

  public get(): CallTranslationState {
    return this.state;
  }

  public watch(fn: (s: CallTranslationState) => void): () => void {
    this.watchers.add(fn);
    return () => this.watchers.delete(fn);
  }

  private set(patch: Partial<CallTranslationState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of this.watchers) fn(this.state);
  }

  private wire(): void {
    if (this.wired || !window.saydone) return;
    this.wired = true;
    window.saydone.interpreter.onEvent((event: InterpreterEvent) => {
      if (event.type === "line") this.set({ lines: [...this.state.lines, event.line].slice(-30) });
      else if (event.type === "speech") this.listener.say(event.audioBase64);
      else if (event.type === "mute") this.listener.setMuted(event.on);
      else if (event.type === "status" && !event.on) {
        this.listener.stop();
        this.set({ on: false, starting: false, problem: event.message ?? this.state.problem });
      }
    });
  }

  public async start(options: Partial<InterpreterOptions>): Promise<void> {
    const bridge = window.saydone;
    if (!bridge || this.state.on || this.state.starting) return;
    this.wire();
    this.set({ starting: true, problem: "", lines: [] });
    try {
      await this.listener.start(bridge.platform);
      await bridge.interpreter.start(options);
      this.set({ on: true, starting: false });
    } catch (err) {
      this.listener.stop();
      const reason = err instanceof Error ? err.message : String(err);
      this.set({ on: false, starting: false, problem: /denied|notallowed/i.test(reason) ? "The system did not allow listening to the computer's sound." : reason });
    }
  }

  public stop(): void {
    this.listener.stop();
    void window.saydone?.interpreter.stop();
    this.set({ on: false, starting: false });
  }
}

export const callTranslation = new CallTranslation();
