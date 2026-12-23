// File: api/translate.js
import { getDb } from './_db.js';
import { guard, MAX_INPUT_LENGTH, readJson } from './_guard.js';
import { clean, norm } from './_text.js';

// Kết quả AI được lưu lại để mỗi từ chỉ phải gọi Gemini một lần. Lỗi cache không được làm hỏng việc dịch.
async function withCache(action) {
  try {
    return await action(getDb().collection('ai_translations'));
  } catch (err) {
    console.warn('Lỗi cache bản dịch AI:', err.message);
    return null;
  }
}

function parseResult(text) {
  const data = JSON.parse(text);
  const result = {
    hanzi: clean(String(data?.hanzi || '')),
    pinyin: clean(String(data?.pinyin || '')),
    meaning: clean(String(data?.meaning || ''))
  };
  if (!/\p{Script=Han}/u.test(result.hanzi)) throw new Error('Kết quả không có chữ Hán');
  return result;
}

export default async function handler(req, res) {
  if (!guard(req, res, { methods: ['POST'], name: 'translate', limit: 15 })) return;

  const body = readJson(req, res);
  if (!body) return;
  const text = clean(String(body.text || ''));

  if (!text) {
    return res.status(400).json({ error: 'Thiếu từ khóa cần dịch' });
  }
  if (text.length > MAX_INPUT_LENGTH) {
    return res.status(400).json({ error: `Từ khóa tối đa ${MAX_INPUT_LENGTH} ký tự` });
  }

  const script = body.script === 'traditional' ? 'traditional' : 'simplified';
  const cacheKey = `${script}|${norm(text)}`;
  const cached = await withCache((c) => c.findOne({ _id: cacheKey }));
  if (cached) return res.status(200).json(cached.result);

  // Lấy API Key từ biến môi trường
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: 'Server thiếu cấu hình API Key (GEMINI_API_KEY)' });
  }

  const scriptLabel = script === 'traditional' ? 'chữ Hán phồn thể (Traditional Chinese)' : 'chữ Hán giản thể (Simplified Chinese)';
  const prompt = `Bạn là từ điển Trung - Việt chuyên nghiệp.
Đầu vào có thể là: Tiếng Việt, Pinyin (có dấu hoặc không dấu), hoặc Chữ Hán.
Từ khóa cần tra cứu: "${text}".

Nhiệm vụ:
- Nếu là tiếng Việt: Dịch sang ${scriptLabel} thông dụng và tự nhiên nhất.
- Nếu là Pinyin: Nhận diện từ ghép ${scriptLabel} thông dụng nhất tương ứng với Pinyin đó.
- Nếu là chữ Hán: Giữ đúng chữ Hán (chuyển sang ${scriptLabel}), cung cấp đúng Pinyin và dịch nghĩa tiếng Việt.

Chỉ trả về đúng định dạng JSON trơn, không bọc markdown:
{"hanzi": "chữ Hán", "pinyin": "pinyin có dấu thanh điệu chuẩn, cách âm tiết bằng khoảng trắng (ví dụ: jiā tíng, bǎo bǎo)", "meaning": "nghĩa tiếng Việt ngắn gọn"}`;

  // Thử các model theo thứ tự ưu tiên
  const candidateModels = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];

  for (const model of candidateModels) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: 120 }
        })
      });

      if (!response.ok) {
        const errBody = await response.text();
        console.warn(`Model ${model} thất bại (${response.status}):`, errBody);
        continue;
      }

      const data = await response.json();
      const resultText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (resultText) {
        const result = parseResult(resultText);
        await withCache((c) =>
          c.updateOne({ _id: cacheKey }, { $set: { result, created_at: new Date() } }, { upsert: true })
        );
        return res.status(200).json(result);
      }
    } catch (e) {
      console.warn(`Lỗi khi gọi model ${model}:`, e.message);
    }
  }

  return res.status(500).json({ error: 'Không thể dịch từ này bằng AI' });
}