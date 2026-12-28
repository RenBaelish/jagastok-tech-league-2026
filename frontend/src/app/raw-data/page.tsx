"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Database, Layers, Sparkles, Trash2 } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { formatCategoryLabel } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import {
  aggregateRawRecords,
  clearRawRecords,
  fetchRawRecords,
  generateRawRecords,
  RawStockRecordItem,
} from "@/lib/api";
import { formatDateShort, formatRupiah } from "@/lib/utils";

const PAGE_SIZE = 25;

export default function RawDataPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = React.useState<RawStockRecordItem[]>([]);
  const [totalRows, setTotalRows] = React.useState(0);
  const [totalUnits, setTotalUnits] = React.useState(0);
  const [distinctGroups, setDistinctGroups] = React.useState(0);
  const [offset, setOffset] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);
  const [aggregating, setAggregating] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [lastElapsedMs, setLastElapsedMs] = React.useState<number | null>(null);

  const loadData = React.useCallback(async (nextOffset: number) => {
    setLoading(true);
    try {
      const res = await fetchRawRecords(PAGE_SIZE, nextOffset);
      setItems(res.items);
      setTotalRows(res.total_rows);
      setTotalUnits(res.total_units);
      setDistinctGroups(res.distinct_groups);
    } catch (err) {
      showToast({
        title: "Gagal memuat data mentah",
        description: err instanceof Error ? err.message : "Periksa koneksi backend.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  React.useEffect(() => {
    void loadData(offset);
  }, [loadData, offset]);

  const handleGenerate = async () => {
    if (!user) {
      showToast({ title: "Login diperlukan", description: "Masuk terlebih dahulu untuk generate data.", variant: "info" });
      return;
    }
    setGenerating(true);
    try {
      const res = await generateRawRecords(1000);
      setLastElapsedMs(res.elapsed_ms);
      setOffset(0);
      showToast({
        title: "1.000 baris mentah dibuat",
        description: `Selesai dalam ${res.elapsed_ms} ms. Siap diagregasi ke stok FEFO.`,
        variant: "success",
      });
      await loadData(0);
    } catch (err) {
      showToast({
        title: "Gagal membuat data mentah",
        description: err instanceof Error ? err.message : "Terjadi kesalahan.",
        variant: "error",
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleAggregate = async () => {
    if (!user) {
      showToast({ title: "Login diperlukan", description: "Masuk terlebih dahulu untuk agregasi.", variant: "info" });
      return;
    }
    setAggregating(true);
    try {
      const res = await aggregateRawRecords();
      setLastElapsedMs(res.elapsed_ms);
      showToast({
        title: "Agregasi SQL selesai",
        description: `${res.raw_rows_scanned.toLocaleString("id-ID")} baris diringkas menjadi ${res.aggregated_batches} batch (${res.total_units.toLocaleString("id-ID")} unit) dalam ${res.elapsed_ms} ms.`,
        variant: "success",
      });
    } catch (err) {
      showToast({
        title: "Gagal mengagregasi data",
        description: err instanceof Error ? err.message : "Terjadi kesalahan.",
        variant: "error",
      });
    } finally {
      setAggregating(false);
    }
  };

  const handleClear = async () => {
    if (!user) {
      return;
    }
    setClearing(true);
    try {
      await clearRawRecords();
      setOffset(0);
      setLastElapsedMs(null);
      showToast({ title: "Data mentah dikosongkan", variant: "info" });
      await loadData(0);
    } catch (err) {
      showToast({
        title: "Gagal mengosongkan data",
        description: err instanceof Error ? err.message : "Terjadi kesalahan.",
        variant: "error",
      });
    } finally {
      setClearing(false);
    }
  };

  const pageNumber = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
            Data mentah &amp; agregasi otomatis
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Simulasi ribuan baris transaksi penerimaan mentah yang diagregasi otomatis (SUM qty per SKU &amp; tanggal kedaluwarsa) menjadi batch FEFO.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" onClick={() => void handleGenerate()} disabled={generating || !user}>
            <Database className="h-3.5 w-3.5" strokeWidth={1.75} />
            {generating ? "Membuat 1.000 baris..." : "Generate 1.000 baris"}
          </Button>
          <Button
            size="sm"
            className="border border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
            onClick={() => void handleAggregate()}
            disabled={aggregating || totalRows === 0 || !user}
          >
            <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
            {aggregating ? "Mengagregasi..." : "Agregasi ke stok FEFO"}
          </Button>
          {totalRows > 0 && user ? (
            <Button
              variant="outline"
              size="sm"
              className="border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
              onClick={() => void handleClear()}
              disabled={clearing}
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              Kosongkan
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-blue-100 bg-[#EDF5FF]">
          <CardContent className="p-5">
            <div className="text-xs font-medium text-blue-900">Baris transaksi mentah</div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-blue-950">
              {totalRows.toLocaleString("id-ID")}
            </div>
            <p className="mt-1 text-xs text-blue-700/80">Belum diringkas per batch</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <div className="text-xs font-medium text-zinc-600">Total unit mentah</div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950">
              {totalUnits.toLocaleString("id-ID")} unit
            </div>
            <p className="mt-1 text-xs text-zinc-500">Hasil penjumlahan SUM(unit_qty)</p>
          </CardContent>
        </Card>
        <Card className="border-emerald-100 bg-emerald-50/70">
          <CardContent className="p-5">
            <div className="text-xs font-medium text-emerald-900">Grup batch unik</div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-950">
              {distinctGroups} batch
            </div>
            <p className="mt-1 text-xs text-emerald-700/80">GROUP BY SKU + kedaluwarsa</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-zinc-600">
              <span>Waktu proses terakhir</span>
              <Sparkles className="h-3.5 w-3.5 text-[#0F62FE]" strokeWidth={1.75} />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-zinc-950">
              {lastElapsedMs !== null ? `${lastElapsedMs} ms` : "-"}
            </div>
            <Link href="/inventory" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#0F62FE] hover:underline">
              Lihat hasil batch FEFO
              <ArrowRight className="h-3 w-3" strokeWidth={1.75} />
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="text-base font-semibold text-zinc-950">Tabel data mentah</CardTitle>
            <CardDescription>
              Halaman {pageNumber} dari {totalPages} ({totalRows.toLocaleString("id-ID")} baris tersimpan di PostgreSQL)
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={offset + PAGE_SIZE >= totalRows || loading}
              onClick={() => setOffset((prev) => prev + PAGE_SIZE)}
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-y border-[#e5e7eb] bg-[#f7f8fa] text-[11px] text-zinc-500">
                <th className="px-4 py-2.5 font-medium">Kode</th>
                <th className="px-3 py-2.5 font-medium">SKU</th>
                <th className="px-3 py-2.5 font-medium">Produk</th>
                <th className="px-3 py-2.5 font-medium">Kategori</th>
                <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                <th className="px-3 py-2.5 text-right font-medium">HPP</th>
                <th className="px-3 py-2.5 font-medium">Kedaluwarsa</th>
                <th className="px-4 py-2.5 font-medium">Sumber</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-zinc-500">Memuat data mentah...</td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-zinc-500">
                    Belum ada data mentah. Klik Generate 1.000 baris untuk memulai simulasi.
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <tr key={row.id} className="hover:bg-[#f7f8fa]">
                    <td className="px-4 py-2.5 font-mono text-zinc-800">{row.record_code}</td>
                    <td className="px-3 py-2.5 font-mono text-zinc-600">{row.sku}</td>
                    <td className="px-3 py-2.5 font-medium text-zinc-950">{row.product_name}</td>
                    <td className="px-3 py-2.5 text-zinc-600">{formatCategoryLabel(row.category)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-950">{row.unit_qty}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-600">{formatRupiah(row.cost_price)}</td>
                    <td className="px-3 py-2.5 font-mono text-zinc-700">{formatDateShort(row.expiry_date)}</td>
                    <td className="px-4 py-2.5 text-zinc-500">{row.source_note}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
