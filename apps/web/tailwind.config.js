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
        black: "#151515",
        white: "#FFFFFF",
        nb: {
          terracotta: "#7D301A",
          "terracotta-dark": "#642612",
          burnt: "#B94D24",
          "burnt-dark": "#9C3E1A",
          cream: "#FEF7EC",
          peach: "#FFE1C3",
          charcoal: "#2C2624",
          ink: "#2C2624",
          paper: "#FFFFFF",
        },
      },
      boxShadow: {
        "nb-xs": "2px 2px 0 0 #2C2624",
        "nb-sm": "3px 3px 0 0 #2C2624",
        "nb": "4px 4px 0 0 #2C2624",
        "nb-md": "5px 5px 0 0 #2C2624",
        "nb-lg": "6px 6px 0 0 #2C2624",
        "nb-xl": "8px 8px 0 0 #2C2624",
      },
    },
  },
  plugins: [],
};
