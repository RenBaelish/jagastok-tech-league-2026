import {
  AuditRunResult,
  BatchItem,
  DashboardSummary,
  DecisionActionType,
  ProductItem,
  ProposalDecisionResponse,
  ProposalItem,
  RouteType,
  StorePolicy,
  TokenResponse,
} from "./types";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000/api/v1").replace(/\/$/, "");
const TOKEN_STORAGE_KEY = "jagastok_token";
const USER_STORAGE_KEY = "jagastok_user";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function getStoredUser(): TokenResponse["user"] | null {
  if (typeof window === "undefined") {
    return null;
  }
  const raw = window.localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as TokenResponse["user"];
  } catch {
    return null;
  }
}

export function persistAuthSession(session: TokenResponse): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(TOKEN_STORAGE_KEY, session.access_token);
  window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(session.user));
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  window.localStorage.removeItem(USER_STORAGE_KEY);
}

async function apiRequest<T>(path: string, options: RequestInit = {}, requiresAuth = false): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getStoredToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  } else if (requiresAuth) {
    throw new Error("Silakan masuk sebagai Demo Manajer terlebih dahulu.");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    let message = `Permintaan gagal (${response.status})`;
    try {
      const errorData = (await response.json()) as { detail?: string };
      if (errorData.detail) {
        message = errorData.detail;
      }
    } catch {
      message = response.statusText || message;
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export function loginDemoManager(): Promise<TokenResponse> {
  return apiRequest<TokenResponse>("/auth/demo", { method: "POST", body: JSON.stringify({}) });
}

export function loginWithEmail(email: string, password: string): Promise<TokenResponse> {
  return apiRequest<TokenResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function registerAccount(name: string, email: string, password: string): Promise<TokenResponse> {
  return apiRequest<TokenResponse>("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password }),
  });
}

export function fetchDashboardSummary(): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>("/dashboard/summary");
}

export function fetchProducts(): Promise<{ items: ProductItem[]; total: number }> {
  return apiRequest<{ items: ProductItem[]; total: number }>("/products");
}

export function fetchBatches(params?: {
  category?: string;
  status?: string;
  sort?: string;
}): Promise<{ items: BatchItem[]; total: number }> {
  const search = new URLSearchParams();
  if (params?.category && params.category !== "ALL") {
    search.set("category", params.category);
  }
  if (params?.status && params.status !== "ALL") {
    search.set("status", params.status);
  }
  if (params?.sort) {
    search.set("sort", params.sort);
  }
  const query = search.toString();
  return apiRequest<{ items: BatchItem[]; total: number }>(`/batches${query ? `?${query}` : ""}`);
}

export function createBatch(payload: {
  product_id: string;
  batch_code: string;
  qty: number;
  expiry_date: string;
  current_price: number;
}): Promise<BatchItem> {
  return apiRequest<BatchItem>(
    "/batches",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    true
  );
}

export function importBatches(rows: Array<{
  sku: string;
  product_name: string;
  category: "BAKERY" | "DAIRY" | "PACKAGED" | "LONG_SHELF";
  batch_code: string;
  qty: number;
  cost_price: number;
  normal_price: number;
  expiry_date: string;
  is_returnable: boolean;
}>): Promise<{
  inserted_products: number;
  inserted_batches: number;
  skipped_batches: number;
  errors: string[];
}> {
  return apiRequest(
    "/batches/import",
    {
      method: "POST",
      body: JSON.stringify({ rows }),
    },
    true
  );
}

export function fetchPolicy(storeId = "STORE-01"): Promise<StorePolicy> {
  return apiRequest<StorePolicy>(`/policy?store_id=${encodeURIComponent(storeId)}`);
}

export function updatePolicy(payload: {
  store_id: string;
  min_margin_pct: number;
  max_discount_pct: number;
  return_charge_pct: number;
  cooldown_hours: number;
}): Promise<StorePolicy> {
  return apiRequest<StorePolicy>(
    "/policy",
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    true
  );
}

export function runAgentAudit(payload: { instruction: string; store_id?: string }): Promise<AuditRunResult> {
  return apiRequest<AuditRunResult>(
    "/agent/audit",
    {
      method: "POST",
      body: JSON.stringify({
        instruction: payload.instruction,
        store_id: payload.store_id || "STORE-01",
      }),
    },
    true
  );
}

export function fetchProposals(status?: string): Promise<{ items: ProposalItem[]; total: number }> {
  const query = status && status !== "ALL" ? `?status=${encodeURIComponent(status)}` : "";
  return apiRequest<{ items: ProposalItem[]; total: number }>(`/proposals${query}`);
}

export function submitProposalDecision(
  proposalId: string,
  payload: {
    decision: DecisionActionType;
    override_route?: RouteType;
    override_price?: number;
    manager_note?: string;
  }
): Promise<ProposalDecisionResponse> {
  return apiRequest<ProposalDecisionResponse>(
    `/proposals/${proposalId}/decision`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    true
  );
}

export function resetDemoDataset(): Promise<{ status: string; batches_seeded: number; products_seeded: number }> {
  return apiRequest<{ status: string; batches_seeded: number; products_seeded: number }>(
    "/demo/reset",
    { method: "POST" },
    true
  );
}

export function clearMyBatches(): Promise<{ status: string; deleted_batches: number }> {
  return apiRequest<{ status: string; deleted_batches: number }>(
    "/batches/clear",
    { method: "POST" },
    true
  );
}

export interface RawStockRecordItem {
  id: string;
  record_code: string;
  sku: string;
  product_name: string;
  category: "BAKERY" | "DAIRY" | "PACKAGED" | "LONG_SHELF";
  cost_price: number;
  normal_price: number;
  expiry_date: string;
  unit_qty: number;
  is_returnable: boolean;
  source_note: string;
}

export function fetchRawRecords(limit = 25, offset = 0): Promise<{
  total_rows: number;
  total_units: number;
  distinct_groups: number;
  items: RawStockRecordItem[];
}> {
  return apiRequest(`/raw-data?limit=${limit}&offset=${offset}`);
}

export function generateRawRecords(count = 1000): Promise<{
  status: string;
  rows_generated: number;
  elapsed_ms: number;
}> {
  return apiRequest(
    "/raw-data/generate",
    {
      method: "POST",
      body: JSON.stringify({ count, replace_existing: true }),
    },
    true
  );
}

export function aggregateRawRecords(): Promise<{
  status: string;
  raw_rows_scanned: number;
  aggregated_batches: number;
  total_units: number;
  elapsed_ms: number;
}> {
  return apiRequest(
    "/raw-data/aggregate",
    {
      method: "POST",
      body: JSON.stringify({ replace_existing_batches: true }),
    },
    true
  );
}

export function clearRawRecords(): Promise<{ status: string }> {
  return apiRequest("/raw-data/clear", { method: "POST" }, true);
}
