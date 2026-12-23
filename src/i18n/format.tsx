import { Fragment, type ReactNode } from "react";

const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9_]*)\}/g;

/** Fills `{name}` placeholders with text: fmt("{count} voices", { count: 18 }). Unknown names are left as written. */
export function fmt(template: string, values: Record<string, string | number>): string {
  return template.replace(PLACEHOLDER, (whole, name: string) => (name in values ? String(values[name]) : whole));
}

/**
 * Fills `{name}` placeholders with page elements (a link, bold text, a code sample), so that a sentence
 * stays one string for translators and the word order can change freely.
 */
export function rich(template: string, values: Record<string, ReactNode>): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of template.matchAll(PLACEHOLDER)) {
    const name = m[1];
    if (!(name in values)) continue;
    const at = m.index ?? 0;
    if (at > last) out.push(template.slice(last, at));
    out.push(<Fragment key={i++}>{values[name]}</Fragment>);
    last = at + m[0].length;
  }
  if (last < template.length) out.push(template.slice(last));
  return out;
}
