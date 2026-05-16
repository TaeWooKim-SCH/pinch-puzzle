/**
 * MediaPipe Hands 어댑터.
 *
 * 책임:
 *  1) window.Hands 인스턴스 생성·옵션 설정 (locateFile, modelComplexity 등).
 *  2) 매 프레임 send(video) 호출 — 자체 rAF 루프는 갖지 않는다.
 *     루프는 상위 GameEngine이 통합 관리.
 *  3) MediaPipe 결과를 좌우 반전 보정된 캔버스 좌표계로 변환해 콜백으로 전달.
 *  4) 핀치 정규화값(pinch_distance / palm_size)을 미리 계산해 함께 전달.
 *
 * 좌표 보정 단일 진실원: coords.ts. 본문에 (1 - x) 같은 식을 박지 않는다.
 */

import {
  MEDIAPIPE_VERSION,
  MAX_HANDS,
  MIN_DETECTION_CONFIDENCE,
  MIN_TRACKING_CONFIDENCE,
  MODEL_COMPLEXITY,
  CANVAS_W,
  CANVAS_H,
} from './constants';
import { distance, normalizedToMirroredCanvas } from './coords';
import type { HandIndex, Point2D } from './types';
import type {
  HandednessLabel,
  HandsResults,
  NormalizedLandmark,
} from '@/types/mediapipe';

/**
 * 한 프레임의 한 손 관측치. handTracker가 캔버스 좌표계로 정리한 결과.
 * 미검출 손은 detected=false, landmarks/pinchNormalized는 의미 없는 0 값.
 */
export interface HandObservation {
  index: HandIndex;
  detected: boolean;
  /** MediaPipe handedness 라벨. selfieMode=true 기준(거울 영상에서 좌/우). */
  handedness: HandednessLabel | null;
  /**
   * 21개 landmark의 캔버스 좌표(좌우 반전 보정 완료).
   * 미검출 손은 빈 배열.
   */
  landmarks: Point2D[];
  /** 엄지(4) ↔ 검지(8) 거리 / 손목(0) ↔ 중지 MCP(9) 거리. 0이면 미검출. */
  pinchNormalized: number;
}

/**
 * 매 프레임 두 손의 관측치. 항상 길이 2, 인덱스 0=왼손/1=오른손.
 */
export type HandObservations = readonly [HandObservation, HandObservation];

export interface HandTrackerCallbacks {
  /** 매 프레임 호출 (고주파). React state로 흘리지 말 것. */
  onFrame: (obs: HandObservations) => void;
}

const EMPTY_HAND = (index: HandIndex): HandObservation => ({
  index,
  detected: false,
  handedness: null,
  landmarks: [],
  pinchNormalized: 0,
});

const LANDMARK_WRIST = 0;
const LANDMARK_MIDDLE_MCP = 9;
const LANDMARK_THUMB_TIP = 4;
const LANDMARK_INDEX_TIP = 8;

export class HandTrackerError extends Error {
  constructor(cause?: unknown) {
    super('mediapipe_load_failed');
    this.name = 'HandTrackerError';
    if (cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

type HandsInstance = InstanceType<typeof window.Hands>;

export class HandTracker {
  private hands: HandsInstance;
  private lastObservation: HandObservations = [EMPTY_HAND(0), EMPTY_HAND(1)];
  private disposed = false;
  private readonly callbacks: HandTrackerCallbacks;

  constructor(callbacks: HandTrackerCallbacks) {
    this.callbacks = callbacks;
    const HandsCtor = window.Hands;
    if (!HandsCtor) {
      throw new HandTrackerError(
        new Error('window.Hands not found — index.html CDN script가 로드되지 않았다.'),
      );
    }
    this.hands = new HandsCtor({
      locateFile: (file: string) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands@${MEDIAPIPE_VERSION}/${file}`,
    });
    this.hands.setOptions({
      maxNumHands: MAX_HANDS,
      modelComplexity: MODEL_COMPLEXITY,
      minDetectionConfidence: MIN_DETECTION_CONFIDENCE,
      minTrackingConfidence: MIN_TRACKING_CONFIDENCE,
      // 좌우 반전은 coords.ts(normalizedToMirroredCanvas)가 단독 책임.
      // selfieMode=true로 두면 MediaPipe가 이미 거울 기준 좌표를 주는데
      // 그 위에 (1 - x) 변환이 또 들어가 이중 반전이 된다 → 손이 반대로 따라옴.
      selfieMode: false,
    });
    this.hands.onResults((results) => this.handleResults(results));
  }

  /**
   * MediaPipe로 한 프레임 전송.
   * await가 끝나기 전 onResults가 호출되어 lastObservation이 갱신된다.
   * 다음 프레임에서 send를 또 부를 때까지 결과를 받지 못해도 lastObservation은 유효.
   */
  async send(video: HTMLVideoElement): Promise<void> {
    if (this.disposed) return;
    try {
      await this.hands.send({ image: video });
    } catch (cause) {
      throw new HandTrackerError(cause);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    void this.hands.close();
  }

  /**
   * MediaPipe 원시 결과를 양손 슬롯(index 0/1)에 정리.
   *
   * selfieMode=false라 라벨은 video 원본(반전 안 됨) 기준이다.
   * 사용자의 오른손은 원본 영상에선 왼쪽에 위치(거울 효과 안 됨) → handedness='Left'.
   * 우리의 HandIndex는 거울 화면 기준이므로(0=화면 좌측, 1=화면 우측) 라벨을 뒤집어 매핑한다.
   *   handedness='Left'  → 사용자의 오른손 → 화면 우측 → slot 1
   *   handedness='Right' → 사용자의 왼손  → 화면 좌측 → slot 0
   */
  private handleResults(results: HandsResults): void {
    const next: HandObservation[] = [EMPTY_HAND(0), EMPTY_HAND(1)];
    const handCount = results.multiHandLandmarks?.length ?? 0;

    for (let i = 0; i < handCount; i++) {
      const landmarks = results.multiHandLandmarks[i];
      const handedness = results.multiHandedness[i]?.label ?? null;
      const slot: HandIndex = handedness === 'Left' ? 1 : 0;

      // 같은 라벨이 두 번 오는 비정상 케이스: 빈 슬롯으로 이동.
      const targetIndex = next[slot]?.detected === true ? (slot === 0 ? 1 : 0) : slot;
      const finalIndex: HandIndex = targetIndex === 1 ? 1 : 0;

      next[finalIndex] = this.buildObservation(finalIndex, landmarks, handedness);
    }

    this.lastObservation = next as unknown as HandObservations;
    this.callbacks.onFrame(this.lastObservation);
  }

  private buildObservation(
    index: HandIndex,
    rawLandmarks: NormalizedLandmark[],
    handedness: HandednessLabel | null,
  ): HandObservation {
    const palmSize = distanceNormalized(
      rawLandmarks[LANDMARK_WRIST],
      rawLandmarks[LANDMARK_MIDDLE_MCP],
    );
    const pinchDistance = distanceNormalized(
      rawLandmarks[LANDMARK_THUMB_TIP],
      rawLandmarks[LANDMARK_INDEX_TIP],
    );
    const pinchNormalized = palmSize > 0 ? pinchDistance / palmSize : 0;

    const canvasLandmarks: Point2D[] = rawLandmarks.map((lm) =>
      normalizedToMirroredCanvas(lm.x, lm.y, CANVAS_W, CANVAS_H),
    );

    return {
      index,
      detected: true,
      handedness,
      landmarks: canvasLandmarks,
      pinchNormalized,
    };
  }
}

/**
 * 정규화 좌표(0~1) 두 점의 유클리드 거리.
 * coords.ts의 distance가 Point2D를 받으므로 NormalizedLandmark를 그대로 넘기지 않고 어댑팅.
 * 정규화 단위 그대로 계산 — 카메라 거리에 무관한 비율 분석을 위함.
 */
function distanceNormalized(
  a: NormalizedLandmark | undefined,
  b: NormalizedLandmark | undefined,
): number {
  if (!a || !b) return 0;
  // 정규화 단위 그대로 계산 — 두 점 모두 같은 좌우 반전을 거치므로 거리는 불변.
  return distance({ x: a.x, y: a.y }, { x: b.x, y: b.y });
}
