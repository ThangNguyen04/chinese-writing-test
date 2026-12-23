// Module tạo trang bài tập PDF giống hệt mẫu "BÀI 4.1 - VIẾT CHỮ"
// Vẽ từng nét từ dữ liệu SVG: nét mới màu đỏ, nét cũ màu đen

import { findCharData } from './charData.js';
import { esc } from './dom.js';

/**
 * Tạo SVG hiển thị thứ tự nét từ nét 1 -> nét thứ `stepIndex`
 * Nét hiện tại (stepIndex) tô màu đỏ (#ef4444), các nét trước đó tô màu đen (#1e293b)
 */
export function createProgressiveStrokeSVG(strokes, stepIndex, size = 28) {
  const paths = strokes.slice(0, stepIndex + 1).map((d, idx) => {
    const color = idx === stepIndex ? "#e11d48" : "#1e293b";
    return `<path d="${d}" fill="${color}"></path>`;
  }).join("");

  return `
    <svg width="${size}" height="${size}" viewBox="0 0 1024 1024" style="display:inline-block; vertical-align:middle;">
      <g transform="scale(1, -1) translate(0, -900)">
        ${paths}
      </g>
    </svg>
  `;
}

/**
 * Tạo SVG chữ mẫu hoặc chữ mờ cho vào ô chữ Điền trong PDF
 * (Dùng trực tiếp vector của HanziWriter để đảm bảo máy nào xuất PDF cũng ra đúng font Khải Thể chuẩn)
 */
export function createFullCharSVG(strokes, color = "#111827", size = 42) {
  if (!strokes) return "";
  const paths = strokes.map(d => `<path d="${d}" fill="${color}"></path>`).join("");
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 1024 1024" style="position:relative; z-index:2;">
      <g transform="scale(1, -1) translate(0, -900)">
        ${paths}
      </g>
    </svg>
  `;
}

const CELLS_PER_ROW = 12;

function wordBlockHtml(item, charDataList, rowsPerWord) {
  const chars = Array.from(item.chars);
  const pinyins = item.pinyin.trim().split(/\s+/);

  // 1. Cột bên trái: Pinyin + Chữ Hán mẫu lớn
  const leftColsHtml = chars.map((ch, idx) => {
    const cData = charDataList[idx];
    return `
      <div class="pdf-char-col">
        <div class="pdf-pinyin-cell">${esc(pinyins[idx] || '')}</div>
        <div class="pdf-big-char-cell">${cData ? createFullCharSVG(cData.strokes, '#111827', 46) : esc(ch)}</div>
      </div>
    `;
  }).join('');

  // 2. Cột bên phải: Số nét (VD: 6画, 9画) + Dãy hình vẽ từng nét từ nét 1 -> hết
  const strokeLinesHtml = charDataList.map((cData) => {
    if (!cData) return '<div class="pdf-stroke-line"><span class="pdf-stroke-count">?画</span></div>';
    return `
      <div class="pdf-stroke-line">
        <span class="pdf-stroke-count">${cData.strokes.length}画</span>
        ${cData.strokes.map((_, s) => createProgressiveStrokeSVG(cData.strokes, s, 26)).join('')}
      </div>
    `;
  }).join('');

  // 3. Các dòng ô chữ Điền. Dòng đầu in mờ 3 lần cả từ để đồ theo, các ô còn lại để trống
  const practiceRowsHtml = Array.from({ length: rowsPerWord }, (_, row) => {
    const cells = Array.from({ length: CELLS_PER_ROW }, (_, col) => {
      const cData = charDataList[col % chars.length];
      const traced = row === 0 && col < chars.length * 3 && cData;
      return `<div class="pdf-tian-cell">${traced ? createFullCharSVG(cData.strokes, '#cbd5e1', 36) : ''}</div>`;
    }).join('');
    return `<div class="pdf-grid-row">${cells}</div>`;
  }).join('');

  return `
    <div class="pdf-word-block">
      <div class="pdf-header-row">
        ${leftColsHtml}
        <div class="pdf-strokes-area" style="grid-column: span ${Math.max(1, CELLS_PER_ROW - chars.length)};">
          <div class="pdf-meaning">${esc(item.meaning)}</div>${strokeLinesHtml}
        </div>
      </div>
      ${practiceRowsHtml}
    </div>
  `;
}

const MARGIN_X_MM = 10;
const MARGIN_Y_MM = 8;
const PAGE_WIDTH_MM = 190;
const PAGE_HEIGHT_MM = 281; // A4 trừ lề trên dưới

// Chia các từ thành từng trang A4. Mỗi trang là một canvas riêng: gộp tất cả vào một canvas
// thì vượt giới hạn của Safari trên iPad (khoảng 16,7 triệu pixel) và PDF ra trang trắng.
function splitIntoPages(sheet) {
  const maxHeight = (sheet.offsetWidth * PAGE_HEIGHT_MM) / PAGE_WIDTH_MM - 4;
  const pages = [];
  let used = Infinity;
  for (const block of [...sheet.children]) {
    const height = block.offsetHeight + parseFloat(getComputedStyle(block).marginBottom);
    if (used + height > maxHeight) {
      const page = document.createElement('div');
      page.className = 'pdf-page';
      pages.push(page);
      used = 0;
    }
    pages[pages.length - 1].append(block.cloneNode(true));
    used += height;
  }
  sheet.replaceChildren(...pages);
  return pages;
}

// onProgress(trang đang tạo, tổng số trang)
export async function exportWorksheetToPDF(wordList, rowsPerWord = 2, onProgress = () => {}) {
  const [{ default: html2canvas }, { jsPDF }, blocks] = await Promise.all([
    import('html2canvas'), // hai thư viện nặng, chỉ tải khi xuất PDF
    import('jspdf'),
    Promise.all(
      wordList.map(async (item) =>
        wordBlockHtml(item, await Promise.all(Array.from(item.chars).map(findCharData)), rowsPerWord)
      )
    )
  ]);
  const sheet = document.getElementById('pdf-sheet');
  sheet.innerHTML = blocks.join('');
  try {
    const pages = splitIntoPages(sheet);
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
    for (const [index, page] of pages.entries()) {
      onProgress(index + 1, pages.length);
      const canvas = await html2canvas(page, {
        scale: 2,
        backgroundColor: '#fff',
        logging: false,
        // html2canvas sao chép cả trang web mỗi lần chụp; chỉ giữ trang này và CSS thì nhanh hơn nhiều lần
        ignoreElements: (el) => !el.contains(page) && !page.contains(el) && !document.head.contains(el)
      });
      if (index > 0) pdf.addPage();
      const height = (canvas.height * PAGE_WIDTH_MM) / canvas.width;
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.98), 'JPEG', MARGIN_X_MM, MARGIN_Y_MM, PAGE_WIDTH_MM, height);
      canvas.width = 0; // trả bộ nhớ ngay, Safari trên iPad giữ canvas rất lâu
    }
    pdf.save('Bai-Tap-Viet-Chu-Han.pdf');
  } finally {
    sheet.replaceChildren();
  }
}
