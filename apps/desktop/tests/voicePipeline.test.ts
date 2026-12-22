import { describe, expect, it, vi } from "vitest";
import { WhisperSttAdapter } from "../src/main/voice/adapters";
import { VoicePipeline } from "../src/main/voice/pipeline";

describe("Full-Duplex Voice Pipeline & Barge-In (<150ms)", () => {
  it("immediately aborts in-flight turn AbortSignal on barge-in under 150ms", () => {
    const pipeline = new VoicePipeline();
    const signal = pipeline.createTurnAbortSignal();
    expect(signal.aborted).toBe(false);

    const snap = pipeline.triggerBargeIn();
    expect(signal.aborted).toBe(true);
    expect(snap.state).toBe("listening");
    expect(snap.bargeInLatencyMs).toBeLessThan(150);
  });

  it("submits multipart audio cleanly to Whisper STT API when BYOK key is set", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: "Open Firefox on Linux" }), { status: 200 }),
    );
    const stt = new WhisperSttAdapter({
      apiKey: "sk-test",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    const text = await stt.transcribe(new Uint8Array([1, 2, 3, 4]), "en", "audio/webm");
    expect(text).toBe("Open Firefox on Linux");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect((init as RequestInit).headers).toEqual({ Authorization: "Bearer sk-test" });
  });
});
