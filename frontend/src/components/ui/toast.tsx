"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastVariant = "success" | "error" | "info";

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (payload: { title: string; description?: string; variant?: ToastVariant }) => void;
}

const ToastContext = React.createContext<ToastContextValue | null>(null);

const TOAST_STYLES: Record<
  ToastVariant,
  {
    container: string;
    icon: string;
    title: string;
    description: string;
    close: string;
  }
> = {
  success: {
    container: "border-emerald-200 bg-emerald-50",
    icon: "text-emerald-600",
    title: "text-emerald-950",
    description: "text-emerald-800",
    close: "text-emerald-700 hover:bg-emerald-100 hover:text-emerald-950",
  },
  error: {
    container: "border-red-200 bg-red-50",
    icon: "text-red-600",
    title: "text-red-950",
    description: "text-red-800",
    close: "text-red-700 hover:bg-red-100 hover:text-red-950",
  },
  info: {
    container: "border-blue-200 bg-[#EDF5FF]",
    icon: "text-[#0F62FE]",
    title: "text-blue-950",
    description: "text-blue-800",
    close: "text-blue-700 hover:bg-blue-100 hover:text-blue-950",
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const nextIdRef = React.useRef(1);

  const dismiss = React.useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = React.useCallback(
    ({ title, description, variant = "success" }: { title: string; description?: string; variant?: ToastVariant }) => {
      const id = nextIdRef.current++;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 4500);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[80] flex w-[calc(100vw-2.5rem)] max-w-sm flex-col gap-2.5 print:hidden">
        {toasts.map((item) => {
          const style = TOAST_STYLES[item.variant];
          return (
            <div
              key={item.id}
              role="status"
              className={cn(
                "toast-enter pointer-events-auto flex items-center gap-3 rounded-2xl border px-4 py-3.5 shadow-md",
                style.container
              )}
            >
              {item.variant === "success" ? (
                <CheckCircle2 className={cn("h-5 w-5 shrink-0", style.icon)} strokeWidth={2} />
              ) : item.variant === "error" ? (
                <AlertCircle className={cn("h-5 w-5 shrink-0", style.icon)} strokeWidth={2} />
              ) : (
                <Info className={cn("h-5 w-5 shrink-0", style.icon)} strokeWidth={2} />
              )}
              <div className="min-w-0 flex-1">
                <div className={cn("text-sm font-semibold leading-snug", style.title)}>{item.title}</div>
                {item.description ? (
                  <div className={cn("mt-0.5 text-xs leading-relaxed", style.description)}>{item.description}</div>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Tutup notifikasi"
                className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors", style.close)}
              >
                <X className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = React.useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast harus digunakan di dalam ToastProvider.");
  }
  return ctx;
}
