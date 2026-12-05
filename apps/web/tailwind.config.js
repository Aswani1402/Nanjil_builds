/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        nb: {
          apricot: "#FDE7D2",
          orange: "#EFA36B",
          terracotta: "#B94E24",
          "terracotta-dark": "#963D18",
          charcoal: "#292522",
          warm: "#FFF7ED",
          white: "#FFFFFF",
        },
        brand: {
          DEFAULT: "#B94E24",
          50: "#FFF7ED",
          100: "#FDE7D2",
          200: "#F8D3AE",
          300: "#EFA36B",
          400: "#D96A38",
          500: "#B94E24",
          600: "#963D18",
          700: "#7A3113",
          800: "#5C2510",
          900: "#3F190B",
        },
      },
      boxShadow: {
        soft: "0 1px 2px rgba(41, 37, 34, 0.06), 0 4px 12px rgba(41, 37, 34, 0.06)",
        "soft-md": "0 2px 4px rgba(41, 37, 34, 0.08), 0 10px 28px rgba(41, 37, 34, 0.10)",
      },
    },
  },
  plugins: [],
};
