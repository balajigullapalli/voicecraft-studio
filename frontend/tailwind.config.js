/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "Segoe UI", "sans-serif"],
      },
      colors: {
        paper: { DEFAULT: "#fbf8f4", card: "#ffffff", line: "#ece6df" },
        ink: { DEFAULT: "#1d1730", soft: "#5b5470", faint: "#8d87a0" },
        violet: { 450: "#8b5cf6" },
        coral: { 400: "#ff8a7a", 500: "#ff6f61" },
        night: { DEFAULT: "#14111f", card: "#1d1930", line: "#2d2843" },
      },
      boxShadow: {
        soft: "0 1px 2px rgba(29,23,48,.04), 0 8px 24px -8px rgba(29,23,48,.10)",
        lift: "0 2px 4px rgba(29,23,48,.06), 0 18px 40px -12px rgba(91,63,200,.28)",
      },
      backgroundImage: {
        brand: "linear-gradient(120deg,#7c3aed 0%,#6366f1 45%,#3b82f6 75%,#ff7a6b 120%)",
        glow: "radial-gradient(60% 80% at 10% 0%,rgba(139,92,246,.16),transparent 60%),radial-gradient(50% 60% at 100% 10%,rgba(255,122,107,.14),transparent 60%)",
      },
      keyframes: {
        wave: { "0%,100%": { transform: "scaleY(.25)" }, "50%": { transform: "scaleY(1)" } },
      },
      animation: { wave: "wave 1.1s ease-in-out infinite" },
    },
  },
  plugins: [],
};
