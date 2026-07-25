/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        vazir: ['Vazirmatn', 'system-ui', 'sans-serif'],
      },
      colors: {
        blue: {
          500: '#3B82F6',
          600: '#2563EB',
          700: '#1D4ED8',
        },
        dark: {
          900: '#0F172A',
          800: '#1E293B',
          700: '#334155',
          600: '#475569',
        },
        light: {
          100: '#F8FAFC',
          200: '#E2E8F0',
          300: '#94A3B8',
          400: '#64748B',
        },
        accentgreen: {
          400: '#4ADE80',
          500: '#22C55E',
        },
        accentred: {
          400: '#F87171',
          500: '#EF4444',
        },
        accentyellow: {
          400: '#FACC15',
        },
        suitred: '#991B1B',
        suitblack: '#1E293B',
      },
      boxShadow: {
        glow: '0 10px 30px -8px rgba(59,130,246,0.35)',
      },
    },
  },
  plugins: [],
}
