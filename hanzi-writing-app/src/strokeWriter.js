// Ô viết lớn: xem nét mẫu và chấm điểm từng nét bằng HanziWriter
import HanziWriter from 'hanzi-writer';
import { loadCharData } from './charData.js';
import { isPalm, notePointer } from './palm.js';

const OPTIONS = {
  padding: 15,
  strokeAnimationSpeed: 1.2,
  delayBetweenStrokes: 250,
  strokeColor: '#0f172a',
  radicalColor: '#2d426d',
  outlineColor: '#cbd5e1',
  drawingWidth: 22,
  charDataLoader: loadCharData,
  onLoadCharDataError: () => {} // khung thứ tự nét đã báo thiếu dữ liệu
};

// HanziWriter luôn đọc điểm chạm đầu tiên trên màn hình, nên tì tay là nét chạy theo lòng bàn tay.
// Ở đây chọn đúng một con trỏ (ưu tiên bút) rồi chuyển cho HanziWriter dưới dạng sự kiện chuột.
function routePointer(box, isQuizzing) {
  let activeId = null;
  const forward = (type, target, { clientX, clientY }) =>
    target?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY }));
  const svg = () => box.querySelector('svg');

  const block = (event) => {
    if (!event.isTrusted || !isQuizzing()) return;
    event.stopPropagation();
    if (event.type.startsWith('touch')) event.preventDefault(); // không cuộn trang khi đang viết
  };
  for (const type of ['mousedown', 'mousemove', 'touchstart', 'touchmove']) {
    box.addEventListener(type, block, { capture: true, passive: false });
  }
  // HanziWriter kết thúc nét khi có bất kỳ ngón nào nhấc lên; đang viết thì chỉ theo con trỏ đã chọn
  for (const type of ['mouseup', 'touchend']) {
    window.addEventListener(type, (e) => e.isTrusted && activeId !== null && e.stopPropagation(), { capture: true });
  }

  box.addEventListener('pointerdown', (event) => {
    notePointer(event);
    if (!isQuizzing() || activeId !== null || event.button !== 0 || isPalm(event)) return;
    activeId = event.pointerId;
    box.setPointerCapture(activeId);
    forward('mousedown', svg(), event);
  });
  box.addEventListener('pointermove', (event) => {
    if (event.pointerId !== activeId) return;
    notePointer(event);
    forward('mousemove', svg(), event);
  });
  const finish = (event) => {
    if (event.pointerId !== activeId) return;
    notePointer(event);
    activeId = null;
    forward('mouseup', document, event);
  };
  box.addEventListener('pointerup', finish);
  box.addEventListener('pointercancel', finish);
}

export function createStrokeWriter(box) {
  let writer = null;
  let quizzing = false;
  let outline = true;

  const setQuizzing = (value) => {
    quizzing = value;
    box.classList.toggle('is-quizzing', value);
  };
  const size = () => Math.round(box.clientWidth);

  routePointer(box, () => quizzing);
  new ResizeObserver(() => {
    if (writer && size()) writer.updateDimensions({ width: size(), height: size() });
  }).observe(box);

  return {
    show(char) {
      setQuizzing(false);
      if (writer) writer.setCharacter(char);
      else writer = HanziWriter.create(box, char, { ...OPTIONS, width: size(), height: size(), showOutline: outline });
    },
    animate() {
      setQuizzing(false);
      writer.animateCharacter();
    },
    quiz({ onMistake, onCorrectStroke, onComplete }) {
      setQuizzing(true);
      writer.quiz({
        onMistake,
        onCorrectStroke,
        onComplete: (summary) => {
          setQuizzing(false);
          onComplete(summary);
        }
      });
    },
    toggleOutline() {
      outline = !outline;
      if (outline) writer.showOutline();
      else writer.hideOutline();
      return outline;
    }
  };
}
