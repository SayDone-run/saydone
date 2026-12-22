import React, { useEffect, useState } from "react";
import {
  ChevronRight,
  FolderPlus,
  Image as ImageIcon,
  Pause,
  Play,
  ShieldCheck,
  Square,
  X,
} from "lucide-react";
import type { PhotoEngineSnapshot, PhotoIndexProgress } from "../../shared/photoTypes";
import { FeedbackBanner, PillButton, SurfaceCard } from "./ui";

const EMPTY_PROGRESS: PhotoIndexProgress = {
  state: "idle",
  totalDiscovered: 0,
  processed: 0,
  indexedNewOrUpdated: 0,
  skippedUnchanged: 0,
  skippedGuarded: 0,
  failed: 0,
  currentFile: null,
  lastError: null,
  avgMsPerPhoto: null,
};

const EMPTY_SNAPSHOT: PhotoEngineSnapshot = {
  folders: [],
  totalIndexed: 0,
  outdatedCount: 0,
  progress: EMPTY_PROGRESS,
  cloudDescriptions: { enabled: false, approvedPhotoCount: 0, consentedAt: null, provider: null },
  models: [],
};

/** Shown only when the page is opened in a browser for design review, without the desktop app. */
const PREVIEW_SNAPSHOT: PhotoEngineSnapshot = {
  ...EMPTY_SNAPSHOT,
  folders: ["/home/user/Pictures", "/home/user/Work/Site photos"],
  totalIndexed: 318,
  progress: { ...EMPTY_PROGRESS, state: "running", totalDiscovered: 512, processed: 318 },
  models: [
    { id: "siglip2", name: "Google SigLIP 2", purpose: "Finds photos by what they show", weightLicense: "Apache-2.0", commercialUseAllowed: true, approxDownloadMb: 378, sourceUrl: "", localOnly: true },
    { id: "tesseract", name: "Tesseract", purpose: "Reads text in photos", weightLicense: "Apache-2.0", commercialUseAllowed: true, approxDownloadMb: 10, sourceUrl: "", localOnly: true },
  ],
};

const photos = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "photo" : "photos"}`;

function progressText(p: PhotoIndexProgress): string {
  const done = `${p.processed.toLocaleString("en-US")} of ${photos(p.totalDiscovered)}`;
  if (p.state === "running") return `Reading ${done}`;
  if (p.state === "paused") return `Paused at ${done}`;
  if (p.state === "stopping") return "Stopping";
  return "";
}

export const PhotosPanel: React.FC = () => {
  const [snapshot, setSnapshot] = useState<PhotoEngineSnapshot>(
    window.saydone ? EMPTY_SNAPSHOT : PREVIEW_SNAPSHOT,
  );
  const [folderInput, setFolderInput] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const bridge = window.saydone?.photos;

  const refresh = async () => {
    const res = await bridge?.getSnapshot?.();
    if (res) setSnapshot(res);
  };

  useEffect(() => {
    void refresh();
    const unsub = bridge?.onProgress?.((progress) => {
      setSnapshot((prev) => ({ ...prev, progress }));
      if (progress.state === "idle") void refresh();
    });
    return () => unsub?.();
  }, []);

  const addFolder = async (folder: string) => {
    const res = await bridge?.addFolder?.(folder);
    if (!res) return;
    setSnapshot(res.snapshot);
    if (res.ok) setFolderInput("");
    else setFeedback(res.error ?? "This folder could not be added.");
  };

  const handlePickFolder = async () => {
    setFeedback(null);
    const picked = await bridge?.pickFolder?.();
    if (picked && !picked.canceled && picked.path) await addFolder(picked.path);
  };

  const handleTypedFolder = async () => {
    setFeedback(null);
    if (folderInput.trim()) await addFolder(folderInput.trim());
  };

  const handleRemoveFolder = async (folder: string) => {
    setFeedback(null);
    const res = await bridge?.removeFolder?.(folder);
    if (res) setSnapshot(res.snapshot);
  };

  const handleStart = async () => {
    setFeedback(null);
    const res = await bridge?.startIndexing?.();
    if (res && !res.ok) setFeedback(res.error ?? "Reading photos could not start.");
  };

  const { progress, folders, totalIndexed, outdatedCount } = snapshot;
  const busy = progress.state === "running" || progress.state === "paused" || progress.state === "stopping";
  const percent =
    progress.totalDiscovered > 0
      ? Math.min(100, Math.round((progress.processed / progress.totalDiscovered) * 100))
      : 0;

  return (
    <div className="sd-grid-2">
      <SurfaceCard
        title={<><ImageIcon size={16} strokeWidth={1.6} /> Photo search</>}
        meta={totalIndexed > 0 ? `${photos(totalIndexed)} ready` : undefined}
        subtitle="Choose folders, then ask in English or Russian: “solar panels on a roof”, “чеки за март”, “the sign that says Emergency exit”."
      >
        {folders.length === 0 ? (
          <div className="sd-empty">No folders yet. Choose one to make its photos searchable.</div>
        ) : (
          <div className="sd-list">
            {folders.map((folder) => (
              <div key={folder} className="sd-row">
                <div className="sd-row-main">
                  <span className="sd-row-title">{folder}</span>
                </div>
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  onClick={() => void handleRemoveFolder(folder)}
                  title="Remove from search. Your photos stay where they are."
                  aria-label={`Remove ${folder} from search`}
                >
                  <X size={14} strokeWidth={1.6} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="sd-field">
          <label htmlFor="sd-photo-folder">Add a folder</label>
          <div className="sd-inline">
            <input
              id="sd-photo-folder"
              className="sd-input"
              type="text"
              placeholder="Paste a folder path"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleTypedFolder();
              }}
            />
            {folderInput.trim() ? (
              <PillButton onClick={() => void handleTypedFolder()}>Add</PillButton>
            ) : (
              <PillButton onClick={() => void handlePickFolder()}>
                <FolderPlus size={14} strokeWidth={1.6} /> Choose
              </PillButton>
            )}
          </div>
        </div>

        {feedback && <FeedbackBanner message={feedback} />}
      </SurfaceCard>

      <SurfaceCard
        title="Reading photos"
        subtitle="SayDone looks at each photo once. Later runs only read new and changed ones."
      >
        {busy && (
          <div className="sd-progress">
            <div
              className="sd-progress-track"
              role="progressbar"
              aria-label="Reading photos"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              {/* The width is data, not styling. */}
              <div className="sd-progress-fill" style={{ width: `${percent}%` }} />
            </div>
            <span className="sd-status-text">{progressText(progress)}</span>
          </div>
        )}

        {!busy && outdatedCount > 0 && (
          <FeedbackBanner
            message={`Search has improved. Read ${photos(outdatedCount)} again to get better results.`}
          />
        )}
        {progress.state === "error" && progress.lastError && <FeedbackBanner message={progress.lastError} />}
        {!busy && progress.failed > 0 && (
          <FeedbackBanner
            message={`${photos(progress.failed)} could not be read.${progress.lastError ? ` ${progress.lastError}` : ""}`}
          />
        )}

        <div className="sd-inline">
          {!busy && (
            <PillButton variant="primary" disabled={folders.length === 0} onClick={() => void handleStart()}>
              <Play size={13} strokeWidth={1.6} /> {totalIndexed > 0 ? "Read new photos" : "Read photos"}
            </PillButton>
          )}
          {progress.state === "running" && (
            <PillButton variant="primary" onClick={() => void bridge?.pauseIndexing?.()}>
              <Pause size={13} strokeWidth={1.6} /> Pause
            </PillButton>
          )}
          {progress.state === "paused" && (
            <PillButton variant="primary" onClick={() => void bridge?.resumeIndexing?.()}>
              <Play size={13} strokeWidth={1.6} /> Continue
            </PillButton>
          )}
          {(progress.state === "running" || progress.state === "paused") && (
            <PillButton onClick={() => void bridge?.stopIndexing?.()}>
              <Square size={13} strokeWidth={1.6} /> Stop
            </PillButton>
          )}
        </div>

        <div className="sd-note">
          <ShieldCheck size={14} strokeWidth={1.6} />
          <span>
            Photos stay on this computer. SayDone does not recognise people; it only notices whether there is a
            face and how large it is, to tell selfies apart. Folders with keys, wallets and passwords are skipped.
          </span>
        </div>

        {snapshot.models.length > 0 && (
          <details className="sd-details">
            <summary>
              <ChevronRight size={14} strokeWidth={1.6} /> Technical details
            </summary>
            <div className="sd-list">
              <span className="sd-row-desc">Downloaded once, the first time you read photos.</span>
              {snapshot.models.map((m) => (
                <div key={m.id} className="sd-row-main">
                  <span className="sd-row-title">{m.name}</span>
                  <span className="sd-row-desc">
                    {m.purpose}. {m.approxDownloadMb < 1 ? "Under 1" : Math.round(m.approxDownloadMb)} MB,{" "}
                    {m.weightLicense} licence.
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
      </SurfaceCard>
    </div>
  );
};
