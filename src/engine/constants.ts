/**
 * 게임 엔진 튜닝 상수.
 * 본문에 매직 넘버를 직접 박지 않고 모두 여기로 모은다(CLAUDE.md 원칙 4).
 *
 * 2단계에서 SettingsStore가 이 값들을 초기값으로 import하므로 단순 export 형태를 유지한다.
 * 역방향(constants.ts가 store를 import)은 절대 금지 — Engine은 store를 모른다.
 *
 * 기본값 출처: PROJECT_SPEC.md §8 + §3.1/§4.1의 명시된 시각 사양.
 */

// === 캔버스 ===
/** 내부 게임 좌표계 너비. 4:3 비율. */
export const CANVAS_W = 640;
/** 내부 게임 좌표계 높이. */
export const CANVAS_H = 480;
/** 화면상 최대 표시 너비(px). 그 이상으로 늘리지 않음. */
export const CANVAS_MAX_WIDTH = 960;

// === 퍼즐 ===
/** 한 변의 분할 수. 3이면 3x3=9조각. 2단계 설정에서 3~5로 조정 가능. */
export const DEFAULT_GRID = 3;
/** 캡쳐 직사각형이 이 변(px)보다 작으면 캡쳐 취소. */
export const MIN_CAPTURE_SIZE = 80;
/**
 * 조각 중심에서 조각 크기 × 이 비율 안에서 핀치하면 grab.
 * 1.0이면 조각 외접원에 해당 — 손이 조각 경계 근처만 와도 잡힌다(UX 너그러움).
 * 너무 크면 옆 조각이 잡힐 수 있으므로 1.2 이상은 권장 안 함.
 */
export const GRAB_RADIUS_RATIO = 1.0;

// === 핀치 검출 (SPEC §3.2) ===
/** 정규화된 pinch_distance/palm_size가 이 값 미만이면 핀치 진입. */
export const PINCH_ON = 0.2;
/** 위 값 초과면 핀치 해제 후보 — 둘 사이 데드존이 깜빡임 방지(IDLE/SELECTING/COMPLETE 공통). */
export const PINCH_OFF = 0.2;
/**
 * SOLVING phase 전용 해제 임계. 더 크게 잡아 손이 살짝 벌어져도 잡은 조각을 놓지 않도록.
 * 일부러 놓을 때는 손가락을 좀 더 크게 벌려야 한다(트레이드오프).
 */
export const SOLVING_PINCH_OFF = 0.45;
/** 해제 디바운스 — 이 프레임 수 연속 해제 상태여야 확정. */
export const RELEASE_FRAMES = 3;

// === 애니메이션/타이밍 ===
/** 캡쳐 → SOLVING 전환 시 셔플 이동 애니메이션 길이(ms). cubic ease-out. */
export const TRANSITION_DURATION = 700;
/** COMPLETE 후 새 게임 받기까지 최소 대기 시간(ms). */
export const COMPLETE_RESTART_DELAY = 2000;
/** COMPLETE 깜빡임 주기(ms). sin 함수 기반. */
export const COMPLETE_FLASH_PERIOD = 300;
/**
 * SOLVING 중 손 미인식 지속 시 IDLE 복귀까지의 시간(ms).
 * 키오스크 무인 운영을 고려해 짧게(10초) 잡는다. 2단계에서 조정 가능.
 */
export const IDLE_TIMEOUT_MS = 10_000;
/**
 * SELECTING 중 손 가시성이 false→true 또는 true→false로 안정됐다고 판정하는
 * 연속 프레임 수. MediaPipe가 1~2 프레임을 가끔 놓치므로 디바운스가 필요.
 * 60fps 기준 5프레임 ≈ 83ms — 사용자가 인지 못할 만큼 짧으면서도 깜빡임을 잡는다.
 */
export const HANDS_VISIBILITY_DEBOUNCE_FRAMES = 5;

// === 키오스크 / 관리자 진입 ===
/** 우상단 핫스팟을 이 횟수만큼 연속 클릭해야 관리자 진입. */
export const ADMIN_CLICK_COUNT = 4;
/** 클릭 간 최대 간격(ms). 초과 시 카운트 리셋. */
export const ADMIN_CLICK_TIMEOUT = 2000;
/** 우상단 클릭 감지 영역(px). 시각 표시 없음. */
export const ADMIN_HOTSPOT_SIZE = 16;

// === MediaPipe ===
/**
 * CDN에서 로드한 버전과 일치시켜야 한다(index.html과 동기).
 * `@latest` 절대 금지 — 마이너 변경에도 동작이 깨질 수 있음.
 */
export const MEDIAPIPE_VERSION = '0.4.1675469240';
/** 최대 추적 손 개수. 양손 게임이므로 2. */
export const MAX_HANDS = 2;
export const MIN_DETECTION_CONFIDENCE = 0.6;
export const MIN_TRACKING_CONFIDENCE = 0.6;
/**
 * 0: 가볍고 빠름 / 1: 정확. 키오스크 단말 성능에 따라 조정.
 * SPEC §8 기본값은 1이지만 60fps 유지가 어렵다면 0으로 낮춘다.
 */
export const MODEL_COMPLEXITY: 0 | 1 = 1;

// === 시각 — 손 커서 ===
/** 손 커서 원의 반경(px). 검지 끝(landmark 8) 위에 표시. */
export const HAND_CURSOR_RADIUS = 18;
export const COLOR_HAND_LEFT = 'rgba(216,90,48,0.75)';
export const COLOR_HAND_RIGHT = 'rgba(127,119,221,0.75)';
export const COLOR_HAND_IDLE = 'rgba(255,255,255,0.4)';

// === 시각 — 손 스켈레톤 ===
/** 21개 landmark 간 연결선 색·두께. */
export const COLOR_SKELETON_LINE = 'rgba(255,255,255,0.55)';
export const SKELETON_LINE_WIDTH = 2;
/** 각 landmark 점 색·반경. */
export const COLOR_SKELETON_DOT = 'rgba(255,255,255,0.9)';
export const SKELETON_DOT_RADIUS = 3;
/**
 * MediaPipe Hands의 21개 landmark 연결 정의.
 * 손목(0) ↔ 손바닥 ↔ 5손가락 끝. 표준 mediapipe.solutions.hands.HAND_CONNECTIONS와 동일.
 */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  // 엄지
  [0, 1], [1, 2], [2, 3], [3, 4],
  // 검지
  [0, 5], [5, 6], [6, 7], [7, 8],
  // 중지
  [9, 10], [10, 11], [11, 12],
  // 약지
  [13, 14], [14, 15], [15, 16],
  // 새끼
  [17, 18], [18, 19], [19, 20],
  // 손바닥(MCP 연결)
  [5, 9], [9, 13], [13, 17], [0, 17],
];

// === 시각 — 핀치 강조 ===
/** 핀치 시 엄지+검지 중간점에 그리는 외곽선 원 반경(px). */
export const PINCH_ACCENT_RADIUS = 14;
export const PINCH_ACCENT_LINE_WIDTH = 3;
/** 핀치 진입 순간 짧게 추가되는 반경(px). 시간이 지나며 0으로 줄어듦. */
export const PINCH_PULSE_EXTRA_RADIUS = 12;
/** 펄스 지속 시간(ms). 0~지속 사이 선형 감쇠. */
export const PINCH_PULSE_DURATION = 260;

// === 시각 — 캡쳐 사각형 (SELECTING) ===
export const COLOR_CAPTURE_RECT = '#378ADD';
/** 직사각형 외곽선 두께(px). SPEC §3.1. */
export const CAPTURE_RECT_LINE_WIDTH = 2;
/** 4개 모서리 마커 한 변 크기(px). */
export const CAPTURE_CORNER_MARKER_SIZE = 8;
/** 직사각형 내부 채움. 옅은 파랑 반투명. */
export const COLOR_CAPTURE_FILL = 'rgba(55,138,221,0.12)';
/** Canvas dash 패턴(px). 점선 사각형용. */
export const CAPTURE_RECT_DASH: readonly [number, number] = [6, 4];

// === 시각 — 퍼즐 조각 (SOLVING / COMPLETE) ===
/** 정답 위치 격자선 색상. */
export const COLOR_SOLVE_GRID = 'rgba(255,255,255,0.25)';
export const SOLVE_GRID_LINE_WIDTH = 1;
/**
 * 잡힌 조각 외곽선 두께(px). 색은 잡은 손에 따라 COLOR_HAND_LEFT / COLOR_HAND_RIGHT로 동적 적용.
 * 손 커서·핀치 강조 원과 같은 색이라 "어느 손이 무엇을 들고 있는지"가 즉시 인지된다.
 */
export const PIECE_GRABBED_LINE_WIDTH = 3;

// === 시각 — 잡힌 조각의 정답 위치 고스트 ===
/** 잡힌 조각이 가야 할 자리를 옅게 표시. 손 색과 매칭해 양손 동시 작업 시 구분. */
export const COLOR_GHOST_LEFT = 'rgba(216,90,48,0.32)';
export const COLOR_GHOST_RIGHT = 'rgba(127,119,221,0.32)';
export const GHOST_LINE_WIDTH = 2;
/** 고스트 외곽선 dash 패턴(px). */
export const GHOST_DASH: readonly [number, number] = [8, 4];
/** 잠긴 조각(정답 처리됨) 색·두께. */
export const COLOR_LOCKED = '#1D9E75';
export const PIECE_LOCKED_LINE_WIDTH = 2;

// === 캡쳐 순간 화이트 플래시 (TRANSITION 진입 직후) ===
/** 플래시 페이드아웃 시간(ms). 짧을수록 강한 셔터감. */
export const CAPTURE_FLASH_DURATION = 180;
/** 플래시 시작 알파(0~1). 1에 가까울수록 화면이 더 하얗게. */
export const CAPTURE_FLASH_ALPHA_PEAK = 0.85;

// === COMPLETE 깜빡임 ===
/** 깜빡임 알파의 평균값 (0~1). sin 진폭이 더해진다. */
export const COMPLETE_FLASH_ALPHA_BASE = 0.4;
/** 깜빡임 알파 진폭. base ± amplitude 범위에서 진동. */
export const COMPLETE_FLASH_ALPHA_AMPLITUDE = 0.4;
/** 완성 외곽선 두께(px). */
export const COMPLETE_FLASH_LINE_WIDTH = 6;
/** 완성 외곽선이 캡쳐 영역 밖으로 얼마나 더 나가는지(px). */
export const COMPLETE_FLASH_OUTSET = 3;
