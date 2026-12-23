// Nạp từ điển Trung - Việt vào MongoDB và tạo index cho dữ liệu người dùng.
// Chạy: npm run seed (đọc MONGODB_URI từ .env.local). Không đụng tới dữ liệu người dùng.
//
// Từ điển được nạp vào collection tạm rồi mới đổi tên, nên lỗi giữa chừng không làm hỏng bản đang dùng.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { MongoClient } from 'mongodb';
import { dbName, dictionaryName, ensureUserIndexes } from '../api/_db.js';
import { isHan, norm, pinyinFromNumbers, pinyinKey, segments } from '../api/_text.js';

// Nguồn được ghim theo commit + SHA-256 để lần seed nào cũng ra cùng một dữ liệu
const SOURCES = {
  // Nghĩa tiếng Việt: CVDICT của Phong Phan, CC BY-SA 4.0
  cvdict: {
    url: 'https://raw.githubusercontent.com/ph0ngp/CVDICT/c379d909e308343a247e51619f7839a2060a271c/CVDICT.u8',
    sha256: '4dde4b204193efa9c192d7f7daeab1bb579c8ccd7c41ed90d1b6caee22ba0948'
  },
  // Cấp độ HSK: complete-hsk-vocabulary, MIT
  hsk: {
    url: 'https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/7ac65bf1a6387d35f1ade478906172a19311c7f9/complete.min.json',
    sha256: '52d8e64ba65a6db4a38ea34302c6de5df53cdb5145254b25edcbf93b80676434'
  },
  // Tần suất từ: jieba, MIT
  frequency: {
    url: 'https://raw.githubusercontent.com/fxsjy/jieba/67fa2e36e72f69d9134b8a1037b83fbb070b9775/jieba/dict.txt',
    sha256: '7197c3211ddd98962b036cdf40324d1ea2bfaa12bd028e68faa70111a88e12a8'
  }
};
const MIN_WORDS = 100000;
const BATCH_SIZE = 5000;

async function download({ url, sha256 }) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Lỗi tải ${url}: ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  const actual = createHash('sha256').update(data).digest('hex');
  if (actual !== sha256) throw new Error(`Sai checksum: ${url}`);
  return data.toString('utf8');
}

// Điểm thông dụng: cấp HSK thấp và tần suất cao thì lên trước; tên riêng xuống sau
function commonness({ level, frequency, isName, senseCount }) {
  const hskScore = level ? 14 - level * 1.5 : 0;
  return hskScore + Math.log10(frequency + 1) * 2 - (isName ? 8 : 0) - Math.min(senseCount, 8) * 0.3;
}

function parseLevels(json) {
  const levels = new Map();
  for (const { s: word, l: tags = [] } of JSON.parse(json)) {
    const numbers = tags.map((tag) => Number(tag.slice(1))).filter(Boolean); // "n3" -> 3
    if (numbers.length) levels.set(word, Math.min(...numbers));
  }
  return levels;
}

function parseFrequencies(text) {
  return new Map(text.split('\n').map((line) => line.split(' ')).map(([word, count]) => [word, Number(count) || 0]));
}

function buildEntries(cvdict, levels, frequencies) {
  const entries = [];
  for (const line of cvdict.split(/\r?\n/)) {
    // Phồn thể Giản thể [pin1 yin1] /nghĩa/nghĩa/
    const match = line.match(/^([^#\s]\S*) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/);
    if (!match || !isHan(match[2])) continue;
    const [, tw, zh, numbered, vi] = match;
    const pinyin = pinyinFromNumbers(numbered);
    const vi_segments = segments(vi);
    const rank = commonness({
      level: levels.get(zh),
      frequency: frequencies.get(zh) || 0,
      isName: /^[A-Z]/.test(numbered),
      senseCount: vi_segments.length
    });
    entries.push({ zh, tw, pinyin, pinyin_key: pinyinKey(pinyin), vi, vi_segments, rank });
  }
  return entries;
}

// overrides.json: { "nghĩa tiếng Việt": "từ phải đứng đầu kết quả" }
function applyOverrides(entries, overrides) {
  for (const [meaning, zh] of Object.entries(overrides)) {
    const entry = entries.filter((e) => e.zh === zh).sort((a, b) => b.rank - a.rank)[0];
    if (!entry) throw new Error(`overrides.json: không có "${zh}" trong từ điển`);
    const q = norm(meaning);
    (entry.vi_pins ??= []).push(q);
    if (!entry.vi_segments.includes(q)) entry.vi_segments.push(q);
  }
}

async function loadEntries() {
  console.log('Đang tải từ điển...');
  const [cvdict, hsk, frequency] = await Promise.all(Object.values(SOURCES).map(download));
  const entries = buildEntries(cvdict, parseLevels(hsk), parseFrequencies(frequency));
  if (entries.length < MIN_WORDS) throw new Error(`Chỉ có ${entries.length} từ hợp lệ, cần tối thiểu ${MIN_WORDS}`);
  applyOverrides(entries, JSON.parse(await readFile(new URL('./overrides.json', import.meta.url), 'utf8')));
  return entries;
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Thiếu MONGODB_URI trong .env.local');

  const entries = await loadEntries();
  const client = new MongoClient(uri);
  try {
    const db = client.db(dbName());
    await ensureUserIndexes(db);
    const staging = db.collection(`${dictionaryName()}_staging`);

    await staging.deleteMany({}); // dọn phần còn sót nếu lần trước bị ngắt
    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      await staging.insertMany(entries.slice(i, i + BATCH_SIZE));
      console.log(`Đã nạp ${Math.min(i + BATCH_SIZE, entries.length)}/${entries.length}`);
    }
    for (const field of ['zh', 'tw', 'vi_segments', 'pinyin_key']) await staging.createIndex({ [field]: 1 });

    const count = await staging.countDocuments();
    if (count !== entries.length) throw new Error(`Số bản ghi không khớp: ${count}/${entries.length}`);
    await staging.rename(dictionaryName(), { dropTarget: true });

    console.log(`Hoàn tất: ${count} từ trong ${dbName()}.${dictionaryName()}`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('Seed thất bại, từ điển đang dùng không bị thay đổi:', err.message);
  process.exitCode = 1;
});
