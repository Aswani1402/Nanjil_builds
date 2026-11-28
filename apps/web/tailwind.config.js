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
          orange: "#FF5500",
          black: "#000000",
          white: "#FFFFFF",
          yellow: "#FFE500",
          cyan: "#00E5FF",
          lime: "#00E676",
          gray: "#F4F4F0",
        },
        brand: {
          DEFAULT: "#FF5500",
          50: "#fff8f5",
          100: "#ffeee6",
          500: "#FF5500",
          600: "#e04b00",
          700: "#b83d00",
          900: "#732600",
        },
        slate: {
          850: "#151f32",
          900: "#0f172a",
        }
      },
      boxShadow: {
        'nb-sm': '2px 2px 0px #000000',
        'nb': '4px 4px 0px #000000',
        'nb-lg': '8px 8px 0px #000000',
        'nb-orange': '4px 4px 0px #FF5500',
      },
    },
  },
  plugins: [],
};
