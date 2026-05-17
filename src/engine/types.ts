/**
 * Engine 도메인 타입 정의.
 * Engine은 React/Zustand/Router를 모르므로 이 파일은 외부 타입을 import하지 않는다.
 * `any` 금지. 외부 호출자는 이 파일에서 export된 타입만 사용한다.
 */

// ===== 좌표 =====

/** 캔버스 픽셀 좌표(정수 또는 부동). 좌상단 원점. */
export interface Point2D {
  x: number;
  y: number;
}

/** 캔버스 픽셀 단위의 캡쳐/조각 사각형. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ===== 상태 머신 (SPEC §3.1, 5단계 고정) =====

export type Phase = 'IDLE' | 'SELECTING' | 'TRANSITION' | 'SOLVING' | 'COMPLETE';

// ===== 손 =====

/**
 * 손 인덱스. MediaPipe handedness를 좌/우로 매핑한 결과.
 * 0=왼손, 1=오른손. 미검출인 손은 별도 플래그(detected=false)로 표현.
 */
export type HandIndex = 0 | 1;

/**
 * 한 손의 매 프레임 상태.
 * Engine 내부 60fps 루프에서 사용 — React state로 흘리지 않는다.
 */
export interface HandState {
  index: HandIndex;
  detected: boolean;
  /** 핀치 검출 3단 필터(정규화+히스테리시스+디바운스) 통과 결과. */
  pinched: boolean;
  /** 캔버스 좌표계의 손 커서 위치. 좌우 반전 보정 이후 값. */
  position: Point2D;
  /** 직전 프레임에서의 핀치 정규화값(디버깅·시각화용). 0이면 미산정. */
  pinchNormalized: number;
}

// ===== 퍼즐 조각 =====

/**
 * 단일 퍼즐 조각.
 *
 * 셀(grid 슬롯) 모델:
 *   - 모든 조각은 항상 9개(또는 grid²) 셀 중 하나를 점유하거나(잡혀있지 않을 때)
 *     자유 상태(잡혀있는 동안)다. 한 셀에 두 조각이 동시에 점유될 수 없다.
 *   - cell === id 이면 자기 정답 셀에 있다는 뜻 → locked로 잠금 가능.
 *
 * grabbedBy:
 *   -1: 아무도 안 잡음
 *    0: 왼손이 잡음
 *    1: 오른손이 잡음
 */
export interface Piece {
  /** 정답 인덱스(0..n-1). 셔플 후에도 변하지 않음. */
  id: number;
  /** 정답 위치(canvas 좌표). */
  target: Rect;
  /** 현재 위치(드래그 중엔 손 좌표, 그 외엔 점유 셀의 target과 일치). */
  current: Rect;
  grabbedBy: -1 | HandIndex;
  /** 정답 셀에 도달해 잠긴 상태. true면 더 이상 grab 불가. cell === id 보장. */
  locked: boolean;
  /**
   * 현재 점유 중인 셀 인덱스(0..n-1). 잡혀있는 동안엔 -1(자유).
   * drop 시점에 새 셀로 갱신된다.
   */
  cell: number;
}

// ===== 캡쳐 결과 =====

/**
 * 한 세션의 완료 결과. onComplete 콜백 페이로드.
 *
 * onComplete는 COMPLETE 진입과 같은 동기 시점에 호출되어야 한다
 * (React 상태 batching으로 phase 전환과 durationMs가 같은 렌더에 반영되도록).
 * Blob 생성은 PNG 인코딩이 수백 ms 걸려 화면에 이전 세션의 시간이 잠시 보이는
 * 버그를 일으켰다 — 1단계에서는 imageBlob을 쓰지 않으므로 제외한다.
 * 3단계 갤러리 저장이 필요해지면 별도 API(예: getLatestCaptureBlob())로 노출.
 */
export interface CompletionResult {
  /** 전체 조각 수(= grid*grid). */
  totalPieces: number;
  /** 잠긴 조각 수(완료 시 totalPieces와 같음). */
  score: number;
  /** SELECTING 시작부터 COMPLETE까지의 경과 시간(ms). */
  durationMs: number;
}

// ===== 에러 =====

/**
 * Engine이 외부로 보고하는 에러 유형. discriminated union.
 * 사용자 표시 메시지는 호출자(React 레이어)가 결정.
 */
export type EngineError =
  | { kind: 'camera_denied'; cause?: unknown }
  | { kind: 'camera_unavailable'; cause?: unknown }
  | { kind: 'mediapipe_load_failed'; cause?: unknown }
  | { kind: 'capture_failed'; cause?: unknown }
  | { kind: 'unknown'; cause?: unknown };

// ===== 외부 콜백 =====

/**
 * GameEngine이 외부로 알리는 유일한 통로. **저주파만**.
 * 매 프레임 갱신되는 손 좌표/조각 위치는 절대 콜백으로 흘리지 않는다(원칙 2).
 */
export interface GameEngineCallbacks {
  /** Phase 전환 시. 세션당 5~10회. */
  onPhaseChange: (phase: Phase) => void;
  /** 조각이 잠길 때마다. 보통 세션당 ~9회. */
  onScoreChange: (score: number, total: number) => void;
  /** COMPLETE 진입 시 1회. */
  onComplete: (result: CompletionResult) => void;
  /**
   * 양손 가시성 변화. SELECTING 중 손이 사라지거나 돌아올 때 디바운스 후 발화.
   * MediaPipe가 1~2 프레임 누락하는 경우의 깜빡임을 막기 위해 N프레임 안정 후 발화.
   * UI는 이 값과 phase==='SELECTING'을 조합해 "손을 화면에 보여주세요" 안내를 표시.
   */
  onHandsVisibilityChange: (visible: boolean) => void;
  /** 카메라/MediaPipe/캡쳐 오류 발생 시. */
  onError: (error: EngineError) => void;
}

// ===== 설정값 (런타임 갱신용) =====

/**
 * 2단계에서 SettingsStore가 이 형태로 `engine.updateSettings()`를 호출한다.
 * `constants.ts`의 키와 1:1 대응 — 새 키 추가 시 constants.ts와 함께 갱신.
 */
export interface EngineSettings {
  pinchOn: number;
  pinchOff: number;
  /** 디바운스 프레임 수(정수). */
  releaseFrames: number;
  /** SELECTING 사각형 한 변이 이 값(px) 미만이면 캡쳐 취소. */
  minCaptureSize: number;
  /** 분할 수(3=3x3=9조각). */
  grid: number;
  /** SOLVING 중 손 미인식 후 IDLE 복귀까지(ms). */
  idleTimeoutMs: number;
  /** 효과음(핀치/캡쳐/스냅/완성/에러) 재생 여부. */
  sfxEnabled: boolean;
  /** 배경음악 재생 여부. */
  musicEnabled: boolean;
}
