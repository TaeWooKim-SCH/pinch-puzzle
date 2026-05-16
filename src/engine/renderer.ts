/**
 * 매 프레임 Canvas 2D 전체 재그리기.
 *
 * 절대 원칙:
 *  - 매 프레임 객체 할당 0건 (drawHand 등 임시 Rect/Point2D 미생성).
 *  - React state·콜백을 호출하지 않는다 — Engine 내부 전용.
 *  - phase별 분기는 switch 한 번 — 추가 함수 호출은 가능.
 */

import {
  CAPTURE_CORNER_MARKER_SIZE,
  CAPTURE_FLASH_ALPHA_PEAK,
  CAPTURE_FLASH_DURATION,
  CAPTURE_RECT_DASH,
  CAPTURE_RECT_LINE_WIDTH,
  COLOR_CAPTURE_FILL,
  COLOR_CAPTURE_RECT,
  COLOR_GHOST_LEFT,
  COLOR_GHOST_RIGHT,
  COLOR_HAND_IDLE,
  COLOR_HAND_LEFT,
  COLOR_HAND_RIGHT,
  COLOR_LOCKED,
  COLOR_SKELETON_DOT,
  COLOR_SKELETON_LINE,
  COLOR_SOLVE_GRID,
  COMPLETE_FLASH_ALPHA_AMPLITUDE,
  COMPLETE_FLASH_ALPHA_BASE,
  COMPLETE_FLASH_LINE_WIDTH,
  COMPLETE_FLASH_OUTSET,
  COMPLETE_FLASH_PERIOD,
  GHOST_DASH,
  GHOST_LINE_WIDTH,
  HAND_CONNECTIONS,
  HAND_CURSOR_RADIUS,
  PIECE_GRABBED_LINE_WIDTH,
  PIECE_LOCKED_LINE_WIDTH,
  PINCH_ACCENT_LINE_WIDTH,
  PINCH_ACCENT_RADIUS,
  PINCH_PULSE_DURATION,
  PINCH_PULSE_EXTRA_RADIUS,
  SKELETON_DOT_RADIUS,
  SKELETON_LINE_WIDTH,
  SOLVE_GRID_LINE_WIDTH,
} from './constants';
import type { HandObservation } from './handTracker';
import type { Phase, Piece, Rect } from './types';

export interface RenderInput {
  phase: Phase;
  /** 캡쳐된 이미지 캔버스 (SOLVING/COMPLETE에서 조각 source로 사용). null이면 미캡쳐. */
  source: HTMLCanvasElement | null;
  /** SELECTING 중인 캡쳐 사각형, 또는 SOLVING/COMPLETE의 정답 격자 영역. */
  captureRect: Rect | null;
  /** SOLVING/COMPLETE에서의 조각 배열. 다른 phase에선 빈 배열. */
  pieces: readonly Piece[];
  /** 양손 관측치 + pinch 확정 여부 (UI 색상 결정용). */
  hands: readonly [HandRenderState, HandRenderState];
  /** rAF timestamp(ms). COMPLETE 깜빡임 위상 계산에 사용. */
  nowMs: number;
  /** 현재 phase로 전이된 시각(ms). 캡쳐 플래시·전환 애니메이션 기준점. */
  phaseEnteredAtMs: number;
  /** 격자 grid 크기 (SOLVING/COMPLETE 정답 격자 그리기용). */
  grid: number;
}

export interface HandRenderState {
  obs: HandObservation;
  pinched: boolean;
  /** 핀치 진입 시각(performance.now ms). 진입 펄스 시각 효과 계산에 사용. 0이면 미진입. */
  pinchEnteredAtMs: number;
}

export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    // alpha:true — video를 canvas 아래에 두고 그 위에 오버레이로 그린다.
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('renderer_failed: 2d context unavailable');
    this.ctx = ctx;
  }

  draw(input: RenderInput): void {
    const ctx = this.ctx;
    const { width, height } = ctx.canvas;

    ctx.clearRect(0, 0, width, height);

    switch (input.phase) {
      case 'IDLE':
        // 손 커서만 표시.
        break;
      case 'SELECTING':
        if (input.captureRect) drawCaptureRect(ctx, input.captureRect);
        break;
      case 'TRANSITION':
      case 'SOLVING':
        drawPieces(ctx, input);
        break;
      case 'COMPLETE':
        drawPieces(ctx, input);
        drawCompleteFlash(ctx, input);
        break;
    }

    drawHands(ctx, input.hands, input.nowMs);

    // 캡쳐 플래시 — TRANSITION 진입 첫 N ms에 화면 전체 흰색 페이드. 다른 phase에선 no-op.
    drawCaptureFlash(ctx, input);
  }
}

// ===== phase별 helper (객체 할당 없는 본문) =====

function drawCaptureRect(ctx: CanvasRenderingContext2D, rect: Rect): void {
  // 내부 채움.
  ctx.fillStyle = COLOR_CAPTURE_FILL;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  // 점선 외곽.
  ctx.save();
  ctx.strokeStyle = COLOR_CAPTURE_RECT;
  ctx.lineWidth = CAPTURE_RECT_LINE_WIDTH;
  ctx.setLineDash([CAPTURE_RECT_DASH[0], CAPTURE_RECT_DASH[1]]);
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
  ctx.restore();

  // 4개 모서리 마커 (꽉 찬 사각형).
  const m = CAPTURE_CORNER_MARKER_SIZE;
  ctx.fillStyle = COLOR_CAPTURE_RECT;
  ctx.fillRect(rect.x - m / 2, rect.y - m / 2, m, m);
  ctx.fillRect(rect.x + rect.w - m / 2, rect.y - m / 2, m, m);
  ctx.fillRect(rect.x - m / 2, rect.y + rect.h - m / 2, m, m);
  ctx.fillRect(rect.x + rect.w - m / 2, rect.y + rect.h - m / 2, m, m);
}

function drawPieces(ctx: CanvasRenderingContext2D, input: RenderInput): void {
  if (!input.captureRect || !input.source) return;

  // 정답 격자선 (옅은 흰색).
  ctx.save();
  ctx.strokeStyle = COLOR_SOLVE_GRID;
  ctx.lineWidth = SOLVE_GRID_LINE_WIDTH;
  ctx.strokeRect(
    input.captureRect.x,
    input.captureRect.y,
    input.captureRect.w,
    input.captureRect.h,
  );
  const cellW = input.captureRect.w / input.grid;
  const cellH = input.captureRect.h / input.grid;
  for (let i = 1; i < input.grid; i++) {
    const x = input.captureRect.x + i * cellW;
    ctx.beginPath();
    ctx.moveTo(x, input.captureRect.y);
    ctx.lineTo(x, input.captureRect.y + input.captureRect.h);
    ctx.stroke();
    const y = input.captureRect.y + i * cellH;
    ctx.beginPath();
    ctx.moveTo(input.captureRect.x, y);
    ctx.lineTo(input.captureRect.x + input.captureRect.w, y);
    ctx.stroke();
  }
  ctx.restore();

  // 잡힌 조각의 정답 위치 고스트 — 조각 본체보다 먼저 그려 뒤로 깔리게.
  // 양손이 잡으면 색이 달라 두 목적지가 구분된다.
  for (let i = 0; i < input.pieces.length; i++) {
    const p = input.pieces[i] as Piece;
    if (p.locked || p.grabbedBy === -1) continue;
    const color = p.grabbedBy === 0 ? COLOR_GHOST_LEFT : COLOR_GHOST_RIGHT;
    ctx.save();
    ctx.fillStyle = color;
    ctx.fillRect(p.target.x, p.target.y, p.target.w, p.target.h);
    ctx.strokeStyle = color;
    ctx.lineWidth = GHOST_LINE_WIDTH;
    ctx.setLineDash([GHOST_DASH[0], GHOST_DASH[1]]);
    ctx.strokeRect(p.target.x, p.target.y, p.target.w, p.target.h);
    ctx.restore();
  }

  // 각 조각: source 캔버스에서 정답 위치 픽셀을 잘라 current 위치에 그림.
  const sourceCellW = input.source.width / input.grid;
  const sourceCellH = input.source.height / input.grid;
  for (let i = 0; i < input.pieces.length; i++) {
    const p = input.pieces[i] as Piece;
    const row = Math.floor(p.id / input.grid);
    const col = p.id % input.grid;
    ctx.drawImage(
      input.source,
      col * sourceCellW,
      row * sourceCellH,
      sourceCellW,
      sourceCellH,
      p.current.x,
      p.current.y,
      p.current.w,
      p.current.h,
    );

    // 테두리 — 잠금: 초록 / 잡힘: 잡은 손 색(주황·보라) / 그 외: 없음.
    if (p.locked) {
      ctx.strokeStyle = COLOR_LOCKED;
      ctx.lineWidth = PIECE_LOCKED_LINE_WIDTH;
      ctx.strokeRect(p.current.x, p.current.y, p.current.w, p.current.h);
    } else if (p.grabbedBy !== -1) {
      ctx.strokeStyle = p.grabbedBy === 0 ? COLOR_HAND_LEFT : COLOR_HAND_RIGHT;
      ctx.lineWidth = PIECE_GRABBED_LINE_WIDTH;
      ctx.strokeRect(p.current.x, p.current.y, p.current.w, p.current.h);
    }
  }
}

function drawCaptureFlash(
  ctx: CanvasRenderingContext2D,
  input: RenderInput,
): void {
  if (input.phase !== 'TRANSITION') return;
  const elapsed = input.nowMs - input.phaseEnteredAtMs;
  if (elapsed < 0 || elapsed > CAPTURE_FLASH_DURATION) return;
  const t = elapsed / CAPTURE_FLASH_DURATION;
  const alpha = CAPTURE_FLASH_ALPHA_PEAK * (1 - t);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

function drawCompleteFlash(
  ctx: CanvasRenderingContext2D,
  input: RenderInput,
): void {
  if (!input.captureRect) return;
  // sin 함수 기반 알파. COMPLETE_FLASH_PERIOD ms 주기. Math.PI는 표준 상수라 본문 허용.
  const phase = (input.nowMs % COMPLETE_FLASH_PERIOD) / COMPLETE_FLASH_PERIOD;
  const alpha =
    COMPLETE_FLASH_ALPHA_BASE +
    COMPLETE_FLASH_ALPHA_AMPLITUDE * Math.sin(phase * Math.PI * 2);
  ctx.save();
  ctx.strokeStyle = COLOR_LOCKED;
  ctx.lineWidth = COMPLETE_FLASH_LINE_WIDTH;
  ctx.globalAlpha = alpha;
  ctx.strokeRect(
    input.captureRect.x - COMPLETE_FLASH_OUTSET,
    input.captureRect.y - COMPLETE_FLASH_OUTSET,
    input.captureRect.w + COMPLETE_FLASH_OUTSET * 2,
    input.captureRect.h + COMPLETE_FLASH_OUTSET * 2,
  );
  ctx.restore();
}

function drawHands(
  ctx: CanvasRenderingContext2D,
  hands: readonly [HandRenderState, HandRenderState],
  nowMs: number,
): void {
  for (let i = 0; i < 2; i++) {
    const h = hands[i] as HandRenderState;
    if (!h.obs.detected) continue;
    const handColor = h.obs.index === 0 ? COLOR_HAND_LEFT : COLOR_HAND_RIGHT;

    drawSkeleton(ctx, h.obs.landmarks);

    if (h.pinched) {
      drawPinchAccent(ctx, h.obs.landmarks, handColor, nowMs - h.pinchEnteredAtMs);
    } else {
      drawIndexCursor(ctx, h.obs.landmarks, COLOR_HAND_IDLE);
    }
  }
}

/**
 * 21개 landmark + HAND_CONNECTIONS 엣지를 흰색 반투명 선/점으로 그린다.
 * 검출 여부 확인은 호출자 책임.
 */
function drawSkeleton(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly { x: number; y: number }[],
): void {
  // 연결선.
  ctx.strokeStyle = COLOR_SKELETON_LINE;
  ctx.lineWidth = SKELETON_LINE_WIDTH;
  for (let k = 0; k < HAND_CONNECTIONS.length; k++) {
    const conn = HAND_CONNECTIONS[k] as readonly [number, number];
    const a = landmarks[conn[0]];
    const b = landmarks[conn[1]];
    if (!a || !b) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // 점.
  ctx.fillStyle = COLOR_SKELETON_DOT;
  for (let k = 0; k < landmarks.length; k++) {
    const lm = landmarks[k] as { x: number; y: number };
    ctx.beginPath();
    ctx.arc(lm.x, lm.y, SKELETON_DOT_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * 비-핀치 상태에서 검지 끝(8)에 작은 회색 원을 표시.
 * 손은 인식했지만 아직 핀치 전임을 안내.
 */
function drawIndexCursor(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly { x: number; y: number }[],
  color: string,
): void {
  const tip = landmarks[8];
  if (!tip) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, HAND_CURSOR_RADIUS, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * 핀치 시 엄지(4)와 검지(8) 중간점에 손 색 외곽선 원을 그린다.
 * 진입 직후 PINCH_PULSE_DURATION 동안은 외곽 반경에 PINCH_PULSE_EXTRA_RADIUS만큼이
 * 선형 감쇠되며 더해져 "인식됨" 펄스 효과를 낸다.
 */
function drawPinchAccent(
  ctx: CanvasRenderingContext2D,
  landmarks: readonly { x: number; y: number }[],
  color: string,
  elapsedSinceEnterMs: number,
): void {
  const thumb = landmarks[4];
  const index = landmarks[8];
  if (!thumb || !index) return;
  const cx = (thumb.x + index.x) / 2;
  const cy = (thumb.y + index.y) / 2;

  let extra = 0;
  let pulseAlpha = 0;
  if (elapsedSinceEnterMs >= 0 && elapsedSinceEnterMs < PINCH_PULSE_DURATION) {
    const t = elapsedSinceEnterMs / PINCH_PULSE_DURATION;
    extra = PINCH_PULSE_EXTRA_RADIUS * (1 - t);
    pulseAlpha = 1 - t;
  }

  // 진입 펄스 — 점점 작아지면서 사라지는 외곽 원.
  if (pulseAlpha > 0) {
    ctx.save();
    ctx.globalAlpha = pulseAlpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = PINCH_ACCENT_LINE_WIDTH;
    ctx.beginPath();
    ctx.arc(cx, cy, PINCH_ACCENT_RADIUS + extra, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 상시 표시되는 핀치 강조 원(외곽선 + 중앙 작은 점).
  ctx.strokeStyle = color;
  ctx.lineWidth = PINCH_ACCENT_LINE_WIDTH;
  ctx.beginPath();
  ctx.arc(cx, cy, PINCH_ACCENT_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, PINCH_ACCENT_RADIUS / 4, 0, Math.PI * 2);
  ctx.fill();
}
