export type EndpointEvent = "speech" | "pause" | "resume" | "end" | "no-speech";

/** Silence after which the recording is transcribed ahead of time. */
export const PAUSE_MS = 350;
/**
 * Silence after which the phrase counts as finished. A short command ends quickly, while people
 * who talk for longer stop for about a second between sentences.
 */
export function endSilenceMs(spokenMs: number): number {
  return Math.round(Math.min(1_600, Math.max(850, 850 + (spokenMs - 2_000) * 0.3)));
}
export const NO_SPEECH_MS = 8_000;
export const MAX_PHRASE_MS = 300_000;

const START_MS = 90;
const FLOOR_WINDOW_MS = 2_500;

/**
 * Tells from loudness alone when a person starts, pauses and finishes speaking.
 * The background level is the quietest moment of the last seconds, so a steady fan or street
 * noise is not taken for speech, while speech always has short dips.
 */
export class SpeechEndpointer {
  private startedAt: number | null = null;
  private level = 0;
  private recent: Array<{ at: number; level: number }> = [];
  private loudSince: number | null = null;
  private quietSince: number | null = null;
  private speechAt: number | null = null;
  private paused = false;
  private finished = false;

  public get heardSpeech(): boolean {
    return this.speechAt !== null;
  }

  /** Feed the current loudness (RMS, 0..1) about 30 times a second. */
  public push(rms: number, now: number): EndpointEvent | null {
    if (this.finished) return null;
    this.startedAt ??= now;
    this.level = this.level * 0.5 + rms * 0.5;
    this.recent.push({ at: now, level: this.level });
    while (this.recent[0].at < now - FLOOR_WINDOW_MS) this.recent.shift();

    let floor = Math.min(...this.recent.map((r) => r.level));
    // The person may already be talking when recording starts.
    if (now - this.startedAt < 1_200) floor = Math.min(floor, 0.012);
    const threshold = floor * 2 + 0.008;
    const loud = this.level > (this.speechAt === null ? threshold : threshold * 0.75);

    if (loud) {
      this.quietSince = null;
      this.loudSince ??= now;
      if (this.speechAt === null && now - this.loudSince >= START_MS) {
        this.speechAt = now;
        return "speech";
      }
      if (this.paused) {
        // Any sound counts here, so that a quiet last word is never left out of the text.
        this.paused = false;
        return "resume";
      }
    } else {
      this.loudSince = null;
      this.quietSince ??= now;
    }

    if (this.speechAt === null) {
      return now - this.startedAt >= NO_SPEECH_MS ? this.finish("no-speech") : null;
    }
    if (now - this.speechAt >= MAX_PHRASE_MS) return this.finish("end");
    const quietFor = this.quietSince === null ? 0 : now - this.quietSince;
    const spokenFor = (this.quietSince ?? now) - this.speechAt;
    if (quietFor >= endSilenceMs(spokenFor)) return this.finish("end");
    if (quietFor >= PAUSE_MS && !this.paused) {
      this.paused = true;
      return "pause";
    }
    return null;
  }

  private finish(event: EndpointEvent): EndpointEvent {
    this.finished = true;
    return event;
  }
}
