// Đăng ký, đăng nhập và đồng bộ tiến độ theo từng người dùng.
// Chưa đăng nhập: dữ liệu chỉ nằm trong LocalStorage. Đã đăng nhập: LocalStorage là bản tạm, MongoDB là bản chính.
import { $, toast } from './dom.js';

const OWNER_KEY = 'hanzi_owner'; // id người dùng sở hữu dữ liệu đang có trong LocalStorage
const DIRTY_KEY = 'hanzi_words_dirty'; // sổ từ vựng có thay đổi chưa lưu lên server
const SAVE_DELAY_MS = 800;

let user = null;
let app = null; // { getState, applyState, reset, isDefaultWord, onUserChange } do app.js cung cấp
let saveTimer = null;
let changeCount = 0;

export async function request(path, method = 'GET', body, options = {}) {
  const res = await fetch(`/api/${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body && JSON.stringify(body),
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Lỗi máy chủ (${res.status})`);
  return data;
}

// ---------- Lưu dữ liệu ----------
async function saveWords(options) {
  clearTimeout(saveTimer);
  const version = changeCount;
  await request('progress', 'PUT', { words: app.getState().words }, options);
  if (version === changeCount) localStorage.removeItem(DIRTY_KEY);
}

export function wordsChanged() {
  changeCount += 1;
  if (!localStorage.getItem(OWNER_KEY)) return; // khách
  localStorage.setItem(DIRTY_KEY, '1');
  if (!user) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveWords().catch((e) => console.warn('Chưa lưu được sổ từ vựng:', e.message)), SAVE_DELAY_MS);
}

export function charCompleted(char, mistakes) {
  if (!user) return;
  // Nếu lỗi mạng, chữ vẫn còn trong LocalStorage và được gộp lên ở lần mở app sau
  request('progress', 'POST', { char, mistakes }).catch((e) => console.warn('Chưa lưu được chữ vừa học:', e.message));
}

// ---------- Gộp dữ liệu khi đăng nhập / mở lại app ----------
export function mergeProgress({ local, cloud, owner, userId, dirty, isDefaultWord }) {
  // Dữ liệu trên máy là của người khác: bỏ qua, dùng bản trên server
  if (owner && owner !== userId) return { learned: cloud.chars, words: cloud.words, upload: {} };

  const learned = [...new Set([...cloud.chars, ...local.learned])];
  const newChars = learned.slice(new Set(cloud.chars).size);
  let words;
  if (!cloud.words) words = local.words;
  else if (owner) words = dirty ? local.words : cloud.words;
  else {
    const known = new Set(cloud.words.map((w) => w.chars));
    words = [...cloud.words, ...local.words.filter((w) => !known.has(w.chars) && !isDefaultWord(w))];
  }
  return {
    learned,
    words,
    upload: { ...(newChars.length && { chars: newChars }), ...(words !== cloud.words && { words }) }
  };
}

async function enter(nextUser) {
  const cloud = await request('progress');
  const merged = mergeProgress({
    local: app.getState(),
    cloud,
    owner: localStorage.getItem(OWNER_KEY),
    userId: nextUser.id,
    dirty: Boolean(localStorage.getItem(DIRTY_KEY)),
    isDefaultWord: app.isDefaultWord
  });
  if (Object.keys(merged.upload).length) await request('progress', 'PUT', merged.upload);

  localStorage.setItem(OWNER_KEY, nextUser.id);
  localStorage.removeItem(DIRTY_KEY);
  user = nextUser;
  app.applyState(merged);
  app.onUserChange(user);
  renderSignedIn();
}

// ---------- Giao diện ----------
const box = () => $('account');

function renderSignedIn() {
  const name = document.createElement('span');
  name.className = 'text-sm font-semibold text-slate-700 dark:text-slate-200 max-w-[120px] truncate hidden sm:inline-block';
  name.textContent = user.name;
  name.title = user.name;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn btn-ghost';
  button.textContent = 'Đăng xuất';
  button.title = user.name;
  button.addEventListener('click', logout);

  box().replaceChildren(name, button);
}

function renderSignedOut() {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'btn-login';
  button.className = 'btn btn-primary';
  button.textContent = 'Đăng nhập';
  button.addEventListener('click', () => {
    setAuthMode('login');
    $('auth-dialog').showModal();
  });
  box().replaceChildren(button);
}

// ---------- Hộp thoại đăng nhập / đăng ký ----------
let authMode = 'login';

function setAuthMode(mode) {
  authMode = mode;
  const registering = mode === 'register';
  $('auth-title').textContent = registering ? 'Tạo tài khoản' : 'Đăng nhập';
  $('auth-submit').textContent = registering ? 'Đăng ký' : 'Đăng nhập';
  $('auth-switch').textContent = registering ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký';
  $('auth-confirm-row').classList.toggle('hidden', !registering);
  $('auth-confirm').required = registering;
  $('auth-hint').classList.toggle('hidden', !registering);
  $('auth-password').autocomplete = registering ? 'new-password' : 'current-password';
  $('auth-error').textContent = '';
}

async function submitAuth(event) {
  event.preventDefault();
  const password = $('auth-password').value;
  const showError = (message) => { $('auth-error').textContent = message; };
  if (authMode === 'register' && password !== $('auth-confirm').value) return showError('Hai mật khẩu không giống nhau');

  showError('');
  $('auth-submit').disabled = true;
  try {
    const { user: nextUser } = await request('auth', 'POST', {
      action: authMode,
      username: $('auth-username').value,
      password
    });
    await enter(nextUser);
    $('auth-form').reset();
    $('auth-dialog').close();
  } catch (e) {
    showError(e.message);
  } finally {
    $('auth-submit').disabled = false;
  }
}

function bindAuthDialog() {
  $('auth-form').addEventListener('submit', submitAuth);
  $('auth-switch').addEventListener('click', () => setAuthMode(authMode === 'login' ? 'register' : 'login'));
  $('auth-close').addEventListener('click', () => $('auth-dialog').close());
}

async function logout() {
  try {
    if (localStorage.getItem(DIRTY_KEY)) await saveWords();
    await request('auth', 'DELETE');
  } catch (e) {
    // Giữ nguyên phiên để không mất thay đổi chưa lưu
    toast(`Chưa đăng xuất được: ${e.message}`);
    return;
  }
  clearTimeout(saveTimer);
  user = null;
  localStorage.removeItem(OWNER_KEY);
  localStorage.removeItem(DIRTY_KEY);
  app.reset(); // không để lại dữ liệu cho người dùng kế tiếp trên cùng máy
  app.onUserChange(null);
  renderSignedOut();
}

export async function initAccount(appHooks) {
  app = appHooks;
  bindAuthDialog();
  window.addEventListener('pagehide', () => {
    if (user && localStorage.getItem(DIRTY_KEY)) saveWords({ keepalive: true }).catch(() => {});
  });
  try {
    const { user: current } = await request('auth');
    if (current) return await enter(current);
  } catch (e) {
    console.warn('Không khởi tạo được tài khoản:', e.message);
  }
  renderSignedOut();
}
