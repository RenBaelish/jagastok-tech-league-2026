"use client";

import * as React from "react";
import { Barcode, Check, Edit3, FileText, Info, Printer, Search, X } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { BarcodeSvg } from "@/components/barcode-label";
import {
  formatCategoryLabel,
  formatProposalStatusLabel,
  formatRouteLabel,
  ProposalStatusBadge,
} from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { fetchProposals, submitProposalDecision } from "@/lib/api";
import { ProposalItem, RouteType } from "@/lib/types";
import { formatDateShort, formatDateTime, formatPercent, formatRupiah } from "@/lib/utils";

const STATUS_TABS = ["PENDING_APPROVAL", "APPROVED", "EDITED", "REJECTED", "ALL"] as const;

type RouteFilter = "ALL" | "RETURN_SUPPLIER" | "CLEARANCE_DISCOUNT" | "QUARANTINE";
type PrintMode = "BAP" | "BARCODE" | null;

function getApproveButtonLabel(route: RouteType): string {
  if (route === "RETURN_SUPPLIER") {
    return "Setujui retur";
  }
  if (route === "CLEARANCE_DISCOUNT") {
    return "Setujui diskon";
  }
  return "Setujui karantina";
}

function getRouteDisplayTitle(route: RouteType): string {
  if (route === "RETURN_SUPPLIER") {
    return "Retur ke supplier";
  }
  if (route === "CLEARANCE_DISCOUNT") {
    return "Diskon clearance";
  }
  return "Karantina wajib";
}

export default function ApprovalsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = React.useState<string>("PENDING_APPROVAL");
  const [routeFilter, setRouteFilter] = React.useState<RouteFilter>("ALL");
  const [urgentOnly, setUrgentOnly] = React.useState(false);
  const [categoryFilter, setCategoryFilter] = React.useState("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [allProposals, setAllProposals] = React.useState<ProposalItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);

  const [confirmApproveTarget, setConfirmApproveTarget] = React.useState<ProposalItem | null>(null);
  const [approveNote, setApproveNote] = React.useState("");

  const [rejectTarget, setRejectTarget] = React.useState<ProposalItem | null>(null);
  const [rejectNote, setRejectNote] = React.useState("");

  const [editTarget, setEditTarget] = React.useState<ProposalItem | null>(null);
  const [editRoute, setEditRoute] = React.useState<RouteType>("CLEARANCE_DISCOUNT");
  const [editPrice, setEditPrice] = React.useState("");
  const [editNote, setEditNote] = React.useState("");

  const [printTarget, setPrintTarget] = React.useState<ProposalItem | null>(null);
  const [printMode, setPrintMode] = React.useState<PrintMode>(null);

  const loadProposals = React.useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetchProposals("ALL");
      setAllProposals(response.items);
    } catch (err) {
      showToast({
        title: "Gagal memuat proposal",
        description: err instanceof Error ? err.message : "Periksa koneksi ke server API.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  React.useEffect(() => {
    void loadProposals();
  }, [loadProposals]);

  const tabCounts = React.useMemo(() => {
    const counts: Record<string, number> = {
      PENDING_APPROVAL: 0,
      APPROVED: 0,
      EDITED: 0,
      REJECTED: 0,
      ALL: allProposals.length,
    };
    for (const item of allProposals) {
      counts[item.status] = (counts[item.status] || 0) + 1;
    }
    return counts;
  }, [allProposals]);

  const proposalsInTab = React.useMemo(() => {
    if (activeTab === "ALL") {
      return allProposals;
    }
    return allProposals.filter((item) => item.status === activeTab);
  }, [allProposals, activeTab]);

  const urgentCount = React.useMemo(
    () =>
      proposalsInTab.filter((item) => item.days_to_expiry <= 3 || item.recommended_route === "QUARANTINE").length,
    [proposalsInTab]
  );

  const filteredProposals = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return [...proposalsInTab]
      .filter((item) => {
        if (routeFilter !== "ALL" && item.recommended_route !== routeFilter) {
          return false;
        }
        if (urgentOnly && !(item.days_to_expiry <= 3 || item.recommended_route === "QUARANTINE")) {
          return false;
        }
        if (categoryFilter !== "ALL" && item.category !== categoryFilter) {
          return false;
        }
        if (query) {
          const haystack = `${item.product_name} ${item.sku} ${item.batch_code}`.toLowerCase();
          if (!haystack.includes(query)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => a.days_to_expiry - b.days_to_expiry);
  }, [proposalsInTab, routeFilter, urgentOnly, categoryFilter, searchQuery]);

  const handleConfirmApprove = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!confirmApproveTarget) {
      return;
    }
    setSubmitting(true);
    try {
      await submitProposalDecision(confirmApproveTarget.id, {
        decision: "APPROVE",
        manager_note: approveNote.trim() || "Disetujui sesuai rekomendasi sistem.",
      });
      setConfirmApproveTarget(null);
      setApproveNote("");
      showToast({
        title: "Proposal disetujui",
        description: `${confirmApproveTarget.batch_code} telah diperbarui dan tercatat di log eksekusi.`,
        variant: "success",
      });
      await loadProposals();
    } catch (err) {
      showToast({
        title: "Gagal menyetujui proposal",
        description: err instanceof Error ? err.message : "Periksa koneksi backend dan coba lagi.",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReject = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!rejectTarget || !rejectNote.trim()) {
      return;
    }
    setSubmitting(true);
    try {
      await submitProposalDecision(rejectTarget.id, {
        decision: "REJECT",
        manager_note: rejectNote.trim(),
      });
      setRejectTarget(null);
      setRejectNote("");
      showToast({
        title: "Proposal ditolak",
        description: `Penolakan ${rejectTarget.batch_code} beserta alasan telah dicatat.`,
        variant: "info",
      });
      await loadProposals();
    } catch (err) {
      showToast({
        title: "Gagal menolak proposal",
        description: err instanceof Error ? err.message : "Pastikan alasan penolakan diisi.",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (proposal: ProposalItem) => {
    setEditTarget(proposal);
    setEditRoute(proposal.recommended_route);
    setEditPrice(String(proposal.proposed_price));
    setEditNote(proposal.manager_note || "");
  };

  const handleEditSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editTarget) {
      return;
    }
    setSubmitting(true);
    try {
      await submitProposalDecision(editTarget.id, {
        decision: "EDIT",
        override_route: editRoute,
        override_price: Number(editPrice),
        manager_note: editNote.trim() || "Disesuaikan oleh manajer toko.",
      });
      setEditTarget(null);
      showToast({
        title: "Keputusan diperbarui",
        description: `Perubahan pada ${editTarget.batch_code} telah disimpan.`,
        variant: "success",
      });
      await loadProposals();
    } catch (err) {
      showToast({
        title: "Gagal mengubah proposal",
        description: err instanceof Error ? err.message : "Periksa harga atau rute yang dipilih.",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const triggerPrint = (proposal: ProposalItem, mode: PrintMode) => {
    setPrintTarget(proposal);
    setPrintMode(mode);
    window.setTimeout(() => {
      window.print();
    }, 150);
  };

  return (
    <>
      <div className="space-y-5 print:hidden">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
            Antrean persetujuan likuidasi
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Tinjau rekomendasi penanganan batch mendekati kedaluwarsa dan tentukan persetujuan.
          </p>
        </div>

        <div className="space-y-4">
          <div className="flex items-center gap-1 overflow-x-auto border-b border-[#e5e7eb]">
            {STATUS_TABS.map((tab) => {
              const active = activeTab === tab;
              const label = tab === "ALL" ? "Semua" : formatProposalStatusLabel(tab);
              const count = tabCounts[tab] || 0;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors sm:px-4 sm:text-sm ${
                    active
                      ? "border-[#0F62FE] text-[#0F62FE]"
                      : "border-transparent text-zinc-500 hover:text-zinc-900"
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums ${
                      active ? "bg-[#EDF5FF] text-[#0F62FE]" : "bg-zinc-100 text-zinc-600"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#e5e7eb] bg-[#f2f4f8] p-1">
              <span className="px-2 text-xs text-zinc-500">Rute:</span>
              {(
                [
                  { id: "ALL", label: "Semua" },
                  { id: "RETURN_SUPPLIER", label: "Retur" },
                  { id: "CLEARANCE_DISCOUNT", label: "Diskon" },
                  { id: "QUARANTINE", label: "Karantina" },
                ] as { id: RouteFilter; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRouteFilter(item.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    routeFilter === item.id
                      ? "bg-white text-zinc-950 shadow-sm"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="hidden h-6 w-px bg-[#e5e7eb] xl:block" />

            <button
              type="button"
              onClick={() => setUrgentOnly((prev) => !prev)}
              className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-medium transition-colors ${
                urgentOnly
                  ? "border-red-600 bg-red-600 text-white hover:bg-red-700"
                  : "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
              }`}
            >
              <span>Hanya mendesak</span>
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                  urgentOnly ? "bg-white/20 text-white" : "bg-red-100 text-red-700"
                }`}
              >
                {urgentCount}
              </span>
            </button>

            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                strokeWidth={1.75}
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari produk, SKU, batch..."
                className="h-10 w-full rounded-xl bg-white pl-10 text-xs"
              />
            </div>

            <Select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 w-full rounded-xl bg-white text-xs sm:w-44"
            >
              <option value="ALL">Semua kategori</option>
              <option value="BAKERY">Bakery</option>
              <option value="DAIRY">Dairy</option>
              <option value="PACKAGED">Packaged</option>
              <option value="LONG_SHELF">Long shelf</option>
            </Select>
          </div>
        </div>

        <div className="space-y-4">
          {loading ? (
            <Card>
              <CardContent className="py-10 text-center text-xs text-zinc-500">Memuat proposal...</CardContent>
            </Card>
          ) : filteredProposals.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-xs text-zinc-500">
                Tidak ada proposal yang cocok dengan filter saat ini.
              </CardContent>
            </Card>
          ) : (
            filteredProposals.map((proposal) => {
              const isPending = proposal.status === "PENDING_APPROVAL";
              const isApproved = proposal.status === "APPROVED" || proposal.status === "EDITED";
              const isReturnRoute = proposal.recommended_route === "RETURN_SUPPLIER";
              const isDiscountRoute = proposal.recommended_route === "CLEARANCE_DISCOUNT";
              const isQuarantine = proposal.recommended_route === "QUARANTINE";
              const isNonReturnable = !isQuarantine && proposal.return_cost_estimate === 0 && isDiscountRoute;
              const savingDiff =
                isReturnRoute && proposal.discount_margin_loss > proposal.return_cost_estimate
                  ? proposal.discount_margin_loss - proposal.return_cost_estimate
                  : 0;

              return (
                <Card key={proposal.id}>
                  <CardHeader className="flex-col justify-between gap-4 border-b border-[#e5e7eb] pb-4 sm:flex-row sm:items-start">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base font-semibold text-zinc-950">
                          {proposal.product_name}
                        </CardTitle>
                        <ProposalStatusBadge status={proposal.status} />
                        {proposal.in_cooldown ? (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                            Cooldown aktif
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                        <span className="rounded-md bg-[#f2f4f8] px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-800">
                          {proposal.batch_code}
                        </span>
                        <span>
                          SKU: <span className="font-mono font-medium text-zinc-800">{proposal.sku}</span>
                        </span>
                        <span>
                          Kategori: <span className="font-medium text-zinc-800">{formatCategoryLabel(proposal.category)}</span>
                        </span>
                      </div>
                    </div>

                    <div className="text-left sm:text-right">
                      <div className="text-[11px] text-zinc-500">Rekomendasi sistem</div>
                      <div
                        className={`mt-0.5 text-base font-semibold ${
                          isQuarantine
                            ? "text-red-700"
                            : isReturnRoute
                            ? "text-emerald-700"
                            : "text-[#0F62FE]"
                        }`}
                      >
                        {getRouteDisplayTitle(proposal.recommended_route)}
                      </div>
                      {savingDiff > 0 ? (
                        <span className="mt-1 inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                          Hemat {formatRupiah(savingDiff)} dibanding diskon
                        </span>
                      ) : isDiscountRoute ? (
                        <span className="mt-1 inline-flex rounded-full border border-blue-200 bg-[#EDF5FF] px-2.5 py-0.5 text-[11px] font-medium text-[#0F62FE]">
                          Diskon {formatPercent(proposal.proposed_discount_pct)} · {formatRupiah(proposal.proposed_price)}
                        </span>
                      ) : isQuarantine ? (
                        <span className="mt-1 inline-flex rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-700">
                          Tidak layak jual
                        </span>
                      ) : null}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4 pt-4">
                    <div className="grid grid-cols-2 gap-4 rounded-xl border border-[#e5e7eb] bg-[#f7f8fa] px-4 py-3 sm:grid-cols-4">
                      <div>
                        <div className="text-[11px] text-zinc-500">Jumlah stok</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-zinc-950">
                          {proposal.qty} unit
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500">Kedaluwarsa</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-sm font-semibold text-zinc-950">
                            {formatDateShort(proposal.expiry_date)}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              proposal.days_to_expiry < 0
                                ? "bg-red-100 text-red-700"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {proposal.days_to_expiry < 0
                              ? `Lewat ${Math.abs(proposal.days_to_expiry)} hari`
                              : `${proposal.days_to_expiry} hari lagi`}
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500">HPP per unit</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-zinc-950">
                          {formatRupiah(proposal.cost_price)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-zinc-500">Harga jual normal</div>
                        <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-zinc-950">
                          {formatRupiah(proposal.normal_price)}
                        </div>
                      </div>
                    </div>

                    {isQuarantine ? (
                      <div className="rounded-xl border border-red-200 bg-red-50/70 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-red-900">Karantina wajib</span>
                          <span className="rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-red-700">
                            Tidak dapat diretur
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-red-800">
                          Produk telah melewati tanggal kedaluwarsa sehingga wajib ditarik dari area penjualan dan tidak boleh didiskon maupun diretur.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="text-xs font-medium text-zinc-800">Perbandingan opsi penanganan</div>
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div
                            className={`flex items-start justify-between gap-3 rounded-xl border p-4 ${
                              isReturnRoute
                                ? "border-emerald-300 bg-emerald-50/40"
                                : "border-[#e5e7eb] bg-white"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-zinc-950">Opsi 1: Retur supplier</span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                    isReturnRoute
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-zinc-100 text-zinc-600"
                                  }`}
                                >
                                  {isReturnRoute ? "Direkomendasikan" : isNonReturnable ? "Tidak tersedia" : "Pembanding"}
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-zinc-600">
                                {isNonReturnable
                                  ? "Produk beli putus atau segar sehingga tidak memiliki fasilitas retur ke supplier."
                                  : `Mengembalikan ${proposal.qty} unit ke supplier untuk menjaga margin kotor toko.`}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="text-[11px] text-zinc-500">Biaya retur</div>
                              <div
                                className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                                  isReturnRoute ? "text-emerald-700" : "text-zinc-500"
                                }`}
                              >
                                {isNonReturnable ? "-" : formatRupiah(proposal.return_cost_estimate)}
                              </div>
                            </div>
                          </div>

                          <div
                            className={`flex items-start justify-between gap-3 rounded-xl border p-4 ${
                              isDiscountRoute
                                ? "border-blue-300 bg-[#EDF5FF]/60"
                                : "border-[#e5e7eb] bg-white"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-zinc-950">
                                  Opsi 2: Diskon {proposal.proposed_discount_pct.toFixed(0)}%
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                    isDiscountRoute
                                      ? "bg-blue-100 text-[#0F62FE]"
                                      : "bg-zinc-100 text-zinc-600"
                                  }`}
                                >
                                  {isDiscountRoute ? "Direkomendasikan" : "Pembanding"}
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-zinc-600">
                                Harga jual <span className="font-mono">{formatRupiah(proposal.proposed_price)}</span>{" "}
                                (batas aman <span className="font-mono">{formatRupiah(proposal.p_min)}</span>).
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="text-[11px] text-zinc-500">Rugi margin</div>
                              <div
                                className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
                                  isReturnRoute ? "text-red-700" : "text-[#0F62FE]"
                                }`}
                              >
                                {formatRupiah(proposal.discount_margin_loss)}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex items-start gap-2 text-xs leading-relaxed text-zinc-700">
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F62FE]" strokeWidth={1.75} />
                      <p>
                        <span className="font-semibold text-zinc-950">Alasan:</span> {proposal.rationale}
                      </p>
                    </div>

                    {proposal.manager_note ? (
                      <div className="rounded-xl border border-[#e5e7eb] bg-[#f7f8fa] px-3.5 py-2.5 text-xs text-zinc-600">
                        <span className="font-medium text-zinc-950">Catatan manajer:</span> {proposal.manager_note}
                      </div>
                    ) : null}

                    <div className="flex flex-col justify-between gap-3 border-t border-[#e5e7eb] pt-3.5 sm:flex-row sm:items-center">
                      <div className="text-xs text-zinc-500">
                        {proposal.decided_at
                          ? `Diputuskan: ${formatDateTime(proposal.decided_at)}`
                          : "Keputusan manajer diperlukan untuk memproses batch ini."}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isPending ? (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              className="border-red-200 bg-white text-red-700 hover:bg-red-50 hover:text-red-800"
                              onClick={() => {
                                setRejectTarget(proposal);
                                setRejectNote("");
                              }}
                              disabled={!user || submitting}
                            >
                              <X className="h-3.5 w-3.5" strokeWidth={2} />
                              Tolak
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openEditModal(proposal)}
                              disabled={!user || submitting}
                            >
                              <Edit3 className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Pilih opsi lain
                            </Button>
                            <Button
                              size="sm"
                              className="border border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
                              onClick={() => {
                                setConfirmApproveTarget(proposal);
                                setApproveNote("");
                              }}
                              disabled={!user || submitting}
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={2} />
                              {getApproveButtonLabel(proposal.recommended_route)}
                            </Button>
                          </>
                        ) : null}
                        {isApproved ? (
                          <>
                            <Button variant="outline" size="sm" onClick={() => triggerPrint(proposal, "BAP")}>
                              <FileText className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Cetak BAP retur
                            </Button>
                            <Button variant="outline" size="sm" onClick={() => triggerPrint(proposal, "BARCODE")}>
                              <Barcode className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Label Code-128
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {confirmApproveTarget ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4 print:hidden">
          <div className="fixed inset-0" onClick={() => setConfirmApproveTarget(null)} />
          <Card className="relative z-10 w-full max-w-md border-[#e5e7eb] bg-white shadow-xl">
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle>Konfirmasi persetujuan</CardTitle>
                <CardDescription className="mt-1">
                  Periksa kesimpulan tindakan sebelum disimpan ke database.
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setConfirmApproveTarget(null)}>
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleConfirmApprove} className="space-y-4">
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-800/80">Produk</span>
                    <span className="font-semibold text-emerald-950">{confirmApproveTarget.product_name}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-800/80">Kode batch</span>
                    <span className="font-mono font-medium text-emerald-950">{confirmApproveTarget.batch_code}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-800/80">Jumlah stok</span>
                    <span className="font-mono font-medium text-emerald-950">{confirmApproveTarget.qty} unit</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-emerald-800/80">Rute final</span>
                    <span className="font-semibold text-emerald-950">
                      {formatRouteLabel(confirmApproveTarget.recommended_route)}
                    </span>
                  </div>
                  {confirmApproveTarget.recommended_route === "RETURN_SUPPLIER" ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-emerald-800/80">Estimasi biaya retur</span>
                      <span className="font-mono font-semibold text-emerald-950">
                        {formatRupiah(confirmApproveTarget.return_cost_estimate)}
                      </span>
                    </div>
                  ) : confirmApproveTarget.recommended_route === "CLEARANCE_DISCOUNT" ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-emerald-800/80">Harga diskon final</span>
                      <span className="font-mono font-semibold text-emerald-950">
                        {formatRupiah(confirmApproveTarget.proposed_price)}
                      </span>
                    </div>
                  ) : null}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Catatan manajer (opsional)</label>
                  <Textarea
                    value={approveNote}
                    onChange={(e) => setApproveNote(e.target.value)}
                    placeholder="Tambahkan catatan persetujuan bila diperlukan..."
                    className="min-h-[68px]"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <Button variant="outline" onClick={() => setConfirmApproveTarget(null)}>
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="border border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" strokeWidth={2} />
                    {submitting ? "Memproses..." : "Konfirmasi setujui"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {editTarget ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4 print:hidden">
          <div className="fixed inset-0" onClick={() => setEditTarget(null)} />
          <Card className="relative z-10 w-full max-w-md border-[#e5e7eb] bg-white shadow-xl">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Pilih opsi lain</CardTitle>
                <CardDescription className="font-mono text-[11px]">{editTarget.batch_code}</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditTarget(null)}>
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleEditSubmit} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Rute keputusan</label>
                  <Select value={editRoute} onChange={(e) => setEditRoute(e.target.value as RouteType)}>
                    <option value="RETURN_SUPPLIER">{formatRouteLabel("RETURN_SUPPLIER")}</option>
                    <option value="CLEARANCE_DISCOUNT">{formatRouteLabel("CLEARANCE_DISCOUNT")}</option>
                    <option value="QUARANTINE">{formatRouteLabel("QUARANTINE")}</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Harga usulan (batas aman {formatRupiah(editTarget.p_min)})
                  </label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Catatan manajer</label>
                  <Textarea
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="Alasan penyesuaian harga atau rute..."
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setEditTarget(null)}>
                    Batal
                  </Button>
                  <Button type="submit" variant="primary" disabled={submitting}>
                    {submitting ? "Menyimpan..." : "Simpan perubahan"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {rejectTarget ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4 print:hidden">
          <div className="fixed inset-0" onClick={() => setRejectTarget(null)} />
          <Card className="relative z-10 w-full max-w-md border-[#e5e7eb] bg-white shadow-xl">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Tolak proposal</CardTitle>
                <CardDescription className="font-mono text-[11px]">{rejectTarget.batch_code}</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setRejectTarget(null)}>
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleConfirmReject} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Alasan penolakan (wajib)</label>
                  <Textarea
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    placeholder="Jelaskan alasan penolakan rekomendasi ini..."
                    required
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setRejectTarget(null)}>
                    Batal
                  </Button>
                  <Button type="submit" variant="destructive" disabled={submitting || !rejectNote.trim()}>
                    {submitting ? "Memproses..." : "Konfirmasi tolak"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {printTarget && printMode ? (
        <div id="jagastok-print-area" className="hidden print:block">
          {printMode === "BAP" ? (
            <div className="mx-auto max-w-2xl border border-zinc-900 p-8 text-zinc-950">
              <div className="flex items-start justify-between border-b border-zinc-900 pb-4">
                <div>
                  <h2 className="text-xl font-semibold">Berita Acara Penarikan / Retur Barang</h2>
                  <p className="font-mono text-xs text-zinc-600">JagaStok · STORE-01</p>
                </div>
                <div className="text-right font-mono text-xs">
                  <div>No: BAP-{printTarget.batch_code}</div>
                  <div>Tanggal: {formatDateTime(printTarget.decided_at)}</div>
                </div>
              </div>
              <div className="mt-6 grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-zinc-500">Produk</div>
                  <div className="font-semibold">{printTarget.product_name}</div>
                  <div className="font-mono">{printTarget.sku}</div>
                </div>
                <div>
                  <div className="text-zinc-500">Kode batch</div>
                  <div className="font-mono font-semibold">{printTarget.batch_code}</div>
                  <div className="font-mono">Exp: {formatDateShort(printTarget.expiry_date)}</div>
                </div>
                <div>
                  <div className="text-zinc-500">Kuantitas</div>
                  <div className="font-mono font-semibold">{printTarget.qty} unit</div>
                </div>
                <div>
                  <div className="text-zinc-500">Rute keputusan</div>
                  <div className="font-semibold">{formatRouteLabel(printTarget.recommended_route)}</div>
                </div>
              </div>
              <div className="mt-6 border-t border-zinc-200 pt-4 text-xs">
                <div className="text-zinc-500">Estimasi biaya retur / catatan</div>
                <div className="mt-1 font-mono">{formatRupiah(printTarget.return_cost_estimate)}</div>
                <p className="mt-2">{printTarget.manager_note || printTarget.rationale}</p>
              </div>
              <div className="mt-12 grid grid-cols-2 gap-8 text-center text-xs">
                <div>
                  <div className="mb-14 text-zinc-500">Manajer toko</div>
                  <div className="border-t border-zinc-900 pt-1 font-medium">{user?.name || "Manajer toko"}</div>
                </div>
                <div>
                  <div className="mb-14 text-zinc-500">Pihak supplier / penerima</div>
                  <div className="border-t border-zinc-900 pt-1 font-medium">Tanda tangan &amp; stempel</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-md border border-zinc-900 p-6 text-center text-zinc-950">
              <div className="text-xs text-zinc-500">JagaStok · Label Code-128</div>
              <div className="mt-2 text-base font-semibold">{printTarget.product_name}</div>
              <div className="mt-1 font-mono text-xs text-zinc-600">
                {printTarget.sku} · Exp {formatDateShort(printTarget.expiry_date)}
              </div>
              <div className="mt-4 flex justify-center">
                <BarcodeSvg value={printTarget.batch_code} />
              </div>
              <div className="mt-2 font-mono text-lg font-semibold">
                {printTarget.recommended_route === "CLEARANCE_DISCOUNT"
                  ? formatRupiah(printTarget.proposed_price)
                  : formatRouteLabel(printTarget.recommended_route)}
              </div>
              <div className="mt-2 inline-flex items-center gap-1 text-[11px] text-zinc-500">
                <Printer className="h-3 w-3" strokeWidth={1.75} />
                Status: {formatProposalStatusLabel(printTarget.status)}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}
