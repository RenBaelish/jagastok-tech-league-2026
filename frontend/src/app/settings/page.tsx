"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Info, LogOut, Save, SlidersHorizontal, Sparkles, User as UserIcon } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { fetchDashboardSummary, fetchPolicy, updatePolicy } from "@/lib/api";
import { DashboardSummary, StorePolicy } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

export default function SettingsPage() {
  const router = useRouter();
  const { user, isHydrated, signOut } = useAuth();
  const { showToast } = useToast();
  const [policy, setPolicy] = React.useState<StorePolicy | null>(null);
  const [summary, setSummary] = React.useState<DashboardSummary | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  const [minMarginPct, setMinMarginPct] = React.useState("5");
  const [maxDiscountPct, setMaxDiscountPct] = React.useState("30");
  const [returnChargePct, setReturnChargePct] = React.useState("2.5");
  const [cooldownHours, setCooldownHours] = React.useState("24");

  const loadSettings = React.useCallback(async () => {
    setLoading(true);
    try {
      const [policyRes, summaryRes] = await Promise.all([fetchPolicy(), fetchDashboardSummary()]);
      setPolicy(policyRes);
      setSummary(summaryRes);
      setMinMarginPct(String(policyRes.min_margin_pct));
      setMaxDiscountPct(String(policyRes.max_discount_pct));
      setReturnChargePct(String(policyRes.return_charge_pct));
      setCooldownHours(String(policyRes.cooldown_hours));
    } catch (err) {
      showToast({
        title: "Gagal memuat pengaturan",
        description: err instanceof Error ? err.message : "Periksa koneksi ke server API.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  React.useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSavePolicy = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) {
      showToast({
        title: "Login diperlukan",
        description: "Masuk terlebih dahulu untuk mengubah kebijakan toko.",
        variant: "info",
      });
      return;
    }
    setSaving(true);
    try {
      const updated = await updatePolicy({
        store_id: policy?.store_id || "STORE-01",
        min_margin_pct: Number(minMarginPct),
        max_discount_pct: Number(maxDiscountPct),
        return_charge_pct: Number(returnChargePct),
        cooldown_hours: Number(cooldownHours),
      });
      setPolicy(updated);
      showToast({
        title: "Kebijakan disimpan",
        description: "Aturan baru akan dipakai pada audit stok berikutnya.",
        variant: "success",
      });
    } catch (err) {
      showToast({
        title: "Gagal menyimpan kebijakan",
        description: err instanceof Error ? err.message : "Periksa kembali nilai yang diisi.",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = () => {
    signOut();
    showToast({
      title: "Sesi berakhir",
      description: "Anda telah keluar dari akun.",
      variant: "info",
    });
    router.replace("/login");
  };

  const latestAudit = summary?.latest_audit_run;
  const executionMode = latestAudit?.summary_json.execution_mode;
  const isAiActive = executionMode === "GEMINI_HELIUM";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">Pengaturan</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Kelola profil akun, batas kebijakan ekonomi toko, dan pantau status mesin evaluasi AI.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-zinc-950">
                <SlidersHorizontal className="h-4 w-4 text-[#0F62FE]" strokeWidth={1.75} />
                Kebijakan ekonomi toko
              </CardTitle>
              <CardDescription className="mt-1">
                Parameter ini dipakai langsung oleh kalkulator deterministik saat mengevaluasi opsi retur dan diskon.
              </CardDescription>
            </div>
            <span className="rounded-md bg-[#f2f4f8] px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-700">
              {policy?.store_id || "STORE-01"}
            </span>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="py-6 text-xs text-zinc-500">Memuat kebijakan toko...</div>
            ) : (
              <form onSubmit={handleSavePolicy} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-700">Margin minimum (%)</label>
                    <Input
                      type="number"
                      min={0}
                      max={99}
                      step="0.1"
                      value={minMarginPct}
                      onChange={(e) => setMinMarginPct(e.target.value)}
                      className="font-mono"
                      required
                    />
                    <p className="mt-1 text-[11px] text-zinc-500">Melindungi harga diskon agar tidak turun di bawah HPP.</p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-700">Diskon maksimum (%)</label>
                    <Input
                      type="number"
                      min={0}
                      max={90}
                      step="0.1"
                      value={maxDiscountPct}
                      onChange={(e) => setMaxDiscountPct(e.target.value)}
                      className="font-mono"
                      required
                    />
                    <p className="mt-1 text-[11px] text-zinc-500">Batas potongan harga tertinggi dari harga jual normal.</p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-700">Biaya retur supplier (%)</label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step="0.1"
                      value={returnChargePct}
                      onChange={(e) => setReturnChargePct(e.target.value)}
                      className="font-mono"
                      required
                    />
                    <p className="mt-1 text-[11px] text-zinc-500">Biaya administrasi retur per total HPP batch.</p>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-zinc-700">Jeda ubah harga (jam)</label>
                    <Input
                      type="number"
                      min={0}
                      max={720}
                      value={cooldownHours}
                      onChange={(e) => setCooldownHours(e.target.value)}
                      className="font-mono"
                      required
                    />
                    <p className="mt-1 text-[11px] text-zinc-500">Mencegah perubahan label harga yang terlalu berulang.</p>
                  </div>
                </div>

                <div className="flex justify-end border-t border-[#e5e7eb] pt-4">
                  <Button type="submit" variant="primary" disabled={saving || !user}>
                    <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {saving ? "Menyimpan..." : "Simpan kebijakan"}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        <div className="space-y-5 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-zinc-950">
                <UserIcon className="h-4 w-4 text-[#0F62FE]" strokeWidth={1.75} />
                Profil akun
              </CardTitle>
              <CardDescription>Informasi sesi pengguna yang sedang aktif.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {isHydrated && user ? (
                <>
                  <div className="space-y-2.5 rounded-xl border border-[#e5e7eb] bg-[#f7f8fa] p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Nama</span>
                      <span className="font-medium text-zinc-950">{user.name}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Email</span>
                      <span className="font-mono text-zinc-900">{user.email}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Peran</span>
                      <span className="font-medium text-zinc-950">Manajer toko</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Jenis sesi</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          user.is_demo ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {user.is_demo ? "Akun demo" : "Akun terdaftar"}
                      </span>
                    </div>
                  </div>
                  <Button variant="outline" size="sm" className="w-full" onClick={handleSignOut}>
                    <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Keluar dari akun
                  </Button>
                </>
              ) : (
                <div className="space-y-3 text-xs text-zinc-600">
                  <p>Anda belum masuk. Masuk untuk mengubah kebijakan toko dan mengambil keputusan proposal.</p>
                  <Link href="/login">
                    <Button variant="primary" size="sm" className="w-full">
                      Buka halaman masuk
                    </Button>
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-zinc-950">
                <Sparkles className="h-4 w-4 text-[#0F62FE]" strokeWidth={1.75} />
                Status mesin AI
              </CardTitle>
              <CardDescription>Ringkasan mode eksekusi dari audit terakhir.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div
                className={`flex items-start gap-2.5 rounded-xl border p-3 ${
                  isAiActive
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-blue-200 bg-[#EDF5FF] text-blue-950"
                }`}
              >
                {isAiActive ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" strokeWidth={2} />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F62FE]" strokeWidth={2} />
                )}
                <div>
                  <div className="font-semibold">
                    {latestAudit
                      ? isAiActive
                        ? "Gemini Helium aktif"
                        : "Mode fallback deterministik"
                      : "Belum ada riwayat audit"}
                  </div>
                  <p className="mt-0.5 text-[11px] opacity-85">
                    {latestAudit
                      ? isAiActive
                        ? "Tool calling AI berjalan normal pada audit terakhir."
                        : "Perhitungan tetap aman menggunakan mesin deterministik."
                      : "Jalankan audit stok di halaman Overview untuk melihat status."}
                  </p>
                </div>
              </div>

              {latestAudit ? (
                <div className="space-y-2 rounded-xl border border-[#e5e7eb] bg-[#f7f8fa] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">Model</span>
                    <span className="font-mono text-zinc-900">{latestAudit.summary_json.model || "gemini-helium"}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">Waktu audit</span>
                    <span className="font-mono text-zinc-900">{formatDateTime(latestAudit.created_at)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-500">Batch dipindai</span>
                    <span className="font-mono text-zinc-900">{latestAudit.summary_json.scanned_count ?? 0}</span>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
