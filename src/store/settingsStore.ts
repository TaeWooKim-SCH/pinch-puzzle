/**
 * 사용자 설정 store. Zustand + persist(localStorage).
 *
 * 의존 방향(CLAUDE.md 원칙):
 *   - engine/constants → store (단방향, 초기값 import)
 *   - 역방향 절대 금지: engine은 store를 모른다
 *
 * 화면 흐름:
 *   SettingsScreen에서 useSettingsStore로 selector 구독·setter 호출
 *   → store 변경
 *   → useGameEngine이 settings selector를 구독해 engine.updateSettings(s) 호출
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  DEFAULT_GRID,
  IDLE_TIMEOUT_MS,
  MIN_CAPTURE_SIZE,
  PINCH_OFF,
  PINCH_ON,
  RELEASE_FRAMES,
} from '@/engine/constants';
import type { Settings } from '@/types/data';

/** 모든 튜닝값의 단일 디폴트 — "기본값 복원" 버튼에서 그대로 적용. */
export const DEFAULT_SETTINGS: Settings = {
  pinchOn: PINCH_ON,
  pinchOff: PINCH_OFF,
  releaseFrames: RELEASE_FRAMES,
  minCaptureSize: MIN_CAPTURE_SIZE,
  grid: DEFAULT_GRID,
  idleTimeoutMs: IDLE_TIMEOUT_MS,
  sfxEnabled: true,
  musicEnabled: true,
};

interface SettingsState {
  settings: Settings;
  /** 부분 갱신. UI 슬라이더 onChange에서 사용. */
  update: (patch: Partial<Settings>) => void;
  /** 단일 키 갱신 — 슬라이더 셋업 단순화용. */
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** 모든 키를 DEFAULT_SETTINGS로 되돌림. */
  reset: () => void;
}

const STORAGE_KEY = 'pinch-puzzle-settings';
/**
 * 스키마 버전.
 *   v1: 초기 (snapDist 포함)
 *   v2: 셀 모델 도입 — snapDist 제거
 *   v3: 사운드 분리 — soundEnabled → sfxEnabled + musicEnabled 추가
 */
const STORAGE_VERSION = 3;

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      settings: DEFAULT_SETTINGS,
      update: (patch) =>
        set((s) => ({ settings: { ...s.settings, ...patch } })),
      set: (key, value) =>
        set((s) => ({ settings: { ...s.settings, [key]: value } })),
      reset: () => set({ settings: DEFAULT_SETTINGS }),
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      // 액션 함수는 매번 새로 만들어지므로 settings만 저장 (휘발 상태 제외 — CLAUDE.md 원칙).
      partialize: (state) => ({ settings: state.settings }),
      migrate: (persisted, version) => {
        // any-allowed: 구버전 직렬화 결과는 unknown — 인덱스 접근 불가피.
        const prev =
          (persisted as { settings?: Record<string, unknown> } | null)?.settings ?? {};
        const next: Record<string, unknown> = { ...prev };
        // v1 → v2: snapDist 제거.
        if (version < 2) {
          delete next.snapDist;
        }
        // v2 → v3: soundEnabled를 sfxEnabled로 이주하고 musicEnabled 디폴트 추가.
        if (version < 3) {
          if ('soundEnabled' in next) {
            next.sfxEnabled = next.soundEnabled;
            delete next.soundEnabled;
          }
          if (!('musicEnabled' in next)) {
            next.musicEnabled = DEFAULT_SETTINGS.musicEnabled;
          }
        }
        return { settings: { ...DEFAULT_SETTINGS, ...(next as Partial<Settings>) } };
      },
    },
  ),
);
