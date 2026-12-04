import type { Config } from "tailwindcss";
export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Same palette and card shadow as the school frontend tables.
      colors: {
        brand: {
          50: "rgb(238 247 255 / <alpha-value>)",
          100: "rgb(217 236 255 / <alpha-value>)",
          200: "rgb(188 221 255 / <alpha-value>)",
          300: "rgb(142 200 255 / <alpha-value>)",
          400: "rgb(89 168 255 / <alpha-value>)",
          500: "rgb(52 136 251 / <alpha-value>)",
          600: "rgb(34 105 239 / <alpha-value>)",
          700: "rgb(26 83 220 / <alpha-value>)",
          800: "rgb(28 69 178 / <alpha-value>)",
          900: "rgb(29 61 140 / <alpha-value>)",
        },
      },
      boxShadow: {
        card: "0 4px 16px rgb(15 23 42 / 0.04)",
      },
    },
  },
  plugins: [],
} satisfies Config;
