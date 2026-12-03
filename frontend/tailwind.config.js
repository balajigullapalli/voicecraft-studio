/** @type {import('tailwindcss').Config} */

// Warm, print-inspired palette: paper, ink and a clay accent.
// The `violet` scale is remapped to clay so every accent in the app follows it.
const clay = {
  50: "#fbf1ec",
  100: "#f6e0d6",
  200: "#edc0ad",
  300: "#e29a7f",
  400: "#d67858",
  450: "#cf6a48",
  500: "#c65d3b",
  600: "#ad4c2e",
  700: "#8e3d26",
  800: "#6f3121",
  900: "#55271c",
};

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "Segoe UI", "sans-serif"],
        display: ['"Fraunces"', "Georgia", "serif"],
      },
      colors: {
        paper: { DEFAULT: "#f7f3ec", card: "#fffdf9", line: "#e6ddcf" },
        ink: { DEFAULT: "#1f1b16", soft: "#5c5348", faint: "#8f8577" },
        violet: clay,
        clay,
        sage: { 100: "#e4e8dc", 500: "#6b7b5c", 700: "#4b5940" },
        coral: { 400: "#d9826a", 500: "#c4644a" },
        night: { DEFAULT: "#161310", card: "#201c18", line: "#352f29" },
      },
      boxShadow: {
        soft: "0 1px 0 rgba(31,27,22,.04), 0 6px 18px -10px rgba(31,27,22,.18)",
        lift: "0 1px 0 rgba(31,27,22,.06), 0 12px 28px -14px rgba(31,27,22,.35)",
      },
      backgroundImage: {
        brand: "linear-gradient(0deg,#c65d3b,#c65d3b)",
        glow: "none",
      },
      keyframes: {
        wave: { "0%,100%": { transform: "scaleY(.25)" }, "50%": { transform: "scaleY(1)" } },
      },
      animation: { wave: "wave 1.1s ease-in-out infinite" },
    },
  },
  plugins: [],
};
