export const $ = (id) => document.getElementById(id);

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

const TOAST_MS = 5000;
let toastTimer = null;

// Thông báo ngắn ở cuối màn hình, không chặn thao tác như alert(). action: { label, run } (vd: Hoàn tác)
export function toast(message, action) {
  const box = $('toast');
  const text = document.createElement('span');
  text.textContent = message;
  box.replaceChildren(text);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'font-bold underline whitespace-nowrap';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      hideToast();
      action.run();
    });
    box.append(button);
  }
  box.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, TOAST_MS);
}

function hideToast() {
  clearTimeout(toastTimer);
  $('toast').classList.add('hidden');
}
