import React, { useEffect } from "react";
import { Check, ShieldAlert, X } from "lucide-react";
import type { ConfirmRequest } from "../../shared/types";

interface ConfirmCardProps {
  request: ConfirmRequest;
  onApprove: (id: string) => void;
  onCancel: (id: string) => void;
}

export const ConfirmCard: React.FC<ConfirmCardProps> = ({
  request,
  onApprove,
  onCancel,
}) => {
  const { action } = request;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        onApprove(request.id);
      } else if (e.key === "Escape") {
        e.preventDefault();
        onCancel(request.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [request.id, onApprove, onCancel]);

  const entries = Object.entries(action.payload);

  return (
    <div className="confirm-card" role="dialog" aria-label="Confirm sensitive action">
      <div className="confirm-header">
        <div className="confirm-title-group">
          <div className="confirm-shield">
            <ShieldAlert size={17} />
          </div>
          <div>
            <div className="confirm-title">{action.title}</div>
            <div className="confirm-target">{action.target}</div>
          </div>
        </div>
        <span className="risk-badge">
          {action.risk.toUpperCase()} · CONFIRM
        </span>
      </div>

      <div className="confirm-payload">
        {entries.map(([key, value]) => (
          <div className="payload-row" key={key}>
            <span className="payload-key">{key}</span>
            <span className="payload-val">
              {typeof value === "string" ? value : JSON.stringify(value)}
            </span>
          </div>
        ))}
      </div>

      <div className="confirm-footer">
        <span className="confirm-note">
          Paused by Tier 4 Confirm Gate — nothing sent yet.
        </span>
        <div className="confirm-btns">
          <button
            type="button"
            className="btn-cancel"
            onClick={() => onCancel(request.id)}
          >
            <X size={13} />
            Cancel <span className="kbd">Esc</span>
          </button>
          <button
            type="button"
            className="btn-approve"
            onClick={() => onApprove(request.id)}
          >
            <Check size={13} />
            Approve <span className="kbd">↵</span>
          </button>
        </div>
      </div>
    </div>
  );
};
