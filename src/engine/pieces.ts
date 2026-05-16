/**
 * 퍼즐 조각 + 셀(grid 슬롯) 기반 점유 모델.
 *
 * 모델:
 *  - 캡쳐 영역은 grid×grid 셀로 분할되며 각 셀은 정확히 0개 또는 1개 piece를 점유.
 *  - 잡힌 piece는 `cell = -1`로 어디에도 속하지 않음 (자유 위치).
 *  - drop 시점에 가장 가까운 셀로 자동 흡수:
 *      · 빈 셀이면 그리로 들어감
 *      · 다른 미잠금 piece가 점유 중이면 **그 piece가 잡힌 조각의 원래 셀로 swap**
 *      · 잠긴 셀은 후보에서 제외(잠긴 조각은 이동 불가)
 *  - cell === id가 되면 자기 정답에 도달 → locked 처리.
 *
 * Pieces 모듈은 상태가 없다(stateless). 모든 입력/출력이 명시.
 */

import { GRAB_RADIUS_RATIO } from './constants';
import { distance } from './coords';
import type { HandIndex, Piece, Point2D, Rect } from './types';
import { shuffleNoFixedPoint } from './shuffle';

function pieceCenter(p: Piece): Point2D {
  return { x: p.current.x + p.current.w / 2, y: p.current.y + p.current.h / 2 };
}

function rectCenter(r: Rect): Point2D {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/**
 * 캡쳐 영역을 grid×grid 정답 사각형으로 분할.
 * id는 행우선 (top-left=0, 우측으로 0..grid-1, 다음 행 grid..2*grid-1, ...).
 */
export function buildTargetRects(captureRect: Rect, grid: number): Rect[] {
  const pieceW = captureRect.w / grid;
  const pieceH = captureRect.h / grid;
  const targets: Rect[] = [];
  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      targets.push({
        x: captureRect.x + col * pieceW,
        y: captureRect.y + row * pieceH,
        w: pieceW,
        h: pieceH,
      });
    }
  }
  return targets;
}

/**
 * 셔플 + 조각 인스턴스 생성.
 * 각 piece는 셔플된 순열의 셀에 시작 배치 — 한 셀에 정확히 1개 (제자리 금지).
 */
export function buildShuffledPieces(targets: Rect[]): Piece[] {
  const n = targets.length;
  const order = shuffleNoFixedPoint(n); // order[id] = 시작 셀
  return targets.map((target, id) => {
    const startCell = order[id] as number;
    const startRect = targets[startCell] as Rect;
    return {
      id,
      target,
      current: { x: startRect.x, y: startRect.y, w: target.w, h: target.h },
      grabbedBy: -1,
      locked: false,
      cell: startCell,
    };
  });
}

/**
 * 손 좌표에 대해 grab 가능한 조각의 인덱스를 반환. 없으면 -1.
 *
 * 규칙 (SPEC §3.5):
 *  - 이미 다른 손이 grab 중이거나 locked인 조각은 제외.
 *  - 조각 중심에서 max(w,h)*GRAB_RADIUS_RATIO 이내 + 가장 가까운 조각 우선.
 */
export function findGrabbablePieceIndex(
  pieces: readonly Piece[],
  hand: Point2D,
): number {
  let bestIndex = -1;
  let bestDistance = Infinity;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i] as Piece;
    if (p.locked || p.grabbedBy !== -1) continue;
    const radius = Math.max(p.current.w, p.current.h) * GRAB_RADIUS_RATIO;
    const d = distance(pieceCenter(p), hand);
    if (d <= radius && d < bestDistance) {
      bestDistance = d;
      bestIndex = i;
    }
  }
  return bestIndex;
}

/**
 * 잡은 조각의 위치를 손 좌표로 갱신(중심 정렬).
 * in-place 변형 — 매 프레임 객체 할당 0.
 */
export function dragPieceTo(piece: Piece, hand: Point2D): void {
  piece.current.x = hand.x - piece.current.w / 2;
  piece.current.y = hand.y - piece.current.h / 2;
}

/**
 * 어떤 좌표에서 가장 가까운 셀 인덱스. 잠긴 셀은 후보에서 제외.
 * drop 시 흡수 대상 셀을 결정하는 데 사용.
 *
 * @param targets 모든 셀의 target rect (buildTargetRects 결과)
 * @param pieces 잠긴 셀 판별용 — locked piece의 cell은 제외
 * @param point 흡수 기준점 (보통 잡힌 piece의 현재 중심)
 */
export function findNearestUnlockedCellIndex(
  targets: readonly Rect[],
  pieces: readonly Piece[],
  point: Point2D,
): number {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < targets.length; i++) {
    if (isLockedCell(pieces, i)) continue;
    const d = distance(point, rectCenter(targets[i] as Rect));
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

/** 셀 cellIdx를 점유한 piece 인덱스. 없으면 -1. */
export function findPieceInCell(pieces: readonly Piece[], cellIdx: number): number {
  for (let i = 0; i < pieces.length; i++) {
    if ((pieces[i] as Piece).cell === cellIdx) return i;
  }
  return -1;
}

function isLockedCell(pieces: readonly Piece[], cellIdx: number): boolean {
  const idx = findPieceInCell(pieces, cellIdx);
  return idx !== -1 && (pieces[idx] as Piece).locked;
}

/**
 * piece를 cellIdx 셀로 흡수 (current를 그 셀의 target에 정렬, cell 갱신).
 * locked 처리는 호출자 책임.
 */
export function placePieceInCell(
  piece: Piece,
  cellIdx: number,
  targets: readonly Rect[],
): void {
  const t = targets[cellIdx] as Rect;
  piece.current.x = t.x;
  piece.current.y = t.y;
  piece.cell = cellIdx;
}

/**
 * 모든 조각이 locked인지(완성 여부).
 */
export function isComplete(pieces: readonly Piece[]): boolean {
  for (let i = 0; i < pieces.length; i++) {
    if (!(pieces[i] as Piece).locked) return false;
  }
  return true;
}

/**
 * locked인 조각 수. 점수 표시용.
 */
export function countLocked(pieces: readonly Piece[]): number {
  let n = 0;
  for (let i = 0; i < pieces.length; i++) {
    if ((pieces[i] as Piece).locked) n++;
  }
  return n;
}

export type { HandIndex };
