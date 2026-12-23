/**
 * Checks that the visitor is a human ("captcha"). SayDone never passes, solves or gets around one:
 * it notices the check, stops, and asks the person to pass it themselves.
 */

/** What the page tells about itself; gathered in the page, judged here. */
export interface HumanCheckFacts {
  title: string;
  /** Headings, dialogs and the first lines of the page. */
  text: string;
  /** Visible frames: address and size on screen. */
  frames: { src: string; width: number; height: number }[];
  /** Visible check widgets found by their well-known marks. */
  widgets: string[];
}

const FRAME = /recaptcha\/(api2|enterprise)\/(anchor|bframe)|hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs|funcaptcha|geetest|captcha-delivery\.com|px-cloud\.net|perimeterx/i;
const WORDS = /robot or human|verify (that )?you(['’]re| are) (a )?human|are you a (robot|human)|i(['’]m| am) not a robot|press\s*(&|and)\s*hold|unusual traffic from your (computer )?network|checking (if the site connection is secure|your browser)|complete the security check|подтвердите,? что вы не робот|я не робот/i;

/** Selectors of the widgets, used in the page and for refusing a click on one. */
export const HUMAN_CHECK_SELECTOR =
  '#px-captcha, .g-recaptcha:not([data-size="invisible"]), .h-captcha, .cf-turnstile, iframe[src*="recaptcha/api2/bframe"], iframe[src*="recaptcha/enterprise/bframe"], iframe[src*="hcaptcha.com"], iframe[src*="challenges.cloudflare.com"], iframe[src*="arkoselabs"], iframe[src*="funcaptcha"], iframe[src*="captcha-delivery.com"]';

/** Names the check on the page, or null when there is none. An invisible background check is not one. */
export function findHumanCheck(facts: HumanCheckFacts): string | null {
  if (facts.widgets.length) return facts.widgets[0];
  const frame = facts.frames.find((f) => f.width >= 120 && f.height >= 50 && FRAME.test(f.src) && !/size=invisible/i.test(f.src));
  if (frame) return "a human-check frame";
  const said = `${facts.title}\n${facts.text}`.match(WORDS);
  return said ? `"${said[0]}"` : null;
}

/** Runs in the page and returns HumanCheckFacts. */
export const HUMAN_CHECK_FACTS_JS = `(() => {
  const seen = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const frames = Array.from(document.querySelectorAll('iframe')).filter(seen).slice(0, 40).map((f) => { const r = f.getBoundingClientRect(); return { src: String(f.src || '').slice(0, 300), width: Math.round(r.width), height: Math.round(r.height) }; });
  const widgets = Array.from(document.querySelectorAll(${JSON.stringify(HUMAN_CHECK_SELECTOR)})).filter(seen).slice(0, 3).map((w) => w.id === 'px-captcha' ? 'a press-and-hold check' : 'a human-check box');
  const parts = Array.from(document.querySelectorAll('h1, h2, [role="dialog"], [role="alertdialog"]')).filter(seen).slice(0, 12).map((e) => (e.innerText || '').slice(0, 300));
  const text = (parts.join('\\n') + '\\n' + (document.body ? (document.body.innerText || '').slice(0, 500) : '')).replace(/[ \\t]+/g, ' ');
  return { title: document.title || '', text, frames, widgets };
})()`;

/** What the AI is told when a page shows a check. */
export function humanCheckNote(kind: string): string {
  return `HUMAN CHECK ON THIS PAGE (${kind}). SayDone never passes, solves, clicks or gets around such a check. If the task needs this site, stop and tell the user that the site asks to confirm they are a human, and that they should do it themselves and then say "continue". If another source can answer the task, you may use it and say that this site asked for a human check.`;
}
