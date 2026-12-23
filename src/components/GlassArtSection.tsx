/* eslint-disable @next/next/no-img-element */
import { Soon } from "./Soon";
import type { FeatureId } from "@/data/features";
import type { Dict } from "@/i18n/en";

/** The four layers, in the order of `home.tiers.items` in the dictionary: the feature each one waits for. */
const TIER_FEATURES: (FeatureId | null)[] = ["nativeAppControl", null, null, "screenVision"];

export function TierGlassBand({ dict }: { dict: Dict }) {
  const t = dict.home.tiers;
  const tiers = t.items.map((text, i): [string, string, FeatureId | null] => [
    String(i + 1).padStart(2, "0"),
    text,
    TIER_FEATURES[i] ?? null,
  ]);
  return (
    <section className="glass-art-band" aria-label={t.aria}>
      <div className="wrap glass-art-grid reverse">
        <figure className="glass-art-figure">
          <div className="glass-trace-wrap">
          <img src="/images/saydone-4tier-glass-stack.webp" alt={t.imageAlt} width={1280} height={720} loading="lazy" decoding="async" />
          <svg className="glass-traces" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <defs><filter id="gtGlow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
            <g filter="url(#gtGlow)">
            <path d="M540 197 L751 120" pathLength={100} style={{animationDuration:"9s",animationDelay:"0s"}} />
            <path d="M600 167 L562 146 L523 133" pathLength={100} style={{animationDuration:"6s",animationDelay:"-1.3s"}} />
            <path d="M643 176 L680 202 L680 230" pathLength={100} style={{animationDuration:"7s",animationDelay:"-2.6s"}} />
            <path d="M613 94 L613 116 L622 120 L624 146" pathLength={100} style={{animationDuration:"5.5s",animationDelay:"-3.9s"}} />
            <path d="M592 187 L562 202 L545 221" pathLength={100} style={{animationDuration:"6.5s",animationDelay:"-5.2s"}} />
            <path d="M729 142 L772 167 L790 163" pathLength={100} style={{animationDuration:"7.5s",animationDelay:"-6.5s"}} />
            <path d="M691 172 L738 202 L738 221" pathLength={100} style={{animationDuration:"8s",animationDelay:"-7.8s"}} />
            <path d="M721 146 L764 174 L809 180" pathLength={100} style={{animationDuration:"6s",animationDelay:"-9.1s"}} />
            <path d="M484 262 L484 318" pathLength={100} style={{animationDuration:"9s",animationDelay:"-10.4s"}} />
            <path d="M502 262 L502 318" pathLength={100} style={{animationDuration:"6s",animationDelay:"-11.7s"}} />
            <path d="M519 262 L519 318" pathLength={100} style={{animationDuration:"7s",animationDelay:"-13s"}} />
            <path d="M536 262 L536 318" pathLength={100} style={{animationDuration:"5.5s",animationDelay:"-14.3s"}} />
            <path d="M759 262 L759 318" pathLength={100} style={{animationDuration:"6.5s",animationDelay:"-15.6s"}} />
            <path d="M777 262 L777 318" pathLength={100} style={{animationDuration:"7.5s",animationDelay:"-16.9s"}} />
            <path d="M794 262 L794 318" pathLength={100} style={{animationDuration:"8s",animationDelay:"-18.2s"}} />
            <path d="M811 262 L811 318" pathLength={100} style={{animationDuration:"6s",animationDelay:"-19.5s"}} />
            </g>
          </svg>
          </div>
        </figure>
        <div className="glass-art-copy">
          <span className="glass-art-kicker">{t.kicker}</span>
          <h2 className="glass-art-title">{t.title}</h2>
          <ol className="glass-art-tiers">
            {tiers.map(([n, t, f]) => (
              <li key={n}><span>{n}</span>{t}{f && <Soon id={f} label={dict.common.soon} />}</li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
