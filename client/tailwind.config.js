/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./public/index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef6ff',
          100: '#d9ebff',
          500: '#1d6feb',
          600: '#1558c4',
          700: '#11449c',
          900: '#0b2b66',
        },
      },
    },
  },
  plugins: [],
};
