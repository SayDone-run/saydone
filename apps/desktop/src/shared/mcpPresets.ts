import type {
  McpImportPreviewItem,
  McpServerInput,
  McpStarterPreset,
} from "./mcpTypes";

/**
 * Curated starter list of real, currently maintained MCP servers.
 * Package names and versions verified against the public npm registry.
 * Nothing is installed or executed until the user explicitly adds and enables it.
 */
export const MCP_STARTER_PRESETS: McpStarterPreset[] = [
  {
    id: "filesystem",
    name: "Filesystem",
    description: "Read, search, and manage files inside a folder you explicitly choose.",
    packageName: "@modelcontextprotocol/server-filesystem",
    verifiedVersion: "2.5.0",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem"],
    requiresPathArg: true,
    defaultPathPlaceholder: "/path/to/allowed-folder",
    docsUrl: "https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem",
  },
  {
    id: "memory",
    name: "Memory Graph",
    description: "Local knowledge-graph memory for entities, notes, and relationships.",
    packageName: "@modelcontextprotocol/server-memory",
    verifiedVersion: "2.2.4",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-memory"],
    docsUrl: "https://www.npmjs.com/package/@modelcontextprotocol/server-memory",
  },
  {
    id: "sequential-thinking",
    name: "Sequential Thinking",
    description: "Structured step-by-step problem decomposition tool (runs locally, no account).",
    packageName: "@modelcontextprotocol/server-sequential-thinking",
    verifiedVersion: "2.2.2",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-sequential-thinking"],
    docsUrl: "https://www.npmjs.com/package/@modelcontextprotocol/server-sequential-thinking",
  },
  {
    id: "context7",
    name: "Context7 Docs",
    description: "Look up current documentation and code examples for libraries.",
    packageName: "@upstash/context7-mcp",
    verifiedVersion: "4.9.15",
    command: "npx",
    args: ["-y", "@upstash/context7-mcp"],
    docsUrl: "https://www.npmjs.com/package/@upstash/context7-mcp",
  },
  {
    id: "notion",
    name: "Notion",
    description: "Official Notion MCP server for searching and reading workspace pages.",
    packageName: "@notionhq/notion-mcp-server",
    verifiedVersion: "2.7.0",
    command: "npx",
    args: ["-y", "@notionhq/notion-mcp-server"],
    secretEnvFields: [
      {
        key: "NOTION_TOKEN",
        label: "Notion Integration Token",
        placeholder: "ntn_...",
      },
    ],
    docsUrl: "https://www.npmjs.com/package/@notionhq/notion-mcp-server",
  },
];

const SECRET_KEY_RE = /(token|secret|key|pass|auth|credential|cookie|bearer|private)/i;

export function isLikelySecretKey(key: string): boolean {
  return SECRET_KEY_RE.test(key);
}

export function sanitizeServerId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return cleaned || "mcp-server";
}

export function formatCommandPreview(
  transport: "stdio" | "http",
  command?: string,
  args?: string[],
  url?: string,
): string {
  if (transport === "http") {
    return url?.trim() ? `HTTP ${url.trim()}` : "HTTP (no URL)";
  }
  const cmd = (command ?? "").trim();
  const safeArgs = (args ?? []).map((a) =>
    /\s/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a,
  );
  return [cmd, ...safeArgs].filter(Boolean).join(" ") || "(no command)";
}

/**
 * Parses a standard mcpServers JSON snippet:
 * { "mcpServers": { "name": { "command": "npx", "args": [...], "env": {...} } } }
 * or remote HTTP entries: { "mcpServers": { "name": { "url": "https://...", "headers": {...} } } }
 * Splits likely secret env/header keys so callers store them via safeStorage.
 */
export function parseMcpServersJson(jsonText: string): {
  items: McpImportPreviewItem[];
  errors: string[];
} {
  const items: McpImportPreviewItem[] = [];
  const errors: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return {
      items: [],
      errors: [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { items: [], errors: ["Expected a JSON object with an \"mcpServers\" property."] };
  }

  const root = parsed as Record<string, unknown>;
  const mapObj =
    root.mcpServers && typeof root.mcpServers === "object" && !Array.isArray(root.mcpServers)
      ? (root.mcpServers as Record<string, unknown>)
      : root;

  const entries = Object.entries(mapObj);
  if (entries.length === 0) {
    return { items: [], errors: ["No servers found in mcpServers configuration."] };
  }

  for (const [rawKey, rawVal] of entries) {
    if (!rawVal || typeof rawVal !== "object" || Array.isArray(rawVal)) {
      errors.push(`Skipped "${rawKey}": entry must be an object.`);
      continue;
    }
    const entry = rawVal as Record<string, unknown>;
    const id = sanitizeServerId(rawKey);
    const name = rawKey.trim() || id;

    const hasUrl = typeof entry.url === "string" && entry.url.trim().length > 0;
    const hasCommand = typeof entry.command === "string" && entry.command.trim().length > 0;

    if (!hasUrl && !hasCommand) {
      errors.push(`Skipped "${rawKey}": missing "command" (stdio) or "url" (http).`);
      continue;
    }

    if (hasUrl) {
      const url = (entry.url as string).trim();
      try {
        const u = new URL(url);
        if (u.protocol !== "http:" && u.protocol !== "https:") {
          errors.push(`Skipped "${rawKey}": URL must use http:// or https://.`);
          continue;
        }
      } catch {
        errors.push(`Skipped "${rawKey}": invalid URL "${url}".`);
        continue;
      }

      const headers: Record<string, string> = {};
      const secretHeaders: Record<string, string> = {};
      if (entry.headers && typeof entry.headers === "object" && !Array.isArray(entry.headers)) {
        for (const [hk, hv] of Object.entries(entry.headers as Record<string, unknown>)) {
          if (typeof hv !== "string") continue;
          if (isLikelySecretKey(hk)) {
            secretHeaders[hk] = hv;
          } else {
            headers[hk] = hv;
          }
        }
      }

      const input: McpServerInput = {
        id,
        name,
        transport: "http",
        enabled: false,
        url,
        headers,
        secretHeaders,
        defaultToolPolicy: "confirm",
      };
      items.push({
        id,
        name,
        transport: "http",
        commandPreview: formatCommandPreview("http", undefined, undefined, url),
        secretKeys: Object.keys(secretHeaders),
        input,
      });
    } else {
      const command = (entry.command as string).trim();
      const args = Array.isArray(entry.args)
        ? entry.args.filter((a): a is string => typeof a === "string")
        : [];
      const env: Record<string, string> = {};
      const secretEnv: Record<string, string> = {};
      if (entry.env && typeof entry.env === "object" && !Array.isArray(entry.env)) {
        for (const [ek, ev] of Object.entries(entry.env as Record<string, unknown>)) {
          if (typeof ev !== "string") continue;
          if (isLikelySecretKey(ek)) {
            secretEnv[ek] = ev;
          } else {
            env[ek] = ev;
          }
        }
      }

      const input: McpServerInput = {
        id,
        name,
        transport: "stdio",
        enabled: false,
        command,
        args,
        env,
        secretEnv,
        defaultToolPolicy: "confirm",
      };
      items.push({
        id,
        name,
        transport: "stdio",
        commandPreview: formatCommandPreview("stdio", command, args),
        secretKeys: Object.keys(secretEnv),
        input,
      });
    }
  }

  return { items, errors };
}
