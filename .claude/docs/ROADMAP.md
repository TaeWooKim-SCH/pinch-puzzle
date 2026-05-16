# 구현 로드맵

이 문서는 [PROJECT_SPEC.md](PROJECT_SPEC.md)의 요구사항을 **실행 가능한 작업 단위**로 분해한 것이다. 각 작업은 한 번에 완료할 수 있는 크기로 잘랐고, 담당 에이전트·선행 의존성·완료 기준(DoD)이 명시되어 있다.

**진행 규칙**:
- 위에서 아래로 순서대로 진행. 의존성을 무시하고 점프하지 않는다.
- 각 작업 완료 시 [CLAUDE.md "작업 보고 형식"](../../CLAUDE.md)에 따라 보고하고 사용자 승인을 받는다.
- 한 단계 완료 후 다음 단계로 넘어가기 전 "단계 완료 게이트" 체크.

---

## 0단계 — 부트스트랩 (코드베이스 초기화)

**목표**: 빈 디렉토리를 Vite+React+TS+Tailwind 프로젝트로 만들고 4단계 폴더 골격을 깐다.

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 0.1 | Vite + React 18 + TS strict 부트스트랩 | (사용자 승인 후 직접) | — | `npm run dev`로 빈 페이지 노출, `tsc --noEmit` 통과 |
| 0.2 | Tailwind V4 + PostCSS 설정 | (직접) | 0.1 | Tailwind 클래스가 적용됨 |
| 0.3 | React Router v6 골격 (`/game`, `/admin/*` 빈 라우트) | ui-builder | 0.2 | 4개 라우트가 빈 화면이라도 노출 |
| 0.4 | 폴더 골격 생성 (`engine/`, `routes/`, `components/`, `store/`, `db/`, `hooks/`, `types/`, `styles/`) + 각 폴더 README 한 줄 | (직접) | 0.1 | CLAUDE.md "폴더 책임 경계" 표대로 생성 |
| 0.5 | `tsconfig.json` strict 옵션 7종 활성, `@/` path alias | (직접) | 0.1 | `import { x } from '@/engine/...'` 작동 |
| 0.6 | MediaPipe Hands CDN 로드 + `src/types/mediapipe.d.ts` 선언 | engine-architect | 0.5 | `window.Hands` 사용 가능, 타입 에러 없음 |

**단계 완료 게이트**: `npm run dev` 실행 시 4개 빈 라우트 정상 노출 + tsconfig strict 통과 + MediaPipe 객체 콘솔에서 접근 가능.

---

## 1단계 — 메인 게임 (`/game`)

**목표**: 양손 핀치로 영역 캡쳐 → 9조각 셔플 → 양손으로 다시 맞추기 → 새 사이클. 끝까지 동작하는 가장 작은 버전.

### 1.1 엔진 토대

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.1.1 | `engine/constants.ts` 작성 (PROJECT_SPEC §8 기본값 38개) | engine-architect | 0.5 | 모든 매직 넘버가 export됨, 외부에서 import 가능 |
| 1.1.2 | `engine/types.ts` (Phase, EngineCallbacks, Piece, HandState, EngineError 등) | engine-architect | 1.1.1 | `any` 없이 모든 핵심 타입 정의 |
| 1.1.3 | `engine/coords.ts` 좌우 반전 변환 함수 (단일 진실원) | engine-architect | 1.1.1 | `mirrorX(landmarkX, width)` 등 export, 단위 검증 가능 |

### 1.2 카메라 + 핸드 트래킹

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.2.1 | `engine/camera.ts` (getUserMedia + video init + onloadedmetadata await) | engine-architect | 0.6 | video 엘리먼트에 카메라 영상 표시, `dispose()`로 stream 해제 |
| 1.2.2 | `engine/handTracker.ts` (MediaPipe Hands 인스턴스 + locateFile + 결과 콜백) | engine-architect | 1.2.1, 1.1.2 | 매 프레임 양손 landmark 좌표 수신 (콘솔 로그) |
| 1.2.3 | 좌우 반전 보정: handTracker가 반환하는 좌표를 `coords.ts`로 통과 | engine-architect | 1.1.3, 1.2.2 | 화면 좌측을 가리키면 화면 좌측에 인식 (CSS scaleX(-1)과 일치) |

### 1.3 Pinch 검출

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.3.1 | `engine/pinch.ts`: 3단 필터 (정규화 + 히스테리시스 + 디바운스) | engine-architect | 1.2.3 | PINCH_ON/OFF 임계값 + PINCH_RELEASE_FRAMES 디바운스 |
| 1.3.2 | 양손 독립적으로 PinchState 추적 | engine-architect | 1.3.1 | 두 손이 따로 진입/해제 가능 |
| 1.3.3 | 핀치 진입/해제 깜빡임 수동 테스트 | (사용자 확인) | 1.3.2 | 1분 동안 의도치 않은 토글 0회 |

### 1.4 State Machine + 캔버스 렌더

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.4.1 | `engine/stateMachine.ts`: 5단계 (IDLE/SELECTING/TRANSITION/SOLVING/COMPLETE) | engine-architect | 1.1.2 | phase 전환 함수 + 콜백 호출 |
| 1.4.2 | `engine/renderer.ts`: Canvas 2D 매 프레임 전체 재그리기 | engine-architect | 1.1.1 | rAF 루프, 매 프레임 객체 할당 0건 |
| 1.4.3 | `engine/GameEngine.ts`: 위 모듈 조립 + start/dispose/updateSettings 메서드 | engine-architect | 1.4.1, 1.4.2, 1.3.2 | 생성자에 콜백 주입, dispose가 모든 자원 해제 |
| 1.4.4 | `hooks/useGameEngine.ts`: GameEngine을 React effect에서 생성/해제 | engine-architect | 1.4.3 | StrictMode에서 카메라 중복 안 켜짐 |

### 1.5 SELECTING — 양손 핀치로 영역 캡쳐

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.5.1 | 양손 동시 핀치 시 두 손 사이 사각형 표시 | engine-architect | 1.4.3 | 손 따라 사각형 부드럽게 따라옴 |
| 1.5.2 | 한 손 해제 시 SELECTING 취소, 양손 재진입 시 재시작 | engine-architect | 1.5.1 | 취소/재시작 동작 |
| 1.5.3 | 캡쳐 발화 조건: 양손 핀치 유지 N프레임 후 자동 캡쳐 (또는 SPEC 정의 트리거) | engine-architect | 1.5.2 | TRANSITION phase로 자동 전이 |

### 1.6 캡쳐 + 9조각 생성

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.6.1 | `engine/capture.ts`: 좌우 반전 보정해 video → 캔버스 픽셀 추출 (3지점 동기화) | engine-architect | 1.1.3, 1.5.3 | 캡쳐 이미지가 사용자가 본 그대로 |
| 1.6.2 | 9조각 분할 + Fisher-Yates 셔플 + do-while 검증 | engine-architect | 1.6.1 | 매번 모든 조각이 제자리 아님 |
| 1.6.3 | TRANSITION 애니메이션 (캡쳐→셔플 시각 전환, SPEC 정의대로) | engine-architect | 1.6.2 | SOLVING phase 진입 |

### 1.7 SOLVING — 양손으로 조각 이동

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.7.1 | 핀치 중인 손 위치에서 가장 가까운 조각 grab (`grabbedBy` 설정) | engine-architect | 1.6.3 | 한 손당 한 조각 잡힘 |
| 1.7.2 | 양손 동시 다른 조각 이동, 같은 조각 경합 시 "먼저 잡은 손 우선" | engine-architect | 1.7.1 | 두 손이 충돌 없이 독립 동작 |
| 1.7.3 | 핀치 해제 시 drop, 정답 위치 근처면 스냅 | engine-architect | 1.7.2 | 스냅 거리 임계값(상수) 안에서만 스냅 |
| 1.7.4 | 모든 조각 정답 시 COMPLETE 전환 + 점수 콜백 | engine-architect | 1.7.3 | onComplete 호출, onScoreChange 호출 |

### 1.8 COMPLETE → 새 사이클

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.8.1 | COMPLETE phase 시각 효과 (SPEC 정의대로) | engine-architect | 1.7.4 | 일정 시간 후 SELECTING으로 자동 복귀 |
| 1.8.2 | 자동 IDLE 복귀: SOLVING 중 손 미감지 N초 시 IDLE로 (SPEC §11) | engine-architect | 1.4.1 | 키오스크 무인 운영 대비 |

### 1.9 GameScreen UI

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.9.1 | `routes/GameScreen.tsx`: video + canvas + useGameEngine 호출 | ui-builder | 1.4.4 | 화면에 카메라 + 게임 표시 |
| 1.9.2 | phase·score 오버레이 (작게, 매 프레임 갱신 아님) | ui-builder | 1.9.1 | React DevTools에서 리렌더 5회 미만 |
| 1.9.3 | 우상단 4연속 클릭 영역 → `/admin/settings` 진입 | ui-builder | 1.9.1 | 클릭 4회로 관리자 진입, 일반 클릭으론 안 됨 |
| 1.9.4 | F11 풀스크린 토글 + ESC 차단 (App 레이아웃) | ui-builder | 0.3 | 키오스크 모드 동작 |

### 1.10 1단계 마감

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 1.10.1 | perf-auditor 전체 검사 통과 | perf-auditor | 1.9.4 | A~H 모두 PASS |
| 1.10.2 | 수동 테스트 5가지 (CLAUDE.md) 사용자 확인 | (사용자) | 1.10.1 | 모두 통과 |

**단계 완료 게이트**: 양손 캡쳐 → 셔플 → 다시 맞추기 → 새 사이클이 끊김 없이 한 번 돌아간다. perf-auditor PASS. 수동 테스트 5종 통과.

---

## 2단계 — 설정 (`/admin/settings`)

**목표**: 1단계의 `engine/constants.ts` 값들을 사용자가 슬라이더/토글로 조정 가능. localStorage에 저장.

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 2.1 | `types/data.ts`에 `Settings` 타입 정의 | data-keeper | 1.10 | engine/constants의 키와 1:1 대응 |
| 2.2 | `store/settingsStore.ts`: Zustand + persist + partialize + version 1 | data-keeper | 2.1 | 새로고침 후에도 값 유지 |
| 2.3 | 초기값을 `engine/constants.ts`에서 import (단방향 의존) | data-keeper | 2.2 | 역방향 import 없음 (perf-auditor 검증) |
| 2.4 | `GameEngine.updateSettings(s)` 메서드 구현 | engine-architect | 2.1 | store 변경 시 다음 사이클부터 반영 |
| 2.5 | `routes/SettingsScreen.tsx`: 슬라이더/토글 UI + "기본값 복원" 버튼 | ui-builder | 2.2, 2.4 | 모든 튜닝 항목 조정 가능 |
| 2.6 | 설정 저장 → 게임 화면으로 돌아갔을 때 적용 확인 | (사용자) | 2.5 | PINCH_ON/OFF 슬라이더 변경 후 핀치 감도 즉시 변화 |
| 2.7 | perf-auditor 검사 | perf-auditor | 2.6 | A~H PASS, 매직 넘버 재발 없음 |

**단계 완료 게이트**: 모든 튜닝 상수가 UI로 조정되고 새로고침 후 유지. 단방향 의존성 유지.

---

## 3단계 — 갤러리 (`/admin/gallery`)

**목표**: COMPLETE된 퍼즐 이미지를 IndexedDB에 자동 저장하고 갤러리에서 조회/삭제.

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 3.1 | `types/data.ts`에 `PuzzleRecord` 타입 (id, createdAt, imageBlob, pieces, durationMs) | data-keeper | 2.7 | 명시적 타입 |
| 3.2 | `db/puzzleRepository.ts`: openDB v1 + getAll/getById/add/delete | data-keeper | 3.1 | Repository 외부에서 idb 직접 호출 0건 |
| 3.3 | `engine/GameEngine.ts`의 onComplete 콜백에서 캡쳐 Blob을 결과 객체에 포함 | engine-architect | 1.10 | CompletionResult에 Blob 필드 |
| 3.4 | `routes/GameScreen.tsx`의 onComplete 핸들러에서 `puzzleRepository.add(...)` | ui-builder | 3.2, 3.3 | 게임 완료 시 자동 저장 (콘솔로 확인) |
| 3.5 | `routes/GalleryScreen.tsx`: 그리드 + lazy 이미지 + 클릭 확대 + 삭제 | ui-builder | 3.2 | 저장된 퍼즐 모두 보임 |
| 3.6 | perf-auditor 검사 (특히 E: IndexedDB 직접 호출 검출) | perf-auditor | 3.5 | E PASS |

**단계 완료 게이트**: 게임 완료 → 갤러리 진입 시 즉시 노출. 삭제 동작.

---

## 4단계 — 통계 (`/admin/stats`)

**목표**: 세션별 플레이 기록을 IndexedDB에 누적 저장하고 Recharts로 시각화.

| ID | 작업 | 담당 | 의존 | DoD |
|---|---|---|---|---|
| 4.1 | `types/data.ts`에 `SessionRecord` 타입 (id, startedAt, endedAt, completed, score) | data-keeper | 3.6 | 명시적 타입 |
| 4.2 | `db/sessionRepository.ts`: openDB v2(마이그레이션) + getAll/add/getByDateRange | data-keeper | 4.1 | DB 버전 변경 사용자 보고 + 마이그레이션 함수 작성 |
| 4.3 | `engine/GameEngine.ts`: 세션 시작/종료 콜백 추가 | engine-architect | 1.10 | onSessionStart/onSessionEnd 콜백 (저주파) |
| 4.4 | `routes/GameScreen.tsx`에서 세션 콜백 → `sessionRepository.add(...)` | ui-builder | 4.2, 4.3 | 모든 세션 기록 |
| 4.5 | `routes/StatsScreen.tsx`: Recharts (일/주/월 집계, 완료율, 평균 시간) — **lazy import** | ui-builder | 4.2 | 다른 라우트에 Recharts 번들 포함 안 됨 |
| 4.6 | perf-auditor 검사 + 번들 사이즈 체크 (`npm run build` → dist/assets 분리 확인) | perf-auditor | 4.5 | A~H PASS, Recharts 청크 분리 |

**단계 완료 게이트**: 1시간 운영 시뮬 후 stats 화면에 누적 데이터 표시. 메모리 누수 없음.

---

## 작업 단위 분류 기준 (셀프 체크)

새 작업을 받으면 다음 표로 분류:

| 신호 | 담당 에이전트 |
|---|---|
| `src/engine/`, `useGameEngine`, MediaPipe, Canvas, Pinch, 좌표 변환, 상수 추가/변경 | engine-architect |
| `src/routes/`, `src/components/`, Tailwind, Router, 화면 레이아웃 | ui-builder |
| `src/store/`, `src/db/`, 데이터 스키마, persist, 마이그레이션 | data-keeper |
| 검증·감사·원칙 위반 검출 (코드 수정 X) | perf-auditor |
| 부트스트랩, 환경 설정, package.json | (사용자 직접 또는 사용자 승인 후 메인 세션) |

여러 에이전트가 협력해야 하는 작업(예: 2.1~2.5처럼 store + engine + UI 동시)은 위 표에 따라 **순차 호출**한다. 한 에이전트가 다른 도메인을 침범하지 않는다.

---

## 의존성 그래프 (요약)

```
0. 부트스트랩
└── 1. 메인 게임
    ├── 1.1 엔진 토대 → 1.2 카메라/핸드 → 1.3 Pinch → 1.4 SM/렌더
    │                                                  ↓
    │                                              1.5 SELECTING
    │                                                  ↓
    │                                              1.6 캡쳐+셔플
    │                                                  ↓
    │                                              1.7 SOLVING
    │                                                  ↓
    │                                              1.8 COMPLETE
    │                                                  ↓
    │                                              1.9 UI
    │                                                  ↓
    │                                              1.10 마감
    ├── 2. 설정 (1단계 완료 후)
    ├── 3. 갤러리 (2단계 완료 후 — settings에 갤러리 항목 가능)
    └── 4. 통계 (3단계 완료 후 — DB 기반 누적)
```

**원칙**: 단계 점프 금지. 1단계가 끝나기 전에 3단계 코드를 작성하지 않는다. 같은 단계 안에서는 의존성을 따른다.

---

## 진행 상황 추적

각 작업 완료 시 이 문서의 해당 행을 체크 (`☐` → `☑`)할 수도 있고, 별도 진행표를 두어도 된다. 사용자 선호에 따라.

---

## 백로그 — UX/UI 개선 (단계 5+ / 우선순위 미확정)

1단계 메인 게임 완성 + 사운드·플래시·풀스크린·에러 오버레이까지 적용된 상태에서, 다음 사용자 피드백 사이클에 검토할 항목들. 모두 2~4단계와 직교 — 어느 시점에 끼워 넣어도 됨.

### 중기 (1~2단계 안정화 직후 권장)

| ID | 항목 | 영향 | 비고 |
|---|---|---|---|
| 5.1 | **튜토리얼 오버레이** — 첫 IDLE 진입 또는 N분 무동작 후 손 모양 일러스트·화살표로 양손 핀치 동작 시연 | 키오스크 통과형 사용자에게 결정적. 첫 시도 성공률 ↑ | 정적 SVG + opacity 페이드면 충분. SPEC §11과 연계 |
| 5.2 | **COMPLETE 보상 강화** — `durationMs` 표시, 별/파티클 애니메이션, "잘했어요!" 문구, 다시 시작 카운트다운 | 다시 하고 싶게 만드는 후크 | Canvas 파티클은 60fps 예산 안에서 — perf-auditor와 함께 검토 |
| 5.3 | **잘못 캡쳐 취소 토스트** — SELECTING에서 인식 끊겨 IDLE 복귀할 때 "취소됨" 알림 1~1.5초 | 사용자가 "왜 사각형이 없어졌지?" 헤매지 않음 | 작은 React 토스트 컴포넌트 |
| 5.4 | **SOLVING 정보 정리** — 잠긴 조각의 격자선 숨김, 빈 자리 격자만 강조 | 시각 밀도 ↓, 남은 작업이 한눈에 | renderer에서 잠긴 셀 마스킹 |

### 장기 (2~4단계 진행 중 또는 직후)

| ID | 항목 | 단계 매핑 | 비고 |
|---|---|---|---|
| 6.1 | **난이도 선택 UI** — grid 3/4/5 슬라이더 (SPEC §4.2 명시) | 2단계 settings | EngineSettings에 이미 grid 필드 있음 |
| 6.2 | **갤러리 다시 보기 / 공유** — 완성 작품 확대, 다운로드, QR | 3단계 | puzzleRepository와 연계 |
| 6.3 | **베스트 기록 / 리더보드** — 일·주·월 평균 시간, 완성률 | 4단계 stats | sessionRepository와 연계, Recharts |
| 6.4 | **회전 모드 / 시간 제한 모드** — 같은 메커닉 변주 | 5단계+ | Piece에 rotation 필드 추가 필요 |
| 6.5 | **접근성 옵션** — 색약 모드(현재 주황/보라는 청·황 색약자엔 약함), 글자 크기 슬라이더 | 2단계 settings 확장 | SPEC §10 일부 명시 |
| 6.6 | **다국어** — 키오스크 설치 위치별 ko/en/ja/zh | 5단계+ | i18n 라이브러리(또는 자체 dict) 필요 — 사용자 승인 후 도입 |
| 6.7 | **무인 운영 자동 복구** — 카메라 끊김/MediaPipe 실패 시 자동 재초기화, 원격 헬스체크 | 5단계+ | GameEngine.start의 재시도 로직 + 외부 endpoint |
| 6.8 | **양손 색 일관성 확장** — 스켈레톤도 손 색으로 옅게 (현재 흰색 고정) | 작은 변경 | renderer의 drawSkeleton에 color 매개변수 |

### 우선순위 결정 가이드

- **5.1 튜토리얼**은 무인 운영의 핵심. 키오스크 베타 테스트 첫 단계에서 가장 큰 효과.
- **5.2 COMPLETE 보상**은 "재플레이율"의 핵심.
- **6.1 난이도**는 2단계 settings 만들 때 자연스럽게 함께.
- **6.5 접근성**은 키오스크 공공 환경 의무인 경우 빠른 우선순위 상승 가능.
- **6.7 자동 복구**는 실제 매장 운영 시점에 합치는 게 정상.
