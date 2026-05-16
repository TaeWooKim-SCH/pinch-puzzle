/**
 * 4단계 — 통계 대시보드.
 * sessionRepository에서 시계열을 가져와 Recharts로 시각화.
 * Recharts는 이 라우트에서만 import (다른 라우트에 번들 포함 금지).
 * 0단계에서는 빈 자리만 노출.
 */
export default function StatsScreen() {
  return (
    <main className="flex h-full w-full items-center justify-center bg-neutral-900 text-white">
      <div className="text-center">
        <h1 className="text-2xl font-semibold">Stats</h1>
        <p className="mt-2 text-sm opacity-70">/admin/stats (4단계 작업 예정)</p>
      </div>
    </main>
  );
}
