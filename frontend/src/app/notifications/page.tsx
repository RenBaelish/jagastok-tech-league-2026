"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Bell, CheckCircle2, ClipboardCheck, ShieldAlert } from "lucide-react";
import { BatchStatusBadge, formatRouteLabel, ProposalStatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { fetchBatches, fetchDashboardSummary, fetchProposals } from "@/lib/api";
import { BatchItem, DashboardSummary, ProposalItem } from "@/lib/types";
import { formatDateShort, formatDateTime } from "@/lib/utils";

export default function NotificationsPage() {
  const { showToast } = useToast();
  const [batches, setBatches] = React.useState<BatchItem[]>([]);
  const [proposals, setProposals] = React.useState<ProposalItem[]>([]);
  const [summary, setSummary] = React.useState<DashboardSummary | null>(null);
  const [loading, setLoading] = React.useState(true);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [batchRes, proposalRes, summaryRes] = await Promise.all([
        fetchBatches({ sort: "expiry_date_asc" }),
        fetchProposals("ALL"),
        fetchDashboardSummary(),
      ]);
      setBatches(batchRes.items);
      setProposals(proposalRes.items);
      setSummary(summaryRes);
    } catch (err) {
      showToast({
        title: "Gagal memuat notifikasi",
        description: err instanceof Error ? err.message : "Periksa koneksi ke server API.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const alertBatches = React.useMemo(
    () =>
      batches.filter(
        (b) => b.status === "EXPIRED" || b.status === "QUARANTINED" || b.status === "CRITICAL"
      ),
    [batches]
  );

  const decidedProposals = React.useMemo(
    () => proposals.filter((p) => p.status !== "PENDING_APPROVAL"),
    [proposals]
  );

  const latestAudit = summary?.latest_audit_run;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
            Notifikasi &amp; log aktivitas
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Pantau peringatan dini batch kedaluwarsa serta riwayat keputusan persetujuan manajer.
          </p>
        </div>
        <Link href="/approvals">
          <Button variant="primary" size="sm">
            Buka approval center
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-zinc-950">
                <Bell className="h-4 w-4 text-orange-600" strokeWidth={1.75} />
                Peringatan stok aktif
              </CardTitle>
              <CardDescription className="mt-1">
                Batch kedaluwarsa, dikarantina, atau melewati batas penarikan kritis.
              </CardDescription>
            </div>
            <span className="rounded-full bg-orange-50 px-2.5 py-0.5 font-mono text-xs font-medium text-orange-800">
              {alertBatches.length}
            </span>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {loading ? (
              <div className="py-8 text-center text-xs text-zinc-500">Memuat peringatan...</div>
            ) : alertBatches.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#e5e7eb] bg-[#f7f8fa] py-8 text-center text-xs text-zinc-500">
                Tidak ada batch kritis atau kedaluwarsa saat ini.
              </div>
            ) : (
              alertBatches.map((batch) => {
                const isSevere = batch.status === "EXPIRED" || batch.status === "QUARANTINED";
                return (
                  <Link
                    key={batch.id}
                    href="/approvals"
                    className="flex items-start gap-3 rounded-xl border border-[#e5e7eb] p-3 transition-colors hover:bg-[#f7f8fa]"
                  >
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        isSevere ? "bg-red-50 text-red-600" : "bg-orange-50 text-orange-600"
                      }`}
                    >
                      {isSevere ? (
                        <ShieldAlert className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <AlertTriangle className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-zinc-950">{batch.product_name}</span>
                        <BatchStatusBadge status={batch.status} />
                      </div>
                      <div className="mt-1 text-[11px] text-zinc-600">
                        <span className="font-mono">{batch.batch_code}</span> · {batch.qty} unit · Exp{" "}
                        <span className="font-mono">{formatDateShort(batch.expiry_date)}</span>
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-zinc-950">
                <ClipboardCheck className="h-4 w-4 text-[#0F62FE]" strokeWidth={1.75} />
                Riwayat keputusan
              </CardTitle>
              <CardDescription className="mt-1">
                Log proposal yang sudah disetujui, diubah, atau ditolak.
              </CardDescription>
            </div>
            <span className="rounded-full bg-[#EDF5FF] px-2.5 py-0.5 font-mono text-xs font-medium text-[#0F62FE]">
              {decidedProposals.length}
            </span>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {loading ? (
              <div className="py-8 text-center text-xs text-zinc-500">Memuat riwayat...</div>
            ) : decidedProposals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#e5e7eb] bg-[#f7f8fa] py-8 text-center text-xs text-zinc-500">
                Belum ada keputusan yang dicatat.
              </div>
            ) : (
              decidedProposals.map((item) => (
                <div key={item.id} className="rounded-xl border border-[#e5e7eb] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-950">{item.product_name}</span>
                    <ProposalStatusBadge status={item.status} />
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-600">
                    <span className="font-mono">{item.batch_code}</span> · {formatRouteLabel(item.recommended_route)} ·{" "}
                    {formatDateTime(item.decided_at)}
                  </div>
                  {item.manager_note ? (
                    <div className="mt-1.5 rounded-lg bg-[#f7f8fa] px-2.5 py-1.5 text-[11px] text-zinc-700">
                      Catatan: {item.manager_note}
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {latestAudit ? (
        <Card>
          <CardContent className="flex flex-col justify-between gap-3 p-4 text-xs sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" strokeWidth={2} />
              <div>
                <span className="font-semibold text-zinc-950">Audit terakhir:</span>{" "}
                <span className="font-mono text-zinc-700">{formatDateTime(latestAudit.created_at)}</span>
              </div>
            </div>
            <div className="font-mono text-[11px] text-zinc-600">
              Model: {latestAudit.summary_json.model || "gemini-helium"} · Dipindai:{" "}
              {latestAudit.summary_json.scanned_count ?? 0} batch · Proposal:{" "}
              {latestAudit.summary_json.created_proposals_count ?? 0}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
