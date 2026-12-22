import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { validateEuVat } from "../business/validators";
import {
  BANK_GROUP,
  COMPANY_GROUPS,
  PERSON_GROUPS,
  bankProblems,
  type CompanyProfile,
  type ProfileGroup,
  type ProfileMode,
  type ProfilePatch,
  type ProfileSnapshot,
  type ProfileValues,
} from "../../shared/profile";

export interface ProfileCipher {
  isEncryptionAvailable(): boolean;
  encryptString(text: string): Buffer;
  decryptString(data: Buffer): string;
}

export interface UsedField {
  token: string;
  label: string;
  value: string;
}

const TOKEN = /\{\{\s*(me|company\d*)\s*\.\s*([a-z_]+)\s*\}\}/gi;
const MAX_VALUE = 300;
/** Bank details belong in documents, never on a web page. */
const DOCUMENT_ONLY = new Set(BANK_GROUP.fields.map((f) => f.key));
/** Hidden from the AI wherever they appear in something it reads, not only right after filling. */
const ALWAYS_HIDDEN = new Set([
  "full_name", "email", "phone", "birth_date", "street", "address", "registration_no", "tax_id", "vat_id", "iban",
  "my_email", "my_phone", "signer_name",
]);

const labels = (groups: ProfileGroup[]) => new Map(groups.flatMap((g) => g.fields).map((f) => [f.key, f.label] as const));
const PERSON_LABELS = labels(PERSON_GROUPS);
const COMPANY_LABELS = labels([...COMPANY_GROUPS, BANK_GROUP]);

function clean(values: unknown, allowed: Map<string, string>): ProfileValues {
  const out: ProfileValues = {};
  if (!values || typeof values !== "object") return out;
  for (const key of allowed.keys()) {
    const v = (values as Record<string, unknown>)[key];
    if (typeof v !== "string") continue;
    // One line of plain text; a token inside a value would be filled in again.
    const text = v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\{\{|\}\}/g, "").trim().slice(0, MAX_VALUE);
    if (text) out[key] = text;
  }
  return out;
}

/** Without the person's own tick, bank details are neither kept nor used. */
function cleanCompany(c: Pick<CompanyProfile, "values" | "bankConsent">): Pick<CompanyProfile, "values" | "bankConsent"> {
  const bankConsent = c.bankConsent === true;
  const values = clean(c.values, COMPANY_LABELS);
  if (!bankConsent) for (const key of DOCUMENT_ONLY) delete values[key];
  return { values, bankConsent };
}

/** Numbers with check digits are checked, so that a typo does not end up in every invoice. */
function problemsOf(v: ProfileValues): Record<string, string> {
  const out = bankProblems(v);
  if (v.vat_id && /^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)\s*[\dA-Z]/i.test(v.vat_id) && !validateEuVat(v.vat_id).valid) {
    out.vat_id = "This VAT ID does not look right for its country.";
  }
  for (const key of ["email", "my_email"]) {
    if (v[key] && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v[key])) out[key] = "This email address does not look right.";
  }
  return out;
}

const join = (parts: Array<string | undefined>, by: string) => parts.filter(Boolean).join(by);

/** Saved fields plus the ones made of them. */
function withDerived(v: ProfileValues, person: boolean): ProfileValues {
  const address = join([v.street, join([v.postcode, v.city], " "), v.region, v.country], ", ");
  const fullName = person ? join([v.first_name, v.last_name], " ") : "";
  return { ...v, ...(address ? { address } : {}), ...(fullName ? { full_name: fullName } : {}) };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function mapStrings<T>(value: T, fn: (s: string) => string): T {
  if (typeof value === "string") return fn(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn)) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)])) as T;
  }
  return value;
}

/**
 * The person's own data. It stays on this computer: the AI is given only the names of the fields and
 * writes {{me.phone}}, and the app puts the value in while it fills a form or writes a document.
 */
export class ProfileStore {
  private enabled = true;
  private mode: ProfileMode = "personal";
  private me: ProfileValues = {};
  private companies: CompanyProfile[] = [];
  private sites: string[] = [];
  private file: string;
  /** Set when a saved profile exists but cannot be opened, so that it is never overwritten unseen. */
  private locked = false;

  constructor(private dir: string, private cipher: ProfileCipher) {
    this.file = path.join(dir, "profile.json");
    this.load();
  }

  public getSnapshot(): ProfileSnapshot {
    return {
      enabled: this.enabled,
      mode: this.mode,
      me: { ...this.me },
      companies: this.companies.map((c) => ({
        id: c.id,
        values: { ...c.values },
        bankConsent: c.bankConsent === true,
        hasLogo: Boolean(this.logoFile(c.id)),
        problems: problemsOf(c.values),
      })),
      sites: [...this.sites],
      encrypted: this.cipher.isEncryptionAvailable(),
    };
  }

  public update(patch: ProfilePatch): { ok: boolean; snapshot: ProfileSnapshot; error?: string } {
    if (typeof patch.enabled === "boolean") this.enabled = patch.enabled;
    if (patch.mode === "personal" || patch.mode === "business") this.mode = patch.mode;
    if (patch.me) this.me = clean(patch.me, PERSON_LABELS);
    if (Array.isArray(patch.sites)) this.sites = [...new Set(patch.sites.filter((s) => typeof s === "string" && s))].slice(0, 500);
    if (Array.isArray(patch.companies)) {
      const next = patch.companies.slice(0, 20).map((c) => ({
        id: /^[\w-]{1,60}$/.test(c.id ?? "") ? c.id : randomUUID(),
        ...cleanCompany(c),
      }));
      for (const old of this.companies) if (!next.some((c) => c.id === old.id)) this.removeLogo(old.id);
      this.companies = next;
    }
    const error = this.save();
    return { ok: !error, snapshot: this.getSnapshot(), error };
  }

  public clear(): ProfileSnapshot {
    for (const c of this.companies) this.removeLogo(c.id);
    this.me = {};
    this.companies = [];
    this.sites = [];
    this.locked = false;
    this.save();
    return this.getSnapshot();
  }

  /** `png` is the already checked and resized picture. */
  public setLogo(companyId: string, png: Buffer | null): ProfileSnapshot {
    if (this.companies.some((c) => c.id === companyId)) {
      if (png) fs.writeFileSync(this.logoPath(companyId), png, { mode: 0o600 });
      else this.removeLogo(companyId);
    }
    return this.getSnapshot();
  }

  /** The logo of the first company that this text speaks for. */
  public logoFor(used: UsedField[]): string | null {
    for (const u of used) {
      const m = /^\{\{company(\d*)\./.exec(u.token);
      const file = m && this.logoFile(this.companies[Number(m[1] || 1) - 1]?.id ?? "");
      if (file) return file;
    }
    return null;
  }

  private fields(): UsedField[] {
    if (!this.enabled) return [];
    const list = (prefix: string, values: ProfileValues, names: Map<string, string>, person: boolean) =>
      Object.entries(withDerived(values, person)).map(([key, value]) => ({
        token: `{{${prefix}.${key}}}`,
        label: names.get(key) ?? (key === "address" ? "Full address" : "Full name"),
        value,
      }));
    return [
      ...list("me", this.me, PERSON_LABELS, true),
      ...(this.mode === "business" ? this.companies : []).flatMap((c, i) => list(i ? `company${i + 1}` : "company", c.values, COMPANY_LABELS, false)),
    ];
  }

  private find(prefix: string, key: string): UsedField | undefined {
    const p = prefix.toLowerCase() === "company1" ? "company" : prefix.toLowerCase();
    return this.fields().find((f) => f.token === `{{${p}.${key.toLowerCase()}}}`);
  }

  /** Which fields a tool call asks for, and which of them are not filled in. */
  public inspect(payload: unknown): { used: UsedField[]; missing: string[] } {
    const used = new Map<string, UsedField>();
    const missing = new Set<string>();
    mapStrings(payload, (s) => {
      for (const m of s.matchAll(TOKEN)) {
        const f = this.find(m[1], m[2]);
        if (f) used.set(f.token, f);
        else missing.add(m[0]);
      }
      return s;
    });
    return { used: [...used.values()], missing: [...missing] };
  }

  /** Puts the values in: for the document, the form, or the person's own eyes. */
  public reveal<T>(value: T): T {
    return mapStrings(value, (s) => (s.includes("{{") ? s.replace(TOKEN, (all, p, k) => this.find(p, k)?.value ?? all) : s));
  }

  /** Takes the values out again before a result goes back to the AI. */
  public hide<T>(value: T, justUsed: UsedField[] = []): T {
    const known = this.fields().filter((f) => ALWAYS_HIDDEN.has(/\.([a-z_]+)\}\}$/.exec(f.token)?.[1] ?? "") && f.value.length >= 5);
    const byValue = new Map<string, string>();
    for (const f of [...justUsed.filter((u) => u.value.length >= 2), ...known]) if (!byValue.has(f.value.toLowerCase())) byValue.set(f.value.toLowerCase(), f.token);
    if (!byValue.size) return value;
    const re = new RegExp(
      `(?<![\\p{L}\\p{N}])(?:${[...byValue.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join("|")})(?![\\p{L}\\p{N}])`,
      "giu",
    );
    return mapStrings(value, (s) => s.replace(re, (m) => byValue.get(m.toLowerCase()) ?? m));
  }

  public documentOnly(used: UsedField[]): UsedField[] {
    return used.filter((u) => DOCUMENT_ONLY.has(/\.([a-z_]+)\}\}$/.exec(u.token)?.[1] ?? ""));
  }

  public isSiteAllowed(host: string): boolean {
    return this.sites.includes(host);
  }

  public allowSite(host: string): void {
    if (!host || this.sites.includes(host)) return;
    this.sites.push(host);
    this.save();
  }

  /** What the AI is told: the names of the fields, never what is in them. */
  public buildPromptContext(): string {
    const fields = this.fields();
    if (!fields.length) return "";
    const has = (prefix: string) => fields.filter((f) => f.token.startsWith(`{{${prefix}.`)).map((f) => `${f.token} (${f.label})`).join(", ");
    const lines = [
      "SAVED PROFILE of the user. You see only the names of the fields. Write the name in double braces exactly as listed and SayDone puts the real value in its place on this computer.",
    ];
    if (has("me")) lines.push(`The user: ${has("me")}`);
    this.companies.forEach((_, i) => {
      const p = i ? `company${i + 1}` : "company";
      if (has(p)) lines.push(`${i ? `The user's company number ${i + 1}` : "The user's company"}: ${has(p)}`);
    });
    lines.push(
      "Use them whenever a form, letter, invoice or contract needs the user's own details, also when the user did not name them: they need not be asked for these. The user's side of an invoice or contract is the company if there is one, otherwise the user. In a contract the signer is signer_name with signer_position; without them it is the user with my_position.",
      "They work only in document, form and typing tools, never in an address or a search. Bank details go only into documents; if none are listed, leave them out and do not ask for them, the user adds them by hand in Settings if they want to. Never use these fields for the other party, and never write a made-up value or an empty placeholder for a field that is not listed: ask the user, and mention that it can be saved in Settings, Profile.",
    );
    return lines.join("\n");
  }

  private logoPath(id: string): string {
    return path.join(this.dir, `logo-${id}.png`);
  }

  private logoFile(id: string): string | null {
    return id && fs.existsSync(this.logoPath(id)) ? this.logoPath(id) : null;
  }

  private removeLogo(id: string): void {
    fs.rmSync(this.logoPath(id), { force: true });
  }

  private load(): void {
    if (!fs.existsSync(this.file)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8")) as { encrypted: boolean; data: string };
      const buf = Buffer.from(raw.data, "base64");
      const data = JSON.parse(raw.encrypted ? this.cipher.decryptString(buf) : buf.toString("utf8")) as Partial<ProfileSnapshot>;
      this.enabled = data.enabled !== false;
      this.me = clean(data.me, PERSON_LABELS);
      this.companies = (data.companies ?? []).map((c) => ({ id: c.id, ...cleanCompany(c) }));
      // Profiles saved before there was a choice: whoever entered a company uses it.
      this.mode = data.mode ?? (this.companies.length ? "business" : "personal");
      this.sites = (data.sites ?? []).filter((s) => typeof s === "string");
    } catch {
      this.locked = true;
    }
  }

  private save(): string | undefined {
    if (this.locked) return "The saved profile could not be opened on this computer. Clear it to start again.";
    try {
      fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      const text = JSON.stringify({ enabled: this.enabled, mode: this.mode, me: this.me, companies: this.companies, sites: this.sites });
      const encrypted = this.cipher.isEncryptionAvailable();
      const data = (encrypted ? this.cipher.encryptString(text) : Buffer.from(text, "utf8")).toString("base64");
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ encrypted, data }), { mode: 0o600 });
      fs.renameSync(tmp, this.file);
      return undefined;
    } catch (err) {
      return `Could not save: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
}
