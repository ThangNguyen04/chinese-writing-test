// Chặn lạm dụng API: chỉ nhận request cùng origin và giới hạn số lần gọi theo IP.
// Bộ đếm nằm trong RAM của từng instance nên chỉ là lớp phụ; lớp chính là rate limit của Vercel Firewall.
const WINDOW_MS = 60_000;
const MAX_TRACKED = 5000;
export const MAX_INPUT_LENGTH = 100;

const hits = new Map();

function overLimit(key, limit, now = Date.now()) {
  const entry = hits.get(key);
  if (!entry || now >= entry.resetAt) {
    if (hits.size >= MAX_TRACKED) {
      for (const [k, value] of hits) if (now >= value.resetAt) hits.delete(k);
      if (hits.size >= MAX_TRACKED) hits.clear();
    }
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return req.method === 'GET'; // trình duyệt luôn gửi Origin khi POST/PUT/DELETE
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

// Trả về true nếu request được phép; ngược lại đã gửi sẵn phản hồi lỗi.
// name: tên bộ đếm, limit: số request mỗi phút cho mỗi IP
export function guard(req, res, { methods, name, limit }) {
  res.setHeader('Cache-Control', 'no-store');
  if (!methods.includes(req.method)) {
    res.setHeader('Allow', methods.join(', '));
    res.status(405).json({ error: 'Method Not Allowed' });
    return false;
  }
  if (!sameOrigin(req)) {
    res.status(403).json({ error: 'Origin không được phép' });
    return false;
  }
  const ip = req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
  if (overLimit(`${name}|${ip}`, limit)) {
    res.setHeader('Retry-After', '60');
    res.status(429).json({ error: 'Bạn thao tác quá nhanh, vui lòng thử lại sau 1 phút' });
    return false;
  }
  return true;
}

// Đọc body JSON; trả null (và đã gửi lỗi 400) nếu không phải object JSON hợp lệ
export function readJson(req, res) {
  let body = null;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  } catch {
    // body hỏng -> báo lỗi bên dưới
  }
  if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  res.status(400).json({ error: 'Body không phải JSON hợp lệ' });
  return null;
}
