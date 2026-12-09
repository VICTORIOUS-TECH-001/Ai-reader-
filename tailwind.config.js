/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // Fire Counsel palette — deep AI-space foundation with molten orange accent.
        counsel: {
          // base surfaces (dark AI background)
          void: "#05060a",
          abyss: "#0a0c14",
          ink: "#0f1220",
          slate: "#161a2b",
          panel: "#1b2034",
          line: "#2a3047",
          // text
          mist: "#e7e9f0",
          ash: "#aab2c8",
          muted: "#6b748f",
          // molten orange accent
          ember: "#ff6a1a",
          flame: "#ff8c3a",
          glow: "#ffae6b",
          spark: "#ffd9b0",
          // semantic
          good: "#36d399",
          warn: "#fbbf24",
          bad: "#f87171",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "Segoe UI", "Roboto", "sans-serif"],
        reader: ["Charter", "Georgia", "Cambria", "serif"],
        mono: ["JetBrains Mono", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        ember: "0 0 0 1px rgba(255,106,26,0.35), 0 8px 30px -8px rgba(255,106,26,0.35)",
        panel: "0 10px 40px -12px rgba(0,0,0,0.6)",
      },
      backgroundImage: {
        "ai-grid":
          "radial-gradient(circle at 20% 10%, rgba(255,106,26,0.10), transparent 40%), radial-gradient(circle at 80% 90%, rgba(120,90,255,0.08), transparent 45%), linear-gradient(180deg,#05060a,#0a0c14)",
      },
      keyframes: {
        emberpulse: {
          "0%,100%": { opacity: "0.6" },
          "50%": { opacity: "1" },
        },
        rise: {
          "0%": { transform: "translateY(6px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
      },
      animation: {
        emberpulse: "emberpulse 2.4s ease-in-out infinite",
        rise: "rise 0.25s ease-out",
      },
    },
  },
  plugins: [],
};
