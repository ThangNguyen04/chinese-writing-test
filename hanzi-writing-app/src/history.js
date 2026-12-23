// Bảng lịch sử tra từ (chỉ có khi đã đăng nhập)
import { request } from './account.js';
import { $, icon, toast } from './dom.js';

let pickQuery = null;
let available = false;

export function hideHistory() {
  $('history-panel').classList.add('hidden');
}

export function setHistoryAvailable(value) {
  available = value;
  $('btn-history').classList.toggle('hidden', !available);
  hideHistory();
}

// Ghi một lần tra từ. Lỗi mạng không được làm phiền việc tra từ.
export function recordSearch(query) {
  if (!available) return;
  request('history', 'POST', { query }).catch((e) => console.warn('Chưa lưu được lịch sử:', e.message));
}

const formatDate = (iso) =>
  new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function historyRow({ query, count, lastSearchedAt }) {
  const row = document.createElement('div');
  row.className = 'flex items-center rounded-2xl hover:bg-[#edf3fa] dark:hover:bg-slate-800 transition';

  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'history-item flex-1 min-w-0 flex items-baseline gap-3 text-left px-4 py-2.5';
  const word = document.createElement('span');
  word.className = 'text-base font-semibold text-slate-800 dark:text-slate-100 truncate';
  word.textContent = query;
  const info = document.createElement('span');
  info.className = 'text-sm text-slate-500 dark:text-slate-400 whitespace-nowrap';
  info.textContent = `${formatDate(lastSearchedAt)}${count > 1 ? ` · ${count} lần` : ''}`;
  pick.append(word, info);
  pick.addEventListener('click', () => {
    hideHistory();
    pickQuery(query);
  });

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'icon-btn text-slate-400';
  remove.innerHTML = icon('x');
  remove.setAttribute('aria-label', `Xóa "${query}" khỏi lịch sử`);
  remove.addEventListener('click', () => update(() => request(`history?q=${encodeURIComponent(query)}`, 'DELETE')));

  row.append(pick, remove);
  return row;
}

async function render() {
  const { searches } = await request('history');
  $('history-list').replaceChildren(...searches.map(historyRow));
  $('history-empty').classList.toggle('hidden', searches.length > 0);
  $('btn-clear-history').classList.toggle('hidden', searches.length === 0);
}

async function update(action) {
  try {
    await action?.();
    await render();
    $('history-panel').classList.remove('hidden');
  } catch (e) {
    toast(e.message);
  }
}

// onPick(query): tra lại một từ trong lịch sử · onOpen: đóng các bảng khác
export function initHistory({ onPick, onOpen }) {
  pickQuery = onPick;
  $('btn-history').addEventListener('click', () => {
    if (!$('history-panel').classList.contains('hidden')) return hideHistory();
    onOpen();
    update();
  });
  $('btn-clear-history').addEventListener('click', () => {
    if (confirm('Xóa toàn bộ lịch sử tra từ?')) update(() => request('history?all=1', 'DELETE'));
  });
}
