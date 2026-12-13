import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          50: "#f2f5fa",
          100: "#e3e9f3",
          200: "#c6d2e6",
          300: "#9aaed0",
          400: "#6a83b3",
          500: "#4a619a",
          600: "#384b7d",
          700: "#2b3a63",
          800: "#1d2a49",
          900: "#121c33",
          950: "#0b1424",
        },
        paid: "#15803d",
        overdue: "#b91c1c",
        pending: "#6b7280",
      },
      fontFamily: {
        sans: [
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
      },
      boxShadow: {
        card: "0 1px 2px rgba(18, 28, 51, 0.06), 0 1px 3px rgba(18, 28, 51, 0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
