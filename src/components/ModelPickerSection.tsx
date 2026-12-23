"use client";

import { useState } from "react";
import { MODELS, MODEL_TABS, type ModelOption, type TierTab } from "@/data/models";
import type { Dict } from "@/i18n/en";

/** `t` is the `home.models` part of the dictionary, handed over by the page. */
export function ModelPickerSection({ t }: { t: Dict["home"]["models"] }) {
  const nameOf = (m: ModelOption) => m.name ?? t.customName;
  const [activeTab, setActiveTab] = useState<TierTab>("free-local");
  const [selectedId, setSelectedId] = useState<string>("ollama");
  const [copied, setCopied] = useState(false);

  const visibleModels = MODELS.filter((m) => m.tab === activeTab);
  const selected = MODELS.find((m) => m.id === selectedId) ?? visibleModels[0];

  const handleTabChange = (tab: TierTab) => {
    setActiveTab(tab);
    const first = MODELS.find((m) => m.tab === tab);
    if (first) setSelectedId(first.id);
    setCopied(false);
  };

  const configJson = JSON.stringify(
    {
      provider: selected.id,
      model: selected.defaultModel,
      baseUrl: selected.endpoint,
      apiKeyRequired: selected.requiresKey,
    },
    null,
    2,
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(configJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="section model-picker" aria-labelledby="model-picker-title">
      <div className="wrap">
        <span className="eyebrow">{t.eyebrow}</span>
        <h2 id="model-picker-title" className="section-h2">
          {t.title}
        </h2>
        <p className="section-sub">{t.sub}</p>

        <div className="mp-tabs" role="tablist" aria-label={t.tabsAria}>
          {MODEL_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              className={`mp-tab${activeTab === tab ? " is-active" : ""}`}
              onClick={() => handleTabChange(tab)}
            >
              {t.tabs[tab]}
            </button>
          ))}
        </div>

        <div className="mp-grid">
          {visibleModels.map((m) => {
            const isSelected = selected.id === m.id;
            return (
              <button
                key={m.id}
                type="button"
                className={`mp-card${isSelected ? " is-selected" : ""}`}
                onClick={() => {
                  setSelectedId(m.id);
                  setCopied(false);
                }}
              >
                <div className="mp-card-top">
                  <span className="mp-card-name">{nameOf(m)}</span>
                  <span className="mp-cost-tag">{t.costs[m.cost]}</span>
                </div>
                <p className="mp-card-desc">{t.taglines[m.id]}</p>
                <div className="mp-card-foot">
                  <span>{m.defaultModel}</span>
                  <span className="mp-card-cta">{isSelected ? t.selected : t.inspect}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mp-preview" aria-live="polite">
          <div className="mp-preview-head">
            <div>
              <div className="mp-preview-kicker">{t.previewKicker}</div>
              <h3 className="mp-preview-title">{nameOf(selected)}</h3>
            </div>
            <button type="button" className="mp-copy-btn" onClick={handleCopy}>
              {copied ? t.copied : t.copy}
            </button>
          </div>

          <div className="mp-meta-grid">
            <div className="mp-meta-cell">
              <span className="mp-meta-label">{t.costLabel}</span>
              <span className="mp-meta-val">{t.costs[selected.cost]}</span>
            </div>
            <div className="mp-meta-cell">
              <span className="mp-meta-label">{t.capabilitiesLabel}</span>
              <div className="mp-cap-row">
                {selected.capabilities.map((c) => (
                  <span key={c} className="mp-cap">
                    {t.capabilities[c]}
                  </span>
                ))}
              </div>
            </div>
            <div className="mp-meta-cell">
              <span className="mp-meta-label">{t.defaultModelLabel}</span>
              <span className="mp-meta-val mp-break">{selected.defaultModel}</span>
              {selected.altModels && <span className="mp-meta-sub">{selected.altModels}</span>}
            </div>
            <div className="mp-meta-cell">
              <span className="mp-meta-label">{t.endpointLabel}</span>
              <span className="mp-meta-val mp-break">{selected.endpoint}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
