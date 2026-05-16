/**
 * 좌우 반전(mirror) 좌표 변환의 **단일 진실원(single source of truth)**.
 *
 * 사용자는 카메라 영상을 거울처럼 본다(`<video>` CSS `transform: scaleX(-1)`).
 * 그러나 MediaPipe와 video.videoWidth/videoHeight는 반전되지 않은 원본 픽셀을 기준으로 한다.
 * 이 비대칭 때문에 세 곳에서 보정이 필요하며, **반드시 이 파일의 함수를 통해서만 변환**한다.
 * 본문에 `(1 - x)` 등을 박지 말 것 — 한 곳을 고치면 모든 곳이 따라간다.
 *
 * SPEC §3.3 표:
 *   1) video 표시:      CSS scaleX(-1)             (UI 레이어)
 *   2) 손 좌표:         normalizedToMirroredCanvas (이 파일)
 *   3) 캡쳐 픽셀:       captureSourceX             (이 파일)
 */

import type { Point2D, Rect } from './types';

/**
 * MediaPipe 정규화 x값(0~1, 반전 안 됨)을 화면(거울) 좌표계로 뒤집는다.
 * @param normalizedX MediaPipe landmark.x (0=영상 좌측, 1=영상 우측)
 * @returns 거울 기준 정규화 x (0=화면 좌측, 1=화면 우측)
 */
export function mirrorNormalizedX(normalizedX: number): number {
  return 1 - normalizedX;
}

/**
 * MediaPipe 정규화 좌표(0~1)를 캔버스 픽셀로 변환.
 * y축은 그대로(둘 다 위→아래 증가), x축만 거울 반전.
 */
export function normalizedToMirroredCanvas(
  normalizedX: number,
  normalizedY: number,
  canvasWidth: number,
  canvasHeight: number,
): Point2D {
  return {
    x: mirrorNormalizedX(normalizedX) * canvasWidth,
    y: normalizedY * canvasHeight,
  };
}

/**
 * 캔버스 좌표계의 캡쳐 사각형을 video 원본 픽셀에서 잘라낼 때의 source x를 계산.
 * 사용자가 본 그대로의 이미지를 얻으려면 source x를 반전시켜야 한다.
 *
 * 호출 시 캔버스 ctx에 `scale(-1, 1)` + `translate(-rect.w, 0)`를 함께 적용해야
 * 결과 이미지가 화면에서 보던 방향으로 그려진다(SPEC §3.3 세 번째 행).
 *
 * @param canvasRectX 캔버스 좌표계의 캡쳐 사각형 좌측 x
 * @param canvasRectW 캡쳐 사각형 너비 (캔버스 좌표계)
 * @param canvasWidth 게임 캔버스 너비
 * @param videoWidth video.videoWidth (반전 안 된 원본)
 * @returns video 원본에서 잘라낼 source x
 */
export function captureSourceX(
  canvasRectX: number,
  canvasRectW: number,
  canvasWidth: number,
  videoWidth: number,
): number {
  // 캔버스 ↔ video 스케일이 다를 수 있어 비율로 환산한 뒤 반전.
  const scale = videoWidth / canvasWidth;
  const videoMirrorRectX = canvasRectX * scale;
  const videoMirrorRectW = canvasRectW * scale;
  return videoWidth - videoMirrorRectX - videoMirrorRectW;
}

/**
 * 캔버스 좌표계 사각형을 video 원본 좌표계의 source 사각형으로 변환.
 * source y/h는 그대로 스케일만, source x만 captureSourceX로 반전.
 */
export function canvasRectToVideoSourceRect(
  canvasRect: Rect,
  canvasWidth: number,
  canvasHeight: number,
  videoWidth: number,
  videoHeight: number,
): Rect {
  const scaleX = videoWidth / canvasWidth;
  const scaleY = videoHeight / canvasHeight;
  return {
    x: captureSourceX(canvasRect.x, canvasRect.w, canvasWidth, videoWidth),
    y: canvasRect.y * scaleY,
    w: canvasRect.w * scaleX,
    h: canvasRect.h * scaleY,
  };
}

/**
 * 두 점 사이의 유클리드 거리. landmark 거리·핀치 정규화·grab/snap 판정 공용.
 */
export function distance(a: Point2D, b: Point2D): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * 점이 사각형(닫힌 영역) 안에 있는지. drop 영역·캡쳐 영역 경계 판정 등에 사용.
 */
export function pointInRect(p: Point2D, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}
