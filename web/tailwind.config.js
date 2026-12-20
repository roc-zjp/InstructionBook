/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F6F3EC",
        surface: {
          DEFAULT: "#FFFFFF",
          low: "#EFECE3",
          high: "#E7E2D6",
        },
        line: {
          DEFAULT: "#D8D2C5",
          strong: "#161513",
        },
        ink: {
          DEFAULT: "#161513",
          muted: "#5E5A52",
          subtle: "#8C867B",
        },
        vermilion: {
          DEFAULT: "#C83E1B",
          ink: "#A83012",
          bright: "#E0532F",
          tint: "#F5E4DE",
          onTint: "#7A2009",
        },
        blueprint: {
          DEFAULT: "#1C3B5E",
          tint: "#EAF0F5",
        },
        terminal: {
          DEFAULT: "#161513",
          surface: "#23211E",
          border: "#34312C",
          muted: "#A6A095",
        },
        ok: {
          DEFAULT: "#1F6E43",
          tint: "#E6F1EA",
        },
      },
      fontFamily: {
        serif: ['"Noto Serif SC"', '"Songti SC"', "Georgia", "serif"],
        display: ['"Noto Serif SC"', '"Songti SC"', "Georgia", "serif"],
        sans: ['"Noto Sans SC"', "-apple-system", "BlinkMacSystemFont", '"PingFang SC"', "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};
