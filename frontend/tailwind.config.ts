import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-saans)", "system-ui", "sans-serif"],
        mono: ["var(--font-saans-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        canvas: "#f7f8fa",
        rail: "#f2f4f8",
        line: "#e5e7eb",
        brand: "#0F62FE",
        "brand-hover": "#0353E9",
        "brand-soft": "#EDF5FF",
      },
    },
  },
  plugins: [],
};

export default config;
