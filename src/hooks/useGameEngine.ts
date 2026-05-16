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
  /** IDLE로 강제 복귀 — 종료 오버레이의 "다시하기" 등. */
  reset: () => void;
}

export function useGameEngine(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  videoRef: RefObject<HTMLVideoElement | null>,
): UseGameEngineResult {
  const [phase, setPhase] = useState<Phase>('IDLE');
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<EngineError | null>(null);
  const [lastResult, setLastResult] = useState<CompletionResult | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const settings = useSettingsStore((s) => s.settings);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    let cancelled = false;
    const engine = new GameEngine(canvas, video, {
      onPhaseChange: (p) => {
        if (!cancelled) setPhase(p);
      },
      onScoreChange: (s, t) => {
        if (!cancelled) {
          setScore(s);
          setTotal(t);
        }
      },
      onComplete: (result) => {
        if (!cancelled) setLastResult(result);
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
    setLastResult(null);
  }, []);

  return { phase, score, total, error, lastResult, reset };
}
