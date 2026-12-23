import { isAvailable, type FeatureId } from "@/data/features";

/** Quiet plain "Coming soon" text; renders nothing once the feature is available. */
export function Soon({ id, label, prefix = " · " }: { id: FeatureId; label: string; prefix?: string }) {
  if (isAvailable(id)) return null;
  return (
    <span className="soon-note">
      {prefix}
      {label}
    </span>
  );
}
