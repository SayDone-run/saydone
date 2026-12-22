import { ipcMain } from "electron";
import type { WooCommerceConnectInput } from "../../shared/businessTypes";
import type { BusinessStoreManager } from "./woocommerceManager";

export function registerBusinessIpc(manager: BusinessStoreManager): void {
  ipcMain.handle("saydone:business:get-status", () => manager.getStatus());

  ipcMain.handle(
    "saydone:business:test-woocommerce",
    (_e, input: { storeUrl: string; username: string; applicationPassword?: string }) =>
      manager.testDraftConnection(input),
  );

  ipcMain.handle(
    "saydone:business:connect-woocommerce",
    (_e, input: WooCommerceConnectInput) => manager.connectWooCommerce(input),
  );

  ipcMain.handle("saydone:business:disconnect-woocommerce", () =>
    manager.disconnectWooCommerce(),
  );

  ipcMain.handle("saydone:business:ack-privacy", (_e, accepted: boolean) =>
    manager.acknowledgePrivacyNotice(accepted),
  );
}
