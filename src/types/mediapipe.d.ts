/**
 * MediaPipe Hands 타입 선언.
 * `index.html`의 CDN script를 통해 `window.Hands` / `window.Camera` 등이 전역으로 노출된다.
 * 공식 패키지가 npm 타입을 제공하지 않으므로 사용 가능한 표면만 좁게 선언한다.
 */

declare global {
  interface Window {
    Hands: typeof MPHands;
    Camera: typeof MPCamera;
  }
}

/**
 * 3D 좌표. MediaPipe는 정규화된 좌표(0~1)와 월드 좌표를 모두 반환한다.
 */
export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export type Landmark = NormalizedLandmark;

export type HandednessLabel = 'Left' | 'Right';

export interface Handedness {
  index: number;
  score: number;
  label: HandednessLabel;
}

/**
 * Hands.send()의 입력. 보통 HTMLVideoElement 한 가지만 사용.
 */
export interface HandsInputMap {
  image: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
}

export interface HandsResults {
  multiHandLandmarks: NormalizedLandmark[][];
  multiHandWorldLandmarks?: NormalizedLandmark[][];
  multiHandedness: Handedness[];
  image: HTMLCanvasElement | HTMLVideoElement | ImageBitmap;
}

export interface HandsOptions {
  /** 최대 검출 손 개수. 양손 추적이므로 2 권장. */
  maxNumHands?: number;
  /** 0(빠름) ~ 1(정확). 키오스크 환경에서는 0 권장. */
  modelComplexity?: 0 | 1;
  minDetectionConfidence?: number;
  minTrackingConfidence?: number;
  selfieMode?: boolean;
}

export interface HandsConstructorConfig {
  /**
   * wasm/모델 파일 경로 해석. 누락 시 wasm 로드가 실패한다.
   * 보통 jsdelivr CDN 경로를 반환하도록 작성한다.
   */
  locateFile: (file: string) => string;
}

declare class MPHands {
  constructor(config: HandsConstructorConfig);
  setOptions(options: HandsOptions): void;
  onResults(callback: (results: HandsResults) => void): void;
  send(input: HandsInputMap): Promise<void>;
  close(): Promise<void>;
}

/**
 * MediaPipe Camera 유틸. 직접 requestAnimationFrame 루프를 돌릴 수도 있어 필수는 아님.
 */
export interface CameraOptions {
  onFrame: () => Promise<void>;
  width?: number;
  height?: number;
  facingMode?: 'user' | 'environment';
}

declare class MPCamera {
  constructor(video: HTMLVideoElement, options: CameraOptions);
  start(): Promise<void>;
  stop(): Promise<void>;
}

export type HandsClass = typeof MPHands;
export type CameraClass = typeof MPCamera;

export {};
