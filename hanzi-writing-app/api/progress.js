// Tiến độ học của người dùng đang đăng nhập
// GET: chữ đã thuộc + sổ từ vựng · POST { char, mistakes }: vừa viết xong một chữ
// PUT { chars?, words? }: gộp thêm chữ đã thuộc và/hoặc thay sổ từ vựng
import { getDb } from './_db.js';
import { guard, readJson } from './_guard.js';
import { getUserId } from './_session.js';
import { isHan } from './_text.js';

const MAX_CHARS = 5000;
const MAX_WORDS = 1000;

const isChar = (c) => typeof c === 'string' && [...c].length === 1 && isHan(c);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function parseWords(input) {
  if (!Array.isArray(input) || input.length > MAX_WORDS) return null;
  const words = input.map((w) => ({
    chars: text(w?.chars, 50),
    pinyin: text(w?.pinyin, 200),
    meaning: text(w?.meaning, 300)
  }));
  return words.every((w) => w.chars) ? words : null;
}

export default async function handler(req, res) {
  if (!guard(req, res, { methods: ['GET', 'POST', 'PUT'], name: 'progress', limit: 120 })) return;

  try {
    const db = getDb();
    const userId = await getUserId(req, db);
    if (!userId) return res.status(401).json({ error: 'Bạn chưa đăng nhập' });

    const userChars = db.collection('user_chars');
    const wordlists = db.collection('user_wordlists');
    const now = new Date();

    if (req.method === 'GET') {
      const [chars, list] = await Promise.all([
        userChars.find({ user_id: userId }, { projection: { _id: 0, char: 1 } }).toArray(),
        wordlists.findOne({ _id: userId })
      ]);
      return res.status(200).json({ chars: chars.map((c) => c.char), words: list?.words ?? null });
    }

    const body = readJson(req, res);
    if (!body) return;

    if (req.method === 'POST') {
      const mistakes = body.mistakes ?? 0;
      if (!isChar(body.char) || !Number.isInteger(mistakes) || mistakes < 0 || mistakes > 1000) {
        return res.status(400).json({ error: 'Dữ liệu chữ không hợp lệ' });
      }
      await userChars.updateOne(
        { user_id: userId, char: body.char },
        {
          $inc: { times_completed: 1, total_mistakes: mistakes },
          $set: { last_practiced_at: now },
          $setOnInsert: { first_learned_at: now }
        },
        { upsert: true }
      );
      return res.status(200).json({ ok: true });
    }

    const chars = body.chars ?? [];
    const words = body.words === undefined ? undefined : parseWords(body.words);
    if (!Array.isArray(chars) || chars.length > MAX_CHARS || !chars.every(isChar) || words === null) {
      return res.status(400).json({ error: 'Dữ liệu tiến độ không hợp lệ' });
    }
    if (chars.length) {
      // Chỉ thêm chữ chưa có, không đụng tới thống kê của chữ đã có
      await userChars.bulkWrite(
        chars.map((char) => ({
          updateOne: {
            filter: { user_id: userId, char },
            update: {
              $setOnInsert: { times_completed: 1, total_mistakes: 0, first_learned_at: now, last_practiced_at: now }
            },
            upsert: true
          }
        })),
        { ordered: false }
      );
    }
    if (words) await wordlists.updateOne({ _id: userId }, { $set: { words, updated_at: now } }, { upsert: true });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Lỗi lưu tiến độ:', err);
    return res.status(500).json({ error: 'Không lưu được tiến độ' });
  }
}
