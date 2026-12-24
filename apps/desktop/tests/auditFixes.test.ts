import { describe, expect, it } from "vitest";
import { plainNumber, runDeterministicMath } from "../src/main/math/calcEngine";
import { evaluateClickRisk, isTextField, textPressesKeys } from "../src/main/os/knownSafe";

describe("numbers as people write them", () => {
  it("reads a decimal comma as a decimal, not as thousands", () => {
    const r = runDeterministicMath({ operation: "vat", amount: "1234,56", rate: 20 }) as { result: { net: string; vat: string; gross: string } };
    expect(r.result).toMatchObject({ net: "1234.56", vat: "246.91", gross: "1481.47" });
    expect(plainNumber("12,5")).toBe("12.5");
    expect(plainNumber("1 234,56")).toBe("1234.56");
    expect(plainNumber("1,234.56")).toBe("1234.56");
    expect(plainNumber("1.234,56")).toBe("1234.56");
    expect(plainNumber("1,234,567")).toBe("1234567");
    expect(plainNumber("\u22120,5")).toBe("-0.5");
  });

  it("asks rather than guesses when a number can be read two ways", () => {
    expect(() => plainNumber("1,234")).toThrow(/Ambiguous/);
    const r = runDeterministicMath({ operation: "vat", amount: "1,234", rate: 20 });
    expect(r.ok).toBe(false);
  });

  it("adds months without spilling into the next month", () => {
    const add = (startDate: string, addMonths: number, addYears?: number) =>
      (runDeterministicMath({ operation: "date", startDate, addMonths, addYears }) as { formatted: string }).formatted;
    expect(add("2024-01-31", 1)).toBe("2024-02-29");
    expect(add("2023-01-31", 1)).toBe("2023-02-28");
    expect(add("2024-03-31", -1)).toBe("2024-02-29");
    expect(add("2024-11-30", 3)).toBe("2025-02-28");
    expect(add("2024-02-29", 0, 1)).toBe("2025-02-28");
    expect(add("2024-05-15", 1)).toBe("2024-06-15");
  });
});

describe("presses that look like typing", () => {
  it("counts Tab, a line break and a lone space as key presses", () => {
    for (const t of ["\t ", " ", "\n", "a\tb", "  "]) expect(textPressesKeys(t)).toBe(true);
    for (const t of ["hello world", "", "a b"]) expect(textPressesKeys(t)).toBe(false);
  });

  it("writes only into things made for writing", () => {
    expect(isTextField({ tag: "input", type: "text" })).toBe(true);
    expect(isTextField({ tag: "input", type: "" })).toBe(true);
    expect(isTextField({ tag: "textarea" })).toBe(true);
    expect(isTextField({ tag: "div", editable: true })).toBe(true);
    expect(isTextField({ tag: "div", role: "searchbox" })).toBe(true);
    for (const m of [{ tag: "button" }, { tag: "a" }, { tag: "input", type: "submit" }, { tag: "input", type: "checkbox" }, { tag: "div", role: "button" }]) {
      expect(isTextField(m)).toBe(false);
    }
  });

  it("asks before pressing a button nobody named", () => {
    expect(evaluateClickRisk({ label: "", tag: "button", type: "button" })?.requiresConfirm).toBe(true);
    expect(evaluateClickRisk({ label: "", tag: "div", role: "button" })?.requiresConfirm).toBe(true);
    expect(evaluateClickRisk({ label: "", tag: "button", texts: ["Delete"] })?.requiresConfirm).toBe(true);
  });
});
