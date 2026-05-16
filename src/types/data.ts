/**
 * 데이터 레이어 도메인 타입. data-keeper 단독 소유.
 *
 * 의존 방향:
 *   - engine/constants, engine/types → 여기서 import (단방향)
 *   - 역방향(engine이 store/db 참조)은 절대 금지 — Engine은 데이터 레이어를 모른다.
 */

import type { EngineSettings } from '@/engine/types';

/**
 * 앱 전역 사용자 설정. 2단계 SettingsScreen에서 조정되어
 * Zustand persist로 localStorage에 저장되고, GameEngine.updateSettings로 흘러간다.
 *
 * EngineSettings의 슈퍼셋(또는 동등) 구조 — engine 키와 1:1 대응을 유지해야
 * `engine.updateSettings(settings)` 호출이 그대로 가능하다.
 */
export type Settings = EngineSettings;

/**
 * 3단계 — 완성한 퍼즐 1건. IndexedDB 'puzzles' 스토어.
 */
export interface PuzzleRecord {
  /** ulid 또는 crypto.randomUUID. */
  id: string;
  /** 완성 시각(epoch ms). */
  createdAt: number;
  /** 캡쳐된 좌우 보정 완료 원본 이미지. */
  imageBlob: Blob;
  /** 분할 수(보통 9 = grid 3). */
  pieces: number;
  /** SELECTING 시작부터 COMPLETE까지 ms. */
  durationMs: number;
}

/**
 * 4단계 — 플레이 세션 1건. IndexedDB 'sessions' 스토어.
 */
export interface SessionRecord {
  id: string;
  startedAt: number;
  endedAt: number | null;
  completed: boolean;
  score: number;
}
