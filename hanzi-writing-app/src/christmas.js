// Giao diện Giáng sinh: tuyết, đồi thông, intro kèm bài học viết, con trỏ rắc tuyết. Chỉ được tải trong tháng 12 (xem app.js); màu và dây đèn ở christmas.css.
import { findCharData, loadCharData } from './charData.js';
import { $, toast } from './dom.js';
import { currentScript } from './search.js';

const OFF_KEY = 'xmas_off';
const INTRO_KEY = 'xmas_intro_day'; // intro tự chạy mỗi ngày một lần
const FLAKES = 28;
// Thời gian tính bằng giây. START_S phải khớp --start của .xmas-word trong christmas.css
const GREETING_S = 8;
const START_S = 0.5; // chờ khung chữ hiện ra rồi mới viết
const STROKE_S = 0.3;
const MAX_WRITE_S = 8; // từ nhiều nét (phồn thể) thì viết nhanh hơn để không quá lâu
const HOLD_S = 1.8; // viết xong dừng lại cho kịp nhìn
const TRAIL_GAP_MS = 60;
// [giản thể, phồn thể, pinyin, nghĩa, hình], đối chiếu với CVDICT
const WORDS = [
  ['圣诞节', '聖誕節', 'shèng dàn jié', 'Lễ Giáng sinh', '🎉'],
  ['平安夜', '平安夜', 'píng ān yè', 'Đêm Giáng sinh', '🌙'],
  ['圣诞树', '聖誕樹', 'shèng dàn shù', 'Cây thông Noel', '🎄'],
  ['圣诞老人', '聖誕老人', 'shèng dàn lǎo rén', 'Ông già Noel', '🎅'],
  ['礼物', '禮物', 'lǐ wù', 'Quà tặng', '🎁'],
  ['雪人', '雪人', 'xuě rén', 'Người tuyết', '⛄'],
  ['铃铛', '鈴鐺', 'líng dang', 'Chuông nhỏ', '🔔'],
  ['驯鹿', '馴鹿', 'xùn lù', 'Tuần lộc', '🦌']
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

// ---------- Con trỏ chuột rắc tuyết ----------
function createTrail() {
  const trail = document.createElement('div');
  trail.className = 'xmas-trail';
  trail.setAttribute('aria-hidden', 'true');
  let last = 0;
  document.addEventListener('pointermove', (event) => {
    if (!trail.isConnected || event.pointerType !== 'mouse' || event.timeStamp - last < TRAIL_GAP_MS) return;
    last = event.timeStamp;
    const flake = document.createElement('i');
    flake.style.cssText = `left:${event.clientX}px;top:${event.clientY}px;--size:${between(9, 18)}px`;
    trail.append(flake);
    const drift = between(-28, 28);
    flake.animate(
      [
        { opacity: 0.95, transform: 'translate(-50%, -50%)' },
        { opacity: 0, transform: `translate(calc(-50% + ${drift}px), ${between(70, 130)}px) rotate(${drift * 6}deg)` }
      ],
      { duration: between(1000, 1700), easing: 'ease-in' }
    ).onfinish = () => flake.remove();
  });
  return trail;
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

// Dữ liệu nét có trục y hướng lên; đổi về tọa độ SVG
const FLIP = 'scale(1,-1) translate(0,-900)';

// Các nét tự viết theo thứ tự: một đường to chạy dọc giữa nét, cắt theo đúng hình nét. Nhịp viết đặt bằng biến CSS.
function writtenStrokes({ strokes, medians }, id, firstIndex = 0) {
  return `
    <defs>${strokes.map((d, i) => `<clipPath id="${id}-${i}"><path d="${d}"/></clipPath>`).join('')}</defs>
    ${medians.map((points, i) => `<g clip-path="url(#${id}-${i})"><path class="xmas-stroke" style="--i:${firstIndex + i}" pathLength="1" d="M${points.map((p) => p.join(' ')).join('L')}"/></g>`).join('')}`;
}

function treeSvg(data) {
  return `
    <svg class="xmas-tree" viewBox="0 -40 1024 1000" aria-hidden="true">
      <path class="grid-box" stroke-dasharray="26 20" d="M512 0V900M62 450H962"/><rect class="grid-box" x="62" y="0" width="900" height="900" rx="40"/>
      <path class="trunk" fill="#7a5236" d="M466 800H558L570 940H454Z"/>
      ${TIERS.map(([d, color, origin], i) => `<path class="tier" style="--i:${i};transform-origin:${origin}" fill="${color}" d="${d}"/>`).join('')}
      <g class="character" transform="${FLIP}">${writtenStrokes(data, 'xmas-tree')}</g>
      ${BALLS.map(([x, y, color], i) => `<circle class="ball" style="--i:${i}" cx="${x}" cy="${y}" r="24" fill="${color}"/>`).join('')}
      <path class="star" fill="#ffd45e" d="M512-38 537 22 602 27 552 69 568 132 512 97 456 132 472 69 422 27 487 22Z"/>
    </svg>`;
}

// Mỗi trang của intro: { html, seconds } (seconds: tự sang trang sau bao lâu)
const greetingSlide = (tree) => ({
  seconds: GREETING_S,
  html: `
    ${treeSvg(tree)}
    <div class="xmas-greeting">
      <p class="font-hanzi text-3xl sm:text-5xl sm:leading-snug">圣诞快乐，<span class="whitespace-nowrap">🍊 世界第一可爱 🤗🥰</span></p>
      <p class="mt-2 text-lg text-[#ffe3a3]"><span class="whitespace-nowrap">shèng dàn kuài lè,</span> <span class="whitespace-nowrap">🍊 shì jiè dì yī kě ài 🤗🥰</span></p>
      <p class="mt-1 text-xl font-semibold"><span class="whitespace-nowrap">Giáng sinh vui vẻ,</span> <span class="whitespace-nowrap">🍊 đáng iu số 1 thế giới 🤗🥰</span></p>
    </div>`
});

async function wordSlide({ chars, pinyin, meaning }, icon) {
  const characters = [...chars];
  const syllables = pinyin.split(' ');
  const data = await Promise.all(characters.map(findCharData));
  const total = data.reduce((sum, item) => sum + (item?.strokes.length ?? 0), 0);
  const step = Math.min(STROKE_S, MAX_WRITE_S / Math.max(total, 1));
  let written = 0;
  const cells = characters.map((char, i) => {
    const first = written;
    written += data[i]?.strokes.length ?? 0;
    // Thiếu dữ liệu nét (mất mạng) thì hiện chữ in thay cho nét viết
    const drawing = data[i]
      ? `<g transform="${FLIP}">${data[i].strokes.map((d) => `<path class="ghost" d="${d}"/>`).join('')}${writtenStrokes(data[i], `xmas-word-${i}`, first)}</g>`
      : `<text class="font-hanzi" x="512" y="850" text-anchor="middle" font-size="900" fill="currentColor">${char}</text>`;
    return `
      <div class="cell">
        <svg viewBox="-50 -50 1124 1124" role="img" aria-label="${char}">
          <path class="grid-box" stroke-dasharray="26 20" d="M512-50V1074M-50 512H1074M-50-50 1074 1074M1074-50-50 1074"/>${drawing}
        </svg>
        <p class="mt-1.5 text-lg sm:text-2xl text-[#ffe3a3]">${syllables[i]}</p>
      </div>`;
  });
  return {
    seconds: START_S + total * step + HOLD_S,
    html: `
      <div class="xmas-word" style="--n:${characters.length};--step:${step}s">
        <div class="cells">${cells.join('')}</div>
        <p class="mt-3 text-2xl sm:text-3xl font-semibold">${icon} ${meaning}</p>
      </div>`
  };
}

// Intro chạy như một chuỗi story: lời chúc, rồi viết mẫu từng từ. Chạm để sang trang, thanh trên cùng đếm giờ.
async function playIntro() {
  const tree = await loadCharData('木');
  if (document.querySelector('.xmas-intro')) return;
  const words = wordPack();
  for (const { chars } of words) [...chars].forEach(findCharData); // tải sẵn trong lúc xem lời chúc
  const slides = [() => greetingSlide(tree), ...words.map((word, i) => () => wordSlide(word, WORDS[i][4]))];

  const intro = document.createElement('div');
  intro.className = 'xmas-intro';
  intro.setAttribute('role', 'dialog');
  intro.setAttribute('aria-label', 'Giáng sinh vui vẻ');
  intro.innerHTML = `
    <div class="xmas-progress"></div>
    <button type="button" class="xmas-skip" data-action="skip">Bỏ qua</button>
    <div class="xmas-stage"></div>
    <p class="xmas-hint">Chạm để học viết ${words.length} từ Giáng sinh</p>
    <div class="xmas-nav">
      <button type="button" data-action="back">‹ Trước</button>
      <button type="button" data-action="replay">Viết lại</button>
      <button type="button" data-action="next">Tiếp ›</button>
    </div>`;
  intro.prepend(createScene(), createSnow());
  const progress = intro.querySelector('.xmas-progress');
  const stage = intro.querySelector('.xmas-stage');
  let current = 0;

  const close = () => {
    if (intro.classList.contains('is-leaving')) return;
    document.removeEventListener('keydown', onKey, true);
    intro.classList.add('is-leaving');
    setTimeout(() => intro.remove(), 500);
  };
  const show = async (index) => {
    if (index >= slides.length) return close();
    current = Math.max(index, 0);
    const wanted = current;
    const { html, seconds } = await slides[wanted]();
    if (wanted !== current) return; // đã sang trang khác trong lúc chờ tải nét
    intro.classList.toggle('is-lesson', wanted > 0);
    stage.innerHTML = html;
    progress.innerHTML = slides.map((_, i) => `<i class="${i < wanted ? 'is-done' : i === wanted ? 'is-current' : ''}"></i>`).join('');
    progress.style.setProperty('--seconds', `${seconds}s`);
  };
  const actions = { skip: close, back: () => show(current - 1), replay: () => show(current), next: () => show(current + 1) };
  const onKey = (event) => {
    const action = { Escape: 'skip', ArrowLeft: 'back', ArrowRight: 'next' }[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    actions[action]();
  };
  progress.addEventListener('animationend', actions.next);
  intro.addEventListener('click', (event) => actions[event.target.closest('button')?.dataset.action ?? 'next']());
  document.addEventListener('keydown', onKey, true);
  document.body.append(intro);
  await show(0);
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
const trail = createTrail();
let decorations = [];

function apply(on) {
  root.classList.toggle('xmas', on);
  for (const element of decorations) element.remove();
  decorations = on ? [createScene(), ...(reducedMotion ? [] : [createSnow(), trail])] : [];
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
