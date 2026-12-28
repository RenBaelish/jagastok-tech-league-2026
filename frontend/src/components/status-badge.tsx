import { BatchStatusType, CategoryType, ProposalStatusType, RouteType } from "@/lib/types";
import { cn } from "@/lib/utils";

const batchStatusStyle: Record<BatchStatusType, string> = {
  SAFE: "border-emerald-200 bg-emerald-50 text-emerald-800",
  EXPIRING_SOON: "border-amber-200 bg-amber-50 text-amber-800",
  CRITICAL: "border-orange-300 bg-orange-50 text-orange-900",
  EXPIRED: "border-red-300 bg-red-50 text-red-900",
  MARKDOWN_ACTIVE: "border-sky-200 bg-sky-50 text-sky-800",
  RETURN_PENDING: "border-zinc-300 bg-zinc-100 text-zinc-900",
  QUARANTINED: "border-red-300 bg-red-100 text-red-950",
};

const batchStatusLabel: Record<BatchStatusType, string> = {
  SAFE: "Aman",
  EXPIRING_SOON: "Segera habis",
  CRITICAL: "Kritis",
  EXPIRED: "Kedaluwarsa",
  MARKDOWN_ACTIVE: "Diskon aktif",
  RETURN_PENDING: "Menunggu retur",
  QUARANTINED: "Dikarantina",
};

const proposalStatusStyle: Record<ProposalStatusType, string> = {
  PENDING_APPROVAL: "border-amber-200 bg-amber-50 text-amber-900",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  EDITED: "border-sky-200 bg-sky-50 text-sky-900",
  REJECTED: "border-zinc-300 bg-zinc-100 text-zinc-700",
};

const proposalStatusLabel: Record<ProposalStatusType, string> = {
  PENDING_APPROVAL: "Menunggu persetujuan",
  APPROVED: "Disetujui",
  EDITED: "Diubah",
  REJECTED: "Ditolak",
};

const routeLabel: Record<RouteType, string> = {
  RETURN_SUPPLIER: "Retur supplier",
  CLEARANCE_DISCOUNT: "Diskon clearance",
  QUARANTINE: "Karantina",
};

const categoryLabel: Record<CategoryType, string> = {
  BAKERY: "Bakery",
  DAIRY: "Dairy",
  PACKAGED: "Packaged",
  LONG_SHELF: "Long shelf",
};

export function formatBatchStatusLabel(status: string): string {
  return batchStatusLabel[status as BatchStatusType] || status;
}

export function formatProposalStatusLabel(status: string): string {
  return proposalStatusLabel[status as ProposalStatusType] || status;
}

export function formatRouteLabel(route: string): string {
  return routeLabel[route as RouteType] || route;
}

export function formatCategoryLabel(category: string): string {
  if (category === "ALL") {
    return "Semua";
  }
  return categoryLabel[category as CategoryType] || category;
}

export function BatchStatusBadge({ status }: { status: BatchStatusType }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
        batchStatusStyle[status]
      )}
    >
      {batchStatusLabel[status]}
    </span>
  );
}

export function ProposalStatusBadge({ status }: { status: ProposalStatusType }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
        proposalStatusStyle[status]
      )}
    >
      {proposalStatusLabel[status]}
    </span>
  );
}

export function RouteBadge({ route }: { route: RouteType }) {
  const style =
    route === "QUARANTINE"
      ? "border-red-300 bg-red-50 text-red-900"
      : route === "RETURN_SUPPLIER"
      ? "border-zinc-300 bg-zinc-100 text-zinc-900"
      : "border-sky-200 bg-sky-50 text-sky-900";
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium", style)}>
      {routeLabel[route]}
    </span>
  );
}
