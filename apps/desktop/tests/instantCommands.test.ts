import { describe, expect, it, vi } from "vitest";
import {
  executeInstantCommand,
  parseInstantCommand,
} from "../src/main/control/instantCommands";
import { DryRunController } from "../src/main/control/dryRun";

describe("Instant Commands (EN & RU, exact-intent only)", () => {
  it("matches exact EN and RU scroll, back, reload, tab, known site, and stop commands", () => {
    expect(parseInstantCommand("scroll down")?.kind).toBe("scroll");
    expect(parseInstantCommand("Scroll up!")?.direction).toBe("up");
    expect(parseInstantCommand("scroll to top")?.direction).toBe("top");
    expect(parseInstantCommand("прокрути вниз")?.direction).toBe("down");
    expect(parseInstantCommand("в самый низ")?.direction).toBe("bottom");

    expect(parseInstantCommand("go back")?.kind).toBe("back");
    expect(parseInstantCommand("назад")?.kind).toBe("back");

    expect(parseInstantCommand("reload page")?.kind).toBe("reload");
    expect(parseInstantCommand("обнови страницу")?.kind).toBe("reload");

    expect(parseInstantCommand("close tab")?.kind).toBe("close_tab");
    expect(parseInstantCommand("закрой вкладку")?.kind).toBe("close_tab");

    expect(parseInstantCommand("new tab")?.kind).toBe("open_tab");
    expect(parseInstantCommand("открой новую вкладку")?.kind).toBe("open_tab");

    const ytEn = parseInstantCommand("open youtube");
    expect(ytEn?.kind).toBe("open_site");
    expect(ytEn?.url).toBe("https://www.youtube.com");

    const wikiRu = parseInstantCommand("открой википедию");
    expect(wikiRu?.kind).toBe("open_site");
    expect(wikiRu?.url).toBe("https://ru.wikipedia.org");

    expect(parseInstantCommand("stop")?.kind).toBe("stop");
    expect(parseInstantCommand("стоп")?.kind).toBe("stop");
  });

  it("sends longer, compound, or ambiguous commands to the model (returns null)", () => {
    expect(parseInstantCommand("scroll down and click login")).toBeNull();
    expect(parseInstantCommand("open youtube and search for jazz")).toBeNull();
    expect(parseInstantCommand("открой википедию и найди Ригу")).toBeNull();
    expect(parseInstantCommand("open my secret bank site")).toBeNull();
    expect(parseInstantCommand("go back to the email from Alex")).toBeNull();
    expect(parseInstantCommand("stop talking and summarize this page")).toBeNull();
    expect(parseInstantCommand("close tab after saving")).toBeNull();
    expect(parseInstantCommand("reload if there is an error")).toBeNull();
  });

  it("executes locally without calling any LLM and respects Dry Run mode", async () => {
    const browserEngine = {
      scroll: vi.fn(async () => ({ scrolled: true })),
      goBack: vi.fn(async () => ({ navigated: true })),
      reload: vi.fn(async () => ({ reloaded: true })),
      openTab: vi.fn(async () => ({ targetId: "t2" })),
      closeTab: vi.fn(async () => ({ closed: true })),
      navigate: vi.fn(async () => ({ url: "https://github.com", title: "GitHub" })),
    } as any;
    const onStop = vi.fn();

    const r1 = await executeInstantCommand(parseInstantCommand("reload")!, {
      browserEngine,
      onStop,
    });
    expect(r1.matched).toBe(true);
    expect(browserEngine.reload).toHaveBeenCalledTimes(1);
    expect(r1.latencyMs).toBeLessThan(100);

    const rStop = await executeInstantCommand(parseInstantCommand("стоп")!, {
      browserEngine,
      onStop,
    });
    expect(rStop.kind).toBe("stop");
    expect(onStop).toHaveBeenCalledTimes(1);

    // Dry run blocks mutating instant commands like open_site / close_tab / reload
    const dryRun = new DryRunController();
    dryRun.setEnabled(true);
    const rDry = await executeInstantCommand(parseInstantCommand("close tab")!, {
      browserEngine,
      dryRunController: dryRun,
      onStop,
    });
    expect(rDry.dryRun).toBe(true);
    expect(browserEngine.closeTab).not.toHaveBeenCalled();
  });
});
