/**
 * 캡쳐 — 사용자가 본 그대로의 픽셀을 추출 (SPEC §3.3).
 *
 * video 원본은 좌우 반전돼 있지 않다. 사용자는 CSS scaleX(-1)로 거울 영상을 본다.
 * 캡쳐 결과가 "사용자가 본 그대로" 보이려면:
 *   1) source x를 coords.captureSourceX로 반전 (단일 진실원)
 *   2) drawImage 시 ctx.scale(-1, 1) + translate로 한 번 더 반전
 *
 * 결과: 출력 캔버스에는 사용자가 화면에서 본 방향 그대로의 이미지가 그려진다.
 *
 * 두 종류 산출:
 *   - 즉시 사용 가능한 HTMLCanvasElement (SOLVING 중 조각 그리기에 drawImage source로 사용)
 *   - PNG Blob (3단계 IndexedDB 저장용 — 캡쳐 시점 1회만 생성)
 */

import { canvasRectToVideoSourceRect } from './coords';
import type { Rect } from './types';

/**
 * 캡쳐 영역의 픽셀을 추출해 새 캔버스에 그린다.
 *
 * @param video 원본 video (좌우 반전 안 됨)
 * @param canvasRect 사용자 좌표계의 캡쳐 영역 (CANVAS_W × CANVAS_H 기준)
 * @param canvasWidth game canvas 너비
 * @param canvasHeight game canvas 높이
 * @returns 캡쳐된 영역만 담은 새 캔버스 (사용자가 본 방향)
 */
export function captureToCanvas(
  video: HTMLVideoElement,
  canvasRect: Rect,
  canvasWidth: number,
  canvasHeight: number,
): HTMLCanvasElement {
  const source = canvasRectToVideoSourceRect(
    canvasRect,
    canvasWidth,
    canvasHeight,
    video.videoWidth,
    video.videoHeight,
  );

  const out = document.createElement('canvas');
  out.width = Math.round(source.w);
  out.height = Math.round(source.h);

  const ctx = out.getContext('2d');
  if (!ctx) {
    throw new Error('capture_failed: 2d context unavailable');
  }

  // 한 번 더 반전 — 원본 픽셀이 반전 안 된 상태이므로 시각적으로 맞추려면 필요.
  ctx.save();
  ctx.scale(-1, 1);
  ctx.translate(-out.width, 0);
  ctx.drawImage(
    video,
    source.x,
    source.y,
    source.w,
    source.h,
    0,
    0,
    out.width,
    out.height,
  );
  ctx.restore();

  return out;
}

/**
 * canvas를 PNG Blob으로. Promise<Blob>.
 * 3단계에서 IndexedDB 저장에 사용 — 1단계에서는 onComplete payload 채울 때만 호출.
 */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('capture_failed: toBlob returned null'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}
