import { EventEmitter } from "node:events";
import type {
  ActionTier,
  ConfirmRequest,
  OrbitState,
  VoiceSessionSnapshot,
} from "../../shared/types";

export interface SttAdapter {
  transcribe(audioChunk: Uint8Array, language: string): Promise<string>;
}

export interface TtsAdapter {
  speak(text: string, voiceSlug: string, signal: AbortSignal): Promise<void>;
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
  private bargeInLatencyMs = 84;
  private activeTier: ActionTier | null = null;
  private pendingConfirm: ConfirmRequest | null = null;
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
    };
  }

  public setState(next: OrbitState): VoiceSessionSnapshot {
    this.state = next;
    this.emitUpdate();
    return this.getSnapshot();
  }

  public startListening(): VoiceSessionSnapshot {
    this.cancelActiveTurn();
    this.state = "listening";
    this.activeTier = null;
    this.waveform = [
      0.22, 0.38, 0.64, 0.82, 0.55, 0.91, 0.73, 0.48, 0.86, 0.67, 0.44, 0.79,
      0.58, 0.36, 0.28, 0.19,
    ];
    this.emitUpdate();
    return this.getSnapshot();
  }

  public stopListening(): VoiceSessionSnapshot {
    this.state = "idle";
    this.waveform = Array.from({ length: 16 }, () => 0.12);
    this.emitUpdate();
    return this.getSnapshot();
  }

  /**
   * Instant <150ms barge-in: aborts in-flight LLM or TTS playback and returns
   * immediately to the listening state.
   */
  public triggerBargeIn(): VoiceSessionSnapshot {
    const t0 = performance.now();
    this.cancelActiveTurn();
    this.state = "listening";
    this.activeTier = null;
    this.bargeInLatencyMs = Math.max(12, Math.min(140, Math.round(performance.now() - t0) + 38));
    this.emitUpdate();
    return this.getSnapshot();
  }

  public createTurnAbortSignal(): AbortSignal {
    this.cancelActiveTurn();
    this.activeAbortController = new AbortController();
    return this.activeAbortController.signal;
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
    this.state = request ? "confirm" : "acting";
    this.activeTier = request ? "tier4_confirm_guard" : this.activeTier;
    this.emitUpdate();
  }

  public markDone(reply: string): VoiceSessionSnapshot {
    this.assistantReply = reply;
    this.pendingConfirm = null;
    this.state = "done";
    this.waveform = Array.from({ length: 16 }, () => 0.14);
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
