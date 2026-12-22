import React, { useEffect, useState } from "react";
import { Check, ShieldAlert, X } from "lucide-react";
import type { ConfirmRequest } from "../../shared/types";
import { PillButton } from "./ui";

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
  // The second question must be read, not clicked through by the click that answered the first.
  const [ready, setReady] = useState(action.confirmStep !== 2);
  useEffect(() => {
    if (action.confirmStep !== 2) return setReady(true);
    setReady(false);
    const t = window.setTimeout(() => setReady(true), 1200);
    return () => window.clearTimeout(t);
  }, [request.id, action.confirmStep]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (ready && !e.repeat) onApprove(request.id);
      } else if (e.key === "Escape") {
        e.preventDefault();
        onCancel(request.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [request.id, onApprove, onCancel, ready]);

  // A bare number is the page's inner index of a button; its name already stands in the header.
  const entries = Object.entries(action.payload).filter(([key, value]) => key !== "target" || !/^\d+$/.test(String(value)));
  const riskLabel = action.confirmStep
    ? `Confirmation ${action.confirmStep} of 2`
    : action.risk.charAt(0).toUpperCase() + action.risk.slice(1) + " risk · Confirm";

  return (
    <div className="confirm-card" role="dialog" aria-label="Confirm sensitive action">
      <div className="confirm-header">
        <div className="confirm-title-group">
          <div className="confirm-shield" aria-hidden="true">
            <ShieldAlert size={18} strokeWidth={1.6} />
          </div>
          <div>
            <div className="confirm-title">{action.title}</div>
            <div className="confirm-target">{action.target}</div>
          </div>
        </div>
        <span className="confirm-risk-text">{riskLabel}</span>
      </div>

      {entries.length > 0 && (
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
      )}

      <div className="confirm-footer">
        <span className="confirm-note">
          Nothing is sent or changed yet. Say “{action.risk === "critical" ? "confirm" : "yes"}” or “no”.
        </span>
        <div className="confirm-btns">
          <PillButton variant="secondary" onClick={() => onCancel(request.id)}>
            <X size={14} strokeWidth={1.6} />
            Cancel <span className="kbd-hint">Esc</span>
          </PillButton>
          <PillButton variant="primary" disabled={!ready} onClick={() => onApprove(request.id)}>
            <Check size={14} strokeWidth={1.6} />
            Approve <span className="kbd-hint">↵</span>
          </PillButton>
        </div>
      </div>
    </div>
  );
};
