/**
 * Real renderer-side full-duplex audio controller:
 * - Captures microphone via getUserMedia + MediaRecorder
 * - Runs Web Audio AudioContext + AnalyserNode for real-time 16-bar waveform
 *   and <150ms Voice Activity Detection (VAD) barge-in
 * - Plays TTS audio buffers or Web Speech synthesis and cancels immediately on barge-in
 */
export interface VoiceClientCallbacks {
  onWaveform: (levels: number[]) => void;
  onSpeechDetected: () => void;
  onUtteranceReady: (audioBase64: string, mimeType: string) => void;
}

export class VoiceAudioClient {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private rafId = 0;
  private activeAudioEl: HTMLAudioElement | null = null;
  private isSpeakingTts = false;
  private callbacks: VoiceClientCallbacks;

  constructor(callbacks: VoiceClientCallbacks) {
    this.callbacks = callbacks;
  }

  public async startCapture(): Promise<void> {
    if (this.stream) return;
    if (!navigator.mediaDevices?.getUserMedia) return;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    this.audioCtx = new AudioContext();
    const src = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 64;
    src.connect(this.analyser);

    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : "audio/webm";

    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream, { mimeType });
    this.recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) this.chunks.push(ev.data);
    };
    this.recorder.onstop = () => {
      if (this.chunks.length === 0) return;
      const blob = new Blob(this.chunks, { type: mimeType });
      this.chunks = [];
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result ?? "");
        const base64 = result.includes(",") ? result.split(",")[1] : result;
        if (base64) this.callbacks.onUtteranceReady(base64, mimeType);
      };
      reader.readAsDataURL(blob);
    };
    this.recorder.start(250);

    const freqData = new Uint8Array(this.analyser.frequencyBinCount);
    let speechFrames = 0;

    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getByteFrequencyData(freqData);

      const levels: number[] = [];
      let sum = 0;
      for (let i = 0; i < 16; i++) {
        const v = (freqData[i] ?? 0) / 255;
        levels.push(Math.max(0.08, v));
        sum += v;
      }
      this.callbacks.onWaveform(levels);

      const avgEnergy = sum / 16;
      if (avgEnergy > 0.22) {
        speechFrames++;
        // Trigger <150ms barge-in (~3 frames at 60fps = ~50ms) when user speaks over TTS
        if (this.isSpeakingTts && speechFrames >= 3) {
          this.stopPlayback();
          this.callbacks.onSpeechDetected();
          speechFrames = 0;
        }
      } else {
        speechFrames = 0;
      }

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public stopCapture(): void {
    cancelAnimationFrame(this.rafId);
    if (this.recorder && this.recorder.state !== "inactive") {
      this.recorder.stop();
    }
    this.recorder = null;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
    this.analyser = null;
  }

  public playBase64Audio(base64: string): void {
    this.stopPlayback();
    this.isSpeakingTts = true;
    const el = new Audio(`data:audio/mp3;base64,${base64}`);
    this.activeAudioEl = el;
    el.onended = () => {
      this.isSpeakingTts = false;
      this.activeAudioEl = null;
    };
    void el.play().catch(() => {
      this.isSpeakingTts = false;
    });
  }

  public speakFallback(text: string): void {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    this.stopPlayback();
    this.isSpeakingTts = true;
    const utter = new SpeechSynthesisUtterance(text);
    utter.onend = () => {
      this.isSpeakingTts = false;
    };
    window.speechSynthesis.speak(utter);
  }

  public stopPlayback(): void {
    this.isSpeakingTts = false;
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
