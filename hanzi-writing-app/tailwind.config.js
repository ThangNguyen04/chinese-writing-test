/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.js'],
  theme: {
    extend: {
      fontFamily: {
        // Khải thư giống nét viết tay; máy không có thì dùng Tống thể
        hanzi: ['"Kaiti SC"', 'STKaiti', 'KaiTi', '"Kaiti TC"', 'BiauKai', '"Noto Serif SC"', '"Songti SC"', 'serif']
      },
      boxShadow: { xs: '0 1px 2px 0 rgb(15 23 42 / 0.06)' }
    }
  }
};
