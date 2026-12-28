"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Play,
  ShieldAlert,
  SlidersHorizontal,
  TrendingDown,
} from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import {
  BatchStatusBadge,
  formatBatchStatusLabel,
  formatCategoryLabel,
  formatProposalStatusLabel,
  formatRouteLabel,
} from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  fetchBatches,
  fetchDashboardSummary,
  fetchPolicy,
  fetchProposals,
  runAgentAudit,
} from "@/lib/api";
import { BatchItem, DashboardSummary, ProposalItem, StorePolicy } from "@/lib/types";
import { formatDateShort, formatPercent, formatRupiah } from "@/lib/utils";

const STATUS_COLORS: Record<string, string> = {
  SAFE: "#16A34A",
  EXPIRING_SOON: "#D97706",
  CRITICAL: "#EA580C",
  EXPIRED: "#DC2626",
  MARKDOWN_ACTIVE: "#0F62FE",
  RETURN_PENDING: "#64748B",
  QUARANTINED: "#991B1B",
};

const CATEGORY_ORDER = ["BAKERY", "DAIRY", "PACKAGED", "LONG_SHELF"];

const DEFAULT_INSTRUCTION =
  "Prioritaskan batch kritis dan kedaluwarsa minggu ini sambil menjaga batas margin minimum toko.";

function formatCompactRupiah(value: number): string {
  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(1)} jt`;
  }
  if (value >= 1000) {
    return `${Math.round(value / 1000)} rb`;
  }
  return String(Math.round(value));
}

export default function OverviewPage() {
  const { user, isHydrated, isLoggingIn, signInDemo } = useAuth();
  const { showToast } = useToast();
  const [summary, setSummary] = React.useState<DashboardSummary | null>(null);
  const [allBatches, setAllBatches] = React.useState<BatchItem[]>([]);
  const [proposals, setProposals] = React.useState<ProposalItem[]>([]);
  const [policy, setPolicy] = React.useState<StorePolicy | null>(null);
  const [instruction, setInstruction] = React.useState(DEFAULT_INSTRUCTION);
  const [loading, setLoading] = React.useState(true);
  const [auditing, setAuditing] = React.useState(false);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [summaryData, batchData, policyData, proposalData] = await Promise.all([
        fetchDashboardSummary(),
        fetchBatches({ sort: "expiry_date_asc" }),
        fetchPolicy(),
        fetchProposals("ALL"),
      ]);
      setSummary(summaryData);
      setAllBatches(batchData.items);
      setPolicy(policyData);
      setProposals(proposalData.items);
    } catch (err) {
      showToast({
        title: "Gagal memuat dashboard",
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

  const handleRunAudit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) {
      showToast({
        title: "Login diperlukan",
        description: "Masuk sebagai Demo Manajer untuk menjalankan audit stok.",
        variant: "info",
      });
      return;
    }
    setAuditing(true);
    try {
      const result = await runAgentAudit({ instruction });
      if (result.created_proposals_count === 0) {
        showToast({
          title: "Tidak ada draf baru",
          description:
            result.scanned_count === 0
              ? "Semua batch berisiko sudah memiliki proposal di Approval center."
              : `${result.scanned_count} batch dipindai, belum ada perubahan baru.`,
          variant: "info",
        });
      } else {
        showToast({
          title: "Audit stok selesai",
          description: `${result.scanned_count} batch dipindai, ${result.created_proposals_count} draf rekomendasi siap ditinjau.`,
          variant: "success",
        });
      }
      await loadData();
    } catch (err) {
      showToast({
        title: "Audit gagal dijalankan",
        description: err instanceof Error ? err.message : "Terjadi kesalahan saat memproses audit.",
        variant: "error",
      });
    } finally {
      setAuditing(false);
    }
  };

  const handleSignIn = async () => {
    try {
      await signInDemo();
      showToast({
        title: "Berhasil masuk",
        description: "Anda sekarang dapat menjalankan audit dan menyetujui proposal.",
        variant: "success",
      });
    } catch (err) {
      showToast({
        title: "Gagal masuk",
        description: err instanceof Error ? err.message : "Server tidak merespons.",
        variant: "error",
      });
    }
  };

  const urgentBatches = React.useMemo(() => allBatches.slice(0, 6), [allBatches]);
  const warningCount =
    (summary?.critical_batches_count ?? 0) + (summary?.expiring_soon_batches_count ?? 0);
  const totalBatches = summary?.total_batches_count ?? 0;

  const expiredValue = React.useMemo(
    () =>
      allBatches
        .filter((b) => b.status === "EXPIRED" || b.status === "QUARANTINED")
        .reduce((acc, b) => acc + b.cost_price * b.qty, 0),
    [allBatches]
  );

  const nonQuarantineProposals = React.useMemo(
    () => proposals.filter((p) => p.recommended_route !== "QUARANTINE"),
    [proposals]
  );

  const safeCount = React.useMemo(
    () =>
      allBatches.filter((b) => b.status === "SAFE" || b.status === "MARKDOWN_ACTIVE").length,
    [allBatches]
  );

  const safePct = totalBatches > 0 ? Math.round((safeCount / totalBatches) * 100) : 0;

  const donutData = React.useMemo(
    () =>
      (summary?.status_distribution ?? []).filter((item) => item.count > 0),
    [summary]
  );

  const categoryChartData = React.useMemo(() => {
    const map = new Map<string, { category: string; hpp: number; jual: number; qty: number }>();
    for (const key of CATEGORY_ORDER) {
      map.set(key, {
        category: formatCategoryLabel(key),
        hpp: 0,
        jual: 0,
        qty: 0,
      });
    }
    for (const batch of allBatches) {
      const current = map.get(batch.category);
      if (current) {
        current.hpp += batch.cost_price * batch.qty;
        current.jual += batch.normal_price * batch.qty;
        current.qty += batch.qty;
      }
    }
    return Array.from(map.values());
  }, [allBatches]);

  const handlingTotals = React.useMemo(() => {
    const returnCost = nonQuarantineProposals.reduce((acc, p) => acc + p.return_cost_estimate, 0);
    const discountLoss = nonQuarantineProposals.reduce((acc, p) => acc + p.discount_margin_loss, 0);
    const returnIsCheaper = returnCost <= discountLoss;
    return [
      {
        name: "Biaya retur",
        nilai: Math.round(returnCost),
        fill: returnIsCheaper ? "#16A34A" : "#EA580C",
      },
      {
        name: "Margin diskon",
        nilai: Math.round(discountLoss),
        fill: returnIsCheaper ? "#EA580C" : "#16A34A",
      },
    ];
  }, [nonQuarantineProposals]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
            Ringkasan stok &amp; analitik FEFO
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Pantau risiko kedaluwarsa, nilai stok per kategori, dan efisiensi retur dibanding diskon.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/approvals">
            <Button variant="primary" size="sm">
              Approval center ({summary?.pending_proposals_count ?? 0})
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Button>
          </Link>
        </div>
      </div>

      {isHydrated && user && !loading && totalBatches === 0 ? (
        <Card className="border-[#bfdbfe] bg-[#EDF5FF]">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950">Belum ada data batch di akun Anda</h2>
              <p className="mt-1 text-xs text-zinc-700">
                Pilih template studi kasus siap pakai atau unggah file CSV Anda sendiri di halaman Import untuk mulai memantau stok FEFO.
              </p>
            </div>
            <Link href="/import">
              <Button variant="primary" size="sm">
                Import data sekarang
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : null}

      {isHydrated && !user ? (
        <Card className="border-[#bfdbfe] bg-[#EDF5FF]">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950">Mode baca aktif</h2>
              <p className="mt-0.5 text-xs text-zinc-700">
                Masuk sebagai demo Manajer Toko untuk menjalankan audit otomatis dan mengambil keputusan proposal.
              </p>
            </div>
            <Button variant="primary" size="sm" onClick={() => void handleSignIn()} disabled={isLoggingIn}>
              {isLoggingIn ? "Memproses..." : "Masuk sebagai demo manajer"}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-red-100 bg-red-50/70">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-red-900">
              <span>Batch expired (karantina)</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-100">
                <ShieldAlert className="h-4 w-4 text-red-600" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-3 font-mono text-2xl font-semibold tabular-nums text-red-950">
              {loading ? "-" : formatRupiah(expiredValue)}
            </div>
            <p className="mt-1 text-xs text-red-700/80">
              {summary ? `${summary.expired_batches_count} kedaluwarsa · wajib karantina` : "Memuat..."}
            </p>
          </CardContent>
        </Card>

        <Card className="border-orange-100 bg-orange-50/70">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-orange-900">
              <span>Kritis / segera habis</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-100">
                <AlertTriangle className="h-4 w-4 text-orange-600" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-3 font-mono text-2xl font-semibold tabular-nums text-orange-950">
              {loading ? "-" : `${warningCount} batch`}
            </div>
            <p className="mt-1 text-xs text-orange-700/80">
              {summary
                ? `${summary.critical_batches_count} kritis · ${summary.expiring_soon_batches_count} segera habis`
                : "Memuat..."}
            </p>
          </CardContent>
        </Card>

        <Card className="border-emerald-100 bg-emerald-50/70">
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-emerald-900">
              <span>Kerugian dicegah</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100">
                <TrendingDown className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />
              </span>
            </div>
            <div className="mt-3 font-mono text-2xl font-semibold tabular-nums text-emerald-950">
              {loading ? "-" : formatRupiah(summary?.estimated_loss_prevented ?? 0)}
            </div>
            <p className="mt-1 text-xs text-emerald-700/80">
              {summary ? `${summary.pending_proposals_count} draf menunggu tinjauan` : "Memuat..."}
            </p>
          </CardContent>
        </Card>

        <Card
          className={
            (summary?.wastage_rate_pct ?? 0) > 5
              ? "border-amber-100 bg-amber-50/70"
              : "border-blue-100 bg-[#EDF5FF]"
          }
        >
          <CardContent className="p-5">
            <div
              className={`flex items-center justify-between text-xs font-medium ${
                (summary?.wastage_rate_pct ?? 0) > 5 ? "text-amber-900" : "text-blue-900"
              }`}
            >
              <span>Wastage rate</span>
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                  (summary?.wastage_rate_pct ?? 0) > 5 ? "bg-amber-100" : "bg-blue-100"
                }`}
              >
                <CheckCircle2
                  className={`h-4 w-4 ${
                    (summary?.wastage_rate_pct ?? 0) > 5 ? "text-amber-600" : "text-[#0F62FE]"
                  }`}
                  strokeWidth={1.75}
                />
              </span>
            </div>
            <div
              className={`mt-3 font-mono text-2xl font-semibold tabular-nums ${
                (summary?.wastage_rate_pct ?? 0) > 5 ? "text-amber-950" : "text-blue-950"
              }`}
            >
              {loading ? "-" : formatPercent(summary?.wastage_rate_pct ?? 0)}
            </div>
            <p
              className={`mt-1 text-xs ${
                (summary?.wastage_rate_pct ?? 0) > 5 ? "text-amber-700/80" : "text-blue-700/80"
              }`}
            >
              {summary ? `Dari ${summary.total_batches_count} total batch aktif` : "Memuat..."}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle>Komposisi risiko batch</CardTitle>
            <CardDescription>Persentase stok berdasarkan status umur simpan FEFO.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="relative h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={64}
                    outerRadius={90}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {donutData.map((entry) => (
                      <Cell key={entry.status} fill={STATUS_COLORS[entry.status] || "#0F62FE"} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: number, name: string) => [`${value} batch`, formatBatchStatusLabel(name)]}
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #e5e7eb",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-3xl font-semibold tabular-nums text-zinc-950">
                  {loading ? "-" : `${safePct}%`}
                </span>
                <span className="text-[11px] text-zinc-500">Stok aman</span>
              </div>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[#e5e7eb] pt-3">
              {donutData.map((item) => {
                const pct = totalBatches > 0 ? Math.round((item.count / totalBatches) * 100) : 0;
                return (
                  <div key={item.status} className="flex items-center justify-between text-xs">
                    <span className="flex min-w-0 items-center gap-2 text-zinc-600">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: STATUS_COLORS[item.status] || "#0F62FE" }}
                      />
                      <span className="truncate">{formatBatchStatusLabel(item.status)}</span>
                    </span>
                    <span className="font-mono text-[11px] font-medium tabular-nums text-zinc-900">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Nilai stok per kategori</CardTitle>
              <CardDescription>Perbandingan modal (HPP) terhadap potensi harga jual normal.</CardDescription>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#64748B]" />
                HPP
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0F62FE]" />
                Harga jual
              </span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[296px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} margin={{ top: 12, right: 12, left: -8, bottom: 4 }} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
                  <XAxis
                    dataKey="category"
                    tick={{ fontSize: 11, fill: "#52525b" }}
                    axisLine={{ stroke: "#e5e7eb" }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={formatCompactRupiah}
                    tick={{ fontSize: 11, fill: "#52525b", fontFamily: "var(--font-saans-mono)" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(value: number, name: string) => [
                      formatRupiah(value),
                      name === "hpp" ? "Total HPP" : "Potensi jual",
                    ]}
                    cursor={{ fill: "#f2f4f8" }}
                    contentStyle={{
                      backgroundColor: "#ffffff",
                      border: "1px solid #e5e7eb",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="hpp" fill="#64748B" radius={[6, 6, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="jual" fill="#0F62FE" radius={[6, 6, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle>Perbandingan biaya retur vs margin diskon</CardTitle>
              <CardDescription>Akumulasi dari seluruh rekomendasi penanganan stok non-karantina.</CardDescription>
            </div>
            <span className="font-mono text-[11px] text-zinc-500">
              {nonQuarantineProposals.length} proposal non-karantina
            </span>
          </CardHeader>
          <CardContent>
            {nonQuarantineProposals.length === 0 ? (
              <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[#e5e7eb] bg-[#f7f8fa] px-4 text-center">
                <p className="text-xs font-medium text-zinc-700">Belum ada data perbandingan proposal</p>
                <p className="mt-1 text-xs text-zinc-500">
                  Jalankan audit stok otomatis di sebelah kanan untuk menghasilkan analisis retur dibanding diskon.
                </p>
              </div>
            ) : (
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={handlingTotals}
                    layout="vertical"
                    margin={{ top: 8, right: 24, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" horizontal={false} />
                    <XAxis
                      type="number"
                      tickFormatter={formatCompactRupiah}
                      tick={{ fontSize: 11, fill: "#52525b", fontFamily: "var(--font-saans-mono)" }}
                      axisLine={{ stroke: "#e5e7eb" }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={96}
                      tick={{ fontSize: 12, fill: "#18181b" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      formatter={(value: number) => [formatRupiah(value), "Total estimasi"]}
                      cursor={{ fill: "#f2f4f8" }}
                      contentStyle={{
                        backgroundColor: "#ffffff",
                        border: "1px solid #e5e7eb",
                        borderRadius: "12px",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="nilai" radius={[0, 8, 8, 0]} maxBarSize={32}>
                      {handlingTotals.map((entry) => (
                        <Cell key={entry.name} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle>Audit stok otomatis</CardTitle>
            <CardDescription>
              Tentukan fokus audit agar sistem menyiapkan draf retur atau diskon yang aman bagi margin.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={handleRunAudit} className="space-y-3">
              <Textarea
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                className="min-h-[76px] rounded-xl border-[#e5e7eb] bg-[#f7f8fa] text-xs"
                placeholder="Contoh: Prioritaskan roti dan susu yang mendekati kedaluwarsa..."
                required
              />
              <Button type="submit" variant="primary" className="w-full" disabled={auditing || !user}>
                <Play className="h-3.5 w-3.5 fill-white" strokeWidth={1.75} />
                {auditing ? "Memproses audit..." : "Jalankan audit stok"}
              </Button>
            </form>

            <div className="rounded-xl border border-[#e5e7eb] bg-[#f7f8fa] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-700">Aturan toko aktif</span>
                <Link
                  href="/inventory"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F62FE] hover:underline"
                >
                  <SlidersHorizontal className="h-3 w-3" strokeWidth={1.75} />
                  Ubah
                </Link>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-2 text-xs">
                <div>
                  <div className="text-[10px] text-zinc-500">Margin</div>
                  <div className="font-mono font-medium text-zinc-950">{policy ? `${policy.min_margin_pct}%` : "-"}</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">Diskon</div>
                  <div className="font-mono font-medium text-zinc-950">{policy ? `${policy.max_discount_pct}%` : "-"}</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">Retur</div>
                  <div className="font-mono font-medium text-zinc-950">{policy ? `${policy.return_charge_pct}%` : "-"}</div>
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">Jeda</div>
                  <div className="font-mono font-medium text-zinc-950">{policy ? `${policy.cooldown_hours}j` : "-"}</div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Antrean prioritas FEFO</CardTitle>
              <CardDescription>Batch dengan sisa umur simpan paling pendek.</CardDescription>
            </div>
            <Link href="/inventory">
              <Button variant="ghost" size="sm">
                Lihat semua
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-y border-[#e5e7eb] bg-[#f7f8fa] text-[11px] text-zinc-500">
                  <th className="px-5 py-2.5 font-medium">Produk</th>
                  <th className="px-3 py-2.5 font-medium">Batch</th>
                  <th className="px-3 py-2.5 text-right font-medium">Nilai HPP</th>
                  <th className="px-3 py-2.5 font-medium">Kedaluwarsa</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-zinc-500">
                      Memuat prioritas batch...
                    </td>
                  </tr>
                ) : urgentBatches.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-zinc-500">
                      Belum ada data batch.
                    </td>
                  </tr>
                ) : (
                  urgentBatches.map((batch) => (
                    <tr key={batch.id} className="hover:bg-[#f7f8fa]">
                      <td className="px-5 py-3">
                        <div className="font-medium text-zinc-950">{batch.product_name}</div>
                        <div className="text-[11px] text-zinc-500">{formatCategoryLabel(batch.category)}</div>
                      </td>
                      <td className="px-3 py-3 font-mono text-zinc-700">{batch.batch_code}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-zinc-900">
                        {formatRupiah(batch.cost_price * batch.qty)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-mono text-zinc-800">{formatDateShort(batch.expiry_date)}</div>
                        <div className={`text-[11px] ${batch.days_to_expiry < 0 ? "text-red-700" : "text-zinc-500"}`}>
                          {batch.days_to_expiry < 0
                            ? `Lewat ${Math.abs(batch.days_to_expiry)} hari`
                            : `${batch.days_to_expiry} hari lagi`}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <BatchStatusBadge status={batch.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Aktivitas rekomendasi</CardTitle>
              <CardDescription>Proposal terbaru dari audit stok otomatis.</CardDescription>
            </div>
            <Link href="/approvals">
              <Button variant="ghost" size="sm">
                Buka
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {nonQuarantineProposals.length === 0 ? (
              <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[#e5e7eb] bg-[#f7f8fa] px-4 text-center">
                <ClipboardList className="mb-2 h-5 w-5 text-zinc-400" strokeWidth={1.75} />
                <p className="text-xs font-medium text-zinc-700">Belum ada rekomendasi aktif</p>
                <p className="mt-1 text-xs text-zinc-500">Hasil audit akan muncul di sini untuk Anda tinjau.</p>
              </div>
            ) : (
              proposals.slice(0, 5).map((item) => {
                const badgeColor =
                  item.recommended_route === "QUARANTINE"
                    ? "bg-red-50 text-red-700"
                    : item.recommended_route === "RETURN_SUPPLIER"
                    ? "bg-[#EDF5FF] text-[#0F62FE]"
                    : "bg-emerald-50 text-emerald-700";
                return (
                  <Link
                    key={item.id}
                    href="/approvals"
                    className="flex items-start gap-3 rounded-xl border border-[#e5e7eb] p-3 transition-colors hover:bg-[#f7f8fa]"
                  >
                    <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${badgeColor}`}>
                      {item.recommended_route === "QUARANTINE" ? (
                        <AlertTriangle className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-zinc-950">{item.product_name}</span>
                        <span className="shrink-0 font-mono text-[10px] text-zinc-500">{item.batch_code}</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-zinc-600">
                        <span>{formatRouteLabel(item.recommended_route)}</span>
                        <span>{formatProposalStatusLabel(item.status)}</span>
                      </div>
                    </div>
                  </Link>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
