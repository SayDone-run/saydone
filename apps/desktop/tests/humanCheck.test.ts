import { describe, expect, it } from "vitest";
import { findHumanCheck, humanCheckNote } from "../src/main/browser/humanCheck";

const page = (over: Partial<Parameters<typeof findHumanCheck>[0]> = {}) => ({ title: "Shop", text: "AirPods Pro 2\nAdd to cart", frames: [], widgets: [], ...over });

describe("a check that the visitor is a human", () => {
  it("is noticed by its words, its frame or its widget", () => {
    expect(findHumanCheck(page({ text: "Robot or human?\nActivate and hold the button to confirm that you're human." }))).toContain("Robot or human");
    expect(findHumanCheck(page({ title: "Just a moment...", text: "Verify you are human by completing the action below." }))).toBeTruthy();
    expect(findHumanCheck(page({ text: "Подтвердите, что вы не робот" }))).toBeTruthy();
    expect(findHumanCheck(page({ frames: [{ src: "https://www.google.com/recaptcha/api2/anchor?k=abc", width: 304, height: 78 }] }))).toBe("a human-check frame");
    expect(findHumanCheck(page({ frames: [{ src: "https://challenges.cloudflare.com/cdn-cgi/challenge-platform/h/b/turnstile", width: 300, height: 65 }] }))).toBeTruthy();
    expect(findHumanCheck(page({ widgets: ["a press-and-hold check"] }))).toBe("a press-and-hold check");
  });

  it("is not seen on an ordinary page, or in a check that runs unseen in the background", () => {
    expect(findHumanCheck(page())).toBeNull();
    expect(findHumanCheck(page({ frames: [{ src: "https://www.google.com/recaptcha/api2/anchor?k=abc&size=invisible", width: 256, height: 60 }] }))).toBeNull();
    expect(findHumanCheck(page({ frames: [{ src: "https://www.google.com/recaptcha/api2/anchor?k=abc", width: 0, height: 0 }] }))).toBeNull();
    expect(findHumanCheck(page({ text: "Robot vacuum cleaners for humans with pets" }))).toBeNull();
  });

  it("tells the AI to leave it to the person", () => {
    const note = humanCheckNote("a human-check box");
    expect(note).toContain("never passes");
    expect(note).toContain("themselves");
  });
});
