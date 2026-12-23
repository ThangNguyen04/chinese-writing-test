// Đặt lại mật khẩu cho người dùng quên mật khẩu: npm run reset-password -- <tên đăng nhập>
// In ra mật khẩu mới và đăng xuất người đó khỏi mọi thiết bị.
import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { dbName } from '../api/_db.js';
import { hashPassword } from '../api/_password.js';

async function main() {
  const id = process.argv[2]?.trim().toLowerCase();
  if (!id) throw new Error('Cách dùng: npm run reset-password -- <tên đăng nhập>');
  if (!process.env.MONGODB_URI) throw new Error('Thiếu MONGODB_URI trong .env.local');

  const client = new MongoClient(process.env.MONGODB_URI);
  try {
    const db = client.db(dbName());
    const password = randomBytes(9).toString('base64url');
    const result = await db
      .collection('accounts')
      .updateOne({ _id: id }, { $set: { password_hash: await hashPassword(password) } });
    if (!result.matchedCount) throw new Error(`Không có tài khoản "${id}"`);
    await db.collection('sessions').deleteMany({ user_id: id });
    console.log(`Mật khẩu mới của ${id}: ${password}`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
