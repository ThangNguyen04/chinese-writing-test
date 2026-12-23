import { MongoClient } from 'mongodb';

export const dbName = () => process.env.MONGODB_DB || 'hanzi_app';
export const dictionaryName = () => process.env.MONGODB_COLLECTION || 'dictionary';

// Tái sử dụng kết nối MongoDB giữa các lần gọi (Serverless Connection Pooling)
let client = null;

export function getDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Chưa cấu hình biến môi trường MONGODB_URI');
  // Driver tự kết nối ở truy vấn đầu tiên. Giới hạn số kết nối vì gói Free chỉ có 500 cho mọi instance,
  // và báo lỗi sau 5 giây thay vì treo 30 giây khi Atlas không phản hồi.
  client ??= new MongoClient(uri, { maxPoolSize: 10, maxIdleTimeMS: 60_000, serverSelectionTimeoutMS: 5000 });
  return client.db(dbName());
}

// Các collection dữ liệu người dùng:
//   accounts       { _id: tên đăng nhập viết thường, username, password_hash, created_at, last_login_at }
//   sessions       { _id: sha256(token), user_id, expires_at }
//   user_chars     { user_id, char, times_completed, total_mistakes, first_learned_at, last_practiced_at }
//   user_wordlists { _id: user_id, words: [{ chars, pinyin, meaning }], updated_at }
//   user_searches  { _id: "user_id|từ khóa", user_id, query, search_count, first_searched_at, last_searched_at }
//   auth_attempts  { _id, count, expires_at }   (đếm số lần đăng nhập/đăng ký để chặn dò mật khẩu)
//   ai_translations{ _id: "script|từ khóa", result, created_at }   (dùng chung, để không gọi Gemini hai lần cho một từ)
export async function ensureUserIndexes(db) {
  await db.collection('sessions').createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });
  await db.collection('auth_attempts').createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });
  await db.collection('user_searches').createIndex({ user_id: 1, last_searched_at: -1 });
  await db.collection('user_chars').createIndex({ user_id: 1, char: 1 }, { unique: true });
}
