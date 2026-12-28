import * as React from "react";
import { cn } from "@/lib/utils";

type ButtonVariant = "default" | "primary" | "outline" | "secondary" | "destructive" | "ghost";
type ButtonSize = "default" | "sm" | "lg";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantStyles: Record<ButtonVariant, string> = {
  default: "bg-[#0F62FE] text-white hover:bg-[#0353E9] border border-[#0F62FE]",
  primary: "bg-[#0F62FE] text-white hover:bg-[#0353E9] border border-[#0F62FE]",
  outline: "bg-white text-zinc-900 border border-[#e5e7eb] hover:bg-zinc-50",
  secondary: "bg-zinc-100 text-zinc-900 border border-[#e5e7eb] hover:bg-zinc-200",
  destructive: "bg-red-700 text-white border border-red-700 hover:bg-red-800",
  ghost: "bg-transparent text-zinc-700 border border-transparent hover:bg-zinc-100",
};

const sizeStyles: Record<ButtonSize, string> = {
  default: "h-9 px-4 py-2 text-sm",
  sm: "h-8 px-3.5 text-xs",
  lg: "h-10 px-5 text-sm",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F62FE]/30 disabled:pointer-events-none disabled:opacity-50",
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      {...props}
    />
  )
);
Button.displayName = "Button";
