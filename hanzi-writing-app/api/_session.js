import { createHash, randomBytes } from 'node:crypto';

const COOKIE = 'hanzi_session';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

// DB chỉ lưu hash của token, nên lộ DB cũng không chiếm được phiên đăng nhập
const hash = (token) => createHash('sha256').update(token).digest('hex');

function readToken(req) {
  const match = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]+)`));
  return match ? match[1] : null;
}

function setCookie(req, res, value, maxAge) {
  // Safari không nhận cookie Secure trên http://localhost, nên chỉ bỏ Secure khi chạy ở máy
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '');
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${isLocal ? '' : '; Secure'}`
  );
}

export async function createSession(req, res, db, userId) {
  const token = randomBytes(32).toString('base64url');
  await db.collection('sessions').insertOne({
    _id: hash(token),
    user_id: userId,
    expires_at: new Date(Date.now() + MAX_AGE_SECONDS * 1000)
  });
  setCookie(req, res, token, MAX_AGE_SECONDS);
}

export async function destroySession(req, res, db) {
  const token = readToken(req);
  if (token) await db.collection('sessions').deleteOne({ _id: hash(token) });
  setCookie(req, res, '', 0);
}

// Đủ cho các API chỉ cần biết dữ liệu là của ai
export async function getUserId(req, db) {
  const token = readToken(req);
  if (!token) return null;
  const session = await db.collection('sessions').findOne({ _id: hash(token), expires_at: { $gt: new Date() } });
  return session?.user_id ?? null;
}

export async function getUser(req, db) {
  const userId = await getUserId(req, db);
  return userId && db.collection('accounts').findOne({ _id: userId });
}
