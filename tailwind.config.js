/** @type {import('tailwindcss').Config} */
export default {
  // `class` lets ThemeProvider switch Light/Dark/System on <html>. System is
  // the default and follows the OS/browser preference live via matchMedia.
  darkMode: "class",
  content: ["./index.html", "./operator.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {},
  },
  plugins: [],
};
