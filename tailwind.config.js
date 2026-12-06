/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: '#2563eb',
        'primary-dark': '#1d4ed8',
        'background-light': '#fffbf5',
        'background-dark': '#111821',
        coral: '#ff6b6b',
        sunny: '#ffb703',
        mint: '#10b981',
        lavender: '#8b5cf6',
        success: '#10b981',
        warning: '#f59e0b',
        accent: '#8b5cf6',
      },
      fontFamily: {
        display: ['Plus Jakarta Sans', 'sans-serif'],
      },
      borderRadius: {
        DEFAULT: '0.375rem',
        lg: '0.75rem',
        xl: '1rem',
        '2xl': '1.25rem',
        '3xl': '1.75rem',
        full: '9999px',
      },
    },
  },
  plugins: [],
};
