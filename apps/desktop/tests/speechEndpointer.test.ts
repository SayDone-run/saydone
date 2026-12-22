import { describe, expect, it } from "vitest";
import { SpeechEndpointer, type EndpointEvent } from "../src/renderer/audio/speechEndpointer";

/** Each part: [milliseconds, loudness]. Speech gets the short dips real speech has. */
function run(parts: Array<[number, number]>): Array<[EndpointEvent, number]> {
  const ep = new SpeechEndpointer();
  const events: Array<[EndpointEvent, number]> = [];
  let t = 0;
  for (const [ms, level] of parts) {
    for (let i = 0; i < ms; i += 33, t += 33) {
      const speech = level >= 0.03 && level !== FAN;
      const event = ep.push(speech && Math.floor(i / 330) % 2 && i % 330 < 99 ? level * 0.15 : level, t);
      if (event) events.push([event, t]);
    }
  }
  return events;
}
const FAN = 0.0301;
const names = (e: Array<[EndpointEvent, number]>) => e.map(([n]) => n);

describe("End of speech detection", () => {
  it("transcribes at the pause and ends under a second after the last word", () => {
    const events = run([[500, 0.002], [2000, 0.1], [3000, 0.002]]);
    expect(names(events)).toEqual(["speech", "pause", "end"]);
    expect(events[2][1] - 2500).toBeLessThan(1100);
    expect(events[1][1]).toBeLessThan(events[2][1]);
  });

  it("does not cut a phrase at a short breath", () => {
    expect(names(run([[300, 0.002], [1000, 0.1], [600, 0.002], [1000, 0.1], [2000, 0.002]]))).toEqual([
      "speech", "pause", "resume", "pause", "end",
    ]);
  });

  it("waits through a one-second pause in longer speech", () => {
    expect(names(run([[300, 0.002], [5000, 0.1], [1000, 0.002], [2000, 0.1], [2500, 0.002]]))).toEqual([
      "speech", "pause", "resume", "pause", "end",
    ]);
  });

  it("hears someone who is already talking when recording starts", () => {
    expect(names(run([[1500, 0.08], [1500, 0.002]]))).toEqual(["speech", "pause", "end"]);
  });

  it("notices a quieter last word after a pause", () => {
    expect(names(run([[300, 0.002], [1000, 0.1], [600, 0.002], [150, 0.02], [1500, 0.002]]))).toContain("resume");
  });

  it("ends the phrase over a steady fan", () => {
    const events = run([[1500, FAN], [2000, 0.25], [2500, FAN]]);
    expect(names(events).at(-1)).toBe("end");
    expect(events.at(-1)![1]).toBeLessThan(4900);
  });

  it("gives up when nobody speaks", () => {
    expect(names(run([[9000, 0.002]]))).toEqual(["no-speech"]);
  });
});
