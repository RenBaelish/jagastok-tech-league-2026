# JagaStok — Inventori FEFO & Likuidasi HITL (Tech League 2026)

Platform web full-stack untuk manajemen inventori **FEFO** (*First-Expired, First-Out*), evaluasi ekonomi likuidasi deterministik, orkestrasi agen AI **Gemini Helium (`gemini-helium`)**, dan gerbang persetujuan **Human-in-the-Loop (HITL)** bagi operasional toko ritel.

## Arsitektur

```text
Frontend Next.js (Vercel: https://jagastok.biz.id)
  -> HTTPS REST API
Nginx Reverse Proxy + SSL & Rate Limit (https://api.jagastok.biz.id)
  -> FastAPI Python + PostgreSQL (Docker Compose di AWS EC2 t4g.small)
  -> Gemini Helium (google-genai SDK) dengan fallback deterministik
```

## Fitur Utama

- **Overview & Audit AI (`/`)**: Login demo 1-klik, kartu metrik (Total Batch Kritis, Estimasi Kerugian Dicegah, Wastage Rate), grafik distribusi status batch (`Recharts`), form instruksi audit AI, dan reset dataset demo.
- **Stok Batch FEFO (`/inventory`)**: Tabel batch sortable dengan badge status (`SAFE`, `EXPIRING_SOON`, `CRITICAL`, `EXPIRED`, `MARKDOWN_ACTIVE`, `RETURN_PENDING`, `QUARANTINED`), filter kategori, modal tambah batch, dan drawer pengaturan kebijakan toko (`store_policies`).
- **Approval Center HITL (`/approvals`)**: Antrean rekomendasi `PENDING_APPROVAL` lengkap dengan perbandingan `return_cost_estimate` vs `discount_margin_loss`, batas aman `p_min`, status cooldown, dan alasan agen AI. Mendukung aksi **Setujui**, **Ubah**, dan **Tolak** (wajib alasan) melalui transaksi database idempotent, serta cetak **BAP Retur** (`window.print()`) dan **Label Barcode Code-128** (`JsBarcode`) langsung di browser.
- **Deterministic Core**: Perhitungan cut-off kategori (`BAKERY` H-1, `DAIRY` H-7, `PACKAGED` H-30, `LONG_SHELF` H-60), batas harga minimum `p_min = cost_price / (1 - min_margin_pct / 100)`, batas diskon maksimum, biaya retur, dan `cooldown_hours` dijalankan di Python murni, bukan oleh LLM.
- **Agent Fallback**: Jika `GEMINI_API_KEY` belum diisi atau `gemini-helium` timeout/gagal, sistem otomatis menjalankan evaluasi deterministik tanpa mengembalikan HTTP `500`.

## Tech Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Recharts, JsBarcode, Lucide React
- **Backend**: FastAPI, SQLAlchemy 2.0, Psycopg 3, Pydantic Settings, PyJWT, bcrypt, `google-genai`
- **Database**: PostgreSQL 16
- **Infrastructure**: Docker Compose, Nginx Reverse Proxy (rate limit `/api/v1/agent/audit`), AWS EC2 `t4g.small`, Vercel

## Prasyarat

- Docker & Docker Compose
- Node.js 20+ dan npm (untuk pengembangan frontend lokal)
- Python 3.12+ (opsional jika menjalankan backend tanpa Docker)
- API key Gemini (opsional; fallback deterministik tetap aktif jika kosong)

## Variabel Lingkungan

Salin `.env.example` menjadi `.env` lalu isi nilai rahasia:

| Variabel | Deskripsi |
| :--- | :--- |
| `POSTGRES_DB` | Nama database PostgreSQL |
| `POSTGRES_USER` | Username PostgreSQL |
| `POSTGRES_PASSWORD` | Password PostgreSQL |
| `DATABASE_URL` | Connection string SQLAlchemy (`postgresql+psycopg://...`) |
| `JWT_SECRET` | Secret penandatanganan token JWT |
| `GEMINI_API_KEY` | API key resmi Google Gen AI |
| `GEMINI_MODEL` | Model Gemini (`gemini-helium`) |
| `DEMO_MANAGER_EMAIL` | Email akun demo Manajer Toko yang di-seed |
| `DEMO_MANAGER_PASSWORD` | Password akun demo Manajer Toko |
| `CORS_ORIGINS` | Daftar origin frontend yang diizinkan |
| `NEXT_PUBLIC_API_BASE_URL` | Base URL API backend untuk frontend Next.js |

## Memulai Secara Lokal

### 1. Jalankan Backend, PostgreSQL, dan Nginx (Docker Compose)

```bash
cp .env.example .env
docker compose up -d --build
```

Nginx melayani API di `http://localhost/api/v1` (health check: `http://localhost/health`).

### 2. Jalankan Frontend Next.js

```bash
cd frontend
npm install
npm run dev
```

Atur `NEXT_PUBLIC_API_BASE_URL=http://localhost/api/v1` (melalui Nginx) atau `http://localhost:8000/api/v1` (langsung ke FastAPI) pada `frontend/.env.local`.

## Contoh Penggunaan API

```bash
curl -X POST http://localhost/api/v1/auth/demo -H "Content-Type: application/json" -d "{}"
curl -X POST http://localhost/api/v1/agent/audit \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d "{\"instruction\":\"Evaluasi batch kritis minggu ini.\"}"
```

## Kredensial Demo

Akun demo Manajer Toko di-seed otomatis dari variabel lingkungan `.env` (`DEMO_MANAGER_EMAIL` dan `DEMO_MANAGER_PASSWORD`). Pada antarmuka web, gunakan tombol **Masuk sebagai Demo Manajer** untuk autentikasi 1-klik melalui endpoint `POST /api/v1/auth/demo`.

## Lisensi

Proyek ini dibuat untuk **Tech League 2026**.
