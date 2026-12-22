import type { WooCommerceTestResult } from "../../shared/businessTypes";

export const ALLOWED_ORDER_STATUSES = [
  "pending",
  "processing",
  "on-hold",
  "completed",
  "cancelled",
  "failed",
] as const;

export type AllowedOrderStatus = (typeof ALLOWED_ORDER_STATUSES)[number];

export interface WooClientCredentials {
  storeUrl: string;
  username: string;
  applicationPassword: string;
}

export interface WooOrderRefundSummary {
  id: number;
  reason: string;
  total: string;
}

export interface WooOrderLineItem {
  id: number;
  name: string;
  productId: number;
  sku: string;
  quantity: number;
  total: string;
}

export interface WooOrderSummary {
  id: number;
  number: string;
  status: string;
  currency: string;
  dateCreated: string;
  total: string;
  refundedTotal: string;
  netTotal: string;
  customerId: number;
  customerName: string;
  customerEmail: string;
  customerNote: string;
  lineItemCount: number;
}

export interface WooOrderDetail extends WooOrderSummary {
  subtotal: string;
  discountTotal: string;
  shippingTotal: string;
  totalTax: string;
  paymentMethodTitle: string;
  billingCity: string;
  billingCountry: string;
  lineItems: WooOrderLineItem[];
  refunds: WooOrderRefundSummary[];
  notes: { id: number; dateCreated: string; author: string; note: string; customerNote: boolean }[];
}

export interface WooProductSummary {
  id: number;
  name: string;
  sku: string;
  status: string;
  regularPrice: string;
  salePrice: string;
  price: string;
  manageStock: boolean;
  stockQuantity: number | null;
  stockStatus: string;
}

export interface WooCustomerSummary {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  billingCity: string;
  billingCountry: string;
  dateCreated: string;
}

export interface CurrencyTotalSummary {
  currency: string;
  orderCount: number;
  grossTotal: string;
  refundedTotal: string;
  netTotal: string;
  averageOrderValue: string;
}

export interface WooOrderTotalsReport {
  totalOrdersMatched: number;
  pagesFetched: number;
  totalPagesReported: number;
  truncated: boolean;
  byStatus: Record<string, number>;
  byCurrency: CurrencyTotalSummary[];
}

export class WooCommerceError extends Error {
  public readonly code: NonNullable<WooCommerceTestResult["errorCode"]>;
  public readonly httpStatus?: number;

  constructor(
    message: string,
    code: NonNullable<WooCommerceTestResult["errorCode"]>,
    httpStatus?: number,
  ) {
    super(message);
    this.name = "WooCommerceError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

const LOCALHOST_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Validates and normalizes a WooCommerce store URL.
 * Requires HTTPS for all non-localhost addresses; rejects embedded credentials and non-HTTP schemes.
 */
export function normalizeAndValidateStoreUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new WooCommerceError("Store address is required.", "invalid_url");
  }

  let parsed: URL;
  try {
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withScheme);
  } catch {
    throw new WooCommerceError(
      "Store address is not a valid URL. Example: https://yourstore.com",
      "invalid_url",
    );
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new WooCommerceError(
      "Store address must use https:// (or http:// for localhost only).",
      "invalid_url",
    );
  }

  if (parsed.username || parsed.password) {
    throw new WooCommerceError(
      "Do not include a username or password in the store address.",
      "invalid_url",
    );
  }

  const host = parsed.hostname.toLowerCase();
  const isLocal = LOCALHOST_HOSTS.has(host);
  if (parsed.protocol === "http:" && !isLocal) {
    throw new WooCommerceError(
      "HTTPS is required for WooCommerce stores (http:// is allowed only for localhost / 127.0.0.1).",
      "insecure_url",
    );
  }

  // Strip trailing slashes and any accidental /wp-json suffix so callers can pass the base store URL
  let pathname = parsed.pathname.replace(/\/+$/, "");
  pathname = pathname.replace(/\/wp-json(?:\/.*)?$/i, "");
  return `${parsed.origin}${pathname}`;
}

/**
 * Parse a decimal money string into integer minor units (cents) without floating-point drift.
 */
export function parseMoneyToCents(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const raw = String(value).trim();
  if (!raw) return 0;
  const match = raw.match(/^([+-])?(\d+)(?:\.(\d+))?$/);
  if (!match) {
    const fallback = Number(raw);
    return Number.isFinite(fallback) ? Math.round(fallback * 100) : 0;
  }
  const sign = match[1] === "-" ? -1 : 1;
  const whole = Number(match[2]);
  const fracRaw = (match[3] ?? "").slice(0, 2).padEnd(2, "0");
  const frac = Number(fracRaw);
  return sign * (whole * 100 + frac);
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${sign}${whole}.${frac}`;
}

/**
 * Compute refunded cents for a single WooCommerce order.
 * WooCommerce returns refund amounts in `order.refunds` as negative strings (e.g. "-50.00").
 * If an order has status "refunded" and an empty refunds array, treat its full gross total as refunded.
 */
export function computeOrderRefundedCents(order: {
  total?: string;
  status?: string;
  refunds?: Array<{ total?: string }>;
}): number {
  const refunds = Array.isArray(order.refunds) ? order.refunds : [];
  if (refunds.length > 0) {
    let sum = 0;
    for (const r of refunds) {
      sum += Math.abs(parseMoneyToCents(r.total));
    }
    return sum;
  }
  if ((order.status ?? "").toLowerCase() === "refunded") {
    return Math.abs(parseMoneyToCents(order.total));
  }
  return 0;
}

/**
 * Deterministic, code-computed multi-currency order totals with refund handling.
 */
export function aggregateOrderTotals(
  orders: Array<{
    status?: string;
    currency?: string;
    total?: string;
    refunds?: Array<{ total?: string }>;
  }>,
  meta: { pagesFetched: number; totalPagesReported: number; truncated: boolean },
): WooOrderTotalsReport {
  const byStatus: Record<string, number> = {};
  const currencyMap = new Map<
    string,
    { orderCount: number; grossCents: number; refundedCents: number }
  >();

  for (const order of orders) {
    const st = String(order.status ?? "unknown").toLowerCase();
    byStatus[st] = (byStatus[st] ?? 0) + 1;

    const cur = String(order.currency ?? "UNKNOWN").toUpperCase();
    const bucket = currencyMap.get(cur) ?? {
      orderCount: 0,
      grossCents: 0,
      refundedCents: 0,
    };
    const gross = parseMoneyToCents(order.total);
    const refunded = computeOrderRefundedCents(order);
    bucket.orderCount += 1;
    bucket.grossCents += gross;
    bucket.refundedCents += refunded;
    currencyMap.set(cur, bucket);
  }

  const byCurrency: CurrencyTotalSummary[] = Array.from(currencyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, b]) => {
      const netCents = b.grossCents - b.refundedCents;
      const avgCents = b.orderCount > 0 ? Math.round(netCents / b.orderCount) : 0;
      return {
        currency,
        orderCount: b.orderCount,
        grossTotal: formatCents(b.grossCents),
        refundedTotal: formatCents(b.refundedCents),
        netTotal: formatCents(netCents),
        averageOrderValue: formatCents(avgCents),
      };
    });

  return {
    totalOrdersMatched: orders.length,
    pagesFetched: meta.pagesFetched,
    totalPagesReported: meta.totalPagesReported,
    truncated: meta.truncated,
    byStatus,
    byCurrency,
  };
}

function redactSecret(text: string, secret: string): string {
  if (!secret || secret.length < 4) return text;
  return text.split(secret).join("[REDACTED]");
}

interface RawWcOrder {
  id: number;
  number?: string;
  status?: string;
  currency?: string;
  date_created?: string;
  date_created_gmt?: string;
  total?: string;
  discount_total?: string;
  shipping_total?: string;
  total_tax?: string;
  payment_method_title?: string;
  customer_id?: number;
  customer_note?: string;
  billing?: {
    first_name?: string;
    last_name?: string;
    email?: string;
    city?: string;
    country?: string;
  };
  line_items?: Array<{
    id: number;
    name?: string;
    product_id?: number;
    sku?: string;
    quantity?: number;
    total?: string;
  }>;
  refunds?: Array<{
    id: number;
    reason?: string;
    total?: string;
  }>;
}

interface RawWcProduct {
  id: number;
  name?: string;
  sku?: string;
  status?: string;
  regular_price?: string;
  sale_price?: string;
  price?: string;
  manage_stock?: boolean;
  stock_quantity?: number | null;
  stock_status?: string;
}

interface RawWcCustomer {
  id: number;
  first_name?: string;
  last_name?: string;
  email?: string;
  username?: string;
  date_created?: string;
  billing?: {
    first_name?: string;
    last_name?: string;
    email?: string;
    city?: string;
    country?: string;
  };
}

function mapOrderSummary(raw: RawWcOrder): WooOrderSummary {
  const grossCents = parseMoneyToCents(raw.total);
  const refundedCents = computeOrderRefundedCents(raw);
  const first = raw.billing?.first_name?.trim() ?? "";
  const last = raw.billing?.last_name?.trim() ?? "";
  const customerName = [first, last].filter(Boolean).join(" ") || "Guest";
  return {
    id: raw.id,
    number: String(raw.number ?? raw.id),
    status: String(raw.status ?? "unknown"),
    currency: String(raw.currency ?? ""),
    dateCreated: String(raw.date_created ?? raw.date_created_gmt ?? ""),
    total: formatCents(grossCents),
    refundedTotal: formatCents(refundedCents),
    netTotal: formatCents(grossCents - refundedCents),
    customerId: Number(raw.customer_id ?? 0),
    customerName,
    customerEmail: String(raw.billing?.email ?? ""),
    customerNote: String(raw.customer_note ?? ""),
    lineItemCount: Array.isArray(raw.line_items) ? raw.line_items.length : 0,
  };
}

function mapProductSummary(raw: RawWcProduct): WooProductSummary {
  return {
    id: raw.id,
    name: String(raw.name ?? ""),
    sku: String(raw.sku ?? ""),
    status: String(raw.status ?? ""),
    regularPrice: String(raw.regular_price ?? ""),
    salePrice: String(raw.sale_price ?? ""),
    price: String(raw.price ?? ""),
    manageStock: Boolean(raw.manage_stock),
    stockQuantity: typeof raw.stock_quantity === "number" ? raw.stock_quantity : null,
    stockStatus: String(raw.stock_status ?? ""),
  };
}

function mapCustomerSummary(raw: RawWcCustomer): WooCustomerSummary {
  return {
    id: raw.id,
    firstName: String(raw.first_name || raw.billing?.first_name || ""),
    lastName: String(raw.last_name || raw.billing?.last_name || ""),
    email: String(raw.email || raw.billing?.email || ""),
    username: String(raw.username ?? ""),
    billingCity: String(raw.billing?.city ?? ""),
    billingCountry: String(raw.billing?.country ?? ""),
    dateCreated: String(raw.date_created ?? ""),
  };
}

export class WooCommerceClient {
  private readonly baseUrl: string;
  private readonly username: string;
  private readonly appPassword: string;
  private readonly timeoutMs: number;

  constructor(creds: WooClientCredentials, timeoutMs = 15_000) {
    this.baseUrl = normalizeAndValidateStoreUrl(creds.storeUrl);
    this.username = creds.username.trim();
    this.appPassword = creds.applicationPassword.trim();
    this.timeoutMs = timeoutMs;
    if (!this.username) {
      throw new WooCommerceError("WordPress username is required.", "auth_failed");
    }
    if (!this.appPassword) {
      throw new WooCommerceError("WordPress Application Password is required.", "auth_failed");
    }
  }

  private authHeader(): string {
    const token = Buffer.from(`${this.username}:${this.appPassword}`, "utf8").toString("base64");
    return `Basic ${token}`;
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT",
    endpointPath: string,
    options?: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: unknown;
      signal?: AbortSignal;
    },
  ): Promise<{ data: T; headers: Headers; status: number }> {
    const url = new URL(`${this.baseUrl}${endpointPath}`);
    if (options?.query) {
      for (const [k, v] of Object.entries(options.query)) {
        if (v !== undefined && v !== "") {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const onExternalAbort = () => controller.abort();
    if (options?.signal) {
      if (options.signal.aborted) controller.abort();
      else options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    try {
      const res = await fetch(url.toString(), {
        method,
        headers: {
          Authorization: this.authHeader(),
          Accept: "application/json",
          ...(options?.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      const rawText = await res.text();
      let parsed: unknown = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }

      if (!res.ok) {
        const wpMsg =
          parsed && typeof parsed === "object" && "message" in parsed
            ? String((parsed as { message?: unknown }).message ?? "")
            : "";
        const safeMsg = redactSecret(wpMsg || `HTTP ${res.status}`, this.appPassword);

        if (res.status === 401 || res.status === 403) {
          throw new WooCommerceError(
            `Authentication failed (${res.status}): check your WordPress username, Application Password, and WooCommerce shop permissions.`,
            "auth_failed",
            res.status,
          );
        }
        if (res.status === 404) {
          throw new WooCommerceError(
            `WooCommerce REST API endpoint not found (404): ensure WooCommerce is active and pretty permalinks are enabled. (${safeMsg})`,
            "not_woocommerce",
            res.status,
          );
        }
        throw new WooCommerceError(
          `WooCommerce API error (${res.status}): ${safeMsg}`,
          "unknown",
          res.status,
        );
      }

      if (parsed === null && rawText.trim().length > 0) {
        throw new WooCommerceError(
          "Store returned non-JSON response. Verify the store URL points to a WordPress + WooCommerce site.",
          "not_woocommerce",
          res.status,
        );
      }

      return { data: parsed as T, headers: res.headers, status: res.status };
    } catch (err) {
      if (err instanceof WooCommerceError) throw err;
      const msg = redactSecret(err instanceof Error ? err.message : String(err), this.appPassword);
      if (controller.signal.aborted && !options?.signal?.aborted) {
        throw new WooCommerceError(
          `Store did not respond within ${Math.round(this.timeoutMs / 1000)}s — check that the store is online.`,
          "offline",
        );
      }
      throw new WooCommerceError(
        `Could not reach store (${msg}). Check that the store is online and the URL is correct.`,
        "offline",
      );
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", onExternalAbort);
    }
  }

  public async testConnection(signal?: AbortSignal): Promise<WooCommerceTestResult> {
    try {
      const ordersRes = await this.request<RawWcOrder[]>("GET", "/wp-json/wc/v3/orders", {
        query: { per_page: 1 },
        signal,
      });
      const orderCount = Number(ordersRes.headers.get("x-wp-total") ?? "0") || 0;

      let storeName = this.baseUrl;
      let mcpAdapterDetected = false;
      try {
        const rootRes = await this.request<{ name?: string; namespaces?: string[] }>(
          "GET",
          "/wp-json/",
          { signal },
        );
        if (rootRes.data?.name) storeName = String(rootRes.data.name);
        if (Array.isArray(rootRes.data?.namespaces)) {
          mcpAdapterDetected = rootRes.data.namespaces.includes("mcp");
        }
      } catch {
        // Optional metadata
      }

      let currency: string | undefined;
      try {
        const curRes = await this.request<{ value?: string }>(
          "GET",
          "/wp-json/wc/v3/settings/general/woocommerce_currency",
          { signal },
        );
        if (curRes.data?.value) currency = String(curRes.data.value);
      } catch {
        // Optional metadata
      }

      return {
        ok: true,
        storeUrl: this.baseUrl,
        storeName,
        currency,
        orderCount,
        connectionRoute: "rest_v3",
        mcpAdapterDetected,
      };
    } catch (err) {
      if (err instanceof WooCommerceError) {
        return {
          ok: false,
          storeUrl: this.baseUrl,
          connectionRoute: "rest_v3",
          error: err.message,
          errorCode: err.code,
        };
      }
      return {
        ok: false,
        storeUrl: this.baseUrl,
        connectionRoute: "rest_v3",
        error: redactSecret(err instanceof Error ? err.message : String(err), this.appPassword),
        errorCode: "unknown",
      };
    }
  }

  public async findOrders(
    params: {
      orderNumber?: string;
      search?: string;
      customerId?: number;
      status?: string;
      after?: string;
      before?: string;
      page?: number;
      perPage?: number;
    },
    signal?: AbortSignal,
  ): Promise<{ orders: WooOrderSummary[]; total: number; totalPages: number; page: number }> {
    const page = Math.max(1, Math.floor(params.page ?? 1));
    const perPage = Math.min(100, Math.max(1, Math.floor(params.perPage ?? 20)));
    const search = params.orderNumber?.trim() || params.search?.trim() || undefined;

    // Direct lookup if an exact numeric order number is requested without other filters
    if (params.orderNumber && /^#?\d+$/.test(params.orderNumber.trim())) {
      const numericId = Number(params.orderNumber.trim().replace(/^#/, ""));
      try {
        const direct = await this.request<RawWcOrder>("GET", `/wp-json/wc/v3/orders/${numericId}`, {
          signal,
        });
        return {
          orders: [mapOrderSummary(direct.data)],
          total: 1,
          totalPages: 1,
          page: 1,
        };
      } catch (err) {
        // Fall back to search if custom sequential order numbers are used
        if (!(err instanceof WooCommerceError && err.httpStatus === 404)) {
          throw err;
        }
      }
    }

    const res = await this.request<RawWcOrder[]>("GET", "/wp-json/wc/v3/orders", {
      query: {
        page,
        per_page: perPage,
        search,
        customer: params.customerId,
        status: params.status?.trim() || undefined,
        after: normalizeIsoDate(params.after, "start"),
        before: normalizeIsoDate(params.before, "end"),
        orderby: "date",
        order: "desc",
      },
      signal,
    });

    const total = Number(res.headers.get("x-wp-total") ?? res.data.length) || 0;
    const totalPages = Number(res.headers.get("x-wp-totalpages") ?? 1) || 1;
    return {
      orders: (Array.isArray(res.data) ? res.data : []).map(mapOrderSummary),
      total,
      totalPages,
      page,
    };
  }

  public async getOrder(orderId: number, signal?: AbortSignal): Promise<WooOrderDetail> {
    if (!Number.isInteger(orderId) || orderId <= 0) {
      throw new WooCommerceError("Order ID must be a positive integer.", "unknown");
    }
    const [orderRes, notesRes] = await Promise.all([
      this.request<RawWcOrder>("GET", `/wp-json/wc/v3/orders/${orderId}`, { signal }),
      this.request<
        Array<{
          id: number;
          date_created?: string;
          author?: string;
          note?: string;
          customer_note?: boolean;
        }>
      >("GET", `/wp-json/wc/v3/orders/${orderId}/notes`, { signal }).catch(() => ({
        data: [],
        headers: new Headers(),
        status: 200,
      })),
    ]);

    const raw = orderRes.data;
    const summary = mapOrderSummary(raw);
    const lineItems: WooOrderLineItem[] = (Array.isArray(raw.line_items) ? raw.line_items : []).map(
      (li) => ({
        id: li.id,
        name: String(li.name ?? ""),
        productId: Number(li.product_id ?? 0),
        sku: String(li.sku ?? ""),
        quantity: Number(li.quantity ?? 0),
        total: String(li.total ?? "0.00"),
      }),
    );

    const subtotalCents = lineItems.reduce((acc, li) => acc + parseMoneyToCents(li.total), 0);

    return {
      ...summary,
      subtotal: formatCents(subtotalCents),
      discountTotal: String(raw.discount_total ?? "0.00"),
      shippingTotal: String(raw.shipping_total ?? "0.00"),
      totalTax: String(raw.total_tax ?? "0.00"),
      paymentMethodTitle: String(raw.payment_method_title ?? ""),
      billingCity: String(raw.billing?.city ?? ""),
      billingCountry: String(raw.billing?.country ?? ""),
      lineItems,
      refunds: (Array.isArray(raw.refunds) ? raw.refunds : []).map((r) => ({
        id: r.id,
        reason: String(r.reason ?? ""),
        total: String(r.total ?? "0.00"),
      })),
      notes: (Array.isArray(notesRes.data) ? notesRes.data : []).map((n) => ({
        id: n.id,
        dateCreated: String(n.date_created ?? ""),
        author: String(n.author ?? ""),
        note: String(n.note ?? ""),
        customerNote: Boolean(n.customer_note),
      })),
    };
  }

  /**
   * Paginates through all matching orders (100/page) and computes currency-grouped totals
   * and refunds strictly in code.
   */
  public async computeOrderTotals(
    params: {
      status?: string;
      after?: string;
      before?: string;
      customerId?: number;
      search?: string;
      maxPages?: number;
    },
    signal?: AbortSignal,
  ): Promise<WooOrderTotalsReport> {
    const maxPages = Math.min(50, Math.max(1, params.maxPages ?? 50));
    const allOrders: RawWcOrder[] = [];
    let page = 1;
    let totalPagesReported = 1;

    while (page <= maxPages) {
      const res = await this.request<RawWcOrder[]>("GET", "/wp-json/wc/v3/orders", {
        query: {
          page,
          per_page: 100,
          status: params.status?.trim() || undefined,
          after: normalizeIsoDate(params.after, "start"),
          before: normalizeIsoDate(params.before, "end"),
          customer: params.customerId,
          search: params.search?.trim() || undefined,
        },
        signal,
      });

      const batch = Array.isArray(res.data) ? res.data : [];
      allOrders.push(...batch);
      totalPagesReported = Number(res.headers.get("x-wp-totalpages") ?? page) || page;

      if (page >= totalPagesReported || batch.length === 0) {
        break;
      }
      page += 1;
    }

    const pagesFetched = Math.min(page, maxPages);
    const truncated = totalPagesReported > maxPages;
    return aggregateOrderTotals(allOrders, {
      pagesFetched,
      totalPagesReported,
      truncated,
    });
  }

  public async findProducts(
    params: {
      search?: string;
      sku?: string;
      stockStatus?: "instock" | "outofstock" | "onbackorder";
      page?: number;
      perPage?: number;
    },
    signal?: AbortSignal,
  ): Promise<{ products: WooProductSummary[]; total: number; totalPages: number; page: number }> {
    const page = Math.max(1, Math.floor(params.page ?? 1));
    const perPage = Math.min(100, Math.max(1, Math.floor(params.perPage ?? 20)));
    const res = await this.request<RawWcProduct[]>("GET", "/wp-json/wc/v3/products", {
      query: {
        page,
        per_page: perPage,
        search: params.search?.trim() || undefined,
        sku: params.sku?.trim() || undefined,
        stock_status: params.stockStatus,
      },
      signal,
    });
    const total = Number(res.headers.get("x-wp-total") ?? res.data.length) || 0;
    const totalPages = Number(res.headers.get("x-wp-totalpages") ?? 1) || 1;
    return {
      products: (Array.isArray(res.data) ? res.data : []).map(mapProductSummary),
      total,
      totalPages,
      page,
    };
  }

  public async getProduct(productId: number, signal?: AbortSignal): Promise<WooProductSummary> {
    if (!Number.isInteger(productId) || productId <= 0) {
      throw new WooCommerceError("Product ID must be a positive integer.", "unknown");
    }
    const res = await this.request<RawWcProduct>("GET", `/wp-json/wc/v3/products/${productId}`, {
      signal,
    });
    return mapProductSummary(res.data);
  }

  public async findCustomers(
    params: { search?: string; email?: string; page?: number; perPage?: number },
    signal?: AbortSignal,
  ): Promise<{ customers: WooCustomerSummary[]; total: number; totalPages: number; page: number }> {
    const page = Math.max(1, Math.floor(params.page ?? 1));
    const perPage = Math.min(100, Math.max(1, Math.floor(params.perPage ?? 20)));
    const res = await this.request<RawWcCustomer[]>("GET", "/wp-json/wc/v3/customers", {
      query: {
        page,
        per_page: perPage,
        search: params.search?.trim() || undefined,
        email: params.email?.trim() || undefined,
        role: "all",
      },
      signal,
    });
    const total = Number(res.headers.get("x-wp-total") ?? res.data.length) || 0;
    const totalPages = Number(res.headers.get("x-wp-totalpages") ?? 1) || 1;
    return {
      customers: (Array.isArray(res.data) ? res.data : []).map(mapCustomerSummary),
      total,
      totalPages,
      page,
    };
  }

  // ---- Confirmed write operations (NO refunds, NO payments, NO deletions) ----

  public async updateOrderStatus(
    orderId: number,
    status: AllowedOrderStatus,
    signal?: AbortSignal,
  ): Promise<WooOrderSummary> {
    if (!ALLOWED_ORDER_STATUSES.includes(status)) {
      throw new WooCommerceError(
        `Status "${status}" is not allowed. Allowed statuses: ${ALLOWED_ORDER_STATUSES.join(", ")}. Refunds and deletions are disabled.`,
        "unknown",
      );
    }
    const res = await this.request<RawWcOrder>("PUT", `/wp-json/wc/v3/orders/${orderId}`, {
      body: { status },
      signal,
    });
    return mapOrderSummary(res.data);
  }

  public async addOrderNote(
    orderId: number,
    note: string,
    customerNote = false,
    signal?: AbortSignal,
  ): Promise<{ id: number; dateCreated: string; note: string; customerNote: boolean }> {
    const trimmed = note.trim();
    if (!trimmed) {
      throw new WooCommerceError("Order note text cannot be empty.", "unknown");
    }
    const res = await this.request<{
      id: number;
      date_created?: string;
      note?: string;
      customer_note?: boolean;
    }>("POST", `/wp-json/wc/v3/orders/${orderId}/notes`, {
      body: { note: trimmed, customer_note: Boolean(customerNote) },
      signal,
    });
    return {
      id: res.data.id,
      dateCreated: String(res.data.date_created ?? ""),
      note: String(res.data.note ?? trimmed),
      customerNote: Boolean(res.data.customer_note),
    };
  }

  public async updateProductStock(
    productId: number,
    stockQuantity: number,
    signal?: AbortSignal,
  ): Promise<WooProductSummary> {
    if (!Number.isInteger(stockQuantity) || stockQuantity < 0) {
      throw new WooCommerceError("Stock quantity must be a non-negative integer.", "unknown");
    }
    const res = await this.request<RawWcProduct>("PUT", `/wp-json/wc/v3/products/${productId}`, {
      body: {
        manage_stock: true,
        stock_quantity: stockQuantity,
        stock_status: stockQuantity > 0 ? "instock" : "outofstock",
      },
      signal,
    });
    return mapProductSummary(res.data);
  }

  public async updateProductPrice(
    productId: number,
    regularPrice: string,
    salePrice?: string,
    signal?: AbortSignal,
  ): Promise<WooProductSummary> {
    const regTrim = regularPrice.trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(regTrim)) {
      throw new WooCommerceError(
        "Regular price must be a non-negative number with up to 2 decimal places (e.g. 49.90).",
        "unknown",
      );
    }
    const body: Record<string, string> = { regular_price: regTrim };
    if (salePrice !== undefined) {
      const saleTrim = salePrice.trim();
      if (saleTrim !== "" && !/^\d+(?:\.\d{1,2})?$/.test(saleTrim)) {
        throw new WooCommerceError(
          "Sale price must be empty (to clear) or a non-negative number with up to 2 decimal places.",
          "unknown",
        );
      }
      body.sale_price = saleTrim;
    }
    const res = await this.request<RawWcProduct>("PUT", `/wp-json/wc/v3/products/${productId}`, {
      body,
      signal,
    });
    return mapProductSummary(res.data);
  }
}

function normalizeIsoDate(raw: string | undefined, edge: "start" | "end"): string | undefined {
  if (!raw?.trim()) return undefined;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return edge === "start" ? `${trimmed}T00:00:00` : `${trimmed}T23:59:59`;
  }
  return trimmed;
}
