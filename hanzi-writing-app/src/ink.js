// Lưới ô viết tự do. Nét được lưu dạng vector (tọa độ 0-1 trong ô) nên vẽ lại sắc nét ở mọi kích thước,
// và hoàn tác không phải chụp ảnh canvas.
import { isPalm, notePointer } from './palm.js';

const WIDTH = { pen: 4 / 140, eraser: 18 / 140 }; // tỉ lệ so với cạnh ô
const INK_COLOR = '#1e293b';
const MAX_HISTORY = 100;
const MIN_DISTANCE = 0.002; // bỏ điểm gần như trùng nhau
const MAX_PIXEL_RATIO = 3;

const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function prepare(ctx, stroke) {
  ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  ctx.strokeStyle = INK_COLOR;
  ctx.fillStyle = INK_COLOR;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

const widthAt = (stroke, point) => WIDTH[stroke.tool] * (stroke.tool === 'eraser' ? 1 : 0.5 + point.pressure);

function drawDot(ctx, stroke) {
  const [p] = stroke.points;
  ctx.beginPath();
  ctx.arc(p.x, p.y, widthAt(stroke, p) / 2, 0, Math.PI * 2);
  ctx.fill();
}

// Vẽ riêng đoạn vừa thêm (điểm i), bo cong qua trung điểm để nét mềm. Không vẽ lại phần trước đó.
function drawSegment(ctx, stroke, i) {
  const { points } = stroke;
  const from = i > 1 ? midpoint(points[i - 2], points[i - 1]) : points[0];
  const to = midpoint(points[i - 1], points[i]);
  ctx.lineWidth = widthAt(stroke, points[i]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.quadraticCurveTo(points[i - 1].x, points[i - 1].y, to.x, to.y);
  ctx.stroke();
}

// Đoạn cuối: từ trung điểm sau cùng tới đúng chỗ nhấc bút
function drawTail(ctx, stroke) {
  const { points } = stroke;
  if (points.length < 2) return;
  const last = points[points.length - 1];
  const from = midpoint(points[points.length - 2], last);
  ctx.lineWidth = widthAt(stroke, last);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

function redraw(cell) {
  const { canvas, ctx } = cell;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  for (const stroke of cell.strokes) {
    prepare(ctx, stroke);
    drawDot(ctx, stroke);
    for (let i = 1; i < stroke.points.length; i++) drawSegment(ctx, stroke, i);
    drawTail(ctx, stroke);
  }
}

// grid: phần tử chứa các ô · createCell(): trả về một ô có sẵn <canvas> · onHistoryChange({ canUndo, canRedo })
export function createInkGrid(grid, { createCell, onHistoryChange }) {
  const cells = [];
  let undoStack = [];
  let redoStack = [];
  let tool = 'pen';
  let active = null; // nét đang viết: { pointerId, pointerType, cell, stroke, rect }

  const notify = () => onHistoryChange({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 });

  function record(action) {
    undoStack.push(action);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
    notify();
  }

  function resetHistory() {
    undoStack = [];
    redoStack = [];
    notify();
  }

  function fit(cell) {
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const size = Math.round(cell.canvas.clientWidth * ratio);
    if (!size || size === cell.canvas.width) return;
    cell.canvas.width = size;
    cell.canvas.height = size;
    cell.ctx.setTransform(size, 0, 0, size, 0, 0); // từ đây vẽ bằng tọa độ 0-1
    redraw(cell);
  }

  const resizeObserver = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const cell = cells.find((c) => c.canvas === target);
      if (cell) fit(cell);
    }
  });

  // ---------- Nhận nét từ bút / tay / chuột ----------
  function addPoint(event) {
    const { rect, stroke, cell } = active;
    const { points } = stroke;
    const previous = points[points.length - 1];
    const point = {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
      pressure: event.pointerType === 'pen' && event.pressure ? event.pressure : 0.5
    };
    if (previous) {
      if (Math.hypot(point.x - previous.x, point.y - previous.y) < MIN_DISTANCE) return;
      point.pressure = previous.pressure * 0.6 + point.pressure * 0.4; // tránh nét phình đột ngột
    }
    points.push(point);
    if (points.length === 1) drawDot(cell.ctx, stroke);
    else drawSegment(cell.ctx, stroke, points.length - 1);
  }

  function discardActive() {
    const { cell } = active;
    active = null;
    redraw(cell);
  }

  function onPointerDown(event) {
    notePointer(event);
    const cell = cells.find((c) => c.canvas === event.target);
    if (!cell || event.button !== 0 || isPalm(event)) return;
    if (active) {
      // Lòng bàn tay chạm trước bút: bỏ nét của tay, nhường cho bút
      if (event.pointerType !== 'pen' || active.pointerType === 'pen') return;
      discardActive();
    }
    event.preventDefault();
    cell.canvas.setPointerCapture(event.pointerId);
    active = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      cell,
      stroke: { tool, points: [] },
      rect: cell.canvas.getBoundingClientRect()
    };
    prepare(cell.ctx, active.stroke);
    addPoint(event);
  }

  function onPointerMove(event) {
    if (event.pointerId !== active?.pointerId) return;
    notePointer(event);
    // Bút gửi nhiều điểm hơn tần số màn hình; lấy đủ để nét nhanh không bị gãy góc
    const events = event.getCoalescedEvents?.() ?? [];
    for (const e of events.length ? events : [event]) addPoint(e);
  }

  function onPointerUp(event) {
    if (event.pointerId !== active?.pointerId) return;
    notePointer(event);
    const { cell, stroke } = active;
    drawTail(cell.ctx, stroke);
    active = null;
    cell.strokes = [...cell.strokes, stroke];
    record({ type: 'stroke', cell, stroke });
  }

  function onPointerCancel(event) {
    if (event.pointerId === active?.pointerId) discardActive();
  }

  grid.addEventListener('pointerdown', onPointerDown);
  grid.addEventListener('pointermove', onPointerMove);
  grid.addEventListener('pointerup', onPointerUp);
  grid.addEventListener('pointercancel', onPointerCancel);
  // iPadOS: chặn kính lúp, bôi đen chữ và phóng to khi chạm hai lần vào ô viết
  for (const type of ['touchstart', 'touchmove']) {
    grid.addEventListener(type, (e) => e.target.tagName === 'CANVAS' && e.preventDefault(), { passive: false });
  }

  // ---------- Thao tác từ thanh công cụ ----------
  function apply(action, isUndo) {
    if (action.type === 'stroke') {
      const { cell, stroke } = action;
      cell.strokes = isUndo ? cell.strokes.filter((s) => s !== stroke) : [...cell.strokes, stroke];
      redraw(cell);
      return;
    }
    for (const { cell, strokes } of action.cleared) {
      cell.strokes = isUndo ? strokes : [];
      redraw(cell);
    }
  }

  return {
    // Thêm/bớt ô; ô còn lại giữ nguyên nét đã viết
    setCellCount(count) {
      if (active) discardActive();
      while (cells.length > count) {
        const { element, canvas } = cells.pop();
        resizeObserver.unobserve(canvas);
        element.remove();
      }
      while (cells.length < count) {
        const element = createCell();
        const canvas = element.querySelector('canvas');
        const cell = { element, canvas, ctx: canvas.getContext('2d'), strokes: [] };
        cells.push(cell);
        grid.append(element);
        fit(cell);
        resizeObserver.observe(canvas);
      }
      resetHistory();
    },
    setTool(next) {
      tool = next;
      grid.dataset.tool = next;
    },
    undo() {
      const action = undoStack.pop();
      if (!action) return;
      apply(action, true);
      redoStack.push(action);
      notify();
    },
    redo() {
      const action = redoStack.pop();
      if (!action) return;
      apply(action, false);
      undoStack.push(action);
      notify();
    },
    // Xóa hết, vẫn hoàn tác được
    clear() {
      const cleared = cells.filter((c) => c.strokes.length).map((cell) => ({ cell, strokes: cell.strokes }));
      if (!cleared.length) return;
      const action = { type: 'clear', cleared };
      apply(action, false);
      record(action);
    },
    // Sang từ mới: xóa trắng và quên lịch sử
    reset() {
      if (active) discardActive();
      for (const cell of cells) {
        if (!cell.strokes.length) continue;
        cell.strokes = [];
        redraw(cell);
      }
      resetHistory();
    }
  };
}
