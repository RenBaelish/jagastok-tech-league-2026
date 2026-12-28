"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Play } from "lucide-react";
import logoText from "@/app/public/logo-text.png";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

type AuthMode = "login" | "register";

export default function LoginPage() {
  const router = useRouter();
  const { user, isHydrated, isLoggingIn, signIn, register, signInDemo } = useAuth();
  const { showToast } = useToast();
  const [mode, setMode] = React.useState<AuthMode>("login");
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");

  React.useEffect(() => {
    if (isHydrated && user) {
      router.replace("/");
    }
  }, [isHydrated, user, router]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      if (mode === "login") {
        await signIn(email.trim(), password);
        showToast({
          title: "Berhasil masuk",
          description: "Selamat datang kembali di JagaStok.",
          variant: "success",
        });
      } else {
        await register(name.trim(), email.trim(), password);
        showToast({
          title: "Akun berhasil dibuat",
          description: "Anda sudah masuk sebagai Manajer Toko.",
          variant: "success",
        });
      }
      router.replace("/");
    } catch (err) {
      showToast({
        title: mode === "login" ? "Gagal masuk" : "Gagal mendaftar",
        description: err instanceof Error ? err.message : "Periksa kembali data yang dimasukkan.",
        variant: "error",
      });
    }
  };

  const handleDemo = async () => {
    try {
      await signInDemo();
      showToast({
        title: "Mode demo aktif",
        description: "Anda masuk menggunakan akun demo Manajer Toko.",
        variant: "success",
      });
      router.replace("/");
    } catch (err) {
      showToast({
        title: "Gagal masuk demo",
        description: err instanceof Error ? err.message : "Server tidak merespons.",
        variant: "error",
      });
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f7f8fa] px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <Link href="/" aria-label="Kembali ke beranda">
            <Image src={logoText} alt="JagaStok" width={140} height={36} className="h-8 w-auto object-contain" priority />
          </Link>
          <p className="text-xs text-zinc-500">
            Manajemen inventori FEFO dengan evaluasi ekonomi deterministik dan persetujuan HITL.
          </p>
        </div>

        <Card className="border-[#e5e7eb] bg-white shadow-sm">
          <CardHeader className="space-y-3 pb-3">
            <div className="grid grid-cols-2 rounded-xl border border-[#e5e7eb] bg-[#f2f4f8] p-1">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                  mode === "login" ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                  mode === "register" ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-600 hover:text-zinc-950"
                }`}
              >
                Daftar akun
              </button>
            </div>
            <div>
              <CardTitle className="text-base font-semibold text-zinc-950">
                {mode === "login" ? "Masuk ke JagaStok" : "Buat akun baru"}
              </CardTitle>
              <CardDescription className="mt-1">
                {mode === "login"
                  ? "Gunakan email dan kata sandi akun Anda untuk mengelola stok dan persetujuan."
                  : "Daftar sebagai Manajer Toko untuk mulai menggunakan aplikasi."}
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === "register" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">Nama lengkap</label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Andi Pratama"
                    minLength={2}
                    required
                  />
                </div>
              ) : null}

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">Email</label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@toko.id"
                  autoComplete="email"
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">Kata sandi</label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Minimal 8 karakter" : "Masukkan kata sandi"}
                  minLength={mode === "register" ? 8 : 1}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  required
                />
              </div>

              <Button type="submit" variant="primary" className="h-10 w-full" disabled={isLoggingIn}>
                {isLoggingIn
                  ? "Memproses..."
                  : mode === "login"
                  ? "Masuk"
                  : "Daftar dan masuk"}
              </Button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-1 border-t border-[#e5e7eb]" />
              <span className="px-3 text-[11px] text-zinc-400">atau coba cepat</span>
              <div className="flex-1 border-t border-[#e5e7eb]" />
            </div>

            <Button
              variant="outline"
              className="h-10 w-full border-[#bfdbfe] bg-[#EDF5FF] text-[#0F62FE] hover:bg-blue-100"
              onClick={() => void handleDemo()}
              disabled={isLoggingIn}
            >
              <Play className="h-3.5 w-3.5 fill-[#0F62FE]" strokeWidth={1.75} />
              Masuk dengan akun demo
            </Button>
          </CardContent>
        </Card>

        <div className="text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            Kembali melihat ringkasan stok (mode baca)
          </Link>
        </div>
      </div>
    </div>
  );
}
