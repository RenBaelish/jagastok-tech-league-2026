import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "@/components/auth-provider";
import { AppShell } from "@/components/app-shell";
import { ToastProvider } from "@/components/ui/toast";

const saans = localFont({
  src: [
    {
      path: "./public/SaansCollectionVF.ttf",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-saans",
  display: "swap",
});

const saansMono = localFont({
  src: [
    {
      path: "./public/SaansMono-Regular.otf",
      weight: "400",
      style: "normal",
    },
    {
      path: "./public/SaansMono-Medium.otf",
      weight: "500",
      style: "normal",
    },
    {
      path: "./public/SaansMono-SemiBold.otf",
      weight: "600",
      style: "normal",
    },
    {
      path: "./public/SaansMono-Bold.otf",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-saans-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "JagaStok — Inventori FEFO & Likuidasi HITL",
  description: "Platform manajemen stok kedaluwarsa FEFO dengan evaluasi deterministik, agen Gemini Helium, dan persetujuan HITL.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${saans.variable} ${saansMono.variable}`}>
      <body className="bg-[#f7f8fa] font-sans text-zinc-950 antialiased">
        <AuthProvider>
          <ToastProvider>
            <AppShell>{children}</AppShell>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
