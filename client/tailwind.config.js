/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./public/index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          primary: '#800000',
          primaryDark: '#5C0000',
          primarySoft: '#F6E7E7',
          accent: '#E6B422',
          accentText: '#3B2A00',
          cream: '#EFE9DC',
          surface: '#FBF8F2',
          ink: '#2B1B1B',
        },
        success: '#2E8B57',
        warning: '#B26A00',
        danger: '#C62828',
        info: '#1D5FA8',
      },
      boxShadow: {
        soft: '0 4px 20px -2px rgba(43, 27, 27, 0.06), 0 2px 6px -1px rgba(43, 27, 27, 0.04)',
        elevated: '0 12px 32px -4px rgba(43, 27, 27, 0.10), 0 4px 12px -2px rgba(43, 27, 27, 0.05)',
      },
    },
  },
  plugins: [],
};
