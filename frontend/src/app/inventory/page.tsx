"use client";

import * as React from "react";
import { ArrowUpDown, Plus, SlidersHorizontal, X } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { BatchStatusBadge, formatCategoryLabel } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { createBatch, fetchBatches, fetchPolicy, fetchProducts, updatePolicy } from "@/lib/api";
import { BatchItem, ProductItem, StorePolicy } from "@/lib/types";
import { formatDateShort, formatRupiah } from "@/lib/utils";

const CATEGORIES = ["ALL", "BAKERY", "DAIRY", "PACKAGED", "LONG_SHELF"];

export default function InventoryPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [batches, setBatches] = React.useState<BatchItem[]>([]);
  const [products, setProducts] = React.useState<ProductItem[]>([]);
  const [policy, setPolicy] = React.useState<StorePolicy | null>(null);
  const [category, setCategory] = React.useState("ALL");
  const [sort, setSort] = React.useState("expiry_date_asc");
  const [loading, setLoading] = React.useState(true);

  const [showAddModal, setShowAddModal] = React.useState(false);
  const [showPolicyDrawer, setShowPolicyDrawer] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  const [productId, setProductId] = React.useState("");
  const [batchCode, setBatchCode] = React.useState("");
  const [qty, setQty] = React.useState("20");
  const [expiryDate, setExpiryDate] = React.useState("");
  const [currentPrice, setCurrentPrice] = React.useState("");

  const [minMarginPct, setMinMarginPct] = React.useState("5");
  const [maxDiscountPct, setMaxDiscountPct] = React.useState("30");
  const [returnChargePct, setReturnChargePct] = React.useState("2.5");
  const [cooldownHours, setCooldownHours] = React.useState("24");

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [batchRes, productRes, policyRes] = await Promise.all([
        fetchBatches({ category, sort }),
        fetchProducts(),
        fetchPolicy(),
      ]);
      setBatches(batchRes.items);
      setProducts(productRes.items);
      setPolicy(policyRes);
      setMinMarginPct(String(policyRes.min_margin_pct));
      setMaxDiscountPct(String(policyRes.max_discount_pct));
      setReturnChargePct(String(policyRes.return_charge_pct));
      setCooldownHours(String(policyRes.cooldown_hours));
      if (!productId && productRes.items.length > 0) {
        setProductId(productRes.items[0].id);
        setCurrentPrice(String(productRes.items[0].normal_price));
      }
    } catch (err) {
      showToast({
        title: "Gagal memuat inventori",
        description: err instanceof Error ? err.message : "Periksa koneksi ke server API.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [category, sort, productId, showToast]);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleProductSelect = (nextProductId: string) => {
    setProductId(nextProductId);
    const matched = products.find((p) => p.id === nextProductId);
    if (matched) {
      setCurrentPrice(String(matched.normal_price));
    }
  };

  const handleCreateBatch = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      await createBatch({
        product_id: productId,
        batch_code: batchCode.trim(),
        qty: Number(qty),
        expiry_date: expiryDate,
        current_price: Number(currentPrice),
      });
      setShowAddModal(false);
      setBatchCode("");
      setQty("20");
      setExpiryDate("");
      showToast({
        title: "Batch ditambahkan",
        description: "Status risiko FEFO telah dihitung otomatis.",
        variant: "success",
      });
      await loadData();
    } catch (err) {
      showToast({
        title: "Gagal menambah batch",
        description: err instanceof Error ? err.message : "Periksa data batch yang dimasukkan.",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdatePolicy = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      const updated = await updatePolicy({
        store_id: policy?.store_id || "STORE-01",
        min_margin_pct: Number(minMarginPct),
        max_discount_pct: Number(maxDiscountPct),
        return_charge_pct: Number(returnChargePct),
        cooldown_hours: Number(cooldownHours),
      });
      setPolicy(updated);
      setShowPolicyDrawer(false);
      showToast({
        title: "Kebijakan diperbarui",
        description: "Perubahan aturan akan digunakan pada audit berikutnya.",
        variant: "success",
      });
    } catch (err) {
      showToast({
        title: "Gagal menyimpan kebijakan",
        description: err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan.",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
              Stok batch &amp; kebijakan toko
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Prioritas FEFO dengan cut-off Bakery H-1, Dairy H-7, Packaged H-30, Long shelf H-60.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowPolicyDrawer(true)}>
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
              Kebijakan toko
            </Button>
            <Button variant="primary" size="sm" onClick={() => setShowAddModal(true)} disabled={!user}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Tambah batch
            </Button>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  category === cat
                    ? "border-[#0F62FE] bg-[#0F62FE] text-white"
                    : "border-[#e5e7eb] bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950"
                }`}
              >
                {formatCategoryLabel(cat)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="h-3.5 w-3.5 text-zinc-500" strokeWidth={1.75} />
            <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-52 rounded-full text-xs">
              <option value="expiry_date_asc">Kedaluwarsa terdekat (FEFO)</option>
              <option value="expiry_date_desc">Kedaluwarsa terjauh</option>
              <option value="qty_desc">Kuantitas terbesar</option>
              <option value="current_price_desc">Harga aktif tertinggi</option>
            </Select>
          </div>
        </div>

        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas text-[11px] text-zinc-500">
                  <th className="px-4 py-3 font-medium">Kode batch</th>
                  <th className="px-4 py-3 font-medium">Produk</th>
                  <th className="px-4 py-3 font-medium">Kategori</th>
                  <th className="px-4 py-3 text-right font-medium">Qty</th>
                  <th className="px-4 py-3 text-right font-medium">HPP</th>
                  <th className="px-4 py-3 text-right font-medium">Harga aktif</th>
                  <th className="px-4 py-3 font-medium">Kedaluwarsa</th>
                  <th className="px-4 py-3 text-right font-medium">Sisa hari</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-zinc-500">
                      Memuat daftar batch...
                    </td>
                  </tr>
                ) : batches.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-zinc-500">
                      Tidak ada batch pada filter ini.
                    </td>
                  </tr>
                ) : (
                  batches.map((batch) => (
                    <tr key={batch.id} className="hover:bg-canvas">
                      <td className="px-4 py-3 font-mono font-medium text-zinc-950">{batch.batch_code}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-zinc-950">{batch.product_name}</div>
                        <div className="font-mono text-[11px] text-zinc-500">{batch.sku}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-600">{formatCategoryLabel(batch.category)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-zinc-950">{batch.qty}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-zinc-600">
                        {formatRupiah(batch.cost_price)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-zinc-950">
                        {formatRupiah(batch.current_price)}
                      </td>
                      <td className="px-4 py-3 font-mono text-zinc-700">{formatDateShort(batch.expiry_date)}</td>
                      <td
                        className={`px-4 py-3 text-right font-mono tabular-nums ${
                          batch.days_to_expiry < 0 ? "font-semibold text-red-700" : "text-zinc-700"
                        }`}
                      >
                        {batch.days_to_expiry}
                      </td>
                      <td className="px-4 py-3">
                        <BatchStatusBadge status={batch.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      {showAddModal ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4">
          <div className="fixed inset-0" onClick={() => setShowAddModal(false)} />
          <Card className="relative z-10 w-full max-w-md border-line bg-white shadow-xl">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Tambah batch baru</CardTitle>
                <CardDescription>Status FEFO akan dihitung otomatis oleh sistem.</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowAddModal(false)}>
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateBatch} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Produk</label>
                  <Select value={productId} onChange={(e) => handleProductSelect(e.target.value)} required>
                    {products.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.sku} — {product.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Kode batch</label>
                  <Input
                    value={batchCode}
                    onChange={(e) => setBatchCode(e.target.value)}
                    placeholder="BCH-DRY-099"
                    className="font-mono"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">Kuantitas</label>
                    <Input
                      type="number"
                      min={0}
                      value={qty}
                      onChange={(e) => setQty(e.target.value)}
                      className="font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">Harga aktif (Rp)</label>
                    <Input
                      type="number"
                      min={1}
                      step="0.01"
                      value={currentPrice}
                      onChange={(e) => setCurrentPrice(e.target.value)}
                      className="font-mono"
                      required
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Tanggal kedaluwarsa</label>
                  <Input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="font-mono"
                    required
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setShowAddModal(false)}>
                    Batal
                  </Button>
                  <Button type="submit" variant="primary" disabled={submitting}>
                    {submitting ? "Menyimpan..." : "Simpan batch"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {showPolicyDrawer ? (
        <div className="fixed inset-0 z-[60] flex justify-end bg-black/35">
          <div className="fixed inset-0" onClick={() => setShowPolicyDrawer(false)} />
          <div className="relative z-10 flex h-full w-full max-w-sm flex-col border-l border-line bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-line px-5">
              <div>
                <h2 className="text-sm font-semibold text-zinc-950">Pengaturan kebijakan toko</h2>
                <p className="font-mono text-[11px] text-zinc-500">{policy?.store_id || "STORE-01"}</p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowPolicyDrawer(false)}>
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </div>
            <form onSubmit={handleUpdatePolicy} className="flex flex-1 flex-col justify-between p-5">
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Margin minimum (%)</label>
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
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Diskon maksimum (%)</label>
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
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Biaya retur supplier (%)</label>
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
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Jeda ubah harga (jam)</label>
                  <Input
                    type="number"
                    min={0}
                    max={720}
                    value={cooldownHours}
                    onChange={(e) => setCooldownHours(e.target.value)}
                    className="font-mono"
                    required
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <Button variant="outline" onClick={() => setShowPolicyDrawer(false)}>
                  Tutup
                </Button>
                <Button type="submit" variant="primary" disabled={submitting || !user}>
                  {submitting ? "Menyimpan..." : "Simpan kebijakan"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
