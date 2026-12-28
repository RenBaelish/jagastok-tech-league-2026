export type CategoryType = "BAKERY" | "DAIRY" | "PACKAGED" | "LONG_SHELF";

export type BatchStatusType =
  | "SAFE"
  | "EXPIRING_SOON"
  | "CRITICAL"
  | "EXPIRED"
  | "MARKDOWN_ACTIVE"
  | "RETURN_PENDING"
  | "QUARANTINED";

export type RouteType = "RETURN_SUPPLIER" | "CLEARANCE_DISCOUNT" | "QUARANTINE";

export type ProposalStatusType = "PENDING_APPROVAL" | "APPROVED" | "EDITED" | "REJECTED";

export type DecisionActionType = "APPROVE" | "EDIT" | "REJECT";

export interface UserInfo {
  id: string;
  email: string;
  role: string;
  name: string;
  is_demo?: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserInfo;
}

export interface StorePolicy {
  id: string;
  store_id: string;
  min_margin_pct: number;
  max_discount_pct: number;
  return_charge_pct: number;
  cooldown_hours: number;
}

export interface ProductItem {
  id: string;
  sku: string;
  name: string;
  category: CategoryType;
  cost_price: number;
  normal_price: number;
}

export interface BatchItem {
  id: string;
  product_id: string;
  sku: string;
  product_name: string;
  category: CategoryType;
  batch_code: string;
  qty: number;
  cost_price: number;
  normal_price: number;
  current_price: number;
  expiry_date: string;
  days_to_expiry: number;
  status: BatchStatusType;
  last_price_change_at: string | null;
}

export interface StatusDistributionItem {
  status: string;
  count: number;
}

export interface AuditRunSummary {
  id: string;
  status: string;
  created_at: string;
  summary_json: {
    execution_mode?: string;
    model?: string;
    scanned_count?: number;
    created_proposals_count?: number;
    fallback_reason?: string | null;
  };
}

export interface DashboardSummary {
  critical_batches_count: number;
  expiring_soon_batches_count: number;
  expired_batches_count: number;
  total_batches_count: number;
  pending_proposals_count: number;
  estimated_loss_prevented: number;
  wastage_rate_pct: number;
  status_distribution: StatusDistributionItem[];
  latest_audit_run: AuditRunSummary | null;
}

export interface AuditRunResult {
  audit_run_id: string;
  status: string;
  execution_mode: string;
  scanned_count: number;
  created_proposals_count: number;
}

export interface ProposalItem {
  id: string;
  audit_run_id: string;
  batch_id: string;
  batch_code: string;
  sku: string;
  product_name: string;
  category: CategoryType;
  qty: number;
  expiry_date: string;
  days_to_expiry: number;
  cost_price: number;
  normal_price: number;
  p_min: number;
  in_cooldown: boolean;
  recommended_route: RouteType;
  proposed_price: number;
  proposed_discount_pct: number;
  return_cost_estimate: number;
  discount_margin_loss: number;
  rationale: string;
  status: ProposalStatusType;
  manager_note: string | null;
  decided_by: string | null;
  decided_at: string | null;
}

export interface ProposalDecisionResponse {
  proposal_id: string;
  proposal_status: ProposalStatusType;
  batch_status: BatchStatusType;
  applied_price: number;
  execution_log_id: string;
  decided_at: string;
}
