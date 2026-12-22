/**
 * PowerShell treats typographic quotes (U+2018, U+2019, U+201A, U+201B) as string
 * delimiters, exactly like the ASCII apostrophe. Doubling only "'" lets ordinary text such
 * as "it’s" close the string early and run whatever follows as code.
 */
export function quotePowerShell(text: string): string {
  return `'${text.replace(/['\u2018\u2019\u201A\u201B]/g, "$&$&")}'`;
}

/** Quotes text as an AppleScript string. Backslashes must be escaped before quotes. */
export function quoteAppleScript(text: string): string {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
