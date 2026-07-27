/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        vazir: ['Vazirmatn', 'system-ui', 'sans-serif'],
        display: ['"Kalameh"', '"Vazirmatn"', 'system-ui', 'sans-serif'],
      },
      colors: {
        // رنگ برند اصلی: طلایی سلطنتی (جایگزین آبی قبلی)
        blue: {
          400: '#E9C877',
          500: '#D4A94C',
          600: '#BF8F2E',
          700: '#8A631C',
        },
        gold: {
          200: '#F4E3B2',
          300: '#EBD08C',
          400: '#E0B860',
          500: '#D4A94C',
          600: '#BF8F2E',
          700: '#8A631C',
          800: '#5E4213',
        },
        // پس‌زمینه: قرمز شرابی تیره (جایگزین سرمه‌ای قبلی)
        dark: {
          900: '#1C0A0E',
          850: '#230D12',
          800: '#2C1017',
          700: '#3C1620',
          600: '#4E1D2A',
        },
        light: {
          100: '#FBF4E9',
          200: '#E9D9C4',
          300: '#B79A8E',
          400: '#8A7269',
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
        suitred: '#C0435A',
        suitblack: '#2C1017',
        wine: {
          950: '#150609',
          900: '#1C0A0E',
          800: '#2C1017',
          700: '#3C1620',
          600: '#4E1D2A',
          500: '#6B2837',
        },
      },
      backgroundImage: {
        'felt-radial': 'radial-gradient(circle at 50% 0%, rgba(212,169,76,0.12), transparent 60%)',
        'gold-sheen': 'linear-gradient(135deg, #F4E3B2 0%, #D4A94C 45%, #8A631C 100%)',
        'gold-sheen-soft': 'linear-gradient(135deg, #E0B860 0%, #BF8F2E 100%)',
      },
      boxShadow: {
        glow: '0 10px 30px -8px rgba(212,169,76,0.35)',
        'gold-sm': '0 2px 10px -2px rgba(212,169,76,0.35)',
      },
    },
  },
  plugins: [],
}