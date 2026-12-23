// Chống tì tay: khi đang dùng Apple Pencil thì bỏ qua chạm tay.
// Sau một lúc không dùng bút, ngón tay lại viết được bình thường.
const PEN_GRACE_MS = 10_000;
let lastPenAt = -Infinity;

export function notePointer(event) {
  if (event.pointerType === 'pen') lastPenAt = performance.now();
}

export const isPalm = (event) => event.pointerType === 'touch' && performance.now() - lastPenAt < PEN_GRACE_MS;
