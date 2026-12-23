// Dữ liệu nét chữ (Make Me a Hanzi, qua gói hanzi-writer-data). Ghim phiên bản để trình duyệt cache lâu dài.
const DATA_URL = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/';
const cache = new Map(); // chữ -> Promise, nên nhiều nơi cùng hỏi một chữ chỉ tải một lần

export function loadCharData(char) {
  let data = cache.get(char);
  if (!data) {
    data = fetch(`${DATA_URL}${encodeURIComponent(char)}.json`).then((res) => {
      if (!res.ok) throw new Error(`Không có dữ liệu nét của chữ ${char}`);
      return res.json();
    });
    cache.set(char, data);
    data.catch(() => cache.delete(char)); // lỗi mạng thì lần sau được thử lại
  }
  return data;
}

// Trả null thay vì báo lỗi, cho nơi vẫn hiển thị được khi thiếu dữ liệu nét
export const findCharData = (char) => loadCharData(char).catch(() => null);
