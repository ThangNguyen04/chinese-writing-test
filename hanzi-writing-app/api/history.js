// Lịch sử tra từ của người dùng đang đăng nhập
// GET: các từ đã tra, mới nhất trước · POST { query }: ghi một lần tra
// DELETE ?q=từ: xóa một từ · DELETE ?all=1: xóa hết
import { getDb } from './_db.js';
import { guard, MAX_INPUT_LENGTH, readJson } from './_guard.js';
import { getUserId } from './_session.js';
import { clean, norm } from './_text.js';

const MAX_ITEMS = 500;

// Mỗi người dùng có một bản ghi cho mỗi từ; tra lại thì tăng số lần
const searchId = (userId, query) => `${userId}|${norm(query)}`;

async function record(req, res, searches, userId) {
  const body = readJson(req, res);
  if (!body) return;
  const query = typeof body.query === 'string' ? clean(body.query) : '';
  if (!query || query.length > MAX_INPUT_LENGTH) return res.status(400).json({ error: 'Từ khóa không hợp lệ' });

  const now = new Date();
  await searches.updateOne(
    { _id: searchId(userId, query) },
    {
      $set: { user_id: userId, query, last_searched_at: now },
      $inc: { search_count: 1 },
      $setOnInsert: { first_searched_at: now }
    },
    { upsert: true }
  );
  return res.status(200).json({ ok: true });
}

export default async function handler(req, res) {
  if (!guard(req, res, { methods: ['GET', 'POST', 'DELETE'], name: 'history', limit: 120 })) return;

  try {
    const db = getDb();
    const userId = await getUserId(req, db);
    if (!userId) return res.status(401).json({ error: 'Bạn chưa đăng nhập' });
    const searches = db.collection('user_searches');

    if (req.method === 'POST') return await record(req, res, searches, userId);
    if (req.method === 'GET') {
      const items = await searches.find({ user_id: userId }).sort({ last_searched_at: -1 }).limit(MAX_ITEMS).toArray();
      return res.status(200).json({
        searches: items.map((s) => ({ query: s.query, count: s.search_count, lastSearchedAt: s.last_searched_at }))
      });
    }

    if (req.query?.all === '1') await searches.deleteMany({ user_id: userId });
    else if (req.query?.q) await searches.deleteOne({ _id: searchId(userId, String(req.query.q)) });
    else return res.status(400).json({ error: 'Thiếu từ cần xóa' });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Lỗi lịch sử tra từ:', err);
    return res.status(500).json({ error: 'Lỗi lịch sử tra từ, vui lòng thử lại' });
  }
}
