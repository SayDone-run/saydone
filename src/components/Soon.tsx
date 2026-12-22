import { isAvailable, SOON_TEXT, type FeatureId } from "@/data/features";

/** Quiet plain "Coming soon" text; renders nothing once the feature is available. */
export function Soon({ id, prefix = " · " }: { id: FeatureId; prefix?: string }) {
  if (isAvailable(id)) return null;
  return (
    <span className="soon-note">
      {prefix}
      {SOON_TEXT}
    </span>
  );
}
