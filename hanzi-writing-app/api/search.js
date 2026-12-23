// Tra từ điển trong MongoDB, không gọi AI. Không có kết quả -> 404 để frontend chuyển sang /api/translate.
import { getDb, dictionaryName } from './_db.js';
import { guard, MAX_INPUT_LENGTH } from './_guard.js';
import { clean, isHan, norm, parsePinyin, sameTones, segments, senses } from './_text.js';

const MAX_RESULTS = 6;

// Kết quả không phụ thuộc người dùng nên CDN của Vercel giữ lại được: từ đã có người tra thì trả ngay,
// không tới MongoDB. Mỗi lần deploy, Vercel tự xóa cache này.
const CACHE_CONTROL = 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400';

const FIELDS = { projection: { _id: 0, zh: 1, tw: 1, pinyin: 1, vi: 1, vi_pins: 1, rank: 1 } };

// Loại từ / từ đệm đứng đầu mà từ điển thường không ghi ("con mèo" -> "mèo")
const LEADING_WORDS = /^(con|cái|chiếc|quả|trái|cây|sự|việc|người|bị|được) (?=\S)/;

// Nghĩa trùng từ khóa đứng càng sau trong mục từ thì càng ít liên quan
const MEANING_POSITION_PENALTY = 2.5;

// Dưới mức này là từ hiếm: "con mèo" chỉ khớp đúng 马脚 (nghĩa bóng), nên phải xét thêm "mèo"
const COMMON_SCORE = 8;

// queries: các từ khóa đã chuẩn hóa; nghĩa khớp được đưa lên đầu
function describe(entry, queries) {
  const all = senses(entry.vi);
  const matched = all.find((s) => queries.includes(norm(s)));
  const picked = matched ? [matched, ...all.filter((s) => s !== matched).slice(0, 2)] : all.slice(0, 3);
  return picked.join(' / ') || clean(entry.vi);
}

function toResults(entries, queries, keyOf) {
  const seen = new Set();
  return entries
    .filter((e) => !seen.has(keyOf(e)) && seen.add(keyOf(e)))
    .slice(0, MAX_RESULTS)
    .map((e) => ({ hanzi: e.zh, hanzi_tw: e.tw, pinyin: e.pinyin, meaning: describe(e, queries) }));
}

const byScore = (a, b) => (a.score === b.score ? 0 : b.score - a.score);

async function findByMeaning(dictionary, q) {
  const entries = await dictionary.find({ vi_segments: q }, FIELDS).toArray();
  const score = (e) =>
    e.vi_pins?.includes(q) ? Infinity : e.rank - segments(e.vi).indexOf(q) * MEANING_POSITION_PENALTY;
  return entries
    .map((entry) => ({ entry, score: score(entry) }))
    .sort(byScore);
}

async function lookup(dictionary, query) {
  const byWord = (e) => e.zh;
  const byReading = (e) => `${e.zh}|${e.pinyin.toLowerCase()}`;

  if (isHan(query)) {
    const entries = await dictionary.find({ $or: [{ zh: query }, { tw: query }] }, FIELDS).sort({ rank: -1 }).toArray();
    return toResults(entries, [], byReading);
  }

  const q = norm(query);
  const matches = await findByMeaning(dictionary, q);
  const shorter = q.replace(LEADING_WORDS, '');
  if (shorter !== q && !(matches[0]?.score >= COMMON_SCORE)) {
    matches.push(...(await findByMeaning(dictionary, shorter)));
    matches.sort(byScore);
  }
  if (matches.length) return toResults(matches.map((m) => m.entry), [q, shorter], byWord);

  const pinyin = parsePinyin(query);
  if (!pinyin) return [];
  const entries = await dictionary.find({ pinyin_key: pinyin.key }, FIELDS).sort({ rank: -1 }).toArray();
  return toResults(pinyin.toned ? entries.filter((e) => sameTones(e.pinyin, pinyin.toned)) : entries, [], byReading);
}

export default async function handler(req, res) {
  if (!guard(req, res, { methods: ['GET'], name: 'search', limit: 240 })) return;

  const query = clean(String(req.query?.q || ''));
  if (!query) return res.status(400).json({ error: 'Thiếu từ khóa tìm kiếm' });
  if (query.length > MAX_INPUT_LENGTH) {
    return res.status(400).json({ error: `Từ khóa tối đa ${MAX_INPUT_LENGTH} ký tự` });
  }

  try {
    const results = await lookup(getDb().collection(dictionaryName()), query);
    res.setHeader('Cache-Control', CACHE_CONTROL);
    if (!results.length) return res.status(404).json({ message: 'Không có trong từ điển' });
    return res.status(200).json({ results });
  } catch (err) {
    console.error('Lỗi tra cứu MongoDB:', err);
    return res.status(500).json({ error: 'Lỗi tra cứu từ điển' });
  }
}
