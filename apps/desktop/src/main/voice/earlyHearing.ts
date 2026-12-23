/** What has been said up to a pause, recognised while the person is still speaking. */
export interface EarlyClip {
  id: number;
  audioBase64: string;
  mimeType: string;
}

export interface EarlyJob {
  id: number;
  text: Promise<string>;
  abort: AbortController;
}

interface Running extends EarlyJob {
  /** The first words of this recording are still being recognised. */
  firstWords: boolean;
  next?: EarlyClip;
}

/**
 * Keeps one early recognition running at a time. A newer pause normally replaces the older one,
 * because its recording holds everything the older one did. The exception is the first words of a
 * recording: they name the program to bring up, and a slow computer may need longer for them than
 * the person needs to take a breath, so the next pause waits for them instead of cutting them off.
 */
export class EarlyHearing {
  private job: Running | null = null;
  private heardFor = -1;

  constructor(
    /** Starts recognising a clip; null when the clip is not worth it. */
    private readonly hear: (clip: EarlyClip, signal: AbortSignal) => Promise<string> | null,
    private readonly onText: (id: number, words: string) => void | Promise<void>,
    /** False once the person has stopped speaking: a waiting clip is then dropped. */
    private readonly stillListening: () => boolean,
  ) {}

  public get id(): number | null {
    return this.job?.id ?? null;
  }

  /** `keepFirstWords` is false when nothing depends on the first words any more. */
  public push(recording: number, clip: EarlyClip, keepFirstWords: boolean): void {
    const running = this.job;
    if (running?.firstWords && keepFirstWords) {
      running.next = clip;
      return;
    }
    running?.abort.abort();
    this.job = null;
    const abort = new AbortController();
    const text = this.hear(clip, abort.signal);
    if (!text) return;
    const job: Running = { id: clip.id, text, abort, firstWords: this.heardFor !== recording };
    this.heardFor = recording;
    this.job = job;
    text
      .then((words) => this.onText(clip.id, words))
      .catch(() => undefined)
      .finally(() => {
        job.firstWords = false;
        const next = job.next;
        job.next = undefined;
        if (next && this.job === job && this.stillListening()) this.push(recording, next, false);
      });
  }

  /** Hands the running recognition over to whoever finishes the phrase. */
  public take(): EarlyJob | null {
    const job = this.job;
    this.job = null;
    return job;
  }
}
