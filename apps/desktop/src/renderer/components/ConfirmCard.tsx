import React, { useEffect, useRef } from "react";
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
  // When this question appeared: a new question starts the count again.
  const shownAt = useRef(Date.now());
  useEffect(() => {
    shownAt.current = Date.now();
  }, [request.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Enter in the text field sends the words there; it must not approve anything.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "Enter") {
        // Enter on a button presses that button ("Cancel" must cancel), and a key that is being
        // held down was pressed before this card was there to read.
        const onControl = e.target instanceof Element && e.target.closest("button, a, select, [role='button'], [contenteditable='true']");
        if (onControl || e.repeat || Date.now() - shownAt.current < 500) return;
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

  // A bare number is the page's inner index of a button; its name already stands in the header.
  const entries = Object.entries(action.payload).filter(([key, value]) => key !== "target" || !/^\d+$/.test(String(value)));
  const riskLabel =
    action.risk.charAt(0).toUpperCase() + action.risk.slice(1) + " risk · Confirm";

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

      {action.earlier && (
        <div className="sd-alert" role="alert">
          <ShieldAlert size={15} strokeWidth={1.6} />
          <span>
            {action.earlier.state === "done"
              ? `This was already done at ${new Date(action.earlier.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. Approve only to do it again.`
              : `This broke off on ${new Date(action.earlier.at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} and may have gone through. Check before you approve.`}
          </span>
        </div>
      )}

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
          <PillButton variant="primary" onClick={() => onApprove(request.id)}>
            <Check size={14} strokeWidth={1.6} />
            Approve <span className="kbd-hint">↵</span>
          </PillButton>
        </div>
      </div>
    </div>
  );
};
