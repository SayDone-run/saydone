"use client";

import { useState } from "react";
import { OrbitCoreCanvas } from "./OrbitCoreCanvas";
import { DemoBackdrop } from "./DemoBackdrop";

type DemoId = "messengers" | "computer" | "drive";

interface DemoTab {
  id: DemoId;
  num: string;
  label: string;
}

const DEMO_TABS: DemoTab[] = [
  { id: "messengers", num: "01", label: "Messengers + Confirm" },
  { id: "computer", num: "02", label: "Browser & Files" },
  { id: "drive", num: "03", label: "Phone + Drive Mode" },
];

export function LiveDemosSection() {
  const [active, setActive] = useState<DemoId>("messengers");

  return (
    <section id="demos" className="demos-band" aria-labelledby="demos-heading">
      <DemoBackdrop />
      <div className="wrap">
        <div className="demos-head">
          <div>
            <span className="eyebrow">Live mini-demos</span>
            <h2 id="demos-heading" className="demos-title">
              See SayDone in action.
            </h2>
            <p className="demos-sub">
              Real workflows executed quietly across messengers, your whole computer,
              and your phone — with Confirm Guard before anything leaves.
            </p>
          </div>

          <div className="demos-tabs" role="tablist" aria-label="Interactive demo scenarios">
            {DEMO_TABS.map((tab) => {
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
                <span className="dm-quote">&ldquo;Tell Alex: on my way, 10 mins&rdquo;</span>
              </div>

              {/* Telegram draft bubble */}
              <div className="dm-chat-box">
                <div className="dm-chat-head">
                  <span className="dm-avatar">A</span>
                  <span className="dm-chat-name">Alex</span>
                  <span className="dm-app-badge">Telegram</span>
                </div>
                <div className="dm-bubble">
                  <span>On my way, 10 mins</span>
                  <span className="dm-status">
                    <span className="dm-draft-pill">Draft · waiting</span>
                    <span className="dm-sent-pill">Sent ✓</span>
                  </span>
                </div>
              </div>

              {/* Confirm safety card */}
              <div className="dm-confirm-card">
                <div className="dm-confirm-top">
                  <OrbitCoreCanvas state="confirm" compact className="mini-orbit" />
                  <span className="dm-confirm-label">Confirm · Send reply?</span>
                </div>
                <div className="dm-confirm-actions">
                  <span className="dm-btn-approve">
                    <span>Approve</span>
                    <span className="dm-tap-ring" />
                  </span>
                  <span className="dm-btn-cancel">Cancel</span>
                </div>
              </div>
            </div>

            <div className="demo-body">
              <div className="demo-kicker">Messengers with confirmation</div>
              <h3 className="demo-card-title">Drafts fast. Waits for your nod.</h3>
              <p className="demo-card-desc">
                Voice drafts your Telegram, WhatsApp, or Slack reply and locks to the
                verified chat header — pausing on Confirm before a single word sends.
              </p>
              <div className="demo-pills">
                <span className="demo-pill">Chat-Header Lock</span>
                <span className="demo-pill">Hardware Confirm</span>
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
                  <span className="dc-tab">Docs</span>
                  <span className="dc-tab">Mail</span>
                  <span className="dc-tab">Cal</span>
                </div>
                <div className="dc-tab-counter">
                  <span className="dc-count-old">47 tabs</span>
                  <span className="dc-count-arrow">→</span>
                  <span className="dc-count-new">3 pinned</span>
                </div>
              </div>

              {/* Finder / Explorer folder sort */}
              <div className="dc-finder">
                <div className="dc-finder-head">
                  <span className="dc-path">Downloads/</span>
                  <span className="dc-api-pill">
                    <OrbitCoreCanvas state="executing" compact className="mini-orbit mini-orbit-sm" />
                    Native OS API · 0.4s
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
                    <span className="dc-folder-name">Invoices/</span>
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
                    <span className="dc-folder-name">Decks/</span>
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
                    <span className="dc-folder-name">Contracts/</span>
                    <span className="dc-file-chip dc-chip-3">nda.docx</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="demo-body">
              <div className="demo-kicker">Your whole computer</div>
              <h3 className="demo-card-title">Browsers, folders &amp; every app.</h3>
              <p className="demo-card-desc">
                Clears 47 tabs down to 3 pinned and sorts messy Downloads into clean
                folders in the background — without hijacking your cursor.
              </p>
              <div className="demo-pills">
                <span className="demo-pill">Browser CDP</span>
                <span className="demo-pill">AX / UIA + Vision</span>
              </div>
            </div>
          </article>

          {/* DEMO 3: PHONE + DRIVE MODE */}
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
                <span className="dd-prompt">
                  &ldquo;Find an open pharmacy on the way to the airport&rdquo;
                </span>
              </div>

              {/* Route card */}
              <div className="dd-route-card">
                <div className="dd-route-top">
                  <div>
                    <div className="dd-place">24h Central Pharmacy</div>
                    <div className="dd-meta">Open now · +4 min detour · 1.8 km</div>
                  </div>
                  <span className="dd-live-tag">Route Ready</span>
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
                  <span className="dd-badge dd-b3">CarPlay</span>
                  <span className="dd-badge dd-b4">Tesla Nav</span>
                </div>
              </div>
            </div>

            <div className="demo-body">
              <div className="demo-kicker">Phone and drive mode</div>
              <h3 className="demo-card-title">Hands-free in your pocket &amp; car.</h3>
              <p className="demo-card-desc">
                Speak through your car mic for accurate place search and instant route
                handoff to Google Maps, Waze, CarPlay, or your Tesla screen.
              </p>
              <div className="demo-pills">
                <span className="demo-pill">Android Full Agent</span>
                <span className="demo-pill">iPhone Remote</span>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
