"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Database, Download, FileSpreadsheet, Layers, Trash2, Upload, X } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { clearMyBatches, generateRawRecords, importBatches } from "@/lib/api";
import { CategoryType } from "@/lib/types";
import { formatRupiah } from "@/lib/utils";

type TargetField =
  | "sku"
  | "product_name"
  | "category"
  | "batch_code"
  | "qty"
  | "cost_price"
  | "normal_price"
  | "expiry_date"
  | "is_returnable";

type TemplateKind = "balanced" | "critical" | "nonreturnable";

interface ImportRowPayload {
  sku: string;
  product_name: string;
  category: CategoryType;
  batch_code: string;
  qty: number;
  cost_price: number;
  normal_price: number;
  expiry_date: string;
  is_returnable: boolean;
}

const FIELD_META: Array<{ key: TargetField; label: string; required: boolean; aliases: string[] }> = [
  { key: "sku", label: "SKU", required: true, aliases: ["sku", "kode_produk", "product_code", "barcode"] },
  { key: "product_name", label: "Nama produk", required: true, aliases: ["product_name", "nama_produk", "nama", "name", "produk"] },
  { key: "category", label: "Kategori", required: true, aliases: ["category", "kategori", "jenis"] },
  { key: "batch_code", label: "Kode batch", required: true, aliases: ["batch_code", "kode_batch", "batch", "lot"] },
  { key: "qty", label: "Kuantitas", required: true, aliases: ["qty", "quantity", "stok", "jumlah", "unit"] },
  { key: "cost_price", label: "HPP", required: true, aliases: ["cost_price", "hpp", "harga_modal", "modal", "cost"] },
  { key: "normal_price", label: "Harga normal", required: true, aliases: ["normal_price", "harga_normal", "harga_jual", "price", "harga"] },
  { key: "expiry_date", label: "Kedaluwarsa", required: true, aliases: ["expiry_date", "tgl_exp", "expired", "kedaluwarsa", "exp", "exp_date"] },
  { key: "is_returnable", label: "Bisa retur", required: false, aliases: ["is_returnable", "returnable", "bisa_retur", "retur"] },
];

const TEMPLATE_META: Array<{
  kind: TemplateKind;
  title: string;
  description: string;
  filename: string;
  countLabel: string;
}> = [
  {
    kind: "balanced",
    title: "Campuran seimbang",
    description: "Berisi batch expired, kritis, segera habis, aman, serta kombinasi retur dan non-retur.",
    filename: "jagastok-template-seimbang.csv",
    countLabel: "5 batch",
  },
  {
    kind: "critical",
    title: "Banyak batch kritis",
    description: "Skenario darurat dominan roti dan susu yang mendekati batas penarikan gerai.",
    filename: "jagastok-template-kritis.csv",
    countLabel: "4 batch",
  },
  {
    kind: "nonreturnable",
    title: "Dominan non-retur",
    description: "Produk beli putus dan segar untuk menguji rekomendasi diskon clearance dan label barcode.",
    filename: "jagastok-template-nonretur.csv",
    countLabel: "4 batch",
  },
];

function formatIsoOffset(daysOffset: number): string {
  const target = new Date();
  target.setDate(target.getDate() + daysOffset);
  return target.toISOString().slice(0, 10);
}

function buildTemplateRows(kind: TemplateKind): ImportRowPayload[] {
  if (kind === "critical") {
    return [
      { sku: "BKR-BRN-101", product_name: "Roti Sobek Cokelat 300g", category: "BAKERY", batch_code: "IMP-KR-001", qty: 22, cost_price: 12000, normal_price: 19000, expiry_date: formatIsoOffset(-1), is_returnable: true },
      { sku: "BKR-DNT-102", product_name: "Donat Gula Pack 6pcs", category: "BAKERY", batch_code: "IMP-KR-002", qty: 18, cost_price: 14000, normal_price: 24000, expiry_date: formatIsoOffset(1), is_returnable: false },
      { sku: "DRY-MLK-103", product_name: "Susu Pasteurisasi 1L", category: "DAIRY", batch_code: "IMP-KR-003", qty: 35, cost_price: 17000, normal_price: 26000, expiry_date: formatIsoOffset(3), is_returnable: true },
      { sku: "DRY-CHZ-104", product_name: "Keju Cheddar Blok 250g", category: "DAIRY", batch_code: "IMP-KR-004", qty: 25, cost_price: 22000, normal_price: 33000, expiry_date: formatIsoOffset(5), is_returnable: false },
    ];
  }
  if (kind === "nonreturnable") {
    return [
      { sku: "BKR-BGL-201", product_name: "Bagel Sesame Pack 4pcs", category: "BAKERY", batch_code: "IMP-NR-001", qty: 20, cost_price: 15000, normal_price: 25000, expiry_date: formatIsoOffset(1), is_returnable: false },
      { sku: "DRY-KFR-202", product_name: "Kefir Plain 500ml", category: "DAIRY", batch_code: "IMP-NR-002", qty: 24, cost_price: 24000, normal_price: 36000, expiry_date: formatIsoOffset(4), is_returnable: false },
      { sku: "DRY-BTR-203", product_name: "Mentega Tawar 200g", category: "DAIRY", batch_code: "IMP-NR-003", qty: 30, cost_price: 29000, normal_price: 44000, expiry_date: formatIsoOffset(6), is_returnable: false },
      { sku: "PKG-GRN-204", product_name: "Granola Panggang 300g", category: "PACKAGED", batch_code: "IMP-NR-004", qty: 28, cost_price: 26000, normal_price: 41000, expiry_date: formatIsoOffset(20), is_returnable: false },
    ];
  }
  return [
    { sku: "BKR-SRD-301", product_name: "Sourdough Mini Loaf", category: "BAKERY", batch_code: "IMP-SB-001", qty: 12, cost_price: 18000, normal_price: 29000, expiry_date: formatIsoOffset(-2), is_returnable: true },
    { sku: "BKR-BRK-302", product_name: "Brioche Bun Pack 4pcs", category: "BAKERY", batch_code: "IMP-SB-002", qty: 16, cost_price: 15000, normal_price: 25000, expiry_date: formatIsoOffset(1), is_returnable: false },
    { sku: "DRY-MLK-303", product_name: "Susu Almond 1L", category: "DAIRY", batch_code: "IMP-SB-003", qty: 30, cost_price: 24000, normal_price: 35000, expiry_date: formatIsoOffset(4), is_returnable: true },
    { sku: "PKG-PST-304", product_name: "Pasta Penne 500g", category: "PACKAGED", batch_code: "IMP-SB-004", qty: 45, cost_price: 14000, normal_price: 22000, expiry_date: formatIsoOffset(22), is_returnable: true },
    { sku: "LGS-MDU-305", product_name: "Madu Hutan Murni 500ml", category: "LONG_SHELF", batch_code: "IMP-SB-005", qty: 20, cost_price: 48000, normal_price: 72000, expiry_date: formatIsoOffset(140), is_returnable: true },
  ];
}

function rowsToCsv(rows: ImportRowPayload[]): string {
  const header = "sku,product_name,category,batch_code,qty,cost_price,normal_price,expiry_date,is_returnable";
  const body = rows.map(
    (r) =>
      `${r.sku},${r.product_name},${r.category},${r.batch_code},${r.qty},${r.cost_price},${r.normal_price},${r.expiry_date},${r.is_returnable}`
  );
  return [header, ...body].join("\n");
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvText(raw: string): { headers: string[]; rows: string[][] } {
  const cleaned = raw.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    return { headers: [], rows: [] };
  }
  const lines = cleaned.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) {
    return { headers: [], rows: [] };
  }
  const delimiter = lines[0].split(";").length > lines[0].split(",").length ? ";" : ",";
  const headers = parseCsvLine(lines[0], delimiter);
  const rows = lines.slice(1).map((line) => parseCsvLine(line, delimiter));
  return { headers, rows };
}

function normalizeCategory(raw: string): CategoryType {
  const upper = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (upper.includes("BAKERY") || upper.includes("ROTI")) {
    return "BAKERY";
  }
  if (upper.includes("DAIRY") || upper.includes("SUSU")) {
    return "DAIRY";
  }
  if (upper.includes("LONG") || upper.includes("PANJANG")) {
    return "LONG_SHELF";
  }
  return "PACKAGED";
}

function parseBooleanFlag(raw: string | undefined): boolean {
  if (!raw) {
    return true;
  }
  const normalized = raw.trim().toLowerCase();
  if (["false", "0", "no", "tidak", "non", "non-retur", "beli putus"].includes(normalized)) {
    return false;
  }
  return true;
}

function autoDetectMapping(headers: string[]): Record<TargetField, string> {
  const mapping = {} as Record<TargetField, string>;
  for (const field of FIELD_META) {
    const match = headers.find((header) => {
      const normalized = header.trim().toLowerCase().replace(/[\s-]+/g, "_");
      return field.aliases.includes(normalized);
    });
    mapping[field.key] = match || "";
  }
  return mapping;
}

export default function ImportPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [generatingRaw, setGeneratingRaw] = React.useState(false);
  const [fileName, setFileName] = React.useState("");
  const [headers, setHeaders] = React.useState<string[]>([]);
  const [rawRows, setRawRows] = React.useState<string[][]>([]);
  const [mapping, setMapping] = React.useState<Record<TargetField, string>>(() => ({
    sku: "",
    product_name: "",
    category: "",
    batch_code: "",
    qty: "",
    cost_price: "",
    normal_price: "",
    expiry_date: "",
    is_returnable: "",
  }));
  const [templatePreview, setTemplatePreview] = React.useState<{
    title: string;
    rows: ImportRowPayload[];
  } | null>(null);
  const [replaceExisting, setReplaceExisting] = React.useState(false);
  const [showClearModal, setShowClearModal] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [importResult, setImportResult] = React.useState<{
    inserted_products: number;
    inserted_batches: number;
    skipped_batches: number;
    errors: string[];
  } | null>(null);

  const handleDownloadTemplate = (kind: TemplateKind, filename: string) => {
    const content = rowsToCsv(buildTemplateRows(kind));
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast({
      title: "Template diunduh",
      description: `${filename} siap dibuka di Excel.`,
      variant: "info",
    });
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    const parsed = parseCsvText(text);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      showToast({
        title: "File kosong",
        description: "Pastikan CSV memiliki baris header dan minimal 1 baris data.",
        variant: "error",
      });
      return;
    }
    setFileName(file.name);
    setHeaders(parsed.headers);
    setRawRows(parsed.rows);
    setMapping(autoDetectMapping(parsed.headers));
    setImportResult(null);
    showToast({
      title: "File terbaca",
      description: `${parsed.headers.length} kolom dan ${parsed.rows.length} baris terdeteksi.`,
      variant: "success",
    });
  };

  const getValue = React.useCallback(
    (row: string[], field: TargetField): string => {
      const colName = mapping[field];
      if (!colName) {
        return "";
      }
      const idx = headers.indexOf(colName);
      if (idx < 0) {
        return "";
      }
      return (row[idx] || "").trim();
    },
    [headers, mapping]
  );

  const mappedRows = React.useMemo(
    () =>
      rawRows.map((row) => ({
        sku: getValue(row, "sku"),
        product_name: getValue(row, "product_name"),
        category: normalizeCategory(getValue(row, "category")),
        batch_code: getValue(row, "batch_code"),
        qty: Math.max(0, Math.round(Number(getValue(row, "qty").replace(/[^0-9.-]/g, "")) || 0)),
        cost_price: Number(getValue(row, "cost_price").replace(/[^0-9.-]/g, "")) || 0,
        normal_price: Number(getValue(row, "normal_price").replace(/[^0-9.-]/g, "")) || 0,
        expiry_date: getValue(row, "expiry_date"),
        is_returnable: parseBooleanFlag(getValue(row, "is_returnable")),
      })),
    [rawRows, getValue]
  );

  const missingRequired = FIELD_META.filter((f) => f.required && !mapping[f.key]);
  const totalPreviewQty = mappedRows.reduce((acc, r) => acc + r.qty, 0);
  const totalPreviewHpp = mappedRows.reduce((acc, r) => acc + r.cost_price * r.qty, 0);

  const runImport = async (rows: ImportRowPayload[]) => {
    if (!user) {
      showToast({
        title: "Login diperlukan",
        description: "Masuk terlebih dahulu untuk memasukkan data batch.",
        variant: "info",
      });
      return;
    }
    setImporting(true);
    try {
      if (replaceExisting) {
        await clearMyBatches();
      }
      const result = await importBatches(rows);
      setImportResult(result);
      setTemplatePreview(null);
      setReplaceExisting(false);
      showToast({
        title: "Import selesai",
        description: `${result.inserted_batches} batch masuk ke database, ${result.skipped_batches} dilewati.`,
        variant: result.inserted_batches > 0 ? "success" : "info",
      });
    } catch (err) {
      showToast({
        title: "Gagal memasukkan data",
        description: err instanceof Error ? err.message : "Periksa format angka dan tanggal YYYY-MM-DD.",
        variant: "error",
      });
    } finally {
      setImporting(false);
    }
  };

  const handleGenerateThousandRaw = async () => {
    if (!user) {
      showToast({
        title: "Login diperlukan",
        description: "Masuk terlebih dahulu untuk membuat 1.000 baris data mentah.",
        variant: "info",
      });
      return;
    }
    setGeneratingRaw(true);
    try {
      const res = await generateRawRecords(1000);
      showToast({
        title: "1.000 baris mentah siap",
        description: `Tersimpan di database dalam ${res.elapsed_ms} ms. Mengarahkan ke halaman Data mentah.`,
        variant: "success",
      });
      router.push("/raw-data");
    } catch (err) {
      showToast({
        title: "Gagal membuat data mentah",
        description: err instanceof Error ? err.message : "Terjadi kesalahan.",
        variant: "error",
      });
    } finally {
      setGeneratingRaw(false);
    }
  };

  const handleClearAll = async () => {
    setClearing(true);
    try {
      const res = await clearMyBatches();
      setShowClearModal(false);
      setImportResult(null);
      showToast({
        title: "Data berhasil dikosongkan",
        description: `${res.deleted_batches} batch telah dihapus dari akun Anda.`,
        variant: "info",
      });
    } catch (err) {
      showToast({
        title: "Gagal menghapus data",
        description: err instanceof Error ? err.message : "Terjadi kesalahan.",
        variant: "error",
      });
    } finally {
      setClearing(false);
    }
  };

  const handleImportCsv = async () => {
    if (missingRequired.length > 0) {
      showToast({
        title: "Mapping belum lengkap",
        description: `Petakan kolom wajib: ${missingRequired.map((f) => f.label).join(", ")}.`,
        variant: "error",
      });
      return;
    }
    await runImport(mappedRows);
  };

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">Import data batch</h1>
            <p className="mt-1 text-sm text-zinc-500">
              Pilih template studi kasus siap pakai (1 klik masuk ke database) atau unggah file CSV Anda sendiri.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user ? (
              <Button
                variant="outline"
                size="sm"
                className="border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                onClick={() => setShowClearModal(true)}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Kosongkan data
              </Button>
            ) : null}
            <Link href="/inventory">
              <Button variant="outline" size="sm">
                Lihat stok FEFO
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </Link>
          </div>
        </div>

        <Card className="border-[#bfdbfe] bg-[#EDF5FF]">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950">
                <Layers className="h-4 w-4 text-[#0F62FE]" strokeWidth={1.75} />
                Simulasi skala besar: 1.000 baris data mentah
              </div>
              <p className="mt-1 text-xs text-zinc-700">
                Isi otomatis 1.000 baris transaksi penerimaan mentah ke database, lalu tinjau di halaman Data mentah dan jalankan agregasi SQL ke stok FEFO sebelum audit.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleGenerateThousandRaw()}
              disabled={generatingRaw || !user}
            >
              <Database className="h-3.5 w-3.5" strokeWidth={1.75} />
              {generatingRaw ? "Membuat..." : "Gunakan 1.000 baris"}
            </Button>
          </CardContent>
        </Card>

        <div className="space-y-3">
          <div className="text-xs font-medium text-zinc-600">Pilih template studi kasus (tanpa perlu unduh)</div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {TEMPLATE_META.map((tpl) => (
              <Card key={tpl.kind} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm font-semibold text-zinc-950">{tpl.title}</CardTitle>
                    <span className="rounded-full bg-[#EDF5FF] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#0F62FE]">
                      {tpl.countLabel}
                    </span>
                  </div>
                  <CardDescription className="mt-1">{tpl.description}</CardDescription>
                </CardHeader>
                <CardContent className="flex items-center gap-2 pt-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    onClick={() => setTemplatePreview({ title: tpl.title, rows: buildTemplateRows(tpl.kind) })}
                  >
                    <Database className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Pakai template
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    title="Unduh file CSV"
                    aria-label={`Unduh ${tpl.filename}`}
                    onClick={() => handleDownloadTemplate(tpl.kind, tpl.filename)}
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold text-zinc-950">
              <FileSpreadsheet className="h-4 w-4 text-[#0F62FE]" strokeWidth={1.75} />
              Atau unggah file CSV sendiri
            </CardTitle>
            <CardDescription>
              Mendukung pemisah koma (,) maupun titik koma (;). Kolom akan dideteksi otomatis dari baris pertama.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#bfdbfe] bg-[#EDF5FF]/50 px-6 py-8 text-center transition-colors hover:bg-[#EDF5FF]">
              <Upload className="h-6 w-6 text-[#0F62FE]" strokeWidth={1.75} />
              <span className="mt-2 text-sm font-medium text-zinc-950">
                {fileName ? `File aktif: ${fileName}` : "Klik untuk memilih file CSV dari perangkat"}
              </span>
              <span className="mt-1 text-xs text-zinc-500">
                Format tanggal disarankan YYYY-MM-DD.
              </span>
              <input type="file" accept=".csv,text/csv" onChange={(e) => void handleFileChange(e)} className="hidden" />
            </label>
          </CardContent>
        </Card>

        {headers.length > 0 ? (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base font-semibold text-zinc-950">Mapping kolom otomatis</CardTitle>
                <CardDescription>
                  Sesuaikan jika nama header di file CSV Anda berbeda dari standar JagaStok.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {FIELD_META.map((field) => (
                  <div key={field.key}>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">
                      {field.label} {field.required ? <span className="text-red-600">*</span> : null}
                    </label>
                    <Select
                      value={mapping[field.key]}
                      onChange={(e) => setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                    >
                      <option value="">-- Tidak dipetakan --</option>
                      {headers.map((header) => (
                        <option key={header} value={header}>
                          {header}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <CardTitle className="text-base font-semibold text-zinc-950">
                    Preview data ({mappedRows.length} baris)
                  </CardTitle>
                  <CardDescription>
                    Total kuantitas <span className="font-mono font-medium text-zinc-900">{totalPreviewQty} unit</span> · Estimasi total HPP{" "}
                    <span className="font-mono font-medium text-zinc-900">{formatRupiah(totalPreviewHpp)}</span>
                  </CardDescription>
                </div>
                <Button variant="primary" onClick={() => void handleImportCsv()} disabled={importing || !user}>
                  <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {importing ? "Mengimpor..." : `Import ${mappedRows.length} batch`}
                </Button>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-y border-[#e5e7eb] bg-[#f7f8fa] text-[11px] text-zinc-500">
                      <th className="px-4 py-2.5 font-medium">Batch</th>
                      <th className="px-3 py-2.5 font-medium">SKU</th>
                      <th className="px-3 py-2.5 font-medium">Produk</th>
                      <th className="px-3 py-2.5 font-medium">Kategori</th>
                      <th className="px-3 py-2.5 text-right font-medium">Qty</th>
                      <th className="px-3 py-2.5 text-right font-medium">HPP</th>
                      <th className="px-3 py-2.5 text-right font-medium">Harga normal</th>
                      <th className="px-3 py-2.5 font-medium">Kedaluwarsa</th>
                      <th className="px-4 py-2.5 font-medium">Retur</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {mappedRows.slice(0, 12).map((row, idx) => (
                      <tr key={`${row.batch_code}-${idx}`} className="hover:bg-[#f7f8fa]">
                        <td className="px-4 py-2.5 font-mono text-zinc-900">{row.batch_code || "-"}</td>
                        <td className="px-3 py-2.5 font-mono text-zinc-600">{row.sku || "-"}</td>
                        <td className="px-3 py-2.5 font-medium text-zinc-950">{row.product_name || "-"}</td>
                        <td className="px-3 py-2.5 text-zinc-600">{row.category}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-900">{row.qty}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-600">{formatRupiah(row.cost_price)}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-zinc-900">{formatRupiah(row.normal_price)}</td>
                        <td className="px-3 py-2.5 font-mono text-zinc-700">{row.expiry_date || "-"}</td>
                        <td className="px-4 py-2.5 text-zinc-600">{row.is_returnable ? "Ya" : "Tidak"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </>
        ) : null}

        {importResult ? (
          <Card className="border-emerald-200 bg-emerald-50/70">
            <CardContent className="space-y-2 p-5 text-xs text-emerald-950">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" strokeWidth={2} />
                Ringkasan hasil import
              </div>
              <p>
                Produk baru: <span className="font-mono font-semibold">{importResult.inserted_products}</span> · Batch masuk:{" "}
                <span className="font-mono font-semibold">{importResult.inserted_batches}</span> · Dilewati:{" "}
                <span className="font-mono font-semibold">{importResult.skipped_batches}</span>
              </p>
              {importResult.errors.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-4 text-red-800">
                  {importResult.errors.slice(0, 6).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>

      {templatePreview ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4">
          <div className="fixed inset-0" onClick={() => setTemplatePreview(null)} />
          <Card className="relative z-10 w-full max-w-2xl border-[#e5e7eb] bg-white shadow-xl">
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle>Template: {templatePreview.title}</CardTitle>
                <CardDescription className="mt-1">
                  {templatePreview.rows.length} batch · Total{" "}
                  {templatePreview.rows.reduce((acc, r) => acc + r.qty, 0)} unit · Estimasi HPP{" "}
                  {formatRupiah(templatePreview.rows.reduce((acc, r) => acc + r.cost_price * r.qty, 0))}
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setTemplatePreview(null)}>
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-h-64 overflow-auto rounded-xl border border-[#e5e7eb]">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e5e7eb] bg-[#f7f8fa] text-[11px] text-zinc-500">
                      <th className="px-3 py-2 font-medium">Batch</th>
                      <th className="px-3 py-2 font-medium">Produk</th>
                      <th className="px-3 py-2 text-right font-medium">Qty</th>
                      <th className="px-3 py-2 font-medium">Kedaluwarsa</th>
                      <th className="px-3 py-2 font-medium">Retur</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {templatePreview.rows.map((row) => (
                      <tr key={row.batch_code}>
                        <td className="px-3 py-2 font-mono text-zinc-900">{row.batch_code}</td>
                        <td className="px-3 py-2 font-medium text-zinc-950">{row.product_name}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-900">{row.qty}</td>
                        <td className="px-3 py-2 font-mono text-zinc-700">{row.expiry_date}</td>
                        <td className="px-3 py-2 text-zinc-600">{row.is_returnable ? "Ya" : "Tidak"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#e5e7eb] bg-[#f7f8fa] px-3 py-2.5 text-xs text-zinc-700">
                <input
                  type="checkbox"
                  checked={replaceExisting}
                  onChange={(e) => setReplaceExisting(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-zinc-300 text-[#0F62FE] focus:ring-[#0F62FE]"
                />
                <span>Ganti data lama (hapus batch saya saat ini sebelum memasukkan template)</span>
              </label>

              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setTemplatePreview(null)}>
                  Batal
                </Button>
                <Button
                  variant="primary"
                  onClick={() => void runImport(templatePreview.rows)}
                  disabled={importing || !user}
                >
                  <Database className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {importing ? "Memasukkan..." : "Masukkan ke database"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {showClearModal ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4">
          <div className="fixed inset-0" onClick={() => setShowClearModal(false)} />
          <Card className="relative z-10 w-full max-w-sm border-[#e5e7eb] bg-white shadow-xl">
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle>Kosongkan semua data?</CardTitle>
                <CardDescription className="mt-1">
                  Seluruh produk, batch, proposal, dan riwayat audit pada akun Anda akan dihapus.
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowClearModal(false)}>
                <X className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </CardHeader>
            <CardContent className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowClearModal(false)}>
                Batal
              </Button>
              <Button variant="destructive" onClick={() => void handleClearAll()} disabled={clearing}>
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                {clearing ? "Menghapus..." : "Ya, kosongkan"}
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </>
  );
}
