"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Boxes,
  ChevronDown,
  ClipboardCheck,
  Database,
  Home,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RotateCcw,
  Search,
  Settings,
  Upload,
  X,
} from "lucide-react";
import logoOnly from "@/app/public/logo-only.png";
import logoText from "@/app/public/logo-text.png";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { fetchDashboardSummary, resetDemoDataset, runAgentAudit } from "@/lib/api";
import { DashboardSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: Home },
  { href: "/raw-data", label: "Data mentah", icon: Database },
  { href: "/inventory", label: "Stok batch", icon: Boxes },
  { href: "/import", label: "Import CSV", icon: Upload },
  { href: "/approvals", label: "Approval center", icon: ClipboardCheck },
  { href: "/settings", label: "Pengaturan", icon: Settings },
];

const PAGE_LABELS: Record<string, string> = {
  "/": "Overview",
  "/raw-data": "Data mentah",
  "/inventory": "Stok batch FEFO",
  "/import": "Import data CSV",
  "/approvals": "Approval center",
  "/notifications": "Notifikasi & log",
  "/settings": "Pengaturan",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "JS";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isHydrated, isLoggingIn, signInDemo, signOut } = useAuth();
  const { showToast } = useToast();
  const [expanded, setExpanded] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [showDemoModal, setShowDemoModal] = React.useState(false);
  const [showLogoutModal, setShowLogoutModal] = React.useState(false);
  const [showAuditModal, setShowAuditModal] = React.useState(false);
  const [auditSummary, setAuditSummary] = React.useState<DashboardSummary | null>(null);
  const [auditInstruction, setAuditInstruction] = React.useState(
    "Prioritaskan batch kritis dan kedaluwarsa minggu ini sambil menjaga batas margin minimum toko."
  );
  const [loadingAuditSummary, setLoadingAuditSummary] = React.useState(false);
  const [runningAudit, setRunningAudit] = React.useState(false);
  const [auditProgress, setAuditProgress] = React.useState(0);
  const [resettingDemo, setResettingDemo] = React.useState(false);
  const currentLabel = PAGE_LABELS[pathname] || "JagaStok";

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  if (pathname === "/login") {
    return <>{children}</>;
  }

  const isDemoUser = Boolean(user?.is_demo);

  const handleDemoLogin = async () => {
    try {
      await signInDemo();
      showToast({
        title: "Berhasil masuk",
        description: "Sesi demo Manajer Toko aktif.",
        variant: "success",
      });
    } catch (err) {
      showToast({
        title: "Gagal masuk",
        description: err instanceof Error ? err.message : "Tidak dapat terhubung ke server.",
        variant: "error",
      });
    }
  };

  const handleSignOut = () => {
    setShowDemoModal(false);
    setShowLogoutModal(false);
    signOut();
    showToast({
      title: "Sesi berakhir",
      description: "Anda keluar dari akun Manajer Toko.",
      variant: "info",
    });
    router.replace("/login");
  };

  const openAuditModal = async () => {
    setShowAuditModal(true);
    setLoadingAuditSummary(true);
    try {
      const data = await fetchDashboardSummary();
      setAuditSummary(data);
    } catch {
      setAuditSummary(null);
    } finally {
      setLoadingAuditSummary(false);
    }
  };

  const handleGlobalAudit = async (event: React.FormEvent) => {
    event.preventDefault();
    setRunningAudit(true);
    setAuditProgress(14);
    const timer = window.setInterval(() => {
      setAuditProgress((prev) => {
        if (prev < 40) {
          return prev + 9;
        }
        if (prev < 72) {
          return prev + 6;
        }
        if (prev < 92) {
          return prev + 2;
        }
        return prev;
      });
    }, 650);
    try {
      const result = await runAgentAudit({ instruction: auditInstruction.trim() });
      window.clearInterval(timer);
      setAuditProgress(100);
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      setShowAuditModal(false);
      setAuditProgress(0);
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
          description: `${result.scanned_count} batch dipindai, ${result.created_proposals_count} draf baru siap ditinjau.`,
          variant: "success",
        });
      }
      router.push("/approvals");
    } catch (err) {
      window.clearInterval(timer);
      setAuditProgress(0);
      showToast({
        title: "Audit gagal dijalankan",
        description: err instanceof Error ? err.message : "Periksa koneksi backend.",
        variant: "error",
      });
    } finally {
      window.clearInterval(timer);
      setRunningAudit(false);
    }
  };

  const handleResetDemo = async () => {
    setResettingDemo(true);
    try {
      const result = await resetDemoDataset();
      setShowDemoModal(false);
      showToast({
        title: "Data demo direset",
        description: `${result.products_seeded} produk dan ${result.batches_seeded} batch dikembalikan ke awal.`,
        variant: "success",
      });
      window.setTimeout(() => {
        window.location.reload();
      }, 600);
    } catch (err) {
      showToast({
        title: "Gagal mereset data demo",
        description: err instanceof Error ? err.message : "Terjadi kesalahan saat reset.",
        variant: "error",
      });
    } finally {
      setResettingDemo(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-zinc-950">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden flex-col justify-between border-r border-[#e5e7eb] bg-white py-4 transition-all duration-200 md:flex print:hidden",
          expanded ? "w-56 px-3" : "w-16 items-center px-2"
        )}
      >
        <div className={cn("flex flex-col gap-4", expanded ? "w-full" : "items-center")}>
          {expanded ? (
            <div className="flex items-center justify-between gap-2 px-1">
              <Link href="/" aria-label="JagaStok" className="flex min-w-0 items-center py-1">
                <Image
                  src={logoText}
                  alt="JagaStok"
                  width={112}
                  height={28}
                  className="h-6 w-auto object-contain"
                  priority
                />
              </Link>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Tutup sidebar"
                title="Tutup sidebar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-zinc-500 transition-colors hover:bg-[#f2f4f8] hover:text-zinc-950"
              >
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-label="Buka sidebar"
              title="Buka sidebar"
              className="group relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors hover:bg-[#EDF5FF]"
            >
              <Image
                src={logoOnly}
                alt="JagaStok"
                width={28}
                height={28}
                className="h-7 w-7 object-contain transition-opacity duration-150 group-hover:opacity-0"
                priority
              />
              <PanelLeftOpen
                className="absolute h-4 w-4 text-[#0F62FE] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                strokeWidth={2}
              />
            </button>
          )}

          <Link
            href="/inventory"
            aria-label="Cari batch"
            className={cn(
              "flex h-9 items-center gap-2.5 rounded-xl text-zinc-500 transition-colors hover:bg-[#f2f4f8] hover:text-zinc-950",
              expanded ? "w-full px-3 text-xs font-medium" : "w-9 justify-center"
            )}
          >
            <Search className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
            {expanded ? <span>Cari batch</span> : null}
          </Link>

          <nav className={cn("flex flex-col gap-1.5", expanded ? "w-full" : "items-center")}>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  aria-label={item.label}
                  className={cn(
                    "flex h-10 items-center gap-3 rounded-xl transition-colors",
                    expanded ? "w-full px-3 text-xs font-medium" : "w-10 justify-center",
                    active
                      ? "bg-[#EDF5FF] text-[#0F62FE]"
                      : "text-zinc-500 hover:bg-[#f2f4f8] hover:text-zinc-950"
                  )}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
                  {expanded ? <span className="truncate">{item.label}</span> : null}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className={cn("flex flex-col gap-2.5", expanded ? "w-full" : "items-center")}>
          <Link
            href="/notifications"
            title="Notifikasi & log"
            aria-label="Notifikasi & log"
            className={cn(
              "flex h-9 items-center gap-3 rounded-xl text-zinc-500 transition-colors hover:bg-[#f2f4f8] hover:text-zinc-950",
              expanded ? "w-full px-3 text-xs font-medium" : "w-9 justify-center"
            )}
          >
            <Bell className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
            {expanded ? <span>Notifikasi</span> : null}
          </Link>

          {isHydrated && user ? (
            <button
              type="button"
              onClick={() => setShowLogoutModal(true)}
              title={`Akun (${user.name})`}
              className={cn(
                "flex items-center gap-2.5 rounded-xl transition-colors hover:bg-[#f2f4f8]",
                expanded ? "w-full p-2 text-left" : "h-9 w-9 justify-center"
              )}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0F62FE] font-mono text-[11px] font-semibold text-white">
                {getInitials(user.name)}
              </span>
              {expanded ? (
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="truncate text-xs font-medium text-zinc-950">{user.name}</div>
                  <div className="truncate text-[10px] text-zinc-500">Manajer toko</div>
                </div>
              ) : null}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleDemoLogin()}
              title="Masuk Demo Manajer"
              className={cn(
                "flex items-center gap-2.5 rounded-xl transition-colors hover:bg-[#f2f4f8]",
                expanded ? "w-full p-2 text-left" : "h-9 w-9 justify-center"
              )}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#e5e7eb] bg-[#f7f8fa] font-mono text-[10px] font-semibold text-zinc-700">
                JS
              </span>
              {expanded ? <span className="text-xs font-medium text-zinc-700">Masuk demo</span> : null}
            </button>
          )}
        </div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-[60] flex md:hidden print:hidden">
          <div className="fixed inset-0 bg-black/35" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex h-full w-64 flex-col justify-between border-r border-[#e5e7eb] bg-white p-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Link href="/" className="flex items-center py-1">
                  <Image
                    src={logoText}
                    alt="JagaStok"
                    width={112}
                    height={28}
                    className="h-6 w-auto object-contain"
                    priority
                  />
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Tutup menu"
                  className="flex h-8 w-8 items-center justify-center rounded-xl text-zinc-500 hover:bg-[#f2f4f8] hover:text-zinc-950"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </div>

              <nav className="flex flex-col gap-1.5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                        active ? "bg-[#EDF5FF] text-[#0F62FE]" : "text-zinc-600 hover:bg-[#f2f4f8] hover:text-zinc-950"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </div>

            <div className="border-t border-[#e5e7eb] pt-3">
              {isHydrated && user ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0F62FE] font-mono text-[11px] font-semibold text-white">
                      {getInitials(user.name)}
                    </span>
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-xs font-medium text-zinc-950">{user.name}</div>
                      <div className="text-[10px] text-zinc-500">Manajer toko</div>
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setShowLogoutModal(true)} aria-label="Keluar">
                    <LogOut className="h-4 w-4" strokeWidth={1.75} />
                  </Button>
                </div>
              ) : (
                <Button variant="primary" size="sm" className="w-full" onClick={() => void handleDemoLogin()} disabled={isLoggingIn}>
                  {isLoggingIn ? "Memproses..." : "Masuk demo"}
                </Button>
              )}
            </div>
          </aside>
        </div>
      ) : null}

      <div
        className={cn(
          "flex min-h-screen flex-col transition-all duration-200",
          expanded ? "md:pl-56" : "md:pl-16"
        )}
      >
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#e5e7eb] bg-white/95 px-4 backdrop-blur-sm sm:px-8 print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#e5e7eb] bg-white text-zinc-700 hover:bg-[#f2f4f8] md:hidden"
            >
              <Menu className="h-4 w-4" strokeWidth={1.75} />
            </button>
            <span className="text-sm font-medium text-zinc-800">{currentLabel}</span>
          </div>

          <div className="flex items-center gap-2">
            {!isHydrated ? null : user ? (
              <>
                {isDemoUser ? (
                  <button
                    type="button"
                    onClick={() => setShowDemoModal(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100"
                  >
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    <span>Mode demo</span>
                    <ChevronDown className="h-3.5 w-3.5 text-amber-700" strokeWidth={1.75} />
                  </button>
                ) : null}
                <Button variant="primary" size="sm" className="h-9 px-4" onClick={() => void openAuditModal()}>
                  <Play className="h-3 w-3 fill-white" strokeWidth={1.75} />
                  Jalankan audit
                </Button>
                <Link href="/inventory" className="hidden sm:inline-flex">
                  <Button variant="outline" size="sm" className="h-9 px-4">
                    <Boxes className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Stok FEFO
                  </Button>
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className="hidden sm:inline-flex">
                  <Button variant="outline" size="sm" className="h-9 px-4">
                    Masuk
                  </Button>
                </Link>
                <Button variant="primary" size="sm" className="h-9 px-4" onClick={() => void handleDemoLogin()} disabled={isLoggingIn}>
                  <Play className="h-3 w-3 fill-white" strokeWidth={1.75} />
                  {isLoggingIn ? "Memproses..." : "Masuk demo"}
                </Button>
              </>
            )}
          </div>
        </header>

        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>

      {showAuditModal ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 p-4 print:hidden">
          <div className="fixed inset-0" onClick={() => setShowAuditModal(false)} />
          <Card className="relative z-10 w-full max-w-md border-[#e5e7eb] bg-white shadow-xl">
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle>Konfirmasi jalankan audit</CardTitle>
                <CardDescription className="mt-1">
                  Tinjau jumlah data yang akan dipindai sebelum memulai evaluasi.
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowAuditModal(false)} aria-label="Tutup">
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </CardHeader>
            <CardContent>
              {runningAudit ? (
                <div className="space-y-4 py-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-800">
                      {auditProgress < 35
                        ? "Memindai kebijakan toko & batch FEFO..."
                        : auditProgress < 65
                        ? "Menghitung margin aman, biaya retur & diskon..."
                        : auditProgress < 92
                        ? "Menjalankan evaluasi agen AI Gemini Helium..."
                        : "Menyusun draf rekomendasi ke Approval center..."}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#0F62FE]">
                      {auditProgress}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EDF5FF]">
                    <div
                      className="h-full rounded-full bg-[#0F62FE] transition-all duration-500 ease-out"
                      style={{ width: `${auditProgress}%` }}
                    />
                  </div>
                  <div className="space-y-1.5 rounded-xl border border-[#e5e7eb] bg-[#f7f8fa] p-3 text-xs">
                    <div className={auditProgress >= 14 ? "font-medium text-zinc-950" : "text-zinc-400"}>
                      1. Pemindaian data stok &amp; batas cut-off FEFO
                    </div>
                    <div className={auditProgress >= 35 ? "font-medium text-zinc-950" : "text-zinc-400"}>
                      2. Kalkulasi ekonomi deterministik (margin 5%, diskon, retur)
                    </div>
                    <div className={auditProgress >= 65 ? "font-medium text-zinc-950" : "text-zinc-400"}>
                      3. Orkestrasi tool calling Gemini Helium
                    </div>
                    <div className={auditProgress >= 92 ? "font-medium text-zinc-950" : "text-zinc-400"}>
                      4. Menyimpan draf ke Approval center
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={(e) => void handleGlobalAudit(e)} className="space-y-4">
                <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-[#e5e7eb] bg-[#f7f8fa] p-3 text-center text-xs">
                  <div>
                    <div className="text-[11px] text-zinc-500">Total batch</div>
                    <div className="mt-0.5 font-mono text-base font-semibold text-zinc-950">
                      {loadingAuditSummary ? "-" : auditSummary?.total_batches_count ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-500">Kritis / exp</div>
                    <div className="mt-0.5 font-mono text-base font-semibold text-orange-700">
                      {loadingAuditSummary
                        ? "-"
                        : (auditSummary?.critical_batches_count ?? 0) + (auditSummary?.expired_batches_count ?? 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-500">Segera habis</div>
                    <div className="mt-0.5 font-mono text-base font-semibold text-amber-700">
                      {loadingAuditSummary ? "-" : auditSummary?.expiring_soon_batches_count ?? 0}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Instruksi audit</label>
                  <textarea
                    value={auditInstruction}
                    onChange={(e) => setAuditInstruction(e.target.value)}
                    rows={3}
                    required
                    className="w-full rounded-xl border border-[#e5e7eb] bg-[#f7f8fa] px-3 py-2 text-xs text-zinc-950 focus:border-[#0F62FE] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/15"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setShowAuditModal(false)}>
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={runningAudit || loadingAuditSummary || (auditSummary?.total_batches_count ?? 0) === 0}
                  >
                    <Play className="h-3.5 w-3.5 fill-white" strokeWidth={1.75} />
                    {runningAudit ? "Memproses..." : "Mulai audit"}
                  </Button>
                </div>
              </form>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {showLogoutModal ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 p-4 print:hidden">
          <div className="fixed inset-0" onClick={() => setShowLogoutModal(false)} />
          <Card className="relative z-10 w-full max-w-sm border-[#e5e7eb] bg-white shadow-xl">
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle>Keluar dari akun?</CardTitle>
                <CardDescription className="mt-1">
                  Anda masuk sebagai <span className="font-medium text-zinc-900">{user?.name}</span> ({user?.email}).
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowLogoutModal(false)} aria-label="Tutup">
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </CardHeader>
            <CardContent className="space-y-2">
              <Link href="/settings" onClick={() => setShowLogoutModal(false)} className="block">
                <Button variant="outline" className="w-full justify-center">
                  <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Buka pengaturan
                </Button>
              </Link>
              <Button variant="destructive" className="w-full justify-center" onClick={handleSignOut}>
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                Ya, keluar
              </Button>
              <Button variant="ghost" className="w-full justify-center" onClick={() => setShowLogoutModal(false)}>
                Batal
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {showDemoModal ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 p-4 print:hidden">
          <div className="fixed inset-0" onClick={() => setShowDemoModal(false)} />
          <Card className="relative z-10 w-full max-w-sm border-[#e5e7eb] bg-white shadow-xl">
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle>Sesi mode demo</CardTitle>
                <CardDescription className="mt-1">
                  Anda sedang menggunakan data simulasi gerai sebagai {user?.name || "Manajer toko"}.
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowDemoModal(false)} aria-label="Tutup">
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                Reset demo akan mengembalikan 8 produk dan 12 batch awal serta menghapus seluruh proposal. Tindakan ini tidak dapat dibatalkan.
              </div>
              <div className="flex flex-col gap-2">
                <Button
                  variant="outline"
                  className="w-full justify-center"
                  onClick={() => void handleResetDemo()}
                  disabled={resettingDemo}
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {resettingDemo ? "Mereset data demo..." : "Reset ulang data demo"}
                </Button>
                <Button
                  variant="destructive"
                  className="w-full justify-center"
                  onClick={handleSignOut}
                  disabled={resettingDemo}
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Keluar dari mode demo
                </Button>
                <Button variant="ghost" className="w-full justify-center" onClick={() => setShowDemoModal(false)}>
                  Batal
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
