import React from "react";
import { AlertCircle } from "lucide-react";

interface SurfaceCardProps {
  title?: React.ReactNode;
  meta?: React.ReactNode;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const SurfaceCard: React.FC<SurfaceCardProps> = ({
  title,
  meta,
  subtitle,
  children,
  className = "",
}) => (
  <section className={["sd-card", className].filter(Boolean).join(" ")}>
    {(title || meta) && (
      <div className="sd-card-head">
        {title && <h2 className="sd-card-title">{title}</h2>}
        {meta && <span className="sd-card-meta">{meta}</span>}
      </div>
    )}
    {subtitle && <p className="sd-card-subtitle">{subtitle}</p>}
    {children}
  </section>
);

interface ToggleSwitchProps {
  checked: boolean;
  label: string;
  onChange: () => void;
}

export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  label,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    title={label}
    className="sd-switch"
    onClick={onChange}
  >
    <span className="sd-switch-knob" />
  </button>
);

interface PillButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
  size?: "md" | "sm";
}

export const PillButton: React.FC<PillButtonProps> = ({
  variant = "secondary",
  size = "md",
  className = "",
  type = "button",
  ...rest
}) => (
  <button
    type={type}
    className={["sd-btn", "sd-btn-" + variant, size === "sm" ? "sd-btn-sm" : "", className]
      .filter(Boolean)
      .join(" ")}
    {...rest}
  />
);

interface FeedbackBannerProps {
  message: string;
}

export const FeedbackBanner: React.FC<FeedbackBannerProps> = ({ message }) => (
  <div className="sd-alert" role="status">
    <AlertCircle size={15} strokeWidth={1.6} />
    <span>{message}</span>
  </div>
);
