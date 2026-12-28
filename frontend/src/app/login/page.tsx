"use client";

import * as React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Mail, Play, User } from "lucide-react";
import logoOnly from "@/app/public/logo-only.png";
import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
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
  const [showPassword, setShowPassword] = React.useState(false);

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
        router.replace("/");
      } else {
        await register(name.trim(), email.trim(), password);
        showToast({
          title: "Akun berhasil dibuat",
          description: "Silakan pilih template atau unggah CSV untuk mulai.",
          variant: "success",
        });
        router.replace("/import");
      }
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
    <div className="flex min-h-screen items-center justify-center bg-white px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center">
          <Image
            src={logoOnly}
            alt="JagaStok"
            width={40}
            height={40}
            className="h-10 w-10 object-contain"
            priority
          />
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-zinc-950">
            {mode === "login" ? "Selamat datang" : "Buat akun baru"}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-500">
            {mode === "login"
              ? "Masukkan email dan kata sandi Anda."
              : "Lengkapi data untuk mulai mengelola stok FEFO."}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 space-y-3.5">
          {mode === "register" ? (
            <div className="relative">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama lengkap"
                minLength={2}
                required
                className="h-11 w-full rounded-full border border-[#e5e7eb] bg-white pl-4 pr-11 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#0F62FE] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/15"
              />
              <User
                className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
                strokeWidth={1.75}
              />
            </div>
          ) : null}

          <div className="relative">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              autoComplete="email"
              required
              className="h-11 w-full rounded-full border border-[#e5e7eb] bg-white pl-4 pr-11 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#0F62FE] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/15"
            />
            <Mail
              className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              strokeWidth={1.75}
            />
          </div>

          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "Kata sandi (min. 8 karakter)" : "Kata sandi"}
              minLength={mode === "register" ? 8 : 1}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              required
              className="h-11 w-full rounded-full border border-[#e5e7eb] bg-white pl-4 pr-11 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#0F62FE] focus:outline-none focus:ring-2 focus:ring-[#0F62FE]/15"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
              className="absolute right-3.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Eye className="h-4 w-4" strokeWidth={1.75} />
              )}
            </button>
          </div>

          <Button type="submit" variant="primary" className="mt-2 h-11 w-full text-sm" disabled={isLoggingIn}>
            {isLoggingIn ? "Memproses..." : mode === "login" ? "Masuk" : "Daftar"}
          </Button>
        </form>

        <div className="relative my-5 flex items-center">
          <div className="flex-1 border-t border-[#e5e7eb]" />
          <span className="px-3 text-xs text-zinc-400">atau</span>
          <div className="flex-1 border-t border-[#e5e7eb]" />
        </div>

        <Button
          variant="outline"
          className="h-11 w-full border-[#bfdbfe] bg-[#EDF5FF] text-sm text-[#0F62FE] hover:bg-blue-100"
          onClick={() => void handleDemo()}
          disabled={isLoggingIn}
        >
          <Play className="h-3.5 w-3.5 fill-[#0F62FE]" strokeWidth={1.75} />
          Masuk dengan akun demo
        </Button>

        <p className="mt-6 text-center text-xs text-zinc-500">
          {mode === "login" ? (
            <>
              Belum punya akun?{" "}
              <button
                type="button"
                onClick={() => setMode("register")}
                className="font-medium text-[#0F62FE] hover:underline"
              >
                Daftar sekarang
              </button>
            </>
          ) : (
            <>
              Sudah punya akun?{" "}
              <button
                type="button"
                onClick={() => setMode("login")}
                className="font-medium text-[#0F62FE] hover:underline"
              >
                Masuk
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
