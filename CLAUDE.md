# CLAUDE.md

이 파일은 Claude Code가 이 프로젝트에서 작업할 때 항상 참조하는 가이드다. 새 기능 추가, 버그 수정, 리팩토링 어느 작업이든 시작 전에 이 문서를 따른다.

**참조 문서**:
- [.claude/docs/PROJECT_SPEC.md](.claude/docs/PROJECT_SPEC.md) — 상세 요구사항·시나리오·튜닝 상수 기본값
- [.claude/docs/ROADMAP.md](.claude/docs/ROADMAP.md) — 단계별 작업 분해·담당 에이전트·완료 기준(DoD). **새 작업 시작 시 이 문서에서 현재 위치를 확인한다.**

이 파일은 작업 방식과 아키텍처 원칙에 집중한다.

## 프로젝트 한 줄

웹캠 + 핸드 트래킹 기반 직소 퍼즐. 양손 핀치로 화면 영역을 캡쳐해 9조각 퍼즐을 만들고, 손으로 다시 맞춘다. 키오스크 환경 무인 운영. 4화면(게임/설정/갤러리/통계) 구조.

**최우선 가치**: 직접 조작감. 손가락 ↔ 화면 지연 50ms 초과 절대 금지. 60fps 유지.

## 단계별 구현 (지금 어디인지 항상 인식)

| 단계 | 범위 |
|---|---|
| **1단계** | 메인 게임 (`/game`) + 4화면 폴더 골격 + 키오스크 가드 |
| **2단계** | 설정 화면 (`/admin/settings`) + Zustand persist |
| **3단계** | 갤러리 (`/admin/gallery`) + IndexedDB puzzleRepository |
| **4단계** | 통계 대시보드 (`/admin/stats`) + Recharts + sessionRepository |

작업 지시가 어느 단계인지 모호하면 **반드시 사용자에게 묻는다**. 임의로 미래 단계 코드를 만들지 않는다.

## 기술 스택 (확정, 임의 변경 금지)

Vite 8 + React 19 + TypeScript 6(strict) / Tailwind CSS V4 (`@tailwindcss/vite`) / React Router v7 (`createBrowserRouter`) / Zustand 5(persist) / idb 8 / MediaPipe Hands(CDN, 버전 고정) / Canvas 2D / Recharts(4단계만)

새 라이브러리 추가가 필요하면 멈추고 사용자에게 제안한다.

## 폴더 책임 경계 (위반 금지)

| 폴더 | 역할 | 금지 |
|---|---|---|
| `engine/` | 순수 TypeScript 게임 엔진 | React/Zustand/Router import, store 참조 |
| `routes/` | 라우터에 등록되는 화면 | 다른 곳에서 import |
| `components/` | 여러 화면 재사용 UI | 한 화면 전용 UI 포함 |
| `store/` | Zustand 전역 상태 | engine에서 참조 |
| `db/` | IndexedDB Repository | 외부에서 idb 직접 호출 |
| `hooks/` | React 의존 로직 | 순수 함수 포함 |
| `types/` | 전역 타입, 외부 라이브러리 d.ts | — |

새 코드를 어디 둘지 애매하면 멈추고 사용자에게 묻는다.

## 4가지 핵심 아키텍처 원칙

### 원칙 1 — Engine은 React를 모른다
`src/engine/`의 어떤 파일도 React/Zustand/Router를 import하지 않는다.

**왜**: 매 프레임 갱신되는 손 좌표·조각 위치를 React state로 관리하면 60fps 리렌더링이 폭발한다. Engine이 Canvas에 직접 그리고, React는 저주파 이벤트만 받는다.

**검증**: `grep -r "from 'react'" src/engine/` 결과가 비어 있어야 한다.

**외부와는 콜백으로만**:
```typescript
interface GameEngineCallbacks {
  onPhaseChange: (phase: Phase) => void;
  onScoreChange: (score: number) => void;
  onComplete: (result: CompletionResult) => void;
  onError: (error: EngineError) => void;
}
```

### 원칙 2 — 고/저주파 업데이트 분리
| 데이터 | 빈도 | 처리 |
|---|---|---|
| 손 좌표·조각 위치·시각효과 | 60fps | Engine이 Canvas에 직접 그림 |
| Phase·점수·완료 | 세션당 5~10회 | 콜백 → React state |
| 설정값 | 사용자 입력 시 | Zustand → `engine.updateSettings()` |

새 콜백 추가 시 호출 빈도를 먼저 따져본다.

### 원칙 3 — TypeScript Strict
`tsconfig.json`에 `strict`, `noImplicitAny`, `strictNullChecks`, `strictFunctionTypes`, `noUnusedLocals`, `noUnusedParameters` 모두 활성. `any` 금지(불가피 시 `// any-allowed: <이유>`). 외부 라이브러리 타입 부족 시 `src/types/*.d.ts`에 선언. 새 데이터 구조는 타입부터 정의.

### 원칙 4 — 모든 매직 넘버는 `engine/constants.ts`
임계값·시간·거리·색상·해상도 모두 상수로 추출. 본문에 숫자 직접 박지 않는다. 2단계에서 Zustand store 초기값으로 import되므로 단순 export 형태 유지.

## 핵심 도메인 지식 (상세는 SPEC §3 참조)

### State Machine (5단계 고정)
```
IDLE → SELECTING → TRANSITION → SOLVING → COMPLETE → (SELECTING)
```
새 phase 임의 추가 금지.

### Pinch 검출 — 3단 필터 필수
1. **정규화**: `pinch_distance / palm_size`. palm_size = landmark[0]↔[9]
2. **히스테리시스**: `PINCH_ON=0.65` 진입, `PINCH_OFF=0.95` 해제 (데드존이 깜빡임 방지)
3. **해제 디바운스**: 3프레임 연속 해제 상태여야 확정

셋 중 하나라도 빠지면 캡쳐 오발동 또는 조각 놓침.

### 좌우 반전 — 3지점 동시 보정
| 위치 | 처리 |
|---|---|
| video 표시 | CSS `transform: scaleX(-1)` |
| 손 좌표 | `(1 - x) * canvasWidth` |
| 캡쳐 픽셀 | 캔버스 `scale(-1, 1)` + source x = `videoWidth - rect.x - rect.w` |

세 곳 동기화가 깨지면 손과 조각이 따로 논다.

### 셔플 검증
```typescript
do { order = fisherYatesShuffle([...Array(n).keys()]); }
while (order.some((v, i) => v === i));
```
do-while 검증 생략하면 일부 조각 제자리 시작.

### 양손 독립 추적
각 조각에 `grabbedBy: 0 | 1 | -1`. 같은 조각 경합은 "먼저 잡은 손 우선".

## React ↔ Engine 연결

`src/hooks/useGameEngine.ts`에서 GameEngine 인스턴스를 effect에서 생성, 콜백으로 React state 업데이트, cleanup에서 `engine.dispose()` 호출(MediaPipe Camera·video stream·rAF 모두 정리). StrictMode에서 effect 2회 실행 대비.

## 데이터 저장 정책

| 데이터 | 저장소 | 단계 |
|---|---|---|
| 설정값 | localStorage (Zustand persist) | 2 |
| 완성 퍼즐 이미지(Blob) | IndexedDB | 3 |
| 플레이 기록(시계열) | IndexedDB | 4 |
| 현재 세션 | React state (휘발) | 1 |

localStorage는 5MB+동기 API. 이미지/시계열은 반드시 IndexedDB. IndexedDB 접근은 항상 `src/db/` Repository 통해.

## 서브 에이전트 사용 가이드

작업 영역에 따라 자동 호출되는 도메인별 전문 에이전트가 있다 ([.claude/agents/](.claude/agents/)).

| 에이전트 | 호출 시점 | 책임 영역 |
|---|---|---|
| **engine-architect** | `src/engine/`, `src/hooks/useGameEngine.ts` 수정 / MediaPipe·Canvas·Pinch·State Machine·좌표 변환 | 60fps 엔진, 좌우 반전 3지점, constants.ts 단독 소유 |
| **ui-builder** | `src/routes/`, `src/components/` 수정 / 4화면 구현 / Tailwind·Router | React UI, 라우터, 화면 레이아웃 |
| **data-keeper** | `src/store/`, `src/db/` 수정 / 스키마 / persist / 마이그레이션 | Zustand store, IndexedDB Repository, 데이터 타입 |
| **perf-auditor** | 위 3개 작업 후 자동 / 작업 완료 보고 직전 필수 | read-only 감사 (원칙 위반·매직 넘버·any·경계 위반 검출) |

**호출 흐름 예시**: "설정 화면에 핀치 임계값 슬라이더 추가" →
1. `engine-architect`가 `constants.ts`의 PINCH_ON/OFF 확인
2. `data-keeper`가 store에 새 필드 + persist 마이그레이션 추가
3. `ui-builder`가 슬라이더 UI 작성
4. `perf-auditor`가 매직 넘버/경계 위반 검사

**경계가 모호한 경우 사용자에게 묻는다.** 한 에이전트가 다른 도메인을 침범하지 않는다.

## 코딩 컨벤션

스페이스 2칸·세미콜론·작은따옴표 / PascalCase(컴포넌트·클래스), camelCase(`use` 훅), SCREAMING_SNAKE_CASE(상수) / 외부 노출 함수·클래스·타입은 JSDoc + 명시적 타입 / 직관에 반하는 코드(좌우 반전·히스테리시스)는 주석으로 이유 명시 / 함수형 컴포넌트만 / 임포트 순서: 외부 → `@/` → 상대 → `import type` / 파일 끝 빈 줄.

## 함정 Top 7 (반복 위반)

1. **Engine에서 React state 사용** — 매 프레임 setState로 60fps 무너짐
2. **좌우 반전 3지점 중 하나 누락** — 손과 조각이 따로 논다
3. **핀치 임계값 하나로 처리** — 깜빡임 발생, 진입/해제 두 값+디바운스 필수
4. **MediaPipe `@latest` 또는 `locateFile` 누락** — wasm 로드 실패 / 마이너 버전 깨짐
5. **`useEffect` cleanup 누락** — 카메라·rAF·stream 정리 안 돼 핫 리로드 시 카메라 안 꺼짐
6. **IndexedDB 직접 호출** — Repository 우회. `src/db/`만 통해야 함
7. **단계 무시하고 미래 화면 코드 작성** — 1단계 작업 중 갤러리 로직 만들지 말 것

(나머지 함정 8개는 SPEC §10 참조)

## 성능 예산

60fps, 메인 루프 16ms 이내. MediaPipe 추론이 가장 무거우므로 그 외는 가볍게. React 리렌더는 메인 게임 중 5회 미만(phase 5 + 점수 변동 ~9). 매 프레임 객체 할당 금지. 상세는 [SPEC §10](.claude/docs/PROJECT_SPEC.md).

## 수동 테스트 핵심 5가지

새 기능 추가 후 항상 확인 (전체 12가지는 SPEC §11):
1. 핀치 진입/해제 깜빡임 없음
2. 캡쳐 이미지가 사용자가 본 그대로(좌우 반전 보정 검증)
3. 9조각 모두 셔플 + 양손 동시 다른 조각 이동
4. 정답 위치 스냅 + COMPLETE 전환 + 새 게임 사이클
5. React DevTools에서 GameScreen 리렌더 5회 미만

## 작업 진행 방식

- **단계 확인 먼저** — 모호하면 묻는다 (1~4)
- **점진적 진행** — 가장 작게 동작하는 버전부터, 매 단계 브라우저 확인
- **막히면 멈춤** — 좌우 반전·핀치·상태 전환 미묘한 부분에서 의도와 다르면 더 쌓지 말고 보고
- **추측 금지** — MediaPipe·React 동작 헷갈리면 공식 문서 또는 사용자 검증
- **타입 우선** — 새 데이터 구조는 타입부터 정의
- **레이어 분리 유지** — 책임 경계 흐려지면 멈추고 리팩토링 제안

## 작업 보고 형식

각 작업 완료 시:
1. **무엇을 만들었는지** (파일 목록 + 핵심 변경)
2. **어떻게 테스트했는지** (브라우저 확인, 에러 메시지)
3. **발견한 이슈/결정사항** (예상 못한 동작, 추가 결정 필요 항목)
4. **다음 단계 제안** (사용자 승인 요청)
