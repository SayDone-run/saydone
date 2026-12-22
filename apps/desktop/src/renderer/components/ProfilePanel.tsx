import React, { useEffect, useId, useRef, useState } from "react";
import { Building2, ImagePlus, Plus, ShieldCheck, Trash2, User, X } from "lucide-react";
import {
  BANK_GROUP,
  COMPANY_GROUPS,
  PERSON_GROUPS,
  type CompanyProfile,
  type ProfileGroup,
  type ProfileSnapshot,
  type ProfileValues,
} from "../../shared/profile";
import { FeedbackBanner, PillButton, SurfaceCard, ToggleSwitch } from "./ui";

const EMPTY: ProfileSnapshot = { enabled: true, me: {}, companies: [], sites: [], encrypted: true };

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

      {data.companies.map((c, i) => (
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
              I enter them myself, by my own choice. SayDone asks me twice before it writes them into a document. If I untick this, they are deleted.
            </span>
          </label>
          {c.bankConsent && (
            <Fields
              groups={[BANK_GROUP]}
              values={c.values}
              problems={c.problems}
              onChange={(k, v) => changeCompany(c.id, { values: { ...latest.current.companies.find((x) => x.id === c.id)?.values, [k]: v } })}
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

      <div className="profile-actions">
        <PillButton
          variant="primary"
          disabled={data.companies.length >= 20}
          onClick={() => change({ companies: [...latest.current.companies, { id: crypto.randomUUID(), values: {} }] }, true)}
        >
          <Plus size={14} strokeWidth={1.6} /> {data.companies.length ? "Add another company" : "Add my company"}
        </PillButton>
      </div>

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
