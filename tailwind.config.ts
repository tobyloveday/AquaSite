import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Poppins", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      colors: {
        // Aqua Consultants brand (from the report template).
        aqua: {
          DEFAULT: "#124B6C", // navy
          dark: "#133F69",
          light: "#BDDFF4",
          blue: "#39A1CB",
          green: "#8EC14D",
          orange: "#F0A33A",
        },
      },
    },
  },
  plugins: [],
};
export default config;
