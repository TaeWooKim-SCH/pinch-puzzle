/**
 * 1단계 — 메인 게임 화면.
 *
 * 레이아웃:
 *   - 풀스크린 컨테이너 (검은 배경, 4:3 비율 유지)
 *   - video: scaleX(-1)로 거울 표시 (좌우 반전 단일 진실원의 1번 행, SPEC §3.3)
 *   - canvas: video 위 absolute 오버레이. transparent. 손/사각형/조각만 그림.
 *   - 상단 헤더: phase 안내 + 분할 개수 세그먼트 + SFX/BGM/풀스크린 토글
 *   - 우상단 관리자 핫스팟 (4연속 클릭 → /admin/settings)
 *   - 게임 영역 위 오버레이:
 *       · IntroOverlay (IDLE) — grid 선택 + 시작 안내
 *       · CompleteOverlay (COMPLETE) — 소요 시간 + grid 선택 + 다시하기 버튼
 *       · ErrorOverlay (camera/mediapipe 에러)
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Hand,
  Maximize2,
  Minimize2,
  Music,
  Music2,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useGameEngine } from '@/hooks/useGameEngine';
import {
  ADMIN_CLICK_COUNT,
  ADMIN_CLICK_TIMEOUT,
  ADMIN_HOTSPOT_SIZE,
  CANVAS_H,
  CANVAS_W,
} from '@/engine/constants';
import type { EngineError, Phase } from '@/engine/types';
import { useSettingsStore } from '@/store/settingsStore';

const PHASE_MESSAGE: Record<Phase, string> = {
  IDLE: '준비되면 양손을 들어 엄지+검지를 모으세요',
  SELECTING: '대각선으로 영역을 그리세요. 손을 떼면 캡쳐됩니다',
  TRANSITION: '캡쳐 중…',
  SOLVING: '조각을 잡아 제자리로 옮기세요',
  COMPLETE: '완성!',
};

const PHASE_BADGE_CLASS: Record<Phase, string> = {
  IDLE: 'bg-neutral-600',
  SELECTING: 'bg-sky-600',
  TRANSITION: 'bg-yellow-600',
  SOLVING: 'bg-sky-600',
  COMPLETE: 'bg-emerald-600',
};

const GRID_CHOICES: ReadonlyArray<3 | 4 | 5> = [3, 4, 5];

export default function GameScreen() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const navigate = useNavigate();

  const { phase, score, total, error, lastResult, handsVisible, reset } = useGameEngine(
    canvasRef,
    videoRef,
  );
  const sfxEnabled = useSettingsStore((s) => s.settings.sfxEnabled);
  const musicEnabled = useSettingsStore((s) => s.settings.musicEnabled);
  const grid = useSettingsStore((s) => s.settings.grid);
  const setSetting = useSettingsStore((s) => s.set);

  // 풀스크린 상태는 fullscreenchange 이벤트로 추적.
  const [isFullscreen, setIsFullscreen] = useState(
    typeof document !== 'undefined' ? document.fullscreenElement !== null : false,
  );
  useEffect(() => {
    const onChange = (): void => {
      setIsFullscreen(document.fullscreenElement !== null);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (typeof document.documentElement.requestFullscreen === 'function') {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
  }, []);

  // 관리자 진입 — 우상단 4연속 클릭.
  const clickCountRef = useRef(0);
  const clickResetTimerRef = useRef<number | null>(null);
  const handleAdminClick = useCallback(() => {
    if (clickResetTimerRef.current !== null) {
      window.clearTimeout(clickResetTimerRef.current);
    }
    clickCountRef.current += 1;
    if (clickCountRef.current >= ADMIN_CLICK_COUNT) {
      clickCountRef.current = 0;
      navigate('/admin/settings');
      return;
    }
    clickResetTimerRef.current = window.setTimeout(() => {
      clickCountRef.current = 0;
    }, ADMIN_CLICK_TIMEOUT);
  }, [navigate]);
  useEffect(() => {
    return () => {
      if (clickResetTimerRef.current !== null) {
        window.clearTimeout(clickResetTimerRef.current);
      }
    };
  }, []);

  return (
    <main className="flex h-full w-full flex-col bg-black text-white select-none">
      {/* 상단 상태바 */}
      <header className="flex shrink-0 items-center gap-3 bg-neutral-950/80 px-4 py-2 text-sm">
        <span
          className={`rounded px-2 py-0.5 font-mono text-xs uppercase tracking-wider ${PHASE_BADGE_CLASS[phase]}`}
        >
          {phase}
        </span>
        <span className="opacity-90">{PHASE_MESSAGE[phase]}</span>
        <span
          className="rounded border border-neutral-700 px-2 py-0.5 font-mono text-xs text-white/80"
          aria-label="현재 난이도"
        >
          {grid}×{grid}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <IconToggle
            on={sfxEnabled}
            onIcon={<Volume2 size={20} />}
            offIcon={<VolumeX size={20} className="opacity-50" />}
            onLabel="효과음 끄기"
            offLabel="효과음 켜기"
            onClick={() => setSetting('sfxEnabled', !sfxEnabled)}
          />
          <IconToggle
            on={musicEnabled}
            onIcon={<Music size={20} />}
            offIcon={<Music2 size={20} className="opacity-50" />}
            onLabel="배경음악 끄기"
            offLabel="배경음악 켜기"
            onClick={() => setSetting('musicEnabled', !musicEnabled)}
          />
          <IconToggle
            on={isFullscreen}
            onIcon={<Minimize2 size={20} />}
            offIcon={<Maximize2 size={20} />}
            onLabel="전체화면 종료"
            offLabel="전체화면"
            onClick={toggleFullscreen}
          />
        </div>
      </header>

      {/* 게임 영역 */}
      <section className="relative flex flex-1 items-center justify-center overflow-hidden">
        <div
          className="relative bg-neutral-900"
          style={{
            aspectRatio: `${CANVAS_W} / ${CANVAS_H}`,
            width: 'min(100%, 960px)',
          }}
        >
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full -scale-x-100 object-cover"
            playsInline
            muted
          />
          <canvas
            ref={canvasRef}
            className="absolute inset-0 h-full w-full"
            width={CANVAS_W}
            height={CANVAS_H}
          />
          <button
            type="button"
            onClick={handleAdminClick}
            className="absolute right-0 top-0 cursor-default"
            style={{ width: ADMIN_HOTSPOT_SIZE, height: ADMIN_HOTSPOT_SIZE }}
            aria-label="관리자 진입"
          />

          {/* 인트로 — IDLE에서만. */}
          {phase === 'IDLE' && !error && (
            <IntroOverlay grid={grid} onGridChange={(n) => setSetting('grid', n)} />
          )}

          {/* 손 미인식 안내 — SELECTING 중 양손이 화면 밖일 때만.
              IDLE로 떨어뜨려 IntroOverlay를 재노출하는 대신 진행 컨텍스트를 유지한다. */}
          {phase === 'SELECTING' && !handsVisible && !error && <HandsMissingOverlay />}

          {/* 완료 — COMPLETE에서만. */}
          {phase === 'COMPLETE' && !error && (
            <CompleteOverlay
              durationMs={lastResult?.durationMs ?? 0}
              total={lastResult?.totalPieces ?? total}
              grid={grid}
              onGridChange={(n) => setSetting('grid', n)}
              onRestart={reset}
            />
          )}
        </div>
      </section>

      {/* 하단 점수 */}
      <footer className="flex shrink-0 items-center gap-3 bg-neutral-950/80 px-4 py-2 text-sm">
        <span aria-label="진행도">
          🧩 맞춘 조각: <span className="font-mono">{score} / {total || grid * grid}</span>
        </span>
      </footer>

      {error && error.kind !== 'capture_failed' && <ErrorOverlay error={error} />}
    </main>
  );
}

// ===== 공통 컴포넌트 =====

interface GridSegmentProps {
  value: number;
  locked: boolean;
  onChange: (n: 3 | 4 | 5) => void;
  size: 'sm' | 'lg';
}

function GridSegment({ value, locked, onChange, size }: GridSegmentProps) {
  const padding = size === 'lg' ? 'px-4 py-2 text-sm' : 'px-2 py-1 text-xs';
  return (
    <div
      className="flex overflow-hidden rounded border border-neutral-700"
      role="group"
      aria-label="분할 개수"
      aria-disabled={locked}
      title={locked ? '게임이 끝나야 변경할 수 있어요' : '다음 게임에 적용됩니다'}
    >
      {GRID_CHOICES.map((n) => {
        const active = value === n;
        return (
          <button
            key={n}
            type="button"
            disabled={locked}
            onClick={() => onChange(n)}
            aria-pressed={active}
            className={`font-mono transition-opacity ${padding} ${
              active ? 'bg-sky-600 text-white' : 'text-white/70 hover:bg-white/10'
            } ${locked ? 'cursor-not-allowed opacity-40 hover:bg-transparent' : ''}`}
          >
            {n}×{n}
          </button>
        );
      })}
    </div>
  );
}

interface IconToggleProps {
  on: boolean;
  onIcon: React.ReactNode;
  offIcon: React.ReactNode;
  onLabel: string;
  offLabel: string;
  onClick: () => void;
}

function IconToggle({ on, onIcon, offIcon, onLabel, offLabel, onClick }: IconToggleProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={on ? onLabel : offLabel}
      aria-pressed={on}
      className="flex h-9 w-9 items-center justify-center rounded text-white/90 hover:bg-white/10 active:bg-white/20"
    >
      {on ? onIcon : offIcon}
    </button>
  );
}

// ===== IntroOverlay =====

interface IntroOverlayProps {
  grid: number;
  onGridChange: (n: 3 | 4 | 5) => void;
}

function IntroOverlay({ grid, onGridChange }: IntroOverlayProps) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 px-6 backdrop-blur-[2px]">
      <div className="animate-overlay-in w-full max-w-md rounded-2xl border border-white/10 bg-neutral-900/80 px-8 py-10 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-sky-500/15 text-sky-300">
          <Sparkles size={24} />
        </div>
        <h2 className="mb-2 text-3xl font-bold tracking-tight">Pinch Puzzle</h2>
        <p className="mb-8 text-sm opacity-80">
          양손 엄지+검지를 모아 핀치하면 게임이 시작됩니다.
        </p>

        <div className="mb-3 text-xs uppercase tracking-widest opacity-50">
          난이도 선택
        </div>
        <div className="mx-auto mb-8 inline-flex">
          <GridSegment value={grid} locked={false} onChange={onGridChange} size="lg" />
        </div>

        <div className="rounded-lg border border-white/15 bg-white/5 px-4 py-3 text-xs opacity-75">
          <span className="font-mono">양손 핀치</span> → 영역 선택 → 캡쳐 → 조각 맞추기
        </div>
      </div>
    </div>
  );
}

// ===== HandsMissingOverlay =====

function HandsMissingOverlay() {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 px-6 backdrop-blur-[1px]">
      <div className="animate-overlay-in w-full max-w-md rounded-2xl border border-white/10 bg-neutral-900/70 px-8 py-8 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-12 w-12 animate-pulse items-center justify-center rounded-full bg-amber-500/20 text-amber-300">
          <Hand size={24} />
        </div>
        <h2 className="mb-2 text-2xl font-bold tracking-tight">손이 안 보여요</h2>
        <p className="text-sm opacity-80">
          양손을 다시 화면에 보여주세요.
          <br />
          핀치한 상태로 돌아오면 캡쳐 영역을 다시 그립니다.
        </p>
      </div>
    </div>
  );
}

// ===== CompleteOverlay =====

interface CompleteOverlayProps {
  durationMs: number;
  total: number;
  grid: number;
  onGridChange: (n: 3 | 4 | 5) => void;
  onRestart: () => void;
}

function CompleteOverlay({
  durationMs,
  total,
  grid,
  onGridChange,
  onRestart,
}: CompleteOverlayProps) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 px-6 backdrop-blur-[3px]">
      <div className="animate-overlay-in relative w-full max-w-md rounded-2xl border border-white/10 bg-linear-to-b from-neutral-900/95 to-neutral-950/95 px-8 pt-12 pb-8 text-center shadow-2xl">
        {/* 트로피 — 카드 상단 가운데, 살짝 떠 있는 느낌 */}
        <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2">
          <div className="animate-trophy flex h-16 w-16 items-center justify-center rounded-full border-4 border-neutral-950 bg-linear-to-br from-amber-300 to-yellow-500 text-neutral-900 shadow-lg shadow-yellow-500/30">
            <Trophy size={28} />
          </div>
        </div>

        <div className="mb-2 text-sm font-semibold uppercase tracking-[0.3em] text-emerald-400">
          완성!
        </div>
        <div className="mb-2 font-mono text-6xl font-bold tabular-nums leading-none text-white drop-shadow-[0_4px_24px_rgba(56,189,248,0.25)]">
          {formatDuration(durationMs)}
        </div>
        <div className="mb-8 flex items-center justify-center gap-2 text-xs opacity-60">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 font-mono">
            <span aria-hidden>🧩</span>
            {grid}×{grid}
          </span>
          <span>·</span>
          <span>{total}조각 완성</span>
          <span>·</span>
          <span className="font-mono tabular-nums">{(durationMs / 1000).toFixed(1)}초</span>
        </div>

        <div className="mb-3 text-xs uppercase tracking-[0.25em] opacity-50">
          다음 난이도
        </div>
        <div className="mb-8 flex justify-center">
          <GridSegment value={grid} locked={false} onChange={onGridChange} size="lg" />
        </div>

        <button
          type="button"
          onClick={onRestart}
          className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-8 py-3.5 text-base font-semibold text-emerald-950 shadow-lg shadow-emerald-500/30 transition-transform hover:bg-emerald-400 active:scale-95"
        >
          <RotateCcw size={20} />
          다시하기
        </button>
        <p className="mt-4 text-xs opacity-40">
          양손을 들어 핀치해도 자동으로 시작됩니다
        </p>
      </div>
    </div>
  );
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ===== ErrorOverlay =====

interface ErrorInfo {
  title: string;
  body: string;
  hint?: string;
}

function describe(kind: EngineError['kind']): ErrorInfo {
  switch (kind) {
    case 'camera_denied':
      return {
        title: '카메라 권한이 필요해요',
        body: '이 게임은 손 동작 인식을 위해 카메라를 사용합니다.',
        hint: '주소창의 자물쇠 아이콘을 눌러 카메라 권한을 "허용"으로 바꾼 뒤 새로고침해 주세요.',
      };
    case 'camera_unavailable':
      return {
        title: '카메라를 사용할 수 없어요',
        body: '연결된 카메라를 찾지 못했습니다. 다른 앱에서 사용 중이거나 단말에 카메라가 없을 수 있어요.',
        hint: '카메라가 정상 연결돼 있는지 확인 후 새로고침해 주세요.',
      };
    case 'mediapipe_load_failed':
      return {
        title: '핸드 트래킹 로드 실패',
        body: 'MediaPipe 라이브러리를 불러오지 못했습니다. 네트워크 또는 CDN 차단을 의심해 보세요.',
        hint: '네트워크 연결을 확인한 후 새로고침해 주세요.',
      };
    case 'capture_failed':
      return { title: '캡쳐 실패', body: '잠시 후 다시 시도됩니다.' };
    default:
      return {
        title: '알 수 없는 오류',
        body: '예기치 않은 문제가 발생했습니다.',
        hint: '문제가 계속되면 새로고침해 주세요.',
      };
  }
}

function ErrorOverlay({ error }: { error: EngineError }) {
  const info = describe(error.kind);
  return (
    <div
      role="alertdialog"
      aria-labelledby="error-title"
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 px-6 text-center"
    >
      <div className="max-w-md">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-2xl">
          !
        </div>
        <h2 id="error-title" className="mb-2 text-2xl font-semibold">
          {info.title}
        </h2>
        <p className="mb-3 text-base opacity-90">{info.body}</p>
        {info.hint && <p className="mb-6 text-sm opacity-70">{info.hint}</p>}
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded bg-sky-600 px-6 py-3 text-base font-medium hover:bg-sky-500 active:bg-sky-700"
        >
          다시 시도
        </button>
      </div>
    </div>
  );
}
