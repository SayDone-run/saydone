import { describe, expect, it } from "vitest";
import { EarlyHearing, type EarlyClip } from "../src/main/voice/earlyHearing";

/** A recogniser whose answers the test hands out by hand, so the order of events is exact. */
function stand(listening = () => true) {
  const waiting = new Map<number, { done: (text: string) => void; signal: AbortSignal }>();
  const texts: Array<[number, string]> = [];
  const hearing = new EarlyHearing(
    (clip, signal) => new Promise<string>((done) => waiting.set(clip.id, { done, signal })),
    (id, words) => void texts.push([id, words]),
    listening,
  );
  const clip = (id: number): EarlyClip => ({ id, audioBase64: "", mimeType: "audio/wav" });
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { hearing, waiting, texts, clip, settle };
}

describe("recognising speech at a pause", () => {
  it("lets the first words finish when the person pauses again", async () => {
    const s = stand();
    s.hearing.push(1, s.clip(1), true);
    s.hearing.push(1, s.clip(2), true);
    expect(s.waiting.get(1)?.signal.aborted).toBe(false);
    expect(s.waiting.has(2)).toBe(false);
    s.waiting.get(1)?.done("Open Telegram.");
    await s.settle();
    expect(s.texts).toEqual([[1, "Open Telegram."]]);
    // Only then is the longer recording recognised.
    expect(s.waiting.has(2)).toBe(true);
    expect(s.hearing.id).toBe(2);
  });

  it("keeps only the newest of the clips that wait", async () => {
    const s = stand();
    s.hearing.push(1, s.clip(1), true);
    s.hearing.push(1, s.clip(2), true);
    s.hearing.push(1, s.clip(3), true);
    s.waiting.get(1)?.done("Open");
    await s.settle();
    expect(s.waiting.has(2)).toBe(false);
    expect(s.waiting.has(3)).toBe(true);
  });

  it("after the first words a newer pause replaces the older one", async () => {
    const s = stand();
    s.hearing.push(1, s.clip(1), true);
    s.waiting.get(1)?.done("Open Telegram.");
    await s.settle();
    s.hearing.push(1, s.clip(2), true);
    s.hearing.push(1, s.clip(3), true);
    expect(s.waiting.get(2)?.signal.aborted).toBe(true);
    expect(s.hearing.id).toBe(3);
  });

  it("does not wait for the first words when nothing depends on them", () => {
    const s = stand();
    s.hearing.push(1, s.clip(1), false);
    s.hearing.push(1, s.clip(2), false);
    expect(s.waiting.get(1)?.signal.aborted).toBe(true);
    expect(s.hearing.id).toBe(2);
  });

  it("drops a waiting clip once the phrase is finished", async () => {
    const s = stand();
    s.hearing.push(1, s.clip(1), true);
    s.hearing.push(1, s.clip(2), true);
    // The phrase ends: the finished recording takes the running recognition over.
    expect(s.hearing.take()?.id).toBe(1);
    s.waiting.get(1)?.done("Open Telegram.");
    await s.settle();
    expect(s.waiting.has(2)).toBe(false);
    expect(s.hearing.id).toBeNull();
  });

  it("drops a waiting clip when listening has stopped", async () => {
    let listening = true;
    const s = stand(() => listening);
    s.hearing.push(1, s.clip(1), true);
    s.hearing.push(1, s.clip(2), true);
    listening = false;
    s.waiting.get(1)?.done("Open Telegram.");
    await s.settle();
    expect(s.waiting.has(2)).toBe(false);
  });

  it("treats the first words of each new recording the same way", async () => {
    const s = stand();
    s.hearing.push(1, s.clip(1), true);
    s.waiting.get(1)?.done("Open Telegram.");
    await s.settle();
    s.hearing.take();
    s.hearing.push(2, s.clip(5), true);
    s.hearing.push(2, s.clip(6), true);
    expect(s.waiting.get(5)?.signal.aborted).toBe(false);
    expect(s.waiting.has(6)).toBe(false);
  });
});
