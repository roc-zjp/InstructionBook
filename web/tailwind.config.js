/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F5F3EE",
        surface: {
          DEFAULT: "#FFFFFF",
          low: "#FAF9F6",
          high: "#EDEAE2",
        },
        line: {
          DEFAULT: "#E5E1D8",
          strong: "#CFC9BC",
        },
        ink: {
          DEFAULT: "#141413",
          muted: "#6B675F",
          subtle: "#928D83",
        },
        vermilion: {
          DEFAULT: "#D9481F",
          ink: "#C43B14",
          bright: "#F85E33",
          tint: "#FFEDE9",
          onTint: "#881F00",
        },
        blueprint: {
          DEFAULT: "#1E3A5F",
          tint: "#EDF1F5",
        },
        terminal: {
          DEFAULT: "#181817",
          surface: "#222220",
          border: "#2E2D2A",
          muted: "#9E9A91",
        },
        ok: {
          DEFAULT: "#1F6E43",
          tint: "#E8F3EC",
        },
      },
      fontFamily: {
        display: ['"Space Grotesk"', '"Noto Sans SC"', "sans-serif"],
        sans: ['"Noto Sans SC"', "-apple-system", "BlinkMacSystemFont", '"PingFang SC"', "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};
