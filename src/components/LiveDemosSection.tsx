"use client";

import { useState } from "react";
import type { Dict } from "@/i18n/en";
import { OrbitCoreCanvas } from "./OrbitCoreCanvas";

type DemoId = "messengers" | "computer" | "drive";

interface DemoTab {
  id: DemoId;
  num: string;
  label: string;
}

/** `t` is the `home.demos` part of the dictionary, handed over by the page. */
export function LiveDemosSection({ t }: { t: Dict["home"]["demos"] }) {
  const [active, setActive] = useState<DemoId>("messengers");
  const tabs: DemoTab[] = [
    { id: "messengers", num: "01", label: t.tabMessengers },
    { id: "computer", num: "02", label: t.tabComputer },
    { id: "drive", num: "03", label: t.tabDrive },
  ];
  const m = t.messengers;
  const c = t.computer;
  const d = t.drive;

  return (
    <section id="demos" className="demos-band" aria-labelledby="demos-heading">
      <div className="wrap">
        <div className="demos-head">
          <div>
            <span className="eyebrow">{t.eyebrow}</span>
            <h2 id="demos-heading" className="demos-title">
              {t.title}
            </h2>
            <p className="demos-sub">{t.sub}</p>
          </div>

          <div className="demos-tabs" role="tablist" aria-label={t.tabsAria}>
            {tabs.map((tab) => {
              const isActive = active === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={isActive ? "demos-tab is-active" : "demos-tab"}
                  onClick={() => setActive(tab.id)}
                >
                  
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="demos-grid">
          {/* DEMO 1: MESSENGERS + CONFIRM GUARD */}
          <article
            className={active === "messengers" ? "demo-card is-focused" : "demo-card"}
            onClick={() => setActive("messengers")}
          >
            <div className="demo-stage" aria-hidden="true">
              {/* Voice command bar */}
              <div className="dm-voice-bar">
                <span className="dm-wave">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                <span className="dm-quote">{m.quote}</span>
              </div>

              {/* Telegram draft bubble */}
              <div className="dm-chat-box">
                <div className="dm-chat-head">
                  <span className="dm-avatar">{Array.from(m.contactName)[0]}</span>
                  <span className="dm-chat-name">{m.contactName}</span>
                  <span className="dm-app-badge">Telegram</span>
                </div>
                <div className="dm-bubble">
                  <span>{m.message}</span>
                  <span className="dm-status">
                    <span className="dm-draft-pill">{m.draft}</span>
                    <span className="dm-sent-pill">{m.sent}</span>
                  </span>
                </div>
              </div>

              {/* Confirm safety card */}
              <div className="dm-confirm-card">
                <div className="dm-confirm-top">
                  <OrbitCoreCanvas state="confirm" compact className="mini-orbit" />
                  <span className="dm-confirm-label">{m.confirmLabel}</span>
                </div>
                <div className="dm-confirm-actions">
                  <span className="dm-btn-approve">
                    <span>{m.approve}</span>
                    <span className="dm-tap-ring" />
                  </span>
                  <span className="dm-btn-cancel">{m.cancel}</span>
                </div>
              </div>
            </div>

            <div className="demo-body">
              <div className="demo-kicker">{m.kicker}</div>
              <h3 className="demo-card-title">{m.title}</h3>
              <p className="demo-card-desc">{m.desc}</p>
              <div className="demo-pills">
                <span className="demo-pill">{m.pillLock}</span>
                <span className="demo-pill">{m.pillConfirm}</span>
              </div>
            </div>
          </article>

          {/* DEMO 2: WHOLE COMPUTER (BROWSER TABS + FILES) */}
          <article
            className={active === "computer" ? "demo-card is-focused" : "demo-card"}
            onClick={() => setActive("computer")}
          >
            <div className="demo-stage" aria-hidden="true">
              {/* Browser tab bar */}
              <div className="dc-browser">
                <div className="dc-dots">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="dc-tab-chips">
                  <span className="dc-tab">{c.tabDocs}</span>
                  <span className="dc-tab">{c.tabMail}</span>
                  <span className="dc-tab">{c.tabCalendar}</span>
                </div>
                <div className="dc-tab-counter">
                  <span className="dc-count-old">{c.tabsBefore}</span>
                  <span className="dc-count-arrow">→</span>
                  <span className="dc-count-new">{c.tabsAfter}</span>
                </div>
              </div>

              {/* Finder / Explorer folder sort */}
              <div className="dc-finder">
                <div className="dc-finder-head">
                  <span className="dc-path">{c.folderDownloads}</span>
                  <span className="dc-api-pill">
                    <OrbitCoreCanvas state="executing" compact className="mini-orbit mini-orbit-sm" />
                    {c.apiPill}
                  </span>
                </div>

                <div className="dc-folders">
                  <div className="dc-folder">
                    <svg width="16" height="14" viewBox="0 0 16 14" fill="none">
                      <path
                        d="M1.5 2.5h4.2l1.4 1.6h7.4v7.9h-13V2.5Z"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span className="dc-folder-name">{c.folderInvoices}</span>
                    <span className="dc-file-chip dc-chip-1">Q4.pdf</span>
                  </div>

                  <div className="dc-folder">
                    <svg width="16" height="14" viewBox="0 0 16 14" fill="none">
                      <path
                        d="M1.5 2.5h4.2l1.4 1.6h7.4v7.9h-13V2.5Z"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span className="dc-folder-name">{c.folderDecks}</span>
                    <span className="dc-file-chip dc-chip-2">pitch.pdf</span>
                  </div>

                  <div className="dc-folder">
                    <svg width="16" height="14" viewBox="0 0 16 14" fill="none">
                      <path
                        d="M1.5 2.5h4.2l1.4 1.6h7.4v7.9h-13V2.5Z"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span className="dc-folder-name">{c.folderContracts}</span>
                    <span className="dc-file-chip dc-chip-3">nda.docx</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="demo-body">
              <div className="demo-kicker">{c.kicker}</div>
              <h3 className="demo-card-title">{c.title}</h3>
              <p className="demo-card-desc">{c.desc}</p>
              <div className="demo-pills">
                <span className="demo-pill">{c.pillBrowser}</span>
                <span className="demo-pill">{c.pillFiles}</span>
              </div>
            </div>
          </article>

          {/* DEMO 3: ANDROID + DRIVE MODE (PLANNED) */}
          <article
            className={active === "drive" ? "demo-card is-focused" : "demo-card"}
            onClick={() => setActive("drive")}
          >
            <div className="demo-stage" aria-hidden="true">
              {/* Phone voice prompt */}
              <div className="dd-phone-bar">
                <span className="dm-wave dd-wave">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                <span className="dd-prompt">{d.prompt}</span>
              </div>

              {/* Route card */}
              <div className="dd-route-card">
                <div className="dd-route-top">
                  <div>
                    <div className="dd-place">{d.place}</div>
                    <div className="dd-meta">{d.placeMeta}</div>
                  </div>
                  <span className="dd-live-tag">{d.routeReady}</span>
                </div>

                <svg
                  className="dd-route-svg"
                  viewBox="0 0 260 36"
                  fill="none"
                  preserveAspectRatio="none"
                >
                  <path
                    d="M12 26 C 68 26, 86 10, 140 16 C 184 21, 208 10, 248 12"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <path
                    className="dd-route-flow"
                    d="M12 26 C 68 26, 86 10, 140 16 C 184 21, 208 10, 248 12"
                    stroke="#D7DBE2"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeDasharray="6 6"
                  />
                  <circle cx="12" cy="26" r="4" fill="#F5F6F8" />
                  <circle cx="140" cy="16" r="4" fill="#BFC4CC" />
                  <circle cx="248" cy="12" r="4.5" fill="#FFFFFF" />
                </svg>

                <div className="dd-handoffs">
                  <span className="dd-badge dd-b1">Google Maps</span>
                  <span className="dd-badge dd-b2">Waze</span>
                  <span className="dd-badge dd-b4">Tesla Nav</span>
                </div>
              </div>
            </div>

            <div className="demo-body">
              <div className="demo-kicker">{d.kicker}</div>
              <h3 className="demo-card-title">{d.title}</h3>
              <p className="demo-card-desc">{d.desc}</p>
              <div className="demo-pills">
                <span className="demo-pill">{d.pillAndroid}</span>
                <span className="demo-pill">{d.pillDrive}</span>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
