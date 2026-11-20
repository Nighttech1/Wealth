/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#0B0E14",
        panel: "#10131A",
        border: "#272A31",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
      boxShadow: {
        glow: "0 0 24px rgba(0, 219, 233, 0.15)",
        "glow-sm": "0 0 12px rgba(0, 219, 233, 0.25)",
      },
    },
  },
  plugins: [],
};
