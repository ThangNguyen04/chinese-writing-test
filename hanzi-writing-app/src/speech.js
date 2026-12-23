// Đọc tiếng Trung bằng giọng có sẵn của thiết bị
export const canSpeak = 'speechSynthesis' in window;

export function speak(text, script) {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = script === 'traditional' ? 'zh-TW' : 'zh-CN';
  utterance.rate = 0.8;
  speechSynthesis.cancel(); // bấm liên tiếp thì đọc lại từ đầu, không xếp hàng
  speechSynthesis.speak(utterance);
}
