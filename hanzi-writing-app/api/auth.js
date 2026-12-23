// GET: người dùng hiện tại · POST { action: 'login' | 'register', username, password } · DELETE: đăng xuất
import { getDb } from './_db.js';
import { guard, readJson } from './_guard.js';
import { hashPassword, verifyPassword } from './_password.js';
import { createSession, destroySession, getUser } from './_session.js';

const USERNAME = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/i;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;
const MINUTE = 60_000;
const DUPLICATE_KEY = 11000;

const publicUser = (account) => account && { id: account._id, name: account.username };

// Đếm số lần thử trong DB (không phải RAM) để mọi instance của Vercel dùng chung một bộ đếm
async function tooManyAttempts(db, key, max, windowMs) {
  const window = Math.floor(Date.now() / windowMs);
  const attempt = await db.collection('auth_attempts').findOneAndUpdate(
    { _id: `${key}|${window}` },
    { $inc: { count: 1 }, $setOnInsert: { expires_at: new Date((window + 1) * windowMs) } },
    { upsert: true, returnDocument: 'after' }
  );
  return attempt.count > max;
}

async function register(res, db, { username, password, ip }) {
  if (!USERNAME.test(username)) {
    res.status(400).json({ error: 'Tên đăng nhập dài 3-30 ký tự, chỉ gồm chữ không dấu, số và . _ -' });
    return null;
  }
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    res.status(400).json({ error: `Mật khẩu dài từ ${MIN_PASSWORD} đến ${MAX_PASSWORD} ký tự` });
    return null;
  }
  if (await tooManyAttempts(db, `register|${ip}`, 20, 60 * MINUTE)) {
    res.status(429).json({ error: 'Đăng ký quá nhiều lần, vui lòng thử lại sau 1 giờ' });
    return null;
  }

  const now = new Date();
  // _id là tên viết thường: MongoDB tự bảo đảm không có hai tài khoản "Thang" và "thang"
  const account = {
    _id: username.toLowerCase(),
    username,
    password_hash: await hashPassword(password),
    created_at: now,
    last_login_at: now
  };
  try {
    await db.collection('accounts').insertOne(account);
  } catch (err) {
    if (err.code !== DUPLICATE_KEY) throw err;
    res.status(409).json({ error: 'Tên đăng nhập này đã có người dùng' });
    return null;
  }
  return account;
}

let dummyHash = null;

async function login(res, db, { username, password, ip }) {
  const id = username.toLowerCase();
  const wrong = () => {
    res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu' });
    return null;
  };
  if (!USERNAME.test(username) || !password || password.length > MAX_PASSWORD) return wrong();

  const blocked =
    (await tooManyAttempts(db, `login|${id}|${ip}`, 10, 15 * MINUTE)) ||
    (await tooManyAttempts(db, `login|${id}`, 100, 15 * MINUTE));
  if (blocked) {
    res.status(429).json({ error: 'Đăng nhập sai quá nhiều lần, vui lòng thử lại sau 15 phút' });
    return null;
  }

  const accounts = db.collection('accounts');
  const account = await accounts.findOne({ _id: id });
  // Tài khoản không tồn tại vẫn băm một lần, để thời gian phản hồi không tiết lộ tên nào có thật
  const hash = account?.password_hash ?? (dummyHash ??= await hashPassword('không dùng'));
  const correct = await verifyPassword(password, hash);
  if (!account || !correct) return wrong();

  await accounts.updateOne({ _id: id }, { $set: { last_login_at: new Date() } });
  return account;
}

// Map thay vì object thường, để action như "constructor" không khớp với thuộc tính có sẵn của object
const actions = new Map([['login', login], ['register', register]]);

export default async function handler(req, res) {
  if (!guard(req, res, { methods: ['GET', 'POST', 'DELETE'], name: 'auth', limit: 30 })) return;

  try {
    const db = getDb();
    if (req.method === 'GET') return res.status(200).json({ user: publicUser(await getUser(req, db)) });
    if (req.method === 'DELETE') {
      await destroySession(req, res, db);
      return res.status(200).json({ user: null });
    }

    const body = readJson(req, res);
    if (!body) return;
    const action = actions.get(body.action);
    if (!action || typeof body.username !== 'string' || typeof body.password !== 'string') {
      return res.status(400).json({ error: 'Thiếu tên đăng nhập hoặc mật khẩu' });
    }
    const account = await action(res, db, {
      username: body.username.trim(),
      password: body.password,
      ip: req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown'
    });
    if (!account) return; // đã trả lỗi
    await createSession(req, res, db, account._id);
    return res.status(200).json({ user: publicUser(account) });
  } catch (err) {
    console.error('Lỗi xác thực:', err);
    return res.status(500).json({ error: 'Lỗi hệ thống đăng nhập' });
  }
}
