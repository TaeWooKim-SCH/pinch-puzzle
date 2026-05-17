/**
 * GameEngine — 모든 모듈을 조립하는 단일 진입점.
 *
 * 책임:
 *  - Camera + HandTracker 시작/정지
 *  - 단일 rAF 루프 (handTracker.send → state 전이 → 렌더)
 *  - 5단계 phase 전환 (SPEC §3.1)
 *  - 양손 PinchState 추적 (pinch.ts 함수 호출)
 *  - SELECTING 시 캡쳐 사각형 갱신
 *  - TRANSITION 진입 시 캡쳐 + 셔플 + 조각 생성
 *  - SOLVING 중 grab/move/drop/snap (interaction)
 *  - COMPLETE 전환 + onComplete 콜백
 *  - IDLE 자동 복귀 (손 미인식 N초)
 *
 * 외부에는 콜백으로만 통신. 매 프레임 데이터는 절대 콜백으로 흘리지 않음.
 */

import { AudioBank } from './audio';
import { Camera, CameraError } from './camera';
import {
  HANDS_VISIBILITY_DEBOUNCE_FRAMES,
  IDLE_TIMEOUT_MS,
  COMPLETE_RESTART_DELAY,
  DEFAULT_GRID,
  MIN_CAPTURE_SIZE,
  PINCH_OFF,
  PINCH_ON,
  RELEASE_FRAMES,
  SOLVING_PINCH_OFF,
  TRANSITION_DURATION,
  CANVAS_W,
  CANVAS_H,
} from './constants';
import { captureToCanvas } from './capture';
import { pointInRect } from './coords';
import { HandTracker, HandTrackerError, type HandObservation, type HandObservations } from './handTracker';
import {
  buildShuffledPieces,
  buildTargetRects,
  countLocked,
  dragPieceTo,
  findGrabbablePieceIndex,
  findNearestUnlockedCellIndex,
  findPieceInCell,
  isComplete,
  placePieceInCell,
} from './pieces';
import { INITIAL_PINCH_STATE, updatePinch, type PinchState } from './pinch';
import { Renderer, type HandRenderState } from './renderer';
import type {
  EngineError,
  EngineSettings,
  GameEngineCallbacks,
  HandIndex,
  Phase,
  Piece,
  Point2D,
  Rect,
} from './types';

const EMPTY_HAND_OBS: HandObservation = {
  index: 0,
  detected: false,
  handedness: null,
  landmarks: [],
  pinchNormalized: 0,
};
const EMPTY_HANDS: HandObservations = [
  EMPTY_HAND_OBS,
  { ...EMPTY_HAND_OBS, index: 1 },
];

interface MutableSettings {
  pinchOn: number;
  pinchOff: number;
  releaseFrames: number;
  minCaptureSize: number;
  grid: number;
  idleTimeoutMs: number;
  sfxEnabled: boolean;
  musicEnabled: boolean;
}

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly video: HTMLVideoElement;
  private readonly callbacks: GameEngineCallbacks;
  private readonly camera: Camera;
  private readonly renderer: Renderer;
  private readonly audio: AudioBank;
  private handTracker: HandTracker | null = null;

  private rafId: number | null = null;
  private disposed = false;
  private started = false;
  /**
   * MediaPipe는 한 번에 한 프레임만 처리할 수 있다. 이전 send가 끝나기 전 또 보내면
   * 결과를 잃어버리고 onResults가 영영 호출되지 않을 수 있다 (가장 흔한 "손 인식 안 됨" 원인).
   */
  private sendInflight = false;
  private firstResultLogged = false;

  // 게임 상태
  private phase: Phase = 'IDLE';
  private phaseEnteredAtMs = 0;
  private hands: HandObservations = EMPTY_HANDS;
  private pinches: [PinchState, PinchState] = [
    { ...INITIAL_PINCH_STATE },
    { ...INITIAL_PINCH_STATE },
  ];
  private captureRect: Rect | null = null;
  private capturedSource: HTMLCanvasElement | null = null;
  private pieces: Piece[] = [];
  private transitionEndsAtMs = 0;
  private completeStartedAtMs = 0;
  private sessionStartedAtMs = 0;
  private lastHandSeenAtMs = 0;
  private lastScoreReported = 0;
  /**
   * SELECTING 중 양손 가시성 디바운스 상태.
   * - `reportedVisible`: 가장 최근 React로 알린 상태(중복 콜백 방지).
   * - `pendingVisible`: 이번 프레임의 실시간 양손 검출 결과.
   * - `pendingStreak`: pendingVisible이 reportedVisible과 다른 상태로 연속된 프레임 수.
   *   N프레임 연속이면 콜백 발화.
   * SELECTING 이외 phase에서는 사용하지 않음(IDLE/SOLVING/COMPLETE 진입 시 reportedVisible=true 리셋).
   */
  private handsReportedVisible = true;
  private handsPendingStreak = 0;
  /**
   * SELECTING 중 한 번이라도 손이 화면을 벗어났는지 표시.
   * true인 동안에는 핀치 해제로 캡쳐가 트리거되지 않는다 — "벗어나기 직전 위치로 캡쳐"
   * 또는 "손이 돌아오는 순간 미핀치 상태로 즉시 캡쳐" 버그를 막기 위함.
   * 양손이 모두 다시 핀치되면 false로 해제(사용자가 의도적으로 다시 잡았다는 신호).
   * enterSelecting에서 false로 초기화.
   */
  private requiresPinchReacquire = false;

  private settings: MutableSettings = {
    pinchOn: PINCH_ON,
    pinchOff: PINCH_OFF,
    releaseFrames: RELEASE_FRAMES,
    minCaptureSize: MIN_CAPTURE_SIZE,
    grid: DEFAULT_GRID,
    idleTimeoutMs: IDLE_TIMEOUT_MS,
    sfxEnabled: true,
    musicEnabled: true,
  };

  /**
   * 각 손이 잡기 시작할 때의 원래 셀 인덱스. drop 시 swap 대상이 비어진 셀로 정확히 이동할 수 있도록 보관.
   * 미파지 상태는 -1.
   */
  private grabOriginCell: [number, number] = [-1, -1];

  constructor(
    canvas: HTMLCanvasElement,
    video: HTMLVideoElement,
    callbacks: GameEngineCallbacks,
  ) {
    this.canvas = canvas;
    this.video = video;
    this.callbacks = callbacks;
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    this.camera = new Camera(video);
    this.renderer = new Renderer(canvas);
    this.audio = new AudioBank();
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    console.info('[GameEngine] start: requesting camera…');
    try {
      await this.camera.start();
    } catch (e) {
      console.error('[GameEngine] camera.start failed:', e);
      this.reportError(this.toEngineError(e));
      throw e;
    }
    console.info(
      '[GameEngine] camera OK. video=',
      this.camera.videoWidth,
      'x',
      this.camera.videoHeight,
    );

    if (typeof window.Hands !== 'function') {
      const err = new Error(
        'window.Hands is not defined — index.html CDN script가 차단되었거나 아직 로드 중일 수 있다.',
      );
      console.error('[GameEngine]', err);
      this.reportError({ kind: 'mediapipe_load_failed', cause: err });
      throw err;
    }

    try {
      this.handTracker = new HandTracker({ onFrame: (obs) => this.onHandFrame(obs) });
    } catch (e) {
      console.error('[GameEngine] HandTracker init failed:', e);
      this.reportError({
        kind: 'mediapipe_load_failed',
        cause: e instanceof HandTrackerError ? (e as Error & { cause?: unknown }).cause : e,
      });
      throw e;
    }
    console.info('[GameEngine] HandTracker created. starting rAF loop…');

    // BGM 시작 — musicEnabled가 false면 내부에서 no-op.
    this.audio.startMusic();

    this.loop();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.handTracker?.dispose();
    this.handTracker = null;
    this.camera.dispose();
    this.audio.dispose();
  }

  /**
   * 2단계 SettingsStore가 호출. 즉시 반영.
   * grid 변경은 현재 게임에는 영향 없음 (다음 SELECTING부터).
   */
  updateSettings(next: Partial<EngineSettings>): void {
    if (next.pinchOn !== undefined) this.settings.pinchOn = next.pinchOn;
    if (next.pinchOff !== undefined) this.settings.pinchOff = next.pinchOff;
    if (next.releaseFrames !== undefined)
      this.settings.releaseFrames = next.releaseFrames;
    if (next.minCaptureSize !== undefined)
      this.settings.minCaptureSize = next.minCaptureSize;
    if (next.grid !== undefined) this.settings.grid = next.grid;
    if (next.idleTimeoutMs !== undefined)
      this.settings.idleTimeoutMs = next.idleTimeoutMs;
    if (next.sfxEnabled !== undefined) {
      this.settings.sfxEnabled = next.sfxEnabled;
      this.audio.setSfxEnabled(next.sfxEnabled);
    }
    if (next.musicEnabled !== undefined) {
      this.settings.musicEnabled = next.musicEnabled;
      this.audio.setMusicEnabled(next.musicEnabled);
    }
  }

  /**
   * 외부에서 IDLE 상태로 강제 복귀.
   * 종료 오버레이의 "다시하기" 버튼처럼 사용자가 명시적으로 새 게임을 요청할 때 사용.
   */
  reset(): void {
    this.enterIdle();
  }

  // ===== rAF 루프 =====

  private loop = (): void => {
    if (this.disposed) return;
    const now = performance.now();

    // MediaPipe로 한 프레임 전송 — 단, (1) 이전 처리 진행 중이거나
    // (2) video가 아직 첫 픽셀을 못 받은 경우 skip. 둘 다 무시하면 onResults가 안 옴.
    // raf 루프 안에서 await 금지 (50ms 지연 함정) — 대신 inflight 플래그로 직렬화.
    if (
      !this.sendInflight &&
      this.handTracker &&
      this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      this.video.videoWidth > 0
    ) {
      this.sendInflight = true;
      this.handTracker
        .send(this.video)
        .catch((e) => {
          // 묻지 않고 콘솔에 띄움 — 사용자가 콘솔을 열어 진단할 수 있도록.
          console.error('[GameEngine] handTracker.send failed:', e);
        })
        .finally(() => {
          this.sendInflight = false;
        });
    }

    this.advance(now);
    this.renderFrame(now);

    this.rafId = requestAnimationFrame(this.loop);
  };

  // ===== handTracker 콜백 (고주파, React로 흘리지 않음) =====

  private onHandFrame(obs: HandObservations): void {
    if (!this.firstResultLogged) {
      this.firstResultLogged = true;
      console.info(
        '[GameEngine] first MediaPipe result received. detected=',
        obs[0].detected,
        obs[1].detected,
      );
    }
    this.hands = obs;
    if (obs[0].detected || obs[1].detected) {
      this.lastHandSeenAtMs = performance.now();
    }
  }

  // ===== phase 전이 + 인터랙션 =====

  private advance(nowMs: number): void {
    // SOLVING 중에는 손이 살짝 벌어져도 잡은 조각을 놓지 않도록 더 너그러운 해제 임계 사용.
    const offThreshold =
      this.phase === 'SOLVING' ? SOLVING_PINCH_OFF : this.settings.pinchOff;

    // pinch 상태 갱신 (양손 독립). nowMs는 진입 펄스 기준점.
    // 진입 직후(enteredAtMs가 새 값으로 갱신)에만 사운드 1회.
    for (let i = 0; i < 2; i++) {
      const obs = this.hands[i] as HandObservation;
      const prev = this.pinches[i] as PinchState;
      const next = updatePinch(
        prev,
        obs.pinchNormalized,
        obs.detected,
        this.settings.pinchOn,
        offThreshold,
        this.settings.releaseFrames,
        nowMs,
      );
      if (next.pinched && !prev.pinched) {
        this.audio.playPinch();
      }
      this.pinches[i] = next;
    }
    const leftPinched = (this.pinches[0] as PinchState).pinched;
    const rightPinched = (this.pinches[1] as PinchState).pinched;
    const leftDetected = (this.hands[0] as HandObservation).detected;
    const rightDetected = (this.hands[1] as HandObservation).detected;

    switch (this.phase) {
      case 'IDLE':
        if (leftDetected && rightDetected && leftPinched && rightPinched) {
          this.enterSelecting(nowMs);
        }
        break;

      case 'SELECTING': {
        // 양손이 다 보이는지 디바운스로 판정해 React로 알린다 (overlay 표시 용도).
        // 캡쳐 사각형/캡쳐 트리거 제어는 디바운스에 의존하지 않고 즉시 반응해야 안정적이다.
        this.updateHandsVisibility(leftDetected && rightDetected);

        // === [1] 한 손이라도 화면을 벗어남 ===
        // 사각형을 즉시 지운다. freeze 상태로 두면 (a) 벗어나기 직전 위치로 캡쳐되거나
        // (b) 손이 돌아오는 순간 미핀치 상태로 즉시 캡쳐되는 불안정한 동작이 생긴다.
        // 다음에 손이 돌아오면 핀치 상태부터 새로 평가한다.
        if (!leftDetected || !rightDetected) {
          this.captureRect = null;
          this.requiresPinchReacquire = true;
          if (this.isIdleTimedOut(nowMs)) {
            this.enterIdle();
          }
          break;
        }

        // === [2] 양손 검출됐지만 핀치 landmark 누락 (이론상 거의 없음) ===
        const leftPinchCenter = this.getPinchCenter(0);
        const rightPinchCenter = this.getPinchCenter(1);
        if (!leftPinchCenter || !rightPinchCenter) {
          this.captureRect = null;
          this.requiresPinchReacquire = true;
          break;
        }

        // === [3] 재핀치 대기 중 (방금 [1]에서 돌아온 상태) ===
        // 양손이 모두 핀치된 순간에만 사각형을 새로 그리기 시작한다.
        // 미핀치 상태에서는 사각형을 그리지 않는다 — 의도하지 않은 캡쳐 방지.
        if (this.requiresPinchReacquire) {
          if (leftPinched && rightPinched) {
            this.requiresPinchReacquire = false;
            this.captureRect = rectBetween(leftPinchCenter, rightPinchCenter);
          } else {
            this.captureRect = null;
          }
          // 재핀치 직후 1프레임은 release 트리거 검사 생략 — 방금 잡은 핀치를
          // 같은 프레임의 release 후보로 오인하지 않기 위함.
          break;
        }

        // === [4] 정상 SELECTING — 양손 검출 + 재획득 요구 없음 ===
        this.captureRect = rectBetween(leftPinchCenter, rightPinchCenter);

        // 한 손이라도 핀치 해제 → 크기로 분기.
        if (!leftPinched || !rightPinched) {
          if (
            this.captureRect.w >= this.settings.minCaptureSize &&
            this.captureRect.h >= this.settings.minCaptureSize
          ) {
            this.enterTransition(nowMs);
          } else {
            this.enterIdle();
          }
        }
        break;
      }

      case 'TRANSITION':
        if (nowMs >= this.transitionEndsAtMs) {
          this.enterPhase('SOLVING');
        }
        break;

      case 'SOLVING':
        this.handleSolvingInteraction(nowMs);
        if (isComplete(this.pieces)) {
          this.enterComplete(nowMs);
        } else if (this.isIdleTimedOut(nowMs)) {
          this.enterIdle();
        }
        break;

      case 'COMPLETE':
        if (
          nowMs >= this.completeStartedAtMs + COMPLETE_RESTART_DELAY &&
          leftDetected &&
          rightDetected &&
          leftPinched &&
          rightPinched
        ) {
          this.enterSelecting(nowMs);
        }
        break;
    }
  }

  private handleSolvingInteraction(_nowMs: number): void {
    if (!this.captureRect) return;
    const targets = buildTargetRects(this.captureRect, this.settings.grid);

    for (let i: HandIndex = 0; i < 2; i = (i + 1) as HandIndex) {
      const handObs = this.hands[i] as HandObservation;
      const pinch = this.pinches[i] as PinchState;
      // 기준점은 핀치 중심(엄지+검지 중간). 화면의 핀치 강조 원과 동일 위치 → 잡고/놓는 위치가 직관과 일치.
      const handPoint = this.getPinchCenter(i);
      const currentlyHeldIdx = this.findGrabbedBy(i);

      if (pinch.pinched && handObs.detected && handPoint) {
        if (currentlyHeldIdx === -1) {
          // 새로 grab 시도. 원래 셀을 기억해 두었다가 drop swap 시 그 자리로 다른 조각을 보낸다.
          // 캡쳐 영역 밖에서 핀치를 새로 시작한 경우는 무시.
          if (!this.captureRect || !pointInRect(handPoint, this.captureRect)) continue;
          const targetIdx = findGrabbablePieceIndex(this.pieces, handPoint);
          if (targetIdx !== -1) {
            const grabbed = this.pieces[targetIdx] as Piece;
            grabbed.grabbedBy = i;
            this.grabOriginCell[i] = grabbed.cell;
            grabbed.cell = -1; // 자유 상태로 — 원래 셀이 비워짐
          }
        } else if (this.captureRect && !pointInRect(handPoint, this.captureRect)) {
          // 드래그 중 손이 캡쳐 영역 밖으로 벗어남 → 잡기 취소 + 원래 셀로 복귀(조각이 사라지지 않도록).
          this.cancelGrab(currentlyHeldIdx, i, targets);
        } else {
          // 이미 잡힌 조각을 손 좌표로 따라 이동(자유 위치).
          dragPieceTo(this.pieces[currentlyHeldIdx] as Piece, handPoint);
        }
      } else if (currentlyHeldIdx !== -1) {
        // 핀치 해제 → 가장 가까운 미잠금 셀로 흡수.
        this.dropToCell(currentlyHeldIdx, i, targets);
      }
      if (i === 1) break;
    }
  }

  /**
   * 드래그 중 손이 캡쳐 영역을 벗어났을 때 잡기를 취소하고 조각을 원래 셀로 복귀.
   * drop 처리가 아니라 "무효화" — 새 셀로 흡수되거나 swap이 일어나지 않는다.
   */
  private cancelGrab(pieceIdx: number, hand: HandIndex, targets: readonly Rect[]): void {
    const piece = this.pieces[pieceIdx] as Piece;
    const origin = this.grabOriginCell[hand];
    if (origin >= 0) {
      placePieceInCell(piece, origin, targets);
      if (piece.cell === piece.id) {
        piece.locked = true;
        this.reportScoreIfChanged();
      }
    }
    piece.grabbedBy = -1;
    this.grabOriginCell[hand] = -1;
  }

  /**
   * drop 처리 (셀 기반):
   *   - 가장 가까운 미잠금 셀이 빈 셀이면 → 그리로 흡수
   *   - 점유 셀이면 → 점유자(other)를 잡은 조각의 originCell로 보내고 자기는 그 셀로
   *   - 자기 정답 셀(piece.id === 셀 인덱스)에 도달했으면 lock
   */
  private dropToCell(pieceIdx: number, hand: HandIndex, targets: readonly Rect[]): void {
    const piece = this.pieces[pieceIdx] as Piece;
    const originCell = this.grabOriginCell[hand];

    // 가장 가까운 미잠금 셀 결정 (잠긴 셀은 후보 제외).
    const nearestCell = findNearestUnlockedCellIndex(
      targets,
      this.pieces,
      { x: piece.current.x + piece.current.w / 2, y: piece.current.y + piece.current.h / 2 },
    );

    // 만약 빈 셀이 하나도 없으면(이론상 originCell이 비어 있어 항상 1개 이상) — 안전장치로 originCell 복귀.
    const destCell = nearestCell !== -1 ? nearestCell : originCell;

    const occupier = findPieceInCell(this.pieces, destCell);
    if (occupier !== -1 && occupier !== pieceIdx) {
      // swap: 점유자를 originCell로 보냄.
      const other = this.pieces[occupier] as Piece;
      placePieceInCell(other, originCell, targets);
      if (other.cell === other.id) {
        other.locked = true;
        this.audio.playSnap();
        this.reportScoreIfChanged();
      }
    }
    placePieceInCell(piece, destCell, targets);
    piece.grabbedBy = -1;
    this.grabOriginCell[hand] = -1;

    if (piece.cell === piece.id) {
      piece.locked = true;
      this.audio.playSnap();
      this.reportScoreIfChanged();
    }
  }

  private reportScoreIfChanged(): void {
    const score = countLocked(this.pieces);
    if (score !== this.lastScoreReported) {
      this.lastScoreReported = score;
      this.callbacks.onScoreChange(score, this.pieces.length);
    }
  }

  private findGrabbedBy(hand: HandIndex): number {
    for (let i = 0; i < this.pieces.length; i++) {
      if ((this.pieces[i] as Piece).grabbedBy === hand) return i;
    }
    return -1;
  }

  /**
   * 핀치 중심점(엄지 끝 4 ↔ 검지 끝 8의 중점).
   * 화면의 핀치 강조 원과 동일 좌표 → 잡고/놓는 기준점.
   * landmark가 누락된 미검출 손은 null.
   */
  private getPinchCenter(hand: HandIndex): Point2D | null {
    const obs = this.hands[hand] as HandObservation;
    const thumb = obs.landmarks[4];
    const index = obs.landmarks[8];
    if (!thumb || !index) return null;
    return { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2 };
  }

  private isIdleTimedOut(nowMs: number): boolean {
    const noHandFor = nowMs - this.lastHandSeenAtMs;
    return noHandFor > this.settings.idleTimeoutMs;
  }

  /**
   * SELECTING 중 양손 가시성 디바운스 — 안정된 변화일 때만 onHandsVisibilityChange 발화.
   * SELECTING 진입/이탈 시 resetHandsVisibility로 상태가 초기화된다.
   */
  private updateHandsVisibility(bothVisibleNow: boolean): void {
    if (bothVisibleNow === this.handsReportedVisible) {
      this.handsPendingStreak = 0;
      return;
    }
    this.handsPendingStreak += 1;
    if (this.handsPendingStreak >= HANDS_VISIBILITY_DEBOUNCE_FRAMES) {
      this.handsReportedVisible = bothVisibleNow;
      this.handsPendingStreak = 0;
      this.callbacks.onHandsVisibilityChange(bothVisibleNow);
    }
  }

  /**
   * SELECTING 이외 phase로 전환되거나 처음 진입할 때 호출.
   * 가시성 상태를 "보임"으로 리셋하고, 필요 시 콜백을 발화해 React 측 상태도 정상화한다.
   */
  private resetHandsVisibility(): void {
    this.handsPendingStreak = 0;
    if (!this.handsReportedVisible) {
      this.handsReportedVisible = true;
      this.callbacks.onHandsVisibilityChange(true);
    }
  }

  // ===== phase 진입 =====

  private enterPhase(next: Phase): void {
    if (this.phase === next) return;
    this.phase = next;
    this.phaseEnteredAtMs = performance.now();
    // 모든 phase 전환마다 가시성 상태를 "보임"으로 정상화한다.
    // - SELECTING 진입 시: 양손 검출이 보장된 상태이므로 true.
    // - 그 외 phase: "손 안 보임" 안내가 의미 없으므로 false로 남아 있으면 곤란.
    this.resetHandsVisibility();
    this.callbacks.onPhaseChange(next);
  }

  private enterIdle(): void {
    this.captureRect = null;
    this.capturedSource = null;
    this.pieces = [];
    this.lastScoreReported = 0;
    this.enterPhase('IDLE');
  }

  private enterSelecting(nowMs: number): void {
    this.captureRect = null;
    this.capturedSource = null;
    this.pieces = [];
    this.sessionStartedAtMs = nowMs;
    this.lastHandSeenAtMs = nowMs;
    this.lastScoreReported = 0;
    this.requiresPinchReacquire = false;
    this.enterPhase('SELECTING');
  }

  private enterTransition(nowMs: number): void {
    if (!this.captureRect) {
      this.enterIdle();
      return;
    }
    try {
      this.capturedSource = captureToCanvas(
        this.video,
        this.captureRect,
        CANVAS_W,
        CANVAS_H,
      );
    } catch (e) {
      this.reportError({ kind: 'capture_failed', cause: e });
      this.enterIdle();
      return;
    }
    const targets = buildTargetRects(this.captureRect, this.settings.grid);
    this.pieces = buildShuffledPieces(targets);
    this.transitionEndsAtMs = nowMs + TRANSITION_DURATION;
    this.enterPhase('TRANSITION');
    this.audio.playCapture();
  }

  private enterComplete(nowMs: number): void {
    this.completeStartedAtMs = nowMs;
    // onComplete를 phase 전환과 같은 동기 tick 안에서 호출해야 React 상태가
    // batched 되어 첫 COMPLETE 렌더에 정확한 durationMs가 표시된다.
    // 비동기로 미루면 phase는 먼저 바뀌고 lastResult는 한 박자 늦게 들어와
    // "이전 게임 시간 → 새 시간"으로 깜빡인다.
    this.callbacks.onComplete({
      totalPieces: this.pieces.length,
      score: this.pieces.length,
      durationMs: nowMs - this.sessionStartedAtMs,
    });
    this.enterPhase('COMPLETE');
    this.audio.playComplete();
  }

  // ===== 에러 =====

  private toEngineError(e: unknown): EngineError {
    if (e instanceof CameraError) return e.engineError;
    if (e instanceof HandTrackerError)
      return { kind: 'mediapipe_load_failed', cause: e };
    return { kind: 'unknown', cause: e };
  }

  private reportError(err: EngineError): void {
    this.audio.playError();
    this.callbacks.onError(err);
  }

  // ===== 렌더 =====

  private renderFrame(nowMs: number): void {
    const p0 = this.pinches[0] as PinchState;
    const p1 = this.pinches[1] as PinchState;
    const handStates: [HandRenderState, HandRenderState] = [
      {
        obs: this.hands[0] as HandObservation,
        pinched: p0.pinched,
        pinchEnteredAtMs: p0.enteredAtMs,
      },
      {
        obs: this.hands[1] as HandObservation,
        pinched: p1.pinched,
        pinchEnteredAtMs: p1.enteredAtMs,
      },
    ];
    this.renderer.draw({
      phase: this.phase,
      source: this.capturedSource,
      captureRect: this.captureRect,
      pieces: this.pieces,
      hands: handStates,
      nowMs,
      phaseEnteredAtMs: this.phaseEnteredAtMs,
      grid: this.settings.grid,
    });
  }
}

// ===== helper =====

function rectBetween(
  a: { x: number; y: number },
  b: { x: number; y: number },
): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const w = Math.abs(a.x - b.x);
  const h = Math.abs(a.y - b.y);
  return { x, y, w, h };
}
