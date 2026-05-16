/**
 * 2단계 — 관리자 설정 화면 (`/admin/settings`).
 *
 * Zustand store에서 settings를 selector로 읽고, 액션으로 갱신만 한다.
 * store 정의·persist 옵션 변경은 data-keeper 책임이므로 여기선 손대지 않는다.
 *
 * 슬라이더 변경 → store 변경 → useGameEngine effect → engine.updateSettings 자동 흐름.
 * 즉 미리보기/적용 분리 없이 실시간 반영.
 */

import { useNavigate } from 'react-router-dom';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/store/settingsStore';
import type { Settings } from '@/types/data';

interface SliderRowProps {
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** 화면 표시용 포맷터 (예: "0.65" 또는 "30 px"). */
  format: (v: number) => string;
  onChange: (v: number) => void;
}

function SliderRow({ label, hint, min, max, step, value, format, onChange }: SliderRowProps) {
  return (
    <label className="flex flex-col gap-1 py-3">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">{label}</span>
        <span className="font-mono text-sm text-sky-300">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.currentTarget.value))}
        className="accent-sky-500"
      />
      <span className="text-xs opacity-60">{hint}</span>
    </label>
  );
}

export default function SettingsScreen() {
  const navigate = useNavigate();
  const settings = useSettingsStore((s) => s.settings);
  const setKey = useSettingsStore((s) => s.set);
  const reset = useSettingsStore((s) => s.reset);

  // 슬라이더 onChange 헬퍼 — 키 추론을 위해 좁은 타입.
  const updateNum = <K extends keyof Settings>(key: K) =>
    (v: number) => setKey(key, v as Settings[K]);

  return (
    <main className="flex h-full w-full flex-col bg-neutral-950 text-white">
      <header className="flex shrink-0 items-center gap-3 border-b border-neutral-800 bg-neutral-900 px-6 py-4">
        <h1 className="text-lg font-semibold">설정</h1>
        <span className="text-xs opacity-60">변경 즉시 게임에 반영됩니다</span>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded border border-neutral-600 px-3 py-1.5 text-sm hover:bg-neutral-800"
          >
            기본값 복원
          </button>
          <button
            type="button"
            onClick={() => navigate('/game')}
            className="rounded bg-sky-600 px-3 py-1.5 text-sm hover:bg-sky-500"
          >
            게임으로
          </button>
        </div>
      </header>

      <section className="flex-1 overflow-y-auto px-6 py-4">
        <div className="mx-auto max-w-2xl divide-y divide-neutral-800">
          <SliderRow
            label="인식 감도 (PINCH_ON)"
            hint="이 값 미만이면 핀치 진입. 작을수록 엄지·검지가 더 가까워야 잡힘."
            min={0.4}
            max={0.9}
            step={0.01}
            value={settings.pinchOn}
            format={(v) => v.toFixed(2)}
            onChange={updateNum('pinchOn')}
          />
          <SliderRow
            label="해제 임계값 (PINCH_OFF)"
            hint="이 값 초과면 해제 후보. 클수록 손을 활짝 벌려야 놓임 (PINCH_ON보다 항상 큼)."
            min={0.7}
            max={1.2}
            step={0.01}
            value={settings.pinchOff}
            format={(v) => v.toFixed(2)}
            onChange={updateNum('pinchOff')}
          />
          <SliderRow
            label="해제 디바운스 프레임"
            hint="이 프레임 수만큼 연속 해제 상태여야 확정. MediaPipe 1프레임 결손 보정."
            min={1}
            max={10}
            step={1}
            value={settings.releaseFrames}
            format={(v) => `${v} 프레임`}
            onChange={updateNum('releaseFrames')}
          />
          {/* 분할 개수 선택은 게임 화면 헤더(3×3 | 4×4 | 5×5)로 이동했다. */}
          {/* 셀 모델 도입 후 SNAP_DIST는 의미 없음 — drop은 항상 가장 가까운 셀로 흡수된다. */}
          <SliderRow
            label="최소 캡쳐 크기"
            hint="사각형 한 변이 이 값(px) 미만이면 캡쳐 취소."
            min={40}
            max={200}
            step={5}
            value={settings.minCaptureSize}
            format={(v) => `${v} px`}
            onChange={updateNum('minCaptureSize')}
          />
          <SliderRow
            label="자동 IDLE 복귀 시간"
            hint="SOLVING 중 손 미인식이 이 시간 지속되면 IDLE로 복귀."
            min={10}
            max={120}
            step={1}
            value={Math.round(settings.idleTimeoutMs / 1000)}
            format={(v) => `${v} 초`}
            onChange={(sec) => setKey('idleTimeoutMs', sec * 1000)}
          />
          {/* 효과음 토글은 게임 화면 헤더의 스피커 아이콘으로 이동했다. */}
        </div>

        <p className="mx-auto mt-6 max-w-2xl text-xs opacity-50">
          설정은 이 단말에 저장됩니다 (localStorage · 키: <code>pinch-puzzle-settings</code>).
          기본값 = {`pinch ${DEFAULT_SETTINGS.pinchOn}/${DEFAULT_SETTINGS.pinchOff}, idle ${DEFAULT_SETTINGS.idleTimeoutMs / 1000}s`}
        </p>
      </section>
    </main>
  );
}
