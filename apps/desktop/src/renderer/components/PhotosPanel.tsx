import React, { useEffect, useState } from "react";
import {
  FolderPlus,
  Image as ImageIcon,
  Lock,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  UserCheck,
} from "lucide-react";
import type {
  PhotoEngineSnapshot,
  PhotoIndexProgress,
} from "../../shared/photoTypes";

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
  progress: EMPTY_PROGRESS,
  faceMemory: {
    enabled: false,
    encryptionAvailable: false,
    businessUseBlocked: true,
    consent: null,
    namedPeopleCount: 0,
    indexedFacePhotosCount: 0,
    namedPeople: [],
    vaultEncryptedOnDisk: true,
    notice: "",
  },
  cloudDescriptions: {
    enabled: false,
    approvedPhotoCount: 0,
    consentedAt: null,
    provider: null,
  },
  models: [],
};


const PILL_BTN_STYLE: React.CSSProperties = {
  width: "auto",
  height: "auto",
  padding: "6px 12px",
  borderRadius: 7,
  border: "1px solid rgba(255,255,255,0.16)",
  background: "rgba(255,255,255,0.07)",
  color: "#eef0f4",
  fontSize: 11.5,
  fontWeight: 500,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  whiteSpace: "nowrap",
};

const DANGER_BTN_STYLE: React.CSSProperties = {
  ...PILL_BTN_STYLE,
  border: "1px solid rgba(248,113,113,0.35)",
  background: "rgba(248,113,113,0.10)",
  color: "#fca5a5",
};

const DARK_INPUT_STYLE: React.CSSProperties = {
  flex: 1,
  fontSize: 11.5,
  padding: "6px 10px",
  borderRadius: 7,
  border: "1px solid rgba(255,255,255,0.15)",
  background: "rgba(255,255,255,0.05)",
  color: "#eef0f4",
  outline: "none",
};

export const PhotosPanel: React.FC = () => {
  const [snapshot, setSnapshot] = useState<PhotoEngineSnapshot>(EMPTY_SNAPSHOT);
  const [folderInput, setFolderInput] = useState("");
  const [personalConfirmed, setPersonalConfirmed] = useState(false);
  const [lawfulConfirmed, setLawfulConfirmed] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deletionReceipt, setDeletionReceipt] = useState<string | null>(null);

  const refresh = async () => {
    const res = await window.saydone?.photos?.getSnapshot?.();
    if (res) {
      setSnapshot(res);
      return;
    }
    if (!window.saydone) {
      setSnapshot({
        ...EMPTY_SNAPSHOT,
        folders: ["/home/user/Pictures"],
        totalIndexed: 22,
        progress: { ...EMPTY_PROGRESS, avgMsPerPhoto: 432, skippedUnchanged: 22, skippedGuarded: 2 },
        faceMemory: {
          ...EMPTY_SNAPSHOT.faceMemory,
          enabled: false,
          encryptionAvailable: true,
        },
        models: [
          { id: "siglip2", name: "Google SigLIP 2 Base Patch16-224 (ONNX q8)", purpose: "Local multilingual (RU/EN) image-text search & selfie cues", weightLicense: "Apache-2.0", commercialUseAllowed: true, approxDownloadMb: 378, sourceUrl: "", localOnly: true },
          { id: "yunet", name: "OpenCV Zoo YuNet (face_detection_yunet_2023mar.onnx)", purpose: "Local face box & 5-landmark geometry (no biometric vectors)", weightLicense: "MIT", commercialUseAllowed: true, approxDownloadMb: 0.23, sourceUrl: "", localOnly: true },
          { id: "sface", name: "OpenCV Zoo SFace (face_recognition_sface_2021dec.onnx)", purpose: "Local 128-dim face embeddings (only when Face Memory is ON)", weightLicense: "Apache-2.0", commercialUseAllowed: true, approxDownloadMb: 38.7, sourceUrl: "", localOnly: true },
          { id: "tesseract", name: "Tesseract.js + tessdata_fast (eng + rus)", purpose: "Local OCR for receipts, documents & signs (RU/EN)", weightLicense: "Apache-2.0", commercialUseAllowed: true, approxDownloadMb: 4.5, sourceUrl: "", localOnly: true },
        ],
      });
    }
  };

  useEffect(() => {
    void refresh();
    const unsub = window.saydone?.photos?.onProgress?.((progress) => {
      setSnapshot((prev) => ({ ...prev, progress }));
      if (progress.state === "idle") {
        void refresh();
      }
    });
    return () => {
      unsub?.();
    };
  }, []);

  const handlePickFolder = async () => {
    setFeedback(null);
    const picked = await window.saydone?.photos?.pickFolder?.();
    if (!picked || picked.canceled || !picked.path) return;
    const res = await window.saydone?.photos?.addFolder?.(picked.path);
    if (res) {
      setSnapshot(res.snapshot);
      if (!res.ok) setFeedback(res.error ?? "Could not add folder.");
    }
  };

  const handleAddFolderPath = async () => {
    setFeedback(null);
    const trimmed = folderInput.trim();
    if (!trimmed) return;
    const res = await window.saydone?.photos?.addFolder?.(trimmed);
    if (res) {
      setSnapshot(res.snapshot);
      if (!res.ok) {
        setFeedback(res.error ?? "Could not add folder.");
      } else {
        setFolderInput("");
      }
    }
  };

  const handleRemoveFolder = async (folder: string) => {
    setFeedback(null);
    const res = await window.saydone?.photos?.removeFolder?.(folder);
    if (res) setSnapshot(res.snapshot);
  };

  const handleStartIndexing = async () => {
    setFeedback(null);
    const res = await window.saydone?.photos?.startIndexing?.();
    if (res && !res.ok) setFeedback(res.error ?? "Could not start indexing.");
  };

  const handleEnableFaceMemory = async () => {
    setFeedback(null);
    setDeletionReceipt(null);
    const res = await window.saydone?.photos?.enableFaceMemory?.({
      usageScope: "personal_only",
      personalUseConfirmed: personalConfirmed,
      lawfulInJurisdictionConfirmed: lawfulConfirmed,
    });
    if (res) {
      setSnapshot((prev) => ({ ...prev, faceMemory: res.status }));
      if (!res.ok) {
        setFeedback(res.error ?? "Could not enable face memory.");
      } else {
        setFeedback("Local encrypted face memory enabled for personal photos only.");
      }
    }
  };

  const handleDisableFaceMemory = async () => {
    setFeedback(null);
    const res = await window.saydone?.photos?.disableFaceMemory?.();
    if (res) {
      setSnapshot((prev) => ({ ...prev, faceMemory: res.status }));
      setFeedback("Face memory turned OFF. Existing encrypted vectors remain until deleted.");
    }
  };

  const handleDeletePerson = async (idOrName: string) => {
    setFeedback(null);
    const receipt = await window.saydone?.photos?.deletePerson?.(idOrName);
    if (receipt) {
      if (receipt.ok && receipt.verifiedErased) {
        setDeletionReceipt(
          `Erased "${receipt.deletedPersonName}" (${receipt.removedVectorsCount} vector(s)) — verified erased from disk.`,
        );
      } else {
        setFeedback(receipt.error ?? "Could not delete person.");
      }
      await refresh();
    }
  };

  const handleDeleteAllFaces = async () => {
    setFeedback(null);
    const receipt = await window.saydone?.photos?.deleteAllFaceData?.();
    if (receipt) {
      if (receipt.ok && receipt.verifiedErased) {
        setPersonalConfirmed(false);
        setLawfulConfirmed(false);
        setDeletionReceipt(
          `Erased all face memory (${receipt.removedPeopleCount} people, ${receipt.removedVectorsCount} vectors) — verified erased from disk.`,
        );
      } else {
        setFeedback(receipt.error ?? "Could not erase face data.");
      }
      await refresh();
    }
  };

  const { progress, faceMemory } = snapshot;
  const isRunning = progress.state === "running";
  const isPaused = progress.state === "paused";
  const pct =
    progress.totalDiscovered > 0
      ? Math.min(100, Math.round((progress.processed / progress.totalDiscovered) * 100))
      : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Section 1: Local Photo Folders & Indexing */}
      <div className="settings-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <ImageIcon size={13} /> Local Photo Index
          </span>
          <span className="prov-badge">
            {snapshot.totalIndexed} indexed · Local only
          </span>
        </div>

        <div style={{ fontSize: 11, opacity: 0.78, lineHeight: 1.45 }}>
          Photos are indexed locally (thumbnails, EXIF date/camera, semantic search, visible text OCR,
          selfie check). General photo search and selfie detection work without face memory and without
          creating face vectors. Guarded folders (.ssh, keys, wallets, passwords) are skipped automatically.
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            onClick={handlePickFolder}
            style={PILL_BTN_STYLE}
          >
            <FolderPlus size={13} /> Choose folder
          </button>
          <input
            type="text"
            placeholder="Or paste folder path (e.g. /home/user/Pictures)"
            value={folderInput}
            onChange={(e) => setFolderInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleAddFolderPath();
            }}
            style={DARK_INPUT_STYLE}
          />
          <button
            type="button"
            onClick={handleAddFolderPath}
            style={PILL_BTN_STYLE}
          >
            Add
          </button>
        </div>

        {snapshot.folders.length === 0 ? (
          <div style={{ fontSize: 11, opacity: 0.6 }}>No photo folders added yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {snapshot.folders.map((folder) => (
              <div
                key={folder}
                className="perm-item"
                style={{ padding: "5px 8px", borderRadius: 6, background: "rgba(255,255,255,0.03)" }}
              >
                <span style={{ fontSize: 11.5, wordBreak: "break-all" }}>{folder}</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void handleRemoveFolder(folder)}
                  title="Remove folder from index"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Indexing controls */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            disabled={snapshot.folders.length === 0 || isRunning || isPaused}
            onClick={handleStartIndexing}
            style={{ ...PILL_BTN_STYLE, opacity: snapshot.folders.length === 0 || isRunning || isPaused ? 0.45 : 1 }}
          >
            <Play size={12} /> Index now
          </button>
          {isRunning && (
            <button
              type="button"
              onClick={() => void window.saydone?.photos?.pauseIndexing?.()}
              style={PILL_BTN_STYLE}
            >
              <Pause size={12} /> Pause
            </button>
          )}
          {isPaused && (
            <button
              type="button"
              onClick={() => void window.saydone?.photos?.resumeIndexing?.()}
              style={PILL_BTN_STYLE}
            >
              <Play size={12} /> Resume
            </button>
          )}
          {(isRunning || isPaused) && (
            <button
              type="button"
              onClick={() => void window.saydone?.photos?.stopIndexing?.()}
              style={DANGER_BTN_STYLE}
            >
              <Square size={12} /> Stop
            </button>
          )}
          <span style={{ fontSize: 11, opacity: 0.7 }}>
            {progress.state !== "idle"
              ? `${progress.state}: ${progress.processed}/${progress.totalDiscovered} (${pct}%)`
              : progress.avgMsPerPhoto
                ? `Last run: ~${progress.avgMsPerPhoto} ms/photo · ${progress.skippedUnchanged} unchanged · ${progress.skippedGuarded} guarded skipped`
                : "Incremental · skips unchanged & guarded folders"}
          </span>
        </div>
      </div>

      {/* Section 2: Face Memory (OFF by default, Personal-Only Consent, OS Key-Store Encrypted) */}
      <div className="settings-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <UserCheck size={13} /> Local Face Memory
          </span>
          <span className="prov-badge">
            {faceMemory.enabled ? "ON · Personal only · Encrypted" : "OFF by default"}
          </span>
        </div>

        <div style={{ fontSize: 11, opacity: 0.82, lineHeight: 1.5 }}>
          Face vectors stay on THIS computer, encrypted with your OS key store (Electron safeStorage),
          and are never sent to any AI model, cloud service, MCP extension, or log. No online lookup of
          strangers, no automatic naming of unnamed people, and no guessing of ethnicity, health, or
          similar traits.
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            padding: "7px 9px",
            borderRadius: 6,
            background: "rgba(255, 196, 0, 0.08)",
            border: "1px solid rgba(255, 196, 0, 0.22)",
            fontSize: 11,
            lineHeight: 1.45,
          }}
        >
          <ShieldAlert size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            <strong>Personal use only — Business use is blocked.</strong> Biometric data is strictly
            regulated (GDPR Art. 9, UK GDPR, Illinois BIPA, Texas CUBI, Washington RCW 19.375). Keep
            face memory OFF if you use this device for business/workplace photos or if local law in
            your region is unclear.
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, opacity: 0.8 }}>
          {faceMemory.encryptionAvailable ? (
            <>
              <ShieldCheck size={13} />
              <span>OS key-store encryption (safeStorage): available</span>
            </>
          ) : (
            <>
              <Lock size={13} />
              <span>
                OS key-store encryption unavailable — SayDone refuses to store face vectors in plain text.
              </span>
            </>
          )}
        </div>

        {!faceMemory.enabled ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 7, fontSize: 11.5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={personalConfirmed}
                onChange={(e) => setPersonalConfirmed(e.target.checked)}
                style={{ marginTop: 2 }}
              />
              <span>
                I confirm I will use Face Memory strictly on my own <strong>personal</strong> photos (not
                business, commercial, or workplace photos).
              </span>
            </label>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 7, fontSize: 11.5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={lawfulConfirmed}
                onChange={(e) => setLawfulConfirmed(e.target.checked)}
                style={{ marginTop: 2 }}
              />
              <span>
                I confirm local personal face search is lawful in my region and understand I can erase
                any person or all face data in one click.
              </span>
            </label>
            <div>
              <button
                type="button"
                disabled={!personalConfirmed || !lawfulConfirmed || !faceMemory.encryptionAvailable}
                onClick={handleEnableFaceMemory}
                style={{ ...PILL_BTN_STYLE, opacity: !personalConfirmed || !lawfulConfirmed || !faceMemory.encryptionAvailable ? 0.45 : 1 }}
              >
                Enable Personal Face Memory
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={handleDisableFaceMemory}
              style={PILL_BTN_STYLE}
            >
              Turn Face Memory OFF
            </button>
            <span style={{ fontSize: 11, opacity: 0.72 }}>
              {faceMemory.namedPeopleCount} named person(s) · {faceMemory.indexedFacePhotosCount} photo(s)
              with encrypted face vectors
            </span>
          </div>
        )}

        {/* Named people list + one-click verified deletion */}
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 2 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5 }}>
            <span style={{ fontWeight: 500 }}>Named people ({faceMemory.namedPeople.length})</span>
            <button
              type="button"
              onClick={handleDeleteAllFaces}
              style={DANGER_BTN_STYLE}
            >
              <Trash2 size={12} /> Delete all face data
            </button>
          </div>

          {faceMemory.namedPeople.length === 0 ? (
            <div style={{ fontSize: 11, opacity: 0.6 }}>
              No people named yet. Once Face Memory is ON, tell SayDone &quot;this is Anna&quot; on one
              of your photos.
            </div>
          ) : (
            faceMemory.namedPeople.map((person) => (
              <div
                key={person.id}
                className="perm-item"
                style={{ padding: "5px 8px", borderRadius: 6, background: "rgba(255,255,255,0.03)" }}
              >
                <span style={{ fontSize: 11.5 }}>
                  <strong>{person.name}</strong> · {person.sampleCount} sample(s)
                </span>
                <button
                  type="button"
                  onClick={() => void handleDeletePerson(person.id)}
                  title={`Delete ${person.name} from face memory`}
                  style={DANGER_BTN_STYLE}
                >
                  <Trash2 size={11} /> Delete
                </button>
              </div>
            ))
          )}
        </div>

        {deletionReceipt && (
          <div style={{ fontSize: 11, color: "#86efac" }}>{deletionReceipt}</div>
        )}
        {feedback && (
          <div style={{ fontSize: 11, opacity: 0.85 }}>{feedback}</div>
        )}
      </div>

      {/* Section 3: Local Model Licences & Download Sizes */}
      <div className="settings-card" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span>Local Models &amp; Weight Licences</span>
          <span className="prov-badge">Commercial-OK · Local CPU</span>
        </div>
        {snapshot.models.map((m) => (
          <div key={m.id} style={{ fontSize: 11, opacity: 0.78, lineHeight: 1.4 }}>
            <strong>{m.name}</strong> — {m.weightLicense} (~{m.approxDownloadMb} MB) · {m.purpose}
          </div>
        ))}
      </div>
    </div>
  );
};
