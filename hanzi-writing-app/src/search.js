// Ô tra từ: gợi ý ngay khi gõ (từ điển), Enter để tra hẳn; từ điển không có mới dùng AI
import { $, esc, icon, toast } from './dom.js';

const SUGGEST_DELAY_MS = 180;
const MAX_CACHED = 200;
const cache = new Map(); // từ khóa -> kết quả thô từ /api/search

let onPick = null;
let onSearch = null;
let results = [];
let keyword = ''; // từ khóa của danh sách đang hiện
let highlighted = -1;
let suggestTimer = null;
let suggestRequest = null; // AbortController của lượt gợi ý đang chạy
let busy = false;

const input = () => $('search-input');
export const currentScript = () => document.querySelector('input[name="script-type"]:checked').value;
const clean = (s) => s.trim().replace(/\s+/g, ' ');

async function readJson(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Lỗi máy chủ (${res.status})`), { status: res.status });
  return data;
}

async function searchDictionary(query, signal) {
  const key = query.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal });
  const found = res.status === 404 ? [] : (await readJson(res)).results;
  if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
  cache.set(key, found);
  return found;
}

async function translateAI(query) {
  const data = await readJson(
    await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: query, script: currentScript() })
    })
  );
  return { chars: data.hanzi, pinyin: data.pinyin, meaning: data.meaning || query };
}

const toWord = (r) => ({
  chars: currentScript() === 'traditional' ? r.hanzi_tw : r.hanzi,
  pinyin: r.pinyin,
  meaning: r.meaning
});

// ---------- Danh sách kết quả ----------
export function hideSearchResults() {
  clearTimeout(suggestTimer);
  suggestRequest?.abort();
  results = [];
  highlighted = -1;
  $('search-results').classList.add('hidden');
  input().setAttribute('aria-expanded', 'false');
  input().removeAttribute('aria-activedescendant');
}

function render() {
  $('result-list').innerHTML = results
    .map(toWord)
    .map((w, i) => `
      <li id="result-${i}" role="option" aria-selected="false" class="result-item">
        <span class="font-hanzi text-2xl text-slate-900 dark:text-white whitespace-nowrap">${esc(w.chars)}</span>
        <span class="text-sm font-semibold text-[#2d426d] dark:text-sky-400 whitespace-nowrap">${esc(w.pinyin)}</span>
        <span class="text-sm text-slate-500 dark:text-slate-400 truncate">${esc(w.meaning)}</span>
      </li>`)
    .join('');
  $('btn-ask-ai').innerHTML = `${icon('sparkles')}<span>${results.length ? 'Không có từ bạn cần? Dịch bằng AI' : `Từ điển không có “${esc(keyword)}”. Dịch bằng AI`}</span>`;
  $('search-results').classList.remove('hidden');
  input().setAttribute('aria-expanded', 'true');
}

function show(query, found) {
  keyword = query;
  results = found;
  highlighted = -1;
  input().removeAttribute('aria-activedescendant');
  render();
}

function highlight(index) {
  const items = [...$('result-list').children];
  if (!items.length) return;
  highlighted = (index + items.length) % items.length;
  items.forEach((item, i) => item.setAttribute('aria-selected', String(i === highlighted)));
  items[highlighted].scrollIntoView({ block: 'nearest' });
  input().setAttribute('aria-activedescendant', `result-${highlighted}`);
}

function pick(word) {
  input().value = '';
  $('btn-clear-search').classList.add('hidden');
  hideSearchResults();
  input().blur(); // ẩn bàn phím để thấy ngay ô viết
  onPick(word);
}

function pickResult(index) {
  onSearch(keyword);
  pick(toWord(results[index]));
}

// ---------- Tra từ ----------
async function run(action) {
  if (busy) return;
  busy = true;
  $('search-btn').disabled = true;
  $('ai-status').classList.remove('hidden');
  try {
    await action();
  } catch (err) {
    toast(err.message);
  } finally {
    busy = false;
    $('search-btn').disabled = false;
    $('ai-status').classList.add('hidden');
  }
}

const askAI = (query) => run(async () => pick(await translateAI(query)));

export function search(query = input().value) {
  const wanted = clean(query);
  if (!wanted) return input().focus();
  input().value = wanted;
  hideSearchResults();
  onSearch(wanted);
  return run(async () => {
    let found = [];
    try {
      found = await searchDictionary(wanted);
    } catch (err) {
      if (err.status === 429) throw err;
      console.warn('Từ điển lỗi, chuyển sang AI:', err.message);
    }
    if (found.length) show(wanted, found);
    else pick(await translateAI(wanted));
  });
}

function suggest() {
  clearTimeout(suggestTimer);
  suggestRequest?.abort();
  const query = clean(input().value);
  $('btn-clear-search').classList.toggle('hidden', !input().value);
  if (!query) return hideSearchResults();
  suggestTimer = setTimeout(async () => {
    const request = new AbortController();
    suggestRequest = request;
    try {
      const found = await searchDictionary(query, request.signal);
      if (!request.signal.aborted && !busy) show(query, found);
    } catch (err) {
      // Gợi ý chỉ là phụ: lỗi mạng thì im lặng, người dùng vẫn bấm Enter được
      if (err.name !== 'AbortError') console.warn('Không tải được gợi ý:', err.message);
    }
  }, SUGGEST_DELAY_MS);
}

function onKeyDown(event) {
  if (event.isComposing) return; // đang gõ dở bằng bộ gõ tiếng Trung / tiếng Việt
  if (event.key === 'Enter') {
    event.preventDefault();
    if (highlighted >= 0) pickResult(highlighted);
    else search();
  } else if (event.key === 'Escape') hideSearchResults();
  else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!results.length) return;
    event.preventDefault();
    if (event.key === 'ArrowDown') highlight(highlighted + 1);
    else highlight(highlighted < 0 ? -1 : highlighted - 1);
  }
}

// pickWord(word): thêm từ vào sổ · recordSearch(query): ghi lịch sử · beforeType(): đóng bảng khác
export function initSearch({ pickWord, recordSearch, beforeType }) {
  onPick = pickWord;
  onSearch = recordSearch;
  input().addEventListener('input', () => {
    beforeType();
    suggest();
  });
  input().addEventListener('keydown', onKeyDown);
  $('search-btn').addEventListener('click', () => search());
  $('btn-clear-search').addEventListener('click', () => {
    input().value = '';
    suggest();
    input().focus();
  });
  $('result-list').addEventListener('click', (event) => {
    const index = [...$('result-list').children].indexOf(event.target.closest('li'));
    if (index >= 0) pickResult(index);
  });
  $('btn-ask-ai').addEventListener('click', () => {
    onSearch(keyword);
    askAI(keyword);
  });
  document.querySelectorAll('input[name="script-type"]').forEach((radio) =>
    radio.addEventListener('change', () => results.length && render())
  );
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('#search-area')) hideSearchResults();
  });
}
