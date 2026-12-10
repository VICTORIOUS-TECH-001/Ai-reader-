/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        // Fire Counsel palette sampled from the supplied logo / dark AI background.
        counsel: {
          void: "#0B080A",
          abyss: "#0C0A0B",
          ink: "#151014",
          slate: "#211716",
          panel: "#2A1D19",
          line: "#4A3026",
          mist: "#F4EBE7",
          ash: "#C9B4AC",
          muted: "#927A72",
          ember: "#FB5A17",
          flame: "#EF6C1B",
          glow: "#FF9E2F",
          spark: "#FFD262",
          good: "#53D39B",
          warn: "#FBBF24",
          bad: "#F87171",
          info: "#7AA7FF",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "Segoe UI", "Roboto", "sans-serif"],
        reader: ["Charter", "Georgia", "Cambria", "serif"],
        mono: ["JetBrains Mono", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        ember: "0 0 0 1px rgba(251,90,23,0.35), 0 10px 34px -10px rgba(251,90,23,0.45)",
        panel: "0 12px 44px -14px rgba(0,0,0,0.75)",
      },
      backgroundImage: {
        "ai": "url('/brand/dark-ai-background.jpg')",
        "ember": "linear-gradient(135deg, #FB5A17, #FF9E2F)",
      },
      keyframes: {
        emberpulse: {
          "0%,100%": { opacity: "0.55" },
          "50%": { opacity: "1" },
        },
        rise: {
          "0%": { transform: "translateY(6px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" },
        },
        shimmer: {
          "0%": { backgroundPosition: "0% 50%" },
          "100%": { backgroundPosition: "100% 50%" },
        },
      },
      animation: {
        emberpulse: "emberpulse 2.4s ease-in-out infinite",
        rise: "rise 0.24s ease-out",
        shimmer: "shimmer 3s linear infinite",
      },
    },
  },
  plugins: [],
};
