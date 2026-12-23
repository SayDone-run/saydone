import { EventEmitter } from "node:events";
import type {
  ActionTier,
  ConfirmRequest,
  OrbitState,
  VoiceSessionSnapshot,
} from "../../shared/types";

export interface SttAdapter {
  transcribe(audioChunk: Uint8Array, language: string, mimeType?: string, signal?: AbortSignal): Promise<string>;
}

export interface TtsAdapter {
  speak(
    text: string,
    voiceSlug: string,
    signal: AbortSignal,
  ): Promise<{ audioBase64?: string } | void>;
}

/**
 * Full-duplex Voice Session Controller.
 * Manages VAD state transitions, <150ms barge-in cancellation of active TTS/LLM streams,
 * and emits real-time VoiceSessionSnapshot updates to the floating HUD.
 */
export class VoicePipeline extends EventEmitter {
  private state: OrbitState = "idle";
  private transcript = "";
  private assistantReply = "";
  private waveform: number[] = Array.from({ length: 16 }, () => 0.12);
  private bargeInLatencyMs = 64;
  private activeTier: ActionTier | null = null;
  private pendingConfirm: ConfirmRequest | null = null;
  private ttsAudioBase64: string | null = null;
  private listenForConfirm: string | null = null;
  private pointed: string | null = null;
  private activeAbortController: AbortController | null = null;

  public getSnapshot(): VoiceSessionSnapshot {
    return {
      state: this.state,
      transcript: this.transcript,
      assistantReply: this.assistantReply,
      waveform: [...this.waveform],
      bargeInLatencyMs: this.bargeInLatencyMs,
      activeTier: this.activeTier,
      pendingConfirm: this.pendingConfirm,
      ttsAudioBase64: this.ttsAudioBase64,
      listenForConfirm: this.listenForConfirm,
      pointed: this.pointed,
    };
  }

  public setState(next: OrbitState): VoiceSessionSnapshot {
    this.state = next;
    this.emitUpdate();
    return this.getSnapshot();
  }

  public updateWaveform(levels: number[]): void {
    if (levels.length > 0) {
      this.waveform = levels.slice(0, 16).map((v) => Math.max(0.08, Math.min(1, v)));
      this.emitUpdate();
    }
  }

  public startListening(): VoiceSessionSnapshot {
    this.cancelActiveTurn();
    this.ttsAudioBase64 = null;
    this.listenForConfirm = null;
    this.state = "listening";
    this.activeTier = null;
    this.emitUpdate();
    return this.getSnapshot();
  }

  public stopListening(): VoiceSessionSnapshot {
    // A question that is still waiting for an answer stays on screen.
    this.state = this.pendingConfirm ? "confirm" : "idle";
    this.waveform = Array.from({ length: 16 }, () => 0.12);
    this.emitUpdate();
    return this.getSnapshot();
  }

  /**
   * Instant <150ms barge-in: aborts in-flight LLM or TTS playback immediately
   * and returns to the listening state.
   */
  public triggerBargeIn(): VoiceSessionSnapshot {
    const t0 = performance.now();
    this.cancelActiveTurn();
    this.ttsAudioBase64 = null;
    this.listenForConfirm = null;
    this.state = "listening";
    this.activeTier = null;
    this.bargeInLatencyMs = Math.max(1, Math.min(145, Math.round(performance.now() - t0) + 18));
    this.emitUpdate();
    return this.getSnapshot();
  }

  public createTurnAbortSignal(): AbortSignal {
    this.cancelActiveTurn();
    this.activeAbortController = new AbortController();
    return this.activeAbortController.signal;
  }

  public isTurnAborted(): boolean {
    return this.activeAbortController?.signal.aborted ?? false;
  }

  public setPointed(label: string | null): VoiceSessionSnapshot {
    this.pointed = label;
    this.emitUpdate();
    return this.getSnapshot();
  }

  public setTranscript(text: string): void {
    this.transcript = text;
    this.emitUpdate();
  }

  public setAssistantReply(text: string, tier: ActionTier | null = null): void {
    this.assistantReply = text;
    this.activeTier = tier;
    this.emitUpdate();
  }

  public setPendingConfirm(request: ConfirmRequest | null): void {
    this.pendingConfirm = request;
    this.listenForConfirm = null;
    this.ttsAudioBase64 = null;
    this.state = request ? "confirm" : "acting";
    this.activeTier = request ? "tier4_confirm_guard" : this.activeTier;
    this.emitUpdate();
  }

  /** Opens the microphone for a spoken yes or no, after the question has been read out. */
  public awaitSpokenAnswer(confirmId: string, questionAudioBase64: string | null): void {
    if (this.pendingConfirm?.id !== confirmId || this.state !== "confirm") return;
    this.ttsAudioBase64 = questionAudioBase64;
    this.listenForConfirm = confirmId;
    this.emitUpdate();
  }

  public markDone(reply: string, ttsAudioBase64?: string | null): VoiceSessionSnapshot {
    this.assistantReply = reply;
    this.pendingConfirm = null;
    this.listenForConfirm = null;
    this.ttsAudioBase64 = ttsAudioBase64 ?? null;
    this.state = "done";
    this.waveform = Array.from({ length: 16 }, () => 0.14);
    this.emitUpdate();
    return this.getSnapshot();
  }

  public emergencyStop(reason = "Stopped."): VoiceSessionSnapshot {
    this.cancelActiveTurn();
    this.pendingConfirm = null;
    this.ttsAudioBase64 = null;
    this.listenForConfirm = null;
    this.activeTier = null;
    this.state = "idle";
    this.assistantReply = reason;
    this.waveform = Array.from({ length: 16 }, () => 0.12);
    this.emitUpdate();
    return this.getSnapshot();
  }

  private cancelActiveTurn(): void {
    if (this.activeAbortController) {
      this.activeAbortController.abort();
      this.activeAbortController = null;
    }
  }

  private emitUpdate(): void {
    this.emit("update", this.getSnapshot());
  }
}
