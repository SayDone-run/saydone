import { ipcMain, type BrowserWindow } from "electron";
import type {
  McpHostConfig,
  McpServerInput,
  McpToolPolicy,
} from "../../shared/mcpTypes";
import type { McpClientManager } from "./clientManager";
import type { SayDoneMcpHostServer } from "./hostServer";

export function registerMcpIpc(options: {
  manager: McpClientManager;
  hostServer: SayDoneMcpHostServer;
  getWindow: () => BrowserWindow | null;
}): void {
  const { manager, hostServer, getWindow } = options;

  const pushSnapshot = () => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send("saydone:mcp-update", manager.getSnapshot());
    }
  };

  manager.on("change", () => {
    pushSnapshot();
  });

  ipcMain.handle("saydone:mcp-get-snapshot", () => manager.getSnapshot());

  ipcMain.handle("saydone:mcp-add-server", async (_e, input: McpServerInput) => {
    await manager.addServer(input);
    return manager.getSnapshot();
  });

  ipcMain.handle("saydone:mcp-remove-server", async (_e, serverId: string) => {
    await manager.removeServer(serverId);
    return manager.getSnapshot();
  });

  ipcMain.handle(
    "saydone:mcp-set-server-enabled",
    async (_e, serverId: string, enabled: boolean) => {
      await manager.setServerEnabled(serverId, enabled);
      return manager.getSnapshot();
    },
  );

  ipcMain.handle("saydone:mcp-reconnect-server", async (_e, serverId: string) => {
    await manager.connectServer(serverId);
    return manager.getSnapshot();
  });

  ipcMain.handle(
    "saydone:mcp-set-tool-policy",
    (_e, serverId: string, rawToolName: string, policy: McpToolPolicy) => {
      manager.setToolPolicy(serverId, rawToolName, policy);
      return manager.getSnapshot();
    },
  );

  ipcMain.handle("saydone:mcp-import-json", async (_e, jsonText: string) => {
    const res = await manager.importMcpServersJson(jsonText);
    return {
      ...res,
      snapshot: manager.getSnapshot(),
    };
  });

  ipcMain.handle("saydone:mcp-set-host-config", async (_e, patch: Partial<McpHostConfig>) => {
    const status = await hostServer.setConfig(patch);
    pushSnapshot();
    return status;
  });

  ipcMain.handle("saydone:mcp-get-host-token", () => {
    return { token: hostServer.ensureToken() };
  });

  ipcMain.handle("saydone:mcp-regenerate-host-token", () => {
    const token = hostServer.regenerateToken();
    const status = hostServer.getStatus();
    pushSnapshot();
    return { token, status };
  });
}
