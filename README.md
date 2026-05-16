# Pinch Puzzle

웹캠 + 핸드 트래킹 기반 직소 퍼즐. 양손 핀치로 화면 영역을 캡쳐해 9조각 퍼즐을 만들고, 손으로 다시 맞춘다. 키오스크 환경 무인 운영을 목표로 한다.

> **최우선 가치**: 직접 조작감. 손가락 ↔ 화면 지연 50ms 초과 절대 금지. 60fps 유지.

## 화면 구성 (4화면)

| 경로 | 화면 | 단계 |
|---|---|---|
| `/game` | 메인 게임 (핀치 캡쳐 → 9조각 셔플 → 양손으로 맞추기) | 1 |
| `/admin/settings` | 설정 (임계값·타이머·사운드 등 튜닝) | 2 |
| `/admin/gallery` | 완성 퍼즐 갤러리 | 3 |
| `/admin/stats` | 플레이 통계 대시보드 | 4 |

## 기술 스택

Vite 8 · React 19 · TypeScript 6 (strict) · Tailwind CSS V4 · React Router v7 · Zustand 5 (persist) · idb 8 · MediaPipe Hands (CDN 고정) · Canvas 2D · Recharts (4단계)

## 빠른 시작

```bash
npm install
npm run dev      # 개발 서버 (http://localhost:5173)
npm run build    # tsc -b && vite build
npm run preview  # 빌드 결과 미리보기
npm run lint     # ESLint
```

> **카메라 권한 필수**: `file://` 프로토콜에서는 접근 차단됨. 항상 HTTP/HTTPS 서버로 띄울 것.

## 폴더 구조

```
src/
├── engine/        # 순수 TS 게임 엔진 (React 비의존)
├── routes/        # 라우터에 등록되는 4개 화면
├── components/    # 여러 화면 재사용 UI
├── hooks/         # React 의존 로직 (useGameEngine 등)
├── store/         # Zustand 전역 상태 + localStorage persist
├── db/            # IndexedDB Repository (puzzle·session)
├── types/         # 전역 타입, 외부 라이브러리 d.ts
└── styles/        # Tailwind 진입점
```

각 폴더의 책임 경계와 금지 사항은 [CLAUDE.md](CLAUDE.md) "폴더 책임 경계" 참조.

## 핵심 아키텍처 원칙

1. **Engine은 React를 모른다** — `src/engine/`은 React/Zustand/Router를 import하지 않는다. 매 프레임 갱신은 Canvas에 직접 그리고, React는 phase/score 같은 저주파 이벤트만 콜백으로 받는다.
2. **고/저주파 업데이트 분리** — 손 좌표·조각 위치는 60fps Canvas, phase/점수는 콜백 → React state.
3. **TypeScript Strict 전면 활성** — `any` 금지 (불가피 시 `// any-allowed:` 주석).
4. **모든 매직 넘버는 [`src/engine/constants.ts`](src/engine/constants.ts)** — 임계값·시간·거리·색상·해상도 일원화.

## 데이터 저장 정책

| 데이터 | 저장소 |
|---|---|
| 설정값 | `localStorage` (Zustand persist, 키: `pinch-puzzle-settings`) |
| 완성 퍼즐 이미지(Blob) | IndexedDB (`puzzleRepository`) |
| 플레이 기록(시계열) | IndexedDB (`sessionRepository`) |
| 현재 세션 | React state (휘발) |

IndexedDB 접근은 항상 `src/db/` Repository를 통한다. 외부에서 `idb` 직접 호출 금지.

## 문서

- [CLAUDE.md](CLAUDE.md) — 작업 방식·아키텍처 원칙·함정 Top 7
- [.claude/docs/PROJECT_SPEC.md](.claude/docs/PROJECT_SPEC.md) — 상세 요구사항·시나리오·튜닝 상수 기본값
- [.claude/docs/ROADMAP.md](.claude/docs/ROADMAP.md) — 단계별 작업 분해·완료 기준

## 라이선스

비공개 (사내 프로젝트).
