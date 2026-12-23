import { charCompleted, initAccount, wordsChanged } from './account.js';
import { findCharData, loadCharData } from './charData.js';
import { $, esc, icon, toast } from './dom.js';
import { hideHistory, initHistory, recordSearch, setHistoryAvailable } from './history.js';
import { createInkGrid } from './ink.js';
import { createFullCharSVG, createProgressiveStrokeSVG, exportWorksheetToPDF } from './pdfExport.js';
import { currentScript, hideSearchResults, initSearch, search } from './search.js';
import { canSpeak, speak } from './speech.js';
import { createStrokeWriter } from './strokeWriter.js';

const DEFAULT_WORDS = [
  { chars: '年级', pinyin: 'nián jí', meaning: 'Năm học / Lớp' },
  { chars: '暑假', pinyin: 'shǔ jià', meaning: 'Kỳ nghỉ hè' },
  { chars: '请教', pinyin: 'qǐng jiào', meaning: 'Xin chỉ giáo' },
  { chars: '学习', pinyin: 'xué xí', meaning: 'Học tập' }
];
const CELLS_PER_ROW = 4;
const defaultWords = () => DEFAULT_WORDS.map((w) => ({ ...w }));

let words = JSON.parse(localStorage.getItem('hanzi_wordlist') || 'null') || defaultWords();
let selected = new Set(words.map((_, i) => i)); // các từ được tick để xuất PDF
let learnedChars = new Set(JSON.parse(localStorage.getItem('hanzi_learned') || '[]'));
let currentWordIndex = 0;
let currentCharIndex = 0;

const storeWords = () => localStorage.setItem('hanzi_wordlist', JSON.stringify(words));
const storeLearned = () => localStorage.setItem('hanzi_learned', JSON.stringify([...learnedChars]));
const saveWords = () => {
  storeWords();
  wordsChanged();
};
const charsOf = (index) => Array.from(words[index]?.chars ?? '');
const currentChar = () => charsOf(currentWordIndex)[currentCharIndex];

// ---------- Sổ từ vựng ----------
function renderWordList() {
  $('word-list').innerHTML = words
    .map((word, i) => {
      const learned = charsOf(i).every((c) => learnedChars.has(c));
      return `
      <li class="word-item ${i === currentWordIndex ? 'is-active' : ''}" data-index="${i}">
        <input type="checkbox" class="word-cb w-5 h-5 accent-[#2d426d] dark:accent-sky-500 shrink-0 cursor-pointer" ${selected.has(i) ? 'checked' : ''} aria-label="Chọn ${esc(word.chars)} để xuất PDF" />
        <button type="button" class="word-nav flex-1 min-w-0 text-left py-2.5 pl-1">
          <span class="flex flex-wrap items-baseline gap-x-2">
            <span class="word-chars font-hanzi text-2xl text-slate-900 dark:text-slate-100">${esc(word.chars)}</span>
            <span class="text-sm font-semibold text-[#2d426d] dark:text-sky-400 truncate">${esc(word.pinyin)}</span>
            ${learned ? `<span class="self-center text-emerald-600 dark:text-emerald-400" title="Đã thuộc">${icon('check')}<span class="sr-only">Đã thuộc</span></span>` : ''}
          </span>
          <span class="block text-sm text-slate-500 dark:text-slate-400 truncate">${esc(word.meaning)}</span>
        </button>
        <button type="button" class="btn-del icon-btn text-slate-400" aria-label="Xóa ${esc(word.chars)}">${icon('x')}</button>
      </li>`;
    })
    .join('');
  $('learned-counter').textContent = `Đã thuộc: ${learnedChars.size} chữ`;
  renderSelection();
}

function markActiveWord() {
  [...$('word-list').children].forEach((item, i) => item.classList.toggle('is-active', i === currentWordIndex));
}

function renderSelection() {
  $('btn-select-all').textContent = selected.size === words.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả';
  $('export-label').textContent = `Xuất PDF (${selected.size})`;
}

function removeWord(index) {
  if (words.length <= 1) return toast('Sổ từ vựng cần còn ít nhất một từ');
  const [word] = words.splice(index, 1);
  const wasSelected = selected.has(index);
  selected = new Set([...selected].filter((i) => i !== index).map((i) => (i > index ? i - 1 : i)));
  saveWords();
  const wasCurrent = index === currentWordIndex;
  if (index < currentWordIndex) currentWordIndex -= 1;
  renderWordList();
  if (wasCurrent) selectWord(Math.min(index, words.length - 1));
  toast(`Đã xóa ${word.chars}`, { label: 'Hoàn tác', run: () => restoreWord(word, index, wasSelected) });
}

function restoreWord(word, index, wasSelected) {
  if (words.some((w) => w.chars === word.chars)) return; // đã được thêm lại
  const at = Math.min(index, words.length);
  words.splice(at, 0, word);
  selected = new Set([...selected].map((i) => (i >= at ? i + 1 : i)));
  if (wasSelected) selected.add(at);
  if (at <= currentWordIndex) currentWordIndex += 1;
  saveWords();
  renderWordList();
}

function addWordToTop(word) {
  const existing = words.findIndex((w) => w.chars === word.chars);
  if (existing !== -1) {
    words.splice(existing, 1);
    selected = new Set([...selected].filter((i) => i !== existing).map((i) => (i > existing ? i - 1 : i)));
  }
  words.unshift(word);
  selected = new Set([0, ...[...selected].map((i) => i + 1)]);
  saveWords();
  renderWordList();
  selectWord(0);
}

// Thêm cả nhóm từ vào đầu sổ, bỏ qua từ đã có. Trả về số từ đã thêm.
function addWordPack(pack) {
  const known = new Set(words.map((w) => w.chars));
  const added = pack.filter((w) => !known.has(w.chars));
  if (!added.length) return 0;
  words.unshift(...added);
  selected = new Set([...added.keys(), ...[...selected].map((i) => i + added.length)]);
  saveWords();
  renderWordList();
  selectWord(0);
  showWritingArea();
  return added.length;
}

// Trên điện thoại sổ từ nằm dưới ô viết: chọn từ xong thì cuộn lên để thấy từ vừa chọn
function showWritingArea() {
  const title = $('current-word-title');
  const { top, bottom } = title.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) title.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Khu vực viết ----------
let writer = null;
let ink = null;

function selectWord(index, charIndex = 0) {
  currentWordIndex = index;
  const word = words[index];
  $('current-word-title').textContent = word.chars;
  $('current-word-pinyin').textContent = word.pinyin;
  $('current-word-meaning').textContent = word.meaning;
  $('btn-open-hanzii').href = `https://hanzii.net/search/word/${encodeURIComponent(word.chars)}?hl=vi`;
  ink.reset();
  markActiveWord();
  selectChar(charIndex);
}

function selectChar(index) {
  currentCharIndex = index;
  $('quiz-feedback').textContent = '';
  setNextVisible(false);
  renderCharSelector();
  writer.show(currentChar());
  renderStrokes(currentChar());
  // Tải trước các chữ sắp viết để chuyển chữ không phải chờ
  for (const char of [...charsOf(currentWordIndex), ...charsOf(currentWordIndex + 1)]) loadCharData(char).catch(() => {});
}

function renderCharSelector() {
  $('char-selector').innerHTML = charsOf(currentWordIndex)
    .map((char, i) => `
      <button type="button" class="char-btn" data-index="${i}" aria-pressed="${i === currentCharIndex}">${esc(char)}${
        learnedChars.has(char)
          ? '<span class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-600 border-2 border-white dark:border-[#1e293b]" title="Đã thuộc"></span>'
          : ''
      }</button>`)
    .join('');
}

async function renderStrokes(char) {
  const preview = $('stroke-order-preview');
  const data = await findCharData(char);
  if (char !== currentChar()) return; // đã chuyển sang chữ khác trong lúc chờ

  $('stroke-count-badge').textContent = data ? `${data.strokes.length} nét` : '? nét';
  preview.innerHTML = data
    ? data.strokes
        .map((_, i) => `<div class="p-1 bg-white border border-slate-200 dark:border-slate-600 rounded-xl">${createProgressiveStrokeSVG(data.strokes, i, 40)}</div>`)
        .join('')
    : '<span class="text-sm text-rose-600 dark:text-rose-400">Không tải được dữ liệu nét của chữ này.</span>';

  const outline = data
    ? createFullCharSVG(data.strokes, '#cbd5e1', 110)
    : `<span class="font-hanzi text-7xl text-slate-300">${esc(char)}</span>`;
  document.querySelectorAll('.freehand-outline').forEach((el) => { el.innerHTML = outline; });
}

// Chữ kế tiếp trong từ, hết từ thì sang từ sau
function nextTarget() {
  if (currentCharIndex + 1 < charsOf(currentWordIndex).length) return { word: currentWordIndex, char: currentCharIndex + 1 };
  return currentWordIndex + 1 < words.length ? { word: currentWordIndex + 1, char: 0 } : null;
}

function startQuiz() {
  const char = currentChar();
  const feedback = $('quiz-feedback');
  setNextVisible(false);
  feedback.textContent = 'Viết từng nét vào ô bên trên';
  writer.quiz({
    onMistake: (s) => { feedback.textContent = `Chưa đúng nét ${s.strokeNum + 1}, thử lại nhé`; },
    onCorrectStroke: (s) => { feedback.textContent = `Đúng nét ${s.strokeNum + 1}, còn ${s.strokesRemaining} nét`; },
    onComplete: ({ totalMistakes }) => {
      feedback.textContent = totalMistakes ? `Hoàn thành ${char}, sai ${totalMistakes} lần` : `Hoàn hảo! Viết đúng hết ${char}`;
      learnedChars.add(char);
      storeLearned();
      charCompleted(char, totalMistakes);
      renderWordList();
      renderCharSelector();
      showNextButton();
    }
  });
}

// Đang có nút "Viết tiếp" thì nút tự viết lùi thành nút phụ "Viết lại"
function setNextVisible(visible) {
  $('btn-next').classList.toggle('hidden', !visible);
  $('btn-quiz').classList.toggle('btn-primary', !visible);
  $('btn-quiz').classList.toggle('btn-soft', visible);
  $('quiz-label').textContent = visible ? 'Viết lại' : 'Tự viết (chấm điểm)';
}

function showNextButton() {
  const next = nextTarget();
  if (!next) return;
  $('btn-next').innerHTML = `<span>Viết tiếp <span class="font-hanzi text-xl">${esc(charsOf(next.word)[next.char])}</span></span>${icon('chevron')}`;
  setNextVisible(true);
}

function goNext() {
  const next = nextTarget();
  if (!next) return;
  if (next.word === currentWordIndex) selectChar(next.char);
  else selectWord(next.word, next.char);
  startQuiz();
}

// Chữ chưa tải được dữ liệu nét thì HanziWriter báo lỗi khi thao tác
function withStrokeData(action) {
  try {
    action();
  } catch {
    toast('Chưa có dữ liệu nét của chữ này. Kiểm tra mạng rồi thử lại.');
  }
}

// ---------- Viết tự do ----------
function createCell() {
  const cell = document.createElement('div');
  cell.className = 'tian-zi-ge-canvas rounded-2xl';
  cell.innerHTML = '<div class="freehand-outline"></div><canvas class="freehand-canvas"></canvas>';
  return cell;
}

function renderFreehandGrid() {
  const count = (parseInt($('pdf-rows').value, 10) || 2) * CELLS_PER_ROW;
  ink.setCellCount(count);
  $('freehand-desc').textContent = `Đồ theo nét mờ hoặc tự viết vào ${count} ô bên dưới.`;
}

function setTool(tool) {
  ink.setTool(tool);
  $('tool-pen').setAttribute('aria-pressed', String(tool === 'pen'));
  $('tool-eraser').setAttribute('aria-pressed', String(tool === 'eraser'));
}

// ---------- Sự kiện ----------
function togglePressed(button) {
  const pressed = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(pressed));
  return pressed;
}

function bindWordList() {
  const indexOf = (event) => Number(event.target.closest('li').dataset.index);
  $('word-list').addEventListener('change', (event) => {
    if (event.target.checked) selected.add(indexOf(event));
    else selected.delete(indexOf(event));
    renderSelection();
  });
  $('word-list').addEventListener('click', (event) => {
    if (event.target.closest('.btn-del')) removeWord(indexOf(event));
    else if (event.target.closest('.word-nav')) {
      selectWord(indexOf(event));
      showWritingArea();
    }
  });
  $('btn-select-all').addEventListener('click', () => {
    selected = selected.size === words.length ? new Set() : new Set(words.keys());
    renderWordList();
  });
  $('manual-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const chars = $('manual-hanzi').value.trim();
    if (!chars) return;
    addWordToTop({
      chars,
      pinyin: $('manual-pinyin').value.trim(),
      meaning: $('manual-meaning').value.trim() || 'Từ tự thêm'
    });
    event.target.reset();
  });
}

function bindWriting() {
  $('char-selector').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) selectChar(Number(button.dataset.index));
  });
  $('btn-quiz').addEventListener('click', () => withStrokeData(startQuiz));
  $('btn-next').addEventListener('click', () => withStrokeData(goNext));
  $('btn-animate').addEventListener('click', () => {
    $('quiz-feedback').textContent = '';
    withStrokeData(() => writer.animate());
  });
  $('btn-toggle-outline').addEventListener('click', (event) =>
    withStrokeData(() => event.currentTarget.setAttribute('aria-pressed', String(writer.toggleOutline())))
  );
  if (canSpeak) $('btn-speak').addEventListener('click', () => speak(words[currentWordIndex].chars, currentScript()));
  else $('btn-speak').classList.add('hidden');

  $('tool-pen').addEventListener('click', () => setTool('pen'));
  $('tool-eraser').addEventListener('click', () => setTool('eraser'));
  $('btn-undo-freehand').addEventListener('click', () => ink.undo());
  $('btn-redo-freehand').addEventListener('click', () => ink.redo());
  $('btn-clear-canvas').addEventListener('click', () => ink.clear());
  $('btn-toggle-freehand-outline').addEventListener('click', (event) =>
    $('freehand-grid').classList.toggle('hide-outline', !togglePressed(event.currentTarget))
  );
}

function bindPdf() {
  const rows = $('pdf-rows');
  rows.addEventListener('change', () => {
    localStorage.setItem('pdf_rows', rows.value);
    renderFreehandGrid();
    renderStrokes(currentChar()); // nét mờ cho các ô vừa thêm
  });
  $('btn-export-pdf').addEventListener('click', async () => {
    const list = words.filter((_, i) => selected.has(i));
    if (!list.length) return toast('Hãy tick chọn ít nhất một từ để xuất PDF');
    const button = $('btn-export-pdf');
    button.disabled = true;
    $('export-label').textContent = 'Đang tạo...';
    try {
      await exportWorksheetToPDF(list, parseInt(rows.value, 10) || 2, (page, total) => {
        $('export-label').textContent = `Trang ${page}/${total}`;
      });
    } catch (err) {
      console.error(err);
      toast('Không xuất được PDF. Kiểm tra mạng rồi thử lại.');
    } finally {
      button.disabled = false;
      renderSelection();
    }
  });
}

// ---------- Khởi động ----------
function applyState(state) {
  const before = JSON.stringify(words);
  words = state.words?.length ? state.words : defaultWords();
  learnedChars = new Set(state.learned);
  selected = new Set(words.keys());
  storeWords();
  storeLearned();
  // Sổ từ không đổi thì chỉ cập nhật danh sách, để không xóa nét đang viết dở
  renderWordList();
  if (JSON.stringify(words) === before) renderCharSelector();
  else selectWord(0);
}

writer = createStrokeWriter($('hanzi-target'));
ink = createInkGrid($('freehand-grid'), {
  createCell,
  onHistoryChange: ({ canUndo, canRedo }) => {
    $('btn-undo-freehand').disabled = !canUndo;
    $('btn-redo-freehand').disabled = !canRedo;
  }
});
$('pdf-rows').value = localStorage.getItem('pdf_rows') || '2';
renderFreehandGrid();
renderWordList();
selectWord(0);

bindWordList();
bindWriting();
bindPdf();
$('theme-toggle').addEventListener('click', () => {
  const isDark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('hanzi_theme', isDark ? 'dark' : 'light');
});

initSearch({ pickWord: addWordToTop, recordSearch, beforeType: hideHistory });
initHistory({ onPick: search, onOpen: hideSearchResults });
initAccount({
  getState: () => ({ words, learned: [...learnedChars] }),
  applyState,
  reset: () => applyState({ words: null, learned: [] }),
  onUserChange: (user) => setHistoryAvailable(Boolean(user)),
  isDefaultWord: (w) => DEFAULT_WORDS.some((d) => d.chars === w.chars)
});

// Tháng 12: tuyết, đồi thông và intro Giáng sinh. Ngoài mùa thì file này không được tải.
if (new Date().getMonth() === 11) {
  import('./christmas.js')
    .then(({ startChristmas }) => startChristmas({ addWordPack }))
    .catch((e) => console.warn('Không tải được giao diện Giáng sinh:', e.message));
}
