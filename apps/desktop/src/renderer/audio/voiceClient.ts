import { SpeechEndpointer } from "./speechEndpointer";
import { toWav } from "./toWav";

/**
 * Microphone and speech playback for the app window:
 * - Captures the microphone and stops by itself when the person finishes speaking
 * - Sends the recording ahead at the first pause, so its text is usually ready at the end
 * - Plays spoken replies, which startCapture and stopPlayback cut short
 */
export interface VoiceClientCallbacks {
  onWaveform: (levels: number[]) => void;
  /** A pause: the phrase may be complete. Transcribe it now, use it only if it is confirmed. */
  onPhraseMaybeReady: (id: number, audioBase64: string, mimeType: string) => void;
  /** The finished phrase. earlyId names the matching earlier recording, if nothing was added since. */
  onUtteranceReady: (audioBase64: string, mimeType: string, earlyId?: number) => void;
  /** Recording ended and nothing was said. */
  onNoSpeech: () => void;
}

const TICK_MS = 33;

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result ?? "").split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function encode(chunks: Blob[], type: string): Promise<{ audio: string; type: string }> {
  const recording = new Blob(chunks, { type });
  const sound = await toWav(recording).catch(() => recording);
  return { audio: await toBase64(sound), type: sound.type };
}

export class VoiceAudioClient {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private recorder: MediaRecorder | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private activeAudioEl: HTMLAudioElement | null = null;
  private callbacks: VoiceClientCallbacks;
  /** Grows on every start and stop, so a late microphone permission cannot restart a stopped capture. */
  private session = 0;
  private nextEarlyId = 1;
  private run: { discarded: boolean } | null = null;

  constructor(callbacks: VoiceClientCallbacks) {
    this.callbacks = callbacks;
  }

  public async startCapture(): Promise<void> {
    if (this.stream || !navigator.mediaDevices?.getUserMedia) return;
    const session = ++this.session;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (session !== this.session) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    const run = { discarded: false };
    this.run = run;

    this.audioCtx = new AudioContext();
    const analyser = this.audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    this.audioCtx.createMediaStreamSource(stream).connect(analyser);

    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : "audio/webm";
    const chunks: Blob[] = [];
    const endpointer = new SpeechEndpointer();
    /** Recording sent at the current pause, until more speech is heard. */
    let earlyId: number | undefined;
    let sendEarly = false;

    const recorder = new MediaRecorder(stream, { mimeType });
    this.recorder = recorder;
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
      if (!sendEarly || earlyId === undefined) return;
      sendEarly = false;
      const id = earlyId;
      void encode(chunks, mimeType).then(({ audio, type }) => {
        if (audio && !run.discarded) this.callbacks.onPhraseMaybeReady(id, audio, type);
      });
    };
    recorder.onstop = () => {
      if (run.discarded) return;
      if (!endpointer.heardSpeech || chunks.length === 0) {
        this.callbacks.onNoSpeech();
        return;
      }
      const id = earlyId;
      void encode(chunks, mimeType).then(({ audio, type }) => {
        if (audio) this.callbacks.onUtteranceReady(audio, type, id);
      });
    };
    recorder.start(250);

    const samples = new Float32Array(analyser.fftSize);
    const bins = new Uint8Array(analyser.frequencyBinCount);
    let ticks = 0;
    this.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += v * v;
      const event = endpointer.push(Math.sqrt(sum / samples.length), performance.now());

      if (event === "pause" && recorder.state === "recording") {
        earlyId = this.nextEarlyId++;
        sendEarly = true;
        recorder.requestData();
      } else if (event === "speech" || event === "resume") {
        earlyId = undefined;
      } else if (event === "end" || event === "no-speech") {
        this.stopCapture();
        return;
      }

      if (ticks++ % 2 === 0) {
        analyser.getByteFrequencyData(bins);
        // 16 bars over 0-6 kHz, where speech lives.
        const per = Math.max(1, Math.floor((bins.length * 6_000) / ((this.audioCtx?.sampleRate ?? 48_000) / 2) / 16));
        this.callbacks.onWaveform(
          Array.from({ length: 16 }, (_, i) => {
            let peak = 0;
            for (let k = i * per; k < (i + 1) * per; k++) peak = Math.max(peak, bins[k] ?? 0);
            return Math.max(0.08, peak / 255);
          }),
        );
      }
    }, TICK_MS);
  }

  public get isCapturing(): boolean {
    return this.stream !== null;
  }

  /** Ends the recording. With discard, nothing that was said is sent or acted on. */
  public stopCapture(options?: { discard?: boolean }): void {
    this.session++;
    if (this.run && options?.discard) this.run.discarded = true;
    this.run = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
    this.recorder = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.audioCtx?.close();
    this.audioCtx = null;
  }

  public playBase64Audio(base64: string, onEnd?: () => void): void {
    this.stopPlayback();
    const el = new Audio(`data:audio/${base64.startsWith("UklGR") ? "wav" : "mp3"};base64,${base64}`);
    this.activeAudioEl = el;
    const finish = () => {
      // Stopping playback also ends here; only a reply that ran to its end counts.
      if (this.activeAudioEl !== el) return;
      this.activeAudioEl = null;
      onEnd?.();
    };
    el.onended = finish;
    void el.play().catch(finish);
  }

  public speakFallback(text: string): void {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    this.stopPlayback();
    const utter = new SpeechSynthesisUtterance(text);
    window.speechSynthesis.speak(utter);
  }

  public stopPlayback(): void {
    if (this.activeAudioEl) {
      this.activeAudioEl.pause();
      this.activeAudioEl.currentTime = 0;
      this.activeAudioEl = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }
}
