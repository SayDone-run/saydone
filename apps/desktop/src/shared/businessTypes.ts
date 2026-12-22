export type BusinessConnectionRoute = "rest_v3";

export interface WooCommerceStoreConfig {
  storeUrl: string;
  username: string;
  storeName?: string;
  currency?: string;
  connected: boolean;
  hasStoredPassword: boolean;
  privacyNoticeAccepted: boolean;
  connectionRoute: BusinessConnectionRoute;
  mcpAdapterDetected?: boolean;
  lastTestedAt?: number;
  lastError?: string | null;
}

export interface WooCommerceConnectInput {
  storeUrl: string;
  username: string;
  /** Optional when updating URL/username while keeping an already-stored password. */
  applicationPassword?: string;
  privacyNoticeAccepted: boolean;
}

export interface WooCommerceTestResult {
  ok: boolean;
  storeUrl?: string;
  storeName?: string;
  currency?: string;
  orderCount?: number;
  connectionRoute: BusinessConnectionRoute;
  mcpAdapterDetected?: boolean;
  error?: string;
  errorCode?: "invalid_url" | "insecure_url" | "auth_failed" | "offline" | "not_woocommerce" | "unknown";
}

export interface BusinessStatusSnapshot {
  woocommerce: WooCommerceStoreConfig;
}
