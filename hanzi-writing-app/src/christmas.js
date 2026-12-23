// Giao diện Giáng sinh: tuyết, đồi thông, intro. Chỉ được tải trong tháng 12 (xem app.js); màu và dây đèn ở christmas.css.
import { loadCharData } from './charData.js';
import { $, toast } from './dom.js';
import { currentScript } from './search.js';

const OFF_KEY = 'xmas_off';
const INTRO_KEY = 'xmas_intro_day'; // intro tự chạy mỗi ngày một lần
const FLAKES = 28;
const INTRO_MS = 5600;
// [giản thể, phồn thể, pinyin, nghĩa], đối chiếu với CVDICT
const WORDS = [
  ['圣诞节', '聖誕節', 'shèng dàn jié', 'Lễ Giáng sinh'],
  ['平安夜', '平安夜', 'píng ān yè', 'Đêm Giáng sinh'],
  ['圣诞树', '聖誕樹', 'shèng dàn shù', 'Cây thông Noel'],
  ['圣诞老人', '聖誕老人', 'shèng dàn lǎo rén', 'Ông già Noel'],
  ['礼物', '禮物', 'lǐ wù', 'Quà tặng'],
  ['雪人', '雪人', 'xuě rén', 'Người tuyết'],
  ['铃铛', '鈴鐺', 'líng dang', 'Chuông nhỏ'],
  ['驯鹿', '馴鹿', 'xùn lù', 'Tuần lộc']
];
const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const between = (min, max) => min + Math.random() * (max - min);

function createSnow() {
  const snow = document.createElement('div');
  snow.className = 'xmas-snow';
  snow.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < FLAKES; i++) {
    const flake = document.createElement('i');
    const duration = between(9, 20);
    flake.style.cssText = `--x:${between(0, 100)}%;--size:${between(3, 8)}px;--opacity:${between(0.35, 0.9)};--drift:${between(-60, 60)}px;--duration:${duration}s;--delay:${-between(0, duration)}s`;
    snow.append(flake);
  }
  return snow;
}

// ---------- Đồi thông cuối trang ----------
const pine = (x, y, size, color) =>
  `<path transform="translate(${x} ${y}) scale(${size})" fill="${color}" d="M0-60 12-38H6L20-16H10L26 6H4V14H-4V6H-26L-10-16H-20L-6-38H-12Z"/>`;

function createScene() {
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.innerHTML = `
    <svg class="xmas-scene" viewBox="0 0 1200 110" preserveAspectRatio="xMidYMax slice">
      <path class="hill-back" d="M0 70Q200 20 420 60T860 50T1200 66V110H0Z"/>
      ${pine(130, 62, 0.75, '#4b8a6a')}${pine(210, 60, 0.95, '#2f7050')}${pine(280, 60, 0.7, '#4b8a6a')}
      ${pine(640, 66, 0.7, '#4b8a6a')}${pine(890, 60, 0.85, '#4b8a6a')}${pine(960, 64, 1, '#2f7050')}${pine(1080, 70, 0.75, '#4b8a6a')}
      <path class="hill" d="M0 92Q260 58 560 86T1200 82V110H0Z"/>
      ${pine(400, 92, 1.05, '#1f5c3f')}${pine(470, 96, 0.75, '#2f7050')}${pine(760, 94, 1, '#1f5c3f')}
    </svg>`;
  return holder;
}

// ---------- Intro: viết chữ 木 (cây), rồi chữ mọc lá thành cây thông ----------
const TIERS = [
  ['M512 330Q610 560 910 800Q820 850 720 812Q610 862 512 822Q414 862 304 812Q204 850 114 800Q414 560 512 330Z', '#1f5c3f', '512px 822px'],
  ['M512 190Q590 390 800 590Q715 632 640 600Q575 640 512 606Q449 640 384 600Q309 632 224 590Q434 390 512 190Z', '#2a7350', '512px 606px'],
  ['M512 40Q565 210 690 372Q625 408 575 382Q545 404 512 386Q479 404 449 382Q399 408 334 372Q459 210 512 40Z', '#378a62', '512px 386px']
];
const BALLS = [
  [430, 330, '#e8b23a'], [590, 340, '#d7364a'], [330, 540, '#d7364a'], [610, 520, '#8fb8ea'], [705, 560, '#e8b23a'],
  [215, 765, '#8fb8ea'], [370, 700, '#e8b23a'], [650, 730, '#d7364a'], [805, 768, '#e8b23a'], [512, 775, '#d7364a']
];

function treeSvg({ strokes, medians }) {
  // Dữ liệu nét có trục y hướng lên; đổi về tọa độ SVG
  const flip = 'scale(1,-1) translate(0,-900)';
  return `
    <svg class="xmas-tree" viewBox="0 -40 1024 1000" aria-hidden="true">
      <path class="grid-box" stroke-dasharray="26 20" d="M512 0V900M62 450H962"/><rect class="grid-box" x="62" y="0" width="900" height="900" rx="40"/>
      <path class="trunk" fill="#7a5236" d="M466 800H558L570 940H454Z"/>
      ${TIERS.map(([d, color, origin], i) => `<path class="tier" style="--i:${i};transform-origin:${origin}" fill="${color}" d="${d}"/>`).join('')}
      <defs>${strokes.map((d, i) => `<clipPath id="xmas-s${i}"><path d="${d}"/></clipPath>`).join('')}</defs>
      <g class="character" transform="${flip}">
        ${medians.map((points, i) => `<g clip-path="url(#xmas-s${i})"><path class="stroke" style="--i:${i}" pathLength="1" d="M${points.map((p) => p.join(' ')).join('L')}"/></g>`).join('')}
      </g>
      ${BALLS.map(([x, y, color], i) => `<circle class="ball" style="--i:${i}" cx="${x}" cy="${y}" r="24" fill="${color}"/>`).join('')}
      <path class="star" fill="#ffd45e" d="M512-38 537 22 602 27 552 69 568 132 512 97 456 132 472 69 422 27 487 22Z"/>
    </svg>`;
}

async function playIntro() {
  if (document.querySelector('.xmas-intro')) return;
  const data = await loadCharData('木');
  const intro = document.createElement('div');
  intro.className = 'xmas-intro';
  intro.setAttribute('role', 'dialog');
  intro.setAttribute('aria-label', 'Giáng sinh vui vẻ');
  intro.innerHTML = `
    ${treeSvg(data)}
    <div class="xmas-greeting">
      <p class="font-hanzi text-5xl">圣诞快乐</p>
      <p class="mt-2 text-lg text-[#ffe3a3]">shèng dàn kuài lè</p>
      <p class="mt-1 text-xl font-semibold">Giáng sinh vui vẻ</p>
    </div>
    <button type="button" class="xmas-skip">Chạm để bỏ qua</button>`;
  intro.prepend(createScene(), createSnow());

  const close = () => {
    clearTimeout(timer);
    document.removeEventListener('keydown', close, true);
    intro.classList.add('is-leaving');
    setTimeout(() => intro.remove(), 500);
  };
  const timer = setTimeout(close, INTRO_MS);
  intro.addEventListener('click', close);
  document.addEventListener('keydown', close, true);
  document.body.append(intro);
}

function wordPack() {
  const traditional = currentScript() === 'traditional';
  return WORDS.map(([simplified, trad, pinyin, meaning]) => ({
    chars: traditional ? trad : simplified,
    pinyin,
    meaning
  }));
}

// ---------- Bật / tắt ----------
let decorations = [];

function apply(on) {
  root.classList.toggle('xmas', on);
  for (const element of decorations) element.remove();
  decorations = on ? [createScene(), ...(reducedMotion ? [] : [createSnow()])] : [];
  document.body.append(...decorations);
  $('btn-xmas-toggle').textContent = on ? 'Tắt giao diện Giáng sinh' : 'Bật giao diện Giáng sinh';
  $('btn-xmas-intro').classList.toggle('hidden', !on || reducedMotion);
  $('btn-xmas-words').classList.toggle('hidden', !on);
}

// addWordPack(từ[]): thêm nhóm từ vào sổ, trả về số từ đã thêm
export function startChristmas({ addWordPack }) {
  const showIntro = () => playIntro().catch((e) => console.warn('Không chạy được intro:', e.message));
  $('xmas-controls').classList.remove('hidden');
  $('btn-xmas-intro').addEventListener('click', showIntro);
  $('btn-xmas-words').addEventListener('click', () => {
    const added = addWordPack(wordPack());
    toast(added ? `Đã thêm ${added} từ Giáng sinh vào sổ` : 'Sổ của bạn đã có đủ từ Giáng sinh');
  });
  $('btn-xmas-toggle').addEventListener('click', () => {
    const on = !root.classList.contains('xmas');
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, '1');
    apply(on);
  });

  const on = localStorage.getItem(OFF_KEY) !== '1';
  apply(on);
  const today = new Date().toDateString();
  if (on && !reducedMotion && localStorage.getItem(INTRO_KEY) !== today) {
    localStorage.setItem(INTRO_KEY, today);
    showIntro();
  }
}
