import React, { useEffect, useState } from "react";
import { Brain, Check, Pencil, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import type { MemoryCategory, MemoryEntry, MemorySnapshot } from "../../shared/types";
import { FeedbackBanner, PillButton, SurfaceCard, ToggleSwitch } from "./ui";

interface MemoryPanelProps {
  onClose?: () => void;
}

export const MemoryPanel: React.FC<MemoryPanelProps> = () => {
  const [snapshot, setSnapshot] = useState<MemorySnapshot>({
    enabled: true,
    entries: [],
    filePath: "",
  });
  const [category, setCategory] = useState<MemoryCategory>("preference");
  const [title, setTitle] = useState("");
  const [appName, setAppName] = useState("");
  const [content, setContent] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editContent, setEditContent] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const refresh = async () => {
    const res = await window.saydone?.getMemory?.();
    if (res) setSnapshot(res);
  };

  useEffect(() => {
    void refresh();
  }, []);

  const handleToggle = async () => {
    const next = await window.saydone?.setMemoryEnabled?.(!snapshot.enabled);
    if (next) setSnapshot(next);
  };

  const handleAdd = async () => {
    setFeedback(null);
    if (!content.trim()) return;
    const res = await window.saydone?.addMemoryEntry?.({
      category,
      title: title.trim() || (category === "app_note" ? appName.trim() || "App note" : "Preference"),
      content: content.trim(),
      appName: category === "app_note" || category === "person" ? appName.trim() || undefined : undefined,
      userApproved: true,
    });
    if (res && !res.ok) {
      setFeedback(res.error ?? "Could not save memory entry.");
      return;
    }
    setTitle("");
    setAppName("");
    setContent("");
    await refresh();
  };

  const handleSaveEdit = async (entry: MemoryEntry) => {
    setFeedback(null);
    const res = await window.saydone?.updateMemoryEntry?.(entry.id, {
      title: editTitle,
      content: editContent,
    });
    if (res && !res.ok) {
      setFeedback(res.error ?? "Could not update memory entry.");
      return;
    }
    setEditingId(null);
    await refresh();
  };

  const handleDelete = async (id: string) => {
    await window.saydone?.deleteMemoryEntry?.(id);
    await refresh();
  };

  const handleClearAll = async () => {
    const next = await window.saydone?.clearMemory?.();
    if (next) setSnapshot(next);
  };

  return (
    <div className="sd-grid-2">
      <SurfaceCard
        title={<><Brain size={16} strokeWidth={1.6} /> Local memory</>}
        meta={snapshot.enabled ? "Enabled" : "Paused"}
        subtitle="Stored only on this computer. Never saves passwords, codes, card numbers, or sensitive screens."
      >
        <div className="sd-row">
          <div className="sd-row-main">
            <span className="sd-row-title">Use local memory</span>
            <span className="sd-row-desc">Owner-only file · Memory is data only and never skips confirmations</span>
          </div>
          <ToggleSwitch checked={snapshot.enabled} label="Local memory" onChange={() => void handleToggle()} />
        </div>

        {snapshot.enabled && (
          <div className="sd-list">
            <div className="sd-field-row">
              <div className="sd-field">
                <label htmlFor="sd-mem-cat">Category</label>
                <select
                  id="sd-mem-cat"
                  className="sd-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as MemoryCategory)}
                >
                  <option value="preference">Preference</option>
                  <option value="app_note">App note</option>
                  <option value="person">Person</option>
                  <option value="skill">Skill</option>
                </select>
              </div>
              <div className="sd-field">
                <label htmlFor="sd-mem-title">Title</label>
                <input
                  id="sd-mem-title"
                  className="sd-input"
                  type="text"
                  placeholder={category === "person" ? "Mum" : "Short label"}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              {(category === "app_note" || category === "person") && (
                <div className="sd-field">
                  <label htmlFor="sd-mem-app">App name</label>
                  <input
                    id="sd-mem-app"
                    className="sd-input"
                    type="text"
                    placeholder={category === "person" ? "Telegram" : "Chrome, Notes..."}
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                  />
                </div>
              )}
            </div>

            <div className="sd-field">
              <label htmlFor="sd-mem-content">{category === "person" ? "Chat" : category === "skill" ? "Steps" : "Note or preference"}</label>
              <input
                id="sd-mem-content"
                className="sd-input"
                type="text"
                placeholder={category === "person" ? "Exact name of the chat" : category === "skill" ? "1. Open ... 2. Press ..." : "Add a user-approved preference or per-app note..."}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleAdd();
                }}
              />
            </div>

            <div className="ext-form-actions">
              <PillButton variant="primary" onClick={() => void handleAdd()}>
                <Plus size={14} strokeWidth={1.6} /> Add memory
              </PillButton>
            </div>
          </div>
        )}

        {feedback && <FeedbackBanner message={feedback} />}

        <div className="sd-note">
          <ShieldCheck size={14} strokeWidth={1.6} />
          <span>Sensitive patterns (keys, tokens, OTP codes, card numbers) are automatically rejected.</span>
        </div>
      </SurfaceCard>

      <SurfaceCard
        title="Saved items"
        meta={snapshot.entries.length + " saved"}
      >
        {snapshot.entries.length > 0 && (
          <div className="ext-form-actions" style={{ justifyContent: "flex-start" }}>
            <PillButton size="sm" variant="secondary" onClick={() => void handleClearAll()}>
              <Trash2 size={13} strokeWidth={1.6} /> Clear all
            </PillButton>
          </div>
        )}

        {snapshot.entries.length === 0 ? (
          <div className="sd-empty">
            No saved memory yet. Add a preference or app note on the left to help SayDone remember how you work.
          </div>
        ) : (
          <div className="sd-list">
            {snapshot.entries.map((entry) => (
              <div key={entry.id} className="sd-row sd-row-stack">
                {editingId === entry.id ? (
                  <div className="sd-list">
                    <input
                      className="sd-input"
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                    />
                    <input
                      className="sd-input"
                      type="text"
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                    />
                    <div className="ext-form-actions">
                      <PillButton size="sm" variant="secondary" onClick={() => setEditingId(null)}>
                        <X size={13} strokeWidth={1.6} /> Cancel
                      </PillButton>
                      <PillButton size="sm" variant="primary" onClick={() => void handleSaveEdit(entry)}>
                        <Check size={13} strokeWidth={1.6} /> Save
                      </PillButton>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                    <div className="sd-row-main">
                      <span className="sd-row-title">
                        {entry.title}
                        <span className="sd-card-meta">
                          {entry.category === "skill" ? "Skill" : entry.category === "person" ? `Person, ${entry.appName ?? ""}` : entry.category === "app_note" ? (entry.appName || "App note") : "Preference"}
                        </span>
                      </span>
                      <span className="sd-row-desc" style={entry.category === "skill" ? { whiteSpace: "pre-line" } : undefined}>{entry.content}</span>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        title="Edit"
                        aria-label="Edit memory"
                        onClick={() => {
                          setEditingId(entry.id);
                          setEditTitle(entry.title);
                          setEditContent(entry.content);
                        }}
                      >
                        <Pencil size={13} strokeWidth={1.6} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        title="Delete"
                        aria-label="Delete memory"
                        onClick={() => void handleDelete(entry.id)}
                      >
                        <Trash2 size={13} strokeWidth={1.6} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
};
