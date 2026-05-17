/**
 * GameEngine ↔ React 다리.
 *
 * 원칙:
 *  - GameEngine 인스턴스는 effect 안에서만 생성/소유.
 *  - phase·score·error·complete만 React state로 노출(저주파).
 *  - StrictMode에서 effect가 2회 실행되어도 안전하도록 cleanup에서 dispose 호출.
 *  - 매 프레임 데이터(손 좌표, 조각 위치)는 절대 state로 흘리지 않는다.
 *
 * 이 파일은 engine-architect 단독 소유.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { GameEngine } from '@/engine/GameEngine';
import type {
  CompletionResult,
  EngineError,
  Phase,
} from '@/engine/types';
import { useSettingsStore } from '@/store/settingsStore';

export interface UseGameEngineResult {
  phase: Phase;
  score: number;
  total: number;
  error: EngineError | null;
  lastResult: CompletionResult | null;
  /**
   * 양손 가시성. SELECTING 중에만 의미가 있고, 손이 사라지면 false로 떨어진다.
   * 그 외 phase에서는 항상 true(엔진이 phase 전환 시 리셋).
   */
  handsVisible: boolean;
  /** IDLE로 강제 복귀 — 종료 오버레이의 "다시하기" 등. */
  reset: () => void;
}

export function useGameEngine(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  videoRef: RefObject<HTMLVideoElement | null>,
): UseGameEngineResult {
  // phase와 lastResult는 반드시 같은 렌더에 함께 갱신돼야 한다.
  // 별도 useState 두 개로 두면 React 자동 배칭이 끊어진 경우(예: rAF 콜백에서
  // 두 setState가 연달아 호출되어도 중간에 렌더가 끼어드는 케이스) COMPLETE 오버레이가
  // durationMs=0으로 한 번 그려져 "0:00"이 잠깐 보이고 바뀐다.
  // 단일 객체 state로 묶어 onComplete 한 번에 두 값을 atomic 하게 set 한다.
  const [phaseState, setPhaseState] = useState<{
    phase: Phase;
    lastResult: CompletionResult | null;
  }>({ phase: 'IDLE', lastResult: null });
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<EngineError | null>(null);
  const [handsVisible, setHandsVisible] = useState(true);
  const engineRef = useRef<GameEngine | null>(null);
  const settings = useSettingsStore((s) => s.settings);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    let cancelled = false;
    const engine = new GameEngine(canvas, video, {
      onPhaseChange: (p) => {
        if (!cancelled) setPhaseState((s) => (s.phase === p ? s : { ...s, phase: p }));
      },
      onScoreChange: (s, t) => {
        if (!cancelled) {
          setScore(s);
          setTotal(t);
        }
      },
      onComplete: (result) => {
        // phase와 lastResult를 단일 setState로 묶어 첫 COMPLETE 렌더부터 정확한 시간이 표시되도록.
        if (!cancelled) setPhaseState({ phase: 'COMPLETE', lastResult: result });
      },
      onHandsVisibilityChange: (visible) => {
        if (!cancelled) setHandsVisible(visible);
      },
      onError: (err) => {
        if (!cancelled) setError(err);
      },
    });
    engineRef.current = engine;

    // 마운트 즉시 현재 store 값을 1회 적용 — persist에서 복원된 사용자 설정 반영.
    engine.updateSettings(useSettingsStore.getState().settings);

    engine.start().catch(() => {
      // 에러는 onError 콜백으로 이미 전달됨.
    });

    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
    };
  }, [canvasRef, videoRef]);

  // store의 settings 변경을 engine에 흘려보냄(저주파 — 사용자가 슬라이더 만질 때만).
  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  const reset = useCallback(() => {
    engineRef.current?.reset();
    // engine.reset() → enterIdle()이 onPhaseChange('IDLE')를 동기 호출하므로 phase는 함께 갱신.
    setPhaseState((s) => (s.lastResult === null ? s : { ...s, lastResult: null }));
  }, []);

  return {
    phase: phaseState.phase,
    score,
    total,
    error,
    lastResult: phaseState.lastResult,
    handsVisible,
    reset,
  };
}
