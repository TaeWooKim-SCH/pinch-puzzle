/**
 * 3단계 — 완성 퍼즐 갤러리.
 * IndexedDB의 puzzleRepository에서 이미지 목록을 로드해 그리드로 표시.
 * 0단계에서는 빈 자리만 노출.
 */
export default function GalleryScreen() {
  return (
    <main className="flex h-full w-full items-center justify-center bg-neutral-900 text-white">
      <div className="text-center">
        <h1 className="text-2xl font-semibold">Gallery</h1>
        <p className="mt-2 text-sm opacity-70">/admin/gallery (3단계 작업 예정)</p>
      </div>
    </main>
  );
}
