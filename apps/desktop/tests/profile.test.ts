import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeOsEngine } from "../src/main/os/engine";
import { ProfileStore } from "../src/main/profile/profileStore";

const cipher = {
  isEncryptionAvailable: () => true,
  encryptString: (t: string) => Buffer.from(t, "utf8").map((b) => b ^ 0x5a) as Buffer,
  decryptString: (b: Buffer) => Buffer.from(b.map((x) => x ^ 0x5a)).toString("utf8"),
};

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

let dir: string;
let docs: string;
let store: ProfileStore;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "saydone-profile-"));
  docs = fs.mkdtempSync(path.join(os.homedir(), "saydone-profile-docs-"));
  store = new ProfileStore(dir, cipher);
  store.update({
    mode: "business",
    me: { first_name: "Anna", last_name: "Berg", email: "anna@example.com", phone: "+1 555 010 0199", city: "Riga" },
    companies: [
      { id: "a", bankConsent: true, values: { name: "Berg Studio", tax_id: "40003000001", my_position: "Founder", iban: "DE89370400440532013000" } },
      { id: "b", values: { name: "Second Shop", tax_id: "50003000002", iban: "DE89370400440532013000", bank: "Bank" } },
    ],
  });
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(docs, { recursive: true, force: true });
});

function withBrowser(url: string | null) {
  const browser = { openPageUrl: vi.fn(async () => url), fillForm: vi.fn(async (f: unknown) => ({ filled: f })) };
  return { browser, engine: new NativeOsEngine({ platform: "linux", browserEngine: browser as never, profile: store }) };
}

describe("saved profile", () => {
  it("is encrypted on disk and opens again", () => {
    const raw = fs.readFileSync(path.join(dir, "profile.json"), "utf8");
    expect(raw).not.toContain("Anna");
    expect(Buffer.from(JSON.parse(raw).data, "base64").toString("utf8")).not.toContain("Anna");
    expect(new ProfileStore(dir, cipher).getSnapshot().me.first_name).toBe("Anna");
  });

  it("keeps bank details only with the person's own tick, and deletes them without it", () => {
    let [first, second] = store.getSnapshot().companies;
    expect(first.values.iban).toBe("DE89370400440532013000");
    expect(second.values.iban).toBeUndefined();
    expect(second.values.bank).toBeUndefined();
    store.update({ companies: [{ id: "a", values: first.values }, second] });
    [first] = store.getSnapshot().companies;
    expect(first.values.iban).toBeUndefined();
    expect(store.inspect("{{company.iban}}").missing).toEqual(["{{company.iban}}"]);
    expect(store.buildPromptContext()).not.toContain(".iban}}");
  });

  it("tells the AI the names of the fields and none of the values", () => {
    const text = store.buildPromptContext();
    expect(text).toContain("{{me.full_name}}");
    expect(text).toContain("{{company.my_position}}");
    expect(text).toContain("{{company2.name}}");
    for (const v of ["Anna", "Berg", "example.com", "555", "40003000001", "DE89", "Riga", "Second"]) expect(text).not.toContain(v);
  });

  it("points out mistyped numbers but still saves them", () => {
    store.update({ companies: [{ id: "a", bankConsent: true, values: { iban: "DE00370400440532013000", vat_id: "DE12", email: "nope" } }] });
    const [c] = store.getSnapshot().companies;
    expect(Object.keys(c.problems ?? {}).sort()).toEqual(["email", "iban", "vat_id"]);
    expect(c.values.iban).toBe("DE00370400440532013000");
  });

  it("never overwrites a saved profile that it cannot open", () => {
    const file = path.join(dir, "profile.json");
    fs.writeFileSync(file, '{"encrypted":true,"data":"AAAA"}');
    const other = new ProfileStore(dir, cipher);
    expect(other.update({ me: { city: "X" } }).ok).toBe(false);
    expect(fs.readFileSync(file, "utf8")).toContain("AAAA");
    other.clear();
    expect(other.update({ me: { city: "X" } }).ok).toBe(true);
  });

  it("writes real values and the logo into a document and returns only field names", async () => {
    store.setLogo("a", PNG);
    const { engine } = withBrowser(null);
    const file = path.join(docs, "invoice.docx");
    // The account number was confirmed twice when it was entered, so a document asks nothing more.
    const res = await engine.dispatch({
      id: "1",
      tool: "fs_create_document",
      payload: { path: file, title: "Invoice", paragraphs: ["{{company.name}}, {{ company.tax_id }}", "{{me.full_name}}, {{company.my_position}}", "{{company.iban}}"] },
    });
    expect(res.status).toBe("executed");
    const zip = await JSZip.loadAsync(fs.readFileSync(file));
    const xml = await zip.file("word/document.xml")!.async("string");
    for (const v of ["Berg Studio, 40003000001", "Anna Berg, Founder", "DE89370400440532013000"]) expect(xml).toContain(v);
    expect(Object.keys(zip.files).some((f) => f.startsWith("word/media/"))).toBe(true);
    const read = await engine.dispatch({ id: "2", tool: "fs_read_document", payload: { path: file } });
    expect(read.status).toBe("executed");
    expect(JSON.stringify(read.output)).toContain("{{company.tax_id}}");
    expect(JSON.stringify(read.output)).not.toMatch(/40003000001|DE8937/);

    const pdf = await engine.dispatch({ id: "3", tool: "fs_create_document", payload: { path: path.join(docs, "invoice.pdf"), paragraphs: ["{{company.name}}"] } });
    expect(pdf.status).toBe("executed");
    expect(fs.readFileSync(path.join(docs, "invoice.pdf"), "latin1")).toContain("/Subtype /Image");
  });

  it("does not use the company in personal mode, and keeps it for later", async () => {
    store.update({ mode: "personal" });
    expect(store.buildPromptContext()).not.toContain("{{company");
    expect(store.inspect("{{company.name}} {{me.first_name}}").missing).toEqual(["{{company.name}}"]);
    const again = new ProfileStore(dir, cipher);
    expect(again.getSnapshot()).toMatchObject({ mode: "personal", companies: [{ values: { name: "Berg Studio" } }, {}] });
    again.update({ mode: "business" });
    expect(again.inspect("{{company.name}}").missing).toEqual([]);
  });

  it("opens a profile saved before the choice existed as business if it has a company", () => {
    const file = path.join(dir, "profile.json");
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const data = JSON.parse(cipher.decryptString(Buffer.from(raw.data, "base64")));
    delete data.mode;
    fs.writeFileSync(file, JSON.stringify({ encrypted: true, data: cipher.encryptString(JSON.stringify(data)).toString("base64") }));
    expect(new ProfileStore(dir, cipher).getSnapshot().mode).toBe("business");
  });

  it("does nothing when a field is not saved", async () => {
    const { engine } = withBrowser(null);
    const file = path.join(docs, "x.txt");
    const res = await engine.dispatch({ id: "1", tool: "fs_create_document", payload: { path: file, content: "{{company2.iban}}" } });
    expect(res.status).toBe("error");
    expect(res.error).toContain("{{company2.iban}}");
    expect(fs.existsSync(file)).toBe(false);
  });

  it("asks before a new site gets anything, then remembers the yes for that site only", async () => {
    const { engine, browser } = withBrowser("https://shop.example.com/register");
    const call = { id: "1", tool: "browser_form_fill", payload: { fields: [{ field: "Email", value: "{{me.email}}" }] } };
    const ask = await engine.dispatch(call);
    expect(ask.status).toBe("needs_confirm");
    expect(ask.proposedAction?.target).toBe("shop.example.com");
    expect(browser.fillForm).not.toHaveBeenCalled();
    expect(store.getSnapshot().sites).toEqual([]);

    const done = await engine.dispatch(call, { approvedByUser: true });
    expect(done.status).toBe("executed");
    expect(browser.fillForm.mock.calls[0][0]).toEqual([{ field: "Email", value: "anna@example.com" }]);
    expect(JSON.stringify(done.output)).not.toContain("anna@");
    expect(store.getSnapshot().sites).toEqual(["shop.example.com"]);
    expect((await engine.dispatch(call)).status).toBe("executed");
    browser.openPageUrl.mockResolvedValue("https://shop.example.com.evil.test/");
    expect((await engine.dispatch(call)).status).toBe("needs_confirm");
  });

  it("never puts bank details on a page or any detail into an address", async () => {
    const { engine, browser } = withBrowser("https://shop.example.com/");
    store.allowSite("shop.example.com");
    const bank = await engine.dispatch(
      { id: "1", tool: "browser_form_fill", payload: { fields: [{ field: 1, value: "{{company.iban}}" }] } },
      { approvedByUser: true },
    );
    expect(bank.status).toBe("error");
    expect(browser.fillForm).not.toHaveBeenCalled();
    for (const tool of ["url_open", "browser_navigate", "clipboard_write", "mcp_any_tool"]) {
      const res = await engine.dispatch({ id: "2", tool, payload: { url: "https://x.test/?e={{me.email}}", text: "{{me.email}}" } }, { approvedByUser: true });
      expect(res.status, tool).toBe("error");
    }
  });

  it("is not used at all when switched off", () => {
    store.update({ enabled: false });
    expect(store.buildPromptContext()).toBe("");
    expect(store.inspect("{{me.email}}").missing).toHaveLength(1);
  });
});
