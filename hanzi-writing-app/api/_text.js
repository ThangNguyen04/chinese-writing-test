// Chuẩn hóa văn bản, dùng chung cho api/ và scripts/seed-dictionary.mjs.
// Đổi logic ở đây thì phải chạy lại `npm run seed`.
export const clean = (s) => (s || '').replace(/[\u200b\u200c\u200d]/g, '').replace(/\s+/g, ' ').trim();

// Đưa kiểu đặt dấu mới (hoà, khoẻ, thuý) về kiểu cũ (hòa, khỏe, thúy) để hai cách gõ tra ra cùng kết quả
const OLD_TONE = {
  à: 'òa', á: 'óa', ả: 'ỏa', ã: 'õa', ạ: 'ọa',
  è: 'òe', é: 'óe', ẻ: 'ỏe', ẽ: 'õe', ẹ: 'ọe',
  ỳ: 'ùy', ý: 'úy', ỷ: 'ủy', ỹ: 'ũy', ỵ: 'ụy'
};
export const norm = (s) =>
  clean(s)
    .normalize('NFC')
    .toLowerCase()
    .replace(/o([àáảãạèéẻẽẹ])(?!\p{L})/gu, (_, v) => OLD_TONE[v])
    .replace(/(?<!q)u([ỳýỷỹỵ])(?!\p{L})/gu, (_, v) => OLD_TONE[v]);

// Tách nghĩa thành từng nghĩa riêng (giữ chữ hoa để hiển thị); bỏ chú thích trong ngoặc và phần tham chiếu chữ Hán
export function senses(vi) {
  return clean(vi)
    .replace(/\([^()]*\)/g, ' ')
    .split(/[/;,]+/)
    .filter((s) => !/[[\]|()\u3400-\u9fff]/.test(s))
    .map(clean)
    .filter((s) => s && s !== 'v.v.');
}
export const segments = (vi) => [...new Set(senses(vi).map(norm))];

export const isHan = (s) => /^[\p{Script=Han}〇]+$/u.test(s);

const TONE_MARKS = ['', '\u0304', '\u0301', '\u030c', '\u0300', '']; // thanh 1-4, thanh nhẹ

// "nu:3 hai2" -> "nǚ hái"
export function pinyinFromNumbers(numbered) {
  return clean(numbered)
    .split(' ')
    .map((token) => {
      const m = token.match(/^([A-Za-z:üÜ]+)([1-5])$/);
      if (!m) return token;
      const syllable = m[1].replace(/u:/g, 'ü').replace(/U:/g, 'Ü');
      const lower = syllable.toLowerCase();
      let at = lower.search(/[ae]/);
      if (at < 0) at = lower.indexOf('ou');
      if (at < 0) at = Math.max(...[...'iouü'].map((v) => lower.lastIndexOf(v)));
      if (at < 0) return syllable;
      return (syllable.slice(0, at + 1) + TONE_MARKS[m[2]] + syllable.slice(at + 1)).normalize('NFC');
    })
    .join(' ');
}

const compact = (s) => clean(s).normalize('NFC').toLowerCase().replace(/[\s'’·,-]/g, '');

// Khóa tra pinyin không dấu: "xué xí" -> "xuexi"
export const pinyinKey = (s) => compact(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/v/g, 'u');

// Phân tích từ khóa dạng pinyin; trả null nếu chứa ký tự không thuộc pinyin (vd: ơ, ư, đ, dấu hỏi/ngã/nặng)
export function parsePinyin(query) {
  const text = compact(query);
  const decomposed = text.normalize('NFD');
  if (!/^[a-z\u0300\u0301\u0304\u0308\u030c]+$/.test(decomposed)) return null;
  return { key: pinyinKey(text), toned: /[\u0300\u0301\u0304\u030c]/.test(decomposed) ? text : null };
}
export const sameTones = (pinyin, toned) => compact(pinyin) === toned;
