import React, { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { MemoryCategory, MemoryEntry, MemorySnapshot } from "../../shared/types";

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
      appName: category === "app_note" ? appName.trim() || undefined : undefined,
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
    <div className="settings-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="perm-item">
        <span className="perm-left" style={{ flexDirection: "column", alignItems: "flex-start", gap: 2 }}>
          <span style={{ fontWeight: 500 }}>Local memory</span>
          <span style={{ fontSize: 10.5, opacity: 0.65 }}>
            Owner-only file · Never stores passwords, codes, card data, or sensitive screens
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={snapshot.enabled}
          aria-label="Local memory"
          onClick={handleToggle}
          style={{
            width: 38,
            height: 22,
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,0.18)",
            background: snapshot.enabled ? "rgba(236, 238, 242, 0.92)" : "rgba(255, 255, 255, 0.08)",
            padding: 2,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: snapshot.enabled ? "flex-end" : "flex-start",
          }}
        >
          <span
            style={{
              width: 16,
              height: 16,
              borderRadius: "50%",
              background: snapshot.enabled ? "#0B0C0F" : "#A1A1AA",
            }}
          />
        </button>
      </div>

      {snapshot.enabled && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryCategory)}
              style={{ flex: "0 0 120px", fontSize: 11.5, padding: "5px 7px", borderRadius: 6 }}
            >
              <option value="preference">Preference</option>
              <option value="app_note">App note</option>
            </select>
            <input
              type="text"
              placeholder="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{ flex: 1, fontSize: 11.5, padding: "5px 8px", borderRadius: 6 }}
            />
            {category === "app_note" && (
              <input
                type="text"
                placeholder="App name"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                style={{ flex: "0 0 110px", fontSize: 11.5, padding: "5px 8px", borderRadius: 6 }}
              />
            )}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              type="text"
              placeholder="Add a user-approved preference or per-app note..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAdd();
              }}
              style={{ flex: 1, fontSize: 11.5, padding: "6px 8px", borderRadius: 6 }}
            />
            <button type="button" className="icon-btn" onClick={handleAdd} title="Add memory">
              <Plus size={14} />
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div style={{ fontSize: 11, opacity: 0.8 }}>{feedback}</div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11 }}>
        <span style={{ opacity: 0.65 }}>{snapshot.entries.length} saved item(s)</span>
        {snapshot.entries.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            style={{
              background: "transparent",
              border: "none",
              color: "inherit",
              opacity: 0.7,
              cursor: "pointer",
              fontSize: 11,
              textDecoration: "underline",
            }}
          >
            Clear all
          </button>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 165, overflowY: "auto" }}>
        {snapshot.entries.length === 0 ? (
          <div style={{ fontSize: 11.5, opacity: 0.55, padding: "8px 0" }}>
            No saved memory yet. Memory is data only and never bypasses confirmations.
          </div>
        ) : (
          snapshot.entries.map((entry) => (
            <div
              key={entry.id}
              className="perm-item"
              style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}
            >
              {editingId === entry.id ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    style={{ fontSize: 11.5, padding: "4px 6px", borderRadius: 5 }}
                  />
                  <input
                    type="text"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    style={{ fontSize: 11.5, padding: "4px 6px", borderRadius: 5 }}
                  />
                  <div style={{ display: "flex", gap: 8, fontSize: 11 }}>
                    <button
                      type="button"
                      onClick={() => void handleSaveEdit(entry)}
                      style={{ background: "transparent", border: "none", color: "inherit", cursor: "pointer", fontWeight: 500 }}
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      style={{ background: "transparent", border: "none", color: "inherit", opacity: 0.6, cursor: "pointer" }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 500 }}>
                      {entry.title}
                      {entry.appName ? ` · ${entry.appName}` : ""} · {entry.category.replace("_", " ")}
                    </span>
                    <span style={{ fontSize: 11, opacity: 0.78 }}>{entry.content}</span>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      title="Edit"
                      onClick={() => {
                        setEditingId(entry.id);
                        setEditTitle(entry.title);
                        setEditContent(entry.content);
                      }}
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 24, height: 24 }}
                      title="Delete"
                      onClick={() => void handleDelete(entry.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
