/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        graphite: {
          950: '#0B0E14',
          900: '#111622',
          850: '#161D2B',
          800: '#1F293D',
          700: '#2E3A52',
          600: '#435373',
          400: '#8E9EB8',
          200: '#D2DAE8',
        },
        electric: {
          blue: '#38BDF8',
          deepBlue: '#2563EB',
          violet: '#8B5CF6',
          purple: '#A855F7',
        },
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
