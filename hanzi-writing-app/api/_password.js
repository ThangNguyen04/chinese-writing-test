import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

// Tham số theo khuyến nghị của OWASP (N=2^17, r=8, p=1), tốn khoảng 128 MB RAM mỗi lần băm
const COST = { N: 2 ** 17, r: 8, p: 1 };
const KEY_LENGTH = 32;

// Chuẩn hóa Unicode để mật khẩu có dấu tiếng Việt gõ trên máy nào cũng ra cùng một chuỗi
const derive = (password, salt, { N, r, p }) =>
  scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, { N, r, p, maxmem: 256 * N * r });

// Lưu kèm tham số để sau này tăng độ khó mà vẫn đọc được mật khẩu cũ
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64'), key.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const [, N, r, p, salt, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'), { N: Number(N), r: Number(r), p: Number(p) });
  return timingSafeEqual(actual, expected);
}
