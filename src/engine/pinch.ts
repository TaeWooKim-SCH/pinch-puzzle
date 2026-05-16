/**
 * 핀치 검출 3단 필터 (SPEC §3.2).
 *
 *   1) 정규화: pinch_distance / palm_size — 카메라 거리에 무관한 비율로 환산.
 *              → 이 단계는 handTracker.ts에서 이미 계산해 obs.pinchNormalized로 제공.
 *
 *   2) 히스테리시스: PINCH_ON / PINCH_OFF 두 임계값. 단일 임계값 근처 깜빡임 방지.
 *
 *   3) 해제 디바운스: RELEASE_FRAMES 프레임 연속 해제 조건일 때만 해제 확정.
 *                   MediaPipe가 가끔 1프레임 인식을 놓치는 경우의 오발동 방지.
 *
 * 양손 독립: PinchState를 손마다 따로 들고, updatePinch를 각각 호출한다.
 *           이 모듈은 양손 동시 처리 로직을 갖지 않는다 — GameEngine이 두 인스턴스를 관리.
 *
 * 순수 함수형: prev 상태 + 입력 → 다음 상태. 클래스/싱글톤 없음. 테스트 용이.
 */

export interface PinchState {
  /** 디바운스까지 통과한 "확정" 핀치 여부. 게임 로직은 이 값만 사용. */
  pinched: boolean;
  /**
   * 해제 후보가 연속된 프레임 수.
   * pinched=true일 때만 누적, releaseFrames에 도달하면 false로 전이.
   */
  releaseStreak: number;
  /**
   * pinched=false → true로 막 전환된 시각(performance.now() ms).
   * 진입 펄스 시각 효과의 기준점. 진입 시점이 아니면 0.
   */
  enteredAtMs: number;
}

export const INITIAL_PINCH_STATE: PinchState = {
  pinched: false,
  releaseStreak: 0,
  enteredAtMs: 0,
};

/**
 * 한 프레임의 정규화 핀치값을 받아 다음 PinchState를 반환.
 *
 * @param prev 직전 프레임의 PinchState
 * @param normalized 이번 프레임의 정규화 핀치값(pinch_distance / palm_size). 0이면 미산정.
 * @param detected 손이 이번 프레임에 검출됐는지. false면 미산정으로 간주.
 * @param onThreshold 진입 임계값 (normalized < onThreshold면 진입)
 * @param offThreshold 해제 후보 임계값 (normalized > offThreshold면 해제 후보)
 * @param releaseFrames 해제 확정에 필요한 연속 프레임 수
 * @param nowMs 현재 timestamp (진입 시점 기록용)
 */
export function updatePinch(
  prev: PinchState,
  normalized: number,
  detected: boolean,
  onThreshold: number,
  offThreshold: number,
  releaseFrames: number,
  nowMs: number,
): PinchState {
  // 미검출은 항상 해제 후보. pinched 중이었다면 streak 누적, 아니면 즉시 false.
  if (!detected || normalized <= 0) {
    if (!prev.pinched) return INITIAL_PINCH_STATE;
    const streak = prev.releaseStreak + 1;
    if (streak >= releaseFrames) return INITIAL_PINCH_STATE;
    return { pinched: true, releaseStreak: streak, enteredAtMs: prev.enteredAtMs };
  }

  if (prev.pinched) {
    // 핀치 유지 중 — 해제 임계 초과면 streak 누적, 아니면 리셋.
    if (normalized > offThreshold) {
      const streak = prev.releaseStreak + 1;
      if (streak >= releaseFrames) return INITIAL_PINCH_STATE;
      return { pinched: true, releaseStreak: streak, enteredAtMs: prev.enteredAtMs };
    }
    return { pinched: true, releaseStreak: 0, enteredAtMs: prev.enteredAtMs };
  }

  // 핀치 진입 검사. ON 임계 미만일 때만 진입(데드존이 깜빡임 방지).
  if (normalized < onThreshold) {
    return { pinched: true, releaseStreak: 0, enteredAtMs: nowMs };
  }
  return INITIAL_PINCH_STATE;
}
