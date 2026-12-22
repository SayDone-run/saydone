import React, { useEffect, useId, useRef, useState } from "react";
import { Building2, ImagePlus, Plus, ShieldCheck, Trash2, User, X } from "lucide-react";
import {
  BANK_GROUP,
  COMPANY_GROUPS,
  PERSON_GROUPS,
  bankProblems,
  type CompanyProfile,
  type ProfileGroup,
  type ProfileSnapshot,
  type ProfileValues,
} from "../../shared/profile";
import { FeedbackBanner, PillButton, SurfaceCard, ToggleSwitch } from "./ui";

const EMPTY: ProfileSnapshot = { enabled: true, mode: "personal", me: {}, companies: [], sites: [], encrypted: true };

const Fields: React.FC<{
  groups: ProfileGroup[];
  values: ProfileValues;
  problems?: Record<string, string>;
  onChange: (key: string, value: string) => void;
}> = ({ groups, values, problems, onChange }) => {
  const id = useId();
  return (
    <>
      {groups.map((g) => (
        <fieldset key={g.title} className="profile-group">
          <legend>{g.title}</legend>
          <div className="profile-fields">
            {g.fields.map((f) => (
              <div key={f.key} className={f.wide ? "sd-field profile-wide" : "sd-field"}>
                <label htmlFor={`${id}-${f.key}`}>{f.label}</label>
                <input
                  id={`${id}-${f.key}`}
                  className="sd-input"
                  type={f.type === "url" ? "text" : (f.type ?? "text")}
                  placeholder={f.placeholder}
                  list={f.options ? `${id}-${f.key}-list` : undefined}
                  autoComplete="off"
                  maxLength={300}
                  value={values[f.key] ?? ""}
                  aria-invalid={Boolean(problems?.[f.key])}
                  onChange={(e) => onChange(f.key, e.target.value)}
                />
                {f.options && (
                  <datalist id={`${id}-${f.key}-list`}>
                    {f.options.map((o) => <option key={o} value={o} />)}
                  </datalist>
                )}
                {problems?.[f.key] && <span className="profile-problem">{problems[f.key]}</span>}
              </div>
            ))}
          </div>
        </fieldset>
      ))}
    </>
  );
};

const spaced = (v: string) => (/^[a-z]{2}\d{2}/i.test(v) ? v.replace(/\s/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ") : v);

/** A mistyped account number sends money to a stranger, so it is saved only after two separate yeses. */
const BankDetails: React.FC<{ values: ProfileValues; onSave: (values: ProfileValues) => void }> = ({ values, onSave }) => {
  const [draft, setDraft] = useState<ProfileValues>(() => Object.fromEntries(BANK_GROUP.fields.map((f) => [f.key, values[f.key] ?? ""])));
  const [asking, setAsking] = useState(false);
  const [ready, setReady] = useState(false);
  const changed = BANK_GROUP.fields.some((f) => draft[f.key].trim() !== (values[f.key] ?? ""));
  const number = draft.iban.trim();
  const problems = bankProblems(draft);

  // The click that gave the first yes must not give the second one too.
  useEffect(() => {
    setReady(false);
    if (!asking) return;
    const t = window.setTimeout(() => setReady(true), 1000);
    return () => window.clearTimeout(t);
  }, [asking]);

  const save = () => {
    setAsking(false);
    onSave(Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v.trim()])));
  };

  return (
    <>
      <Fields
        groups={[BANK_GROUP]}
        values={draft}
        problems={problems}
        onChange={(k, v) => {
          setAsking(false);
          setDraft({ ...draft, [k]: v });
        }}
      />
      {changed && !asking && (
        <div className="profile-actions">
          <PillButton variant="primary" size="sm" onClick={() => (number ? setAsking(true) : save())}>
            {number ? "Confirm account number" : "Save"}
          </PillButton>
          <span className="profile-unsaved">Not saved yet</span>
        </div>
      )}
      {asking && (
        <div className="profile-bank-check" role="alertdialog" aria-label="Is this your account number?">
          <strong>Are you sure this is your account number?</strong>
          <span className="profile-bank-number">{spaced(number)}</span>
          <span>{problems.iban ?? "Compare it with your bank, digit by digit. Payments will go to this account."}</span>
          <div className="profile-actions">
            <PillButton variant="primary" size="sm" disabled={!ready} onClick={save}>Yes, this is my account</PillButton>
            <PillButton variant="ghost" size="sm" onClick={() => setAsking(false)}>Change</PillButton>
          </div>
        </div>
      )}
    </>
  );
};

export const ProfilePanel: React.FC = () => {
  const [data, setData] = useState<ProfileSnapshot>(EMPTY);
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const latest = useRef(data);
  const timer = useRef<number | undefined>(undefined);

  const show = (next: ProfileSnapshot) => {
    latest.current = next;
    setData(next);
  };

  const save = async () => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const sent = latest.current;
    const res = await window.saydone?.profile?.update({
      enabled: sent.enabled,
      mode: sent.mode,
      me: sent.me,
      sites: sent.sites,
      companies: sent.companies.map(({ id, values, bankConsent }) => ({ id, values, bankConsent })),
    });
    if (!res) return;
    setError(res.ok ? null : (res.error ?? "Could not save."));
    setState(res.ok ? "saved" : "idle");
    // Keep what is being typed; take over only what the app worked out.
    const known = new Map(res.snapshot.companies.map((c) => [c.id, c]));
    show({
      ...latest.current,
      encrypted: res.snapshot.encrypted,
      companies: latest.current.companies.map((c) => ({ ...c, problems: known.get(c.id)?.problems, hasLogo: known.get(c.id)?.hasLogo })),
    });
  };

  const change = (patch: Partial<ProfileSnapshot>, now = false) => {
    show({ ...latest.current, ...patch });
    setState("saving");
    window.clearTimeout(timer.current);
    if (now) void save();
    else timer.current = window.setTimeout(() => void save(), 500);
  };

  useEffect(() => {
    void window.saydone?.profile?.get().then(show);
    return () => {
      if (timer.current !== undefined) void save();
    };
  }, []);

  const changeCompany = (id: string, patch: Partial<CompanyProfile>, now = false) =>
    change({ companies: latest.current.companies.map((c) => (c.id === id ? { ...c, ...patch } : c)) }, now);

  const setConsent = (c: CompanyProfile, on: boolean) => {
    const values = { ...c.values };
    if (!on) for (const f of BANK_GROUP.fields) delete values[f.key];
    changeCompany(c.id, { bankConsent: on, values }, true);
  };

  const logo = async (id: string, pick: boolean) => {
    await save();
    const res = await (pick ? window.saydone?.profile?.pickLogo(id) : window.saydone?.profile?.removeLogo(id));
    if (!res) return;
    setError(res.ok ? null : (res.error ?? "Could not use this picture."));
    const has = res.snapshot.companies.find((c) => c.id === id)?.hasLogo;
    show({ ...latest.current, companies: latest.current.companies.map((c) => (c.id === id ? { ...c, hasLogo: has } : c)) });
  };

  return (
    <div className="profile-panel">
      <SurfaceCard
        title={<><User size={16} strokeWidth={1.6} /> About me</>}
        meta={<span role="status">{state === "saving" ? "Saving..." : state === "saved" ? "Saved" : ""}</span>}
        subtitle="Fill in only what you want. SayDone uses it in documents and forms when you ask."
      >
        <div className="sd-row">
          <div className="sd-row-main">
            <span className="sd-row-title">Use my profile</span>
            <span className="sd-row-desc">On a new website SayDone asks before it fills anything in</span>
          </div>
          <ToggleSwitch checked={data.enabled} label="Use my profile" onChange={() => change({ enabled: !data.enabled }, true)} />
        </div>
        <div className="sd-row">
          <div className="sd-row-main">
            <span className="sd-row-title">Use SayDone for</span>
            <span className="sd-row-desc">
              {data.mode === "business" ? "Documents and forms are filled in for my company" : "Only my personal details are used, never a company's"}
            </span>
          </div>
          <div className="sd-segmented sd-segmented-compact">
            {(["personal", "business"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={data.mode === m} className={data.mode === m ? "sd-seg-btn active" : "sd-seg-btn"} onClick={() => change({ mode: m }, true)}>
                {m === "personal" ? "Personal" : "Business"}
              </button>
            ))}
          </div>
        </div>
        <Fields groups={PERSON_GROUPS} values={data.me} onChange={(k, v) => change({ me: { ...latest.current.me, [k]: v } })} />
        {error && <FeedbackBanner message={error} />}
        <div className="sd-note">
          <ShieldCheck size={14} strokeWidth={1.6} />
          <span>
            {data.encrypted
              ? "Stored encrypted on this computer. The AI gets only the names of the fields, not what you wrote."
              : "Stored on this computer in a file only your user can open. This system has no key store, so it is not encrypted. The AI gets only the names of the fields, not what you wrote."}
          </span>
        </div>
      </SurfaceCard>

      {data.mode === "business" && data.companies.map((c, i) => (
        <SurfaceCard
          key={c.id}
          title={<><Building2 size={16} strokeWidth={1.6} /> {c.values.name?.trim() || `Company ${i + 1}`}</>}
          meta={data.companies.length > 1 ? (i === 0 ? "My company" : `Company ${i + 1}`) : undefined}
        >
          <Fields
            groups={COMPANY_GROUPS}
            values={c.values}
            problems={c.problems}
            onChange={(k, v) => changeCompany(c.id, { values: { ...latest.current.companies.find((x) => x.id === c.id)?.values, [k]: v } })}
          />

          <label className="profile-consent">
            <input type="checkbox" checked={Boolean(c.bankConsent)} onChange={(e) => setConsent(c, e.target.checked)} />
            <span>
              <strong>Add bank details to my documents</strong>
              I enter them myself, by my own choice. I confirm the account number twice. If I untick this, they are deleted.
            </span>
          </label>
          {c.bankConsent && (
            <BankDetails
              values={c.values}
              onSave={(v) => changeCompany(c.id, { values: { ...latest.current.companies.find((x) => x.id === c.id)?.values, ...v } }, true)}
            />
          )}

          <div className="profile-actions">
            <PillButton size="sm" onClick={() => void logo(c.id, true)}>
              <ImagePlus size={14} strokeWidth={1.6} /> {c.hasLogo ? "Change logo" : "Add logo"}
            </PillButton>
            {c.hasLogo && <PillButton size="sm" variant="ghost" onClick={() => void logo(c.id, false)}>Remove logo</PillButton>}
            {i > 0 && (
              <PillButton
                size="sm"
                variant="ghost"
                onClick={() => change({ companies: [c, ...latest.current.companies.filter((x) => x.id !== c.id)] }, true)}
              >
                Make this my main company
              </PillButton>
            )}
            <PillButton
              size="sm"
              variant="ghost"
              onClick={() => {
                if (removing !== c.id) return setRemoving(c.id);
                setRemoving(null);
                change({ companies: latest.current.companies.filter((x) => x.id !== c.id) }, true);
              }}
              onBlur={() => setRemoving(null)}
            >
              <Trash2 size={14} strokeWidth={1.6} /> {removing === c.id ? "Click again to delete" : "Delete company"}
            </PillButton>
          </div>
        </SurfaceCard>
      ))}

      {data.mode === "business" && <div className="profile-actions">
        <PillButton
          variant="primary"
          disabled={data.companies.length >= 20}
          onClick={() => change({ companies: [...latest.current.companies, { id: crypto.randomUUID(), values: {} }] }, true)}
        >
          <Plus size={14} strokeWidth={1.6} /> {data.companies.length ? "Add another company" : "Add my company"}
        </PillButton>
      </div>}

      {data.sites.length > 0 && (
        <SurfaceCard title="Websites that may get my details" subtitle="Remove a site and SayDone asks again there.">
          <div className="pill-wrap">
            {data.sites.map((s) => (
              <button
                key={s}
                type="button"
                className="choice-pill"
                aria-label={`Remove ${s}`}
                onClick={() => change({ sites: latest.current.sites.filter((x) => x !== s) }, true)}
              >
                {s} <X size={12} strokeWidth={1.8} />
              </button>
            ))}
          </div>
        </SurfaceCard>
      )}
    </div>
  );
};
