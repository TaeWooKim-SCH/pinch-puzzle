# 핸드 트래킹 직소 퍼즐 기획서

## 1. 개요

### 1.1 제품 한 줄 설명
사용자가 양손 핀치 제스처로 자신이 보고 있는 웹캠 영상의 일부를 직접 "잘라내어" 퍼즐로 만들고, 양손으로 조각을 옮겨 다시 맞추는 인터랙티브 작품.

### 1.2 사용 환경
- **배포 형태**: 전시/키오스크 (무인 운영)
- **하드웨어**: PC + 웹캠 (정면 또는 약간 위쪽 각도)
- **사용자**: 일반 관람객, 사전 학습 없이 즉시 사용
- **세션 길이**: 1~3분 (캡쳐 → 맞추기 → 완성)
- **연속 사용**: 사용자가 떠나면 자연스럽게 IDLE 복귀, 다음 사용자 받을 준비

### 1.3 핵심 가치
**직접 조작감(direct manipulation)**. 손가락 움직임과 화면 반응 사이 지연이 50ms를 넘으면 안 됨. 이 한 가지가 흐려지면 작품 전체가 실패다.

## 2. 시나리오

### 2.1 일반 사용자 시나리오 (Happy Path)

1. 관람객이 화면 앞에 선다. 웹캠 영상이 거울처럼 자신을 비춘다.
2. 화면 안내: "양손을 들어 엄지+검지를 모으세요"
3. 양손을 들고 엄지+검지를 핀치한다. 손 위치에 흰 원 두 개가 표시된다.
4. 양손이 모두 핀치되는 순간, 두 핀치 지점을 대각선 모서리로 하는 파란 점선 직사각형이 나타난다.
5. 손을 벌렸다/모았다 하면 직사각형도 따라 움직인다. 원하는 영역을 잡았다고 판단되면 한 손의 핀치를 푼다.
6. 그 순간 직사각형 영역이 캡쳐되고, 0.7초 동안 9개 조각이 영역 내부에서 서로 자리를 바꾸는 애니메이션이 재생된다.
7. 화면 안내: "조각을 잡아 제자리로 옮기세요". 정답 위치는 옅은 흰 격자로 표시된다.
8. 양손으로 조각을 핀치하여 잡고, 원래 자리 근처로 옮긴다. 정답 위치 40px 이내에서 손을 떼면 조각이 자동으로 스냅되어 잠긴다(초록 테두리).
9. 9조각 모두 맞추면 전체 외곽선이 초록색으로 깜빡인다.
10. 2초 후 화면 안내가 다시 "양손을 들어 엄지+검지를 모으세요"로 돌아간다. 새 게임 가능.

### 2.2 비정상 시나리오

| 상황 | 시스템 동작 |
|---|---|
| 손이 한 쪽만 인식됨 | SELECTING 진입 불가, IDLE 유지 |
| 캡쳐 영역이 너무 작음 (80x80 미만) | 캡쳐 무시, IDLE로 복귀 |
| 사용자가 중간에 떠남 (손 미인식 30초) | IDLE로 자동 복귀 (1단계는 단순 복귀, 추후 attract loop) |
| 카메라 권한 거부 | 명확한 안내 메시지 + 다시 시도 버튼 |
| MediaPipe 로드 실패 | 에러 메시지 + 새로고침 안내 |
| 캡쳐 중 한 손이 화면 밖으로 나감 | 안전하게 SELECTING 취소, IDLE 복귀 |

### 2.3 관리자 시나리오

- 화면 우상단 16x16 픽셀의 보이지 않는 영역을 4번 연속 클릭하면 관리자 메뉴(`/admin/settings`)로 진입
- 일반 사용자는 이 진입점의 존재를 모름
- F11로 풀스크린 토글 (개발 편의용)
- 우클릭 컨텍스트 메뉴 비활성화

## 3. 게임 로직 상세

### 3.1 상태 머신 (5단계)

```
       ┌─────────────────────────────────────┐
       ↓                                     │
    [IDLE]                                   │
       │ 양손 핀치 감지                       │
       ↓                                     │
   [SELECTING] ──── 한손 핀치 해제 ────→ [TRANSITION]
       │                                     │
       │ 양손 미인식                          │ 0.7초 후
       └──→ [IDLE]                           ↓
                                          [SOLVING]
                                             │
                                             │ 모든 조각 locked
                                             ↓
                                          [COMPLETE]
                                             │
                                             │ 2초 후 + 양손 핀치
                                             ↓
                                          [SELECTING]
```

각 phase별 상세:

#### IDLE
- 웹캠 영상만 표시
- 손이 인식되면 손 위치에 흰 원 표시
- 핀치 상태가 되면 흰 원이 색상 원(좌:주황, 우:보라)으로 변경
- **전환 조건**: 양손이 모두 인식되고 둘 다 핀치 상태 → SELECTING

#### SELECTING
- 두 핀치 지점을 대각선 모서리로 하는 파란 점선 직사각형(2px) 실시간 표시
- 네 모서리에 8x8 파란 사각형 마커
- 직사각형 내부는 옅은 파란색 반투명 채움(rgba(55,138,221,0.12))
- **전환 조건 1**: 한 손이라도 핀치 해제 + 직사각형 크기 ≥ 80x80 → TRANSITION (캡쳐 확정)
- **전환 조건 2**: 한 손이라도 핀치 해제 + 직사각형 크기 < 80x80 → IDLE (캡쳐 취소)
- **전환 조건 3**: 한 손이라도 인식 안 됨 → IDLE (캡쳐 취소)

#### TRANSITION
- 캡쳐된 이미지를 9개 조각으로 분할
- Fisher-Yates 셔플 적용 (어떤 조각도 제자리에 있으면 안 됨, do-while로 검증)
- 0.7초 동안 cubic ease-out으로 조각들이 셔플된 위치로 이동하는 애니메이션
- 이 phase 동안 사용자 입력 무시
- **전환 조건**: 애니메이션 완료 → SOLVING

#### SOLVING
- 캡쳐 영역 내부에 9조각이 셔플된 상태로 배치
- 정답 위치를 옅은 흰색(rgba(255,255,255,0.25)) 격자선으로 표시
- 손 커서가 조각 중심에서 조각 크기의 70% 반경 이내에서 핀치하면 가장 가까운 조각을 잡음
- 잡은 조각은 손 좌표를 따라 이동, 흰색 굵은 테두리(3px)
- 핀치 해제 시 정답 위치와 거리 ≤ 40px이면 자동 스냅, 초록 테두리(2px)로 잠금
- 잠긴 조각은 더 이상 잡을 수 없음
- 양손이 동시에 서로 다른 조각 이동 가능
- 같은 조각을 두 손이 잡으려 하면 "먼저 잡은 손 우선"
- **전환 조건**: 9조각 모두 locked → COMPLETE

#### COMPLETE
- 전체 외곽선이 초록색으로 깜빡임 (sin 함수 기반, 약 0.3초 주기)
- 점수 표시: 9 / 9
- **전환 조건**: 2초 경과 + 양손 인식 + 양손 핀치 → SELECTING (새 게임)

### 3.2 Pinch 검출 알고리즘

핀치는 다음 3단계를 **모두** 통과해야 안정적이다.

#### 1단계: 정규화
```
palm_size = distance(landmark[0], landmark[9])  // 손목 ↔ 중지 MCP
pinch_distance = distance(landmark[4], landmark[8])  // 엄지 끝 ↔ 검지 끝
normalized = pinch_distance / palm_size
```

손바닥 크기로 정규화함으로써 카메라와의 거리에 무관한 일관된 임계값 사용 가능. 카메라 가까이 갈수록 모든 거리값이 커지는 효과 상쇄.

#### 2단계: 히스테리시스
임계값을 두 개로 분리:
- `PINCH_ON = 0.65`: 이 값 미만이면 핀치 진입
- `PINCH_OFF = 0.95`: 이 값 초과면 핀치 해제

단일 임계값 사용 시 임계값 근처에서 1프레임마다 진입/해제가 반복되는 깜빡임 발생. 두 값 사이의 "데드존"이 안정성을 만든다.

#### 3단계: 해제 디바운스
핀치 해제 조건이 충족돼도 즉시 해제하지 않고 `RELEASE_FRAMES = 3` 프레임 연속 해제 상태일 때만 확정. MediaPipe가 가끔 1프레임 인식을 놓치는 경우 캡쳐가 의도치 않게 발동되는 것을 방지.

### 3.3 좌우 반전(Mirror) 처리

사용자 직관성을 위해 video는 거울처럼 보이게 표시한다. 그러나 video 엘리먼트의 픽셀 자체는 반전되지 않은 상태다. 이 비대칭 때문에 세 곳에서 동시에 보정이 필요하다:

| 위치 | 처리 방법 |
|---|---|
| **video 표시** | CSS `transform: scaleX(-1)` |
| **손 좌표 변환** | MediaPipe 정규화 x값을 `(1 - x) * canvasWidth`로 뒤집어 사용 |
| **캡쳐 픽셀 추출** | 캔버스에 그릴 때 `ctx.scale(-1, 1)` 한 번 더 반전, source x는 `videoWidth - rect.x - rect.w`로 보정 |

세 곳 중 하나라도 빠지면 손과 조각이 따로 놀거나, 캡쳐된 이미지가 거울 반전된 채로 저장된다.

### 3.4 조각 셔플 알고리즘

```
do:
  order = fisherYatesShuffle([0, 1, 2, ..., n-1])
while any(order[i] == i for all i)
```

검증을 생략하면 운 나쁘게 일부 조각이 처음부터 제자리에 있는 상태로 시작될 수 있다. 사용자 체감 품질에 직결되므로 필수.

### 3.5 양손 독립 추적

각 조각은 `grabbedBy` 필드를 가진다: `0` (왼손), `1` (오른손), `-1` (아무도 안 잡음).

규칙:
- 이미 `grabbedBy >= 0`인 조각은 다른 손이 잡을 수 없음
- `locked = true`인 조각은 어느 손도 잡을 수 없음
- 핀치 해제 순간 정답 위치와의 거리를 체크하여 스냅 또는 그 자리에 드롭

## 4. 화면 구성

### 4.1 메인 게임 화면 (`/game`) — 1단계 구현

```
┌─────────────────────────────────────────────────┐
│ [PHASE_BADGE] 안내 메시지                        │  ← 상단 상태바
├─────────────────────────────────────────────────┤
│                                                 │
│                                                 │
│            웹캠 영상 (좌우 반전)                  │
│            + 손 커서                            │
│            + 캡쳐 사각형 또는 조각                │
│                                                 │
│                                                 │
├─────────────────────────────────────────────────┤
│ 🧩 맞춘 조각: 0 / 9          [처음부터 ↻]       │  ← 하단 컨트롤
└─────────────────────────────────────────────────┘
```

**Phase별 안내 메시지**:
- IDLE: "양손을 들어 엄지+검지를 모으세요"
- SELECTING: "대각선으로 영역을 그리세요. 손을 떼면 캡쳐됩니다"
- TRANSITION: "캡쳐 중..."
- SOLVING: "조각을 잡아 제자리로 옮기세요"
- COMPLETE: "완성! 다시 양손을 들면 새 게임"

**Phase Badge 색상**:
- IDLE: 회색
- SELECTING, SOLVING: 파란색 (info)
- TRANSITION: 노란색 (warning)
- COMPLETE: 초록색 (success)

**캔버스 비율**: 4:3, 해상도 640x480, max-width 960px, 다크 테마

### 4.2 설정 화면 (`/admin/settings`) — 2단계 구현

조정 가능 항목:
- **인식 감도**: PINCH_ON (0.4 ~ 0.9 슬라이더)
- **해제 임계값**: PINCH_OFF (0.7 ~ 1.2 슬라이더, PINCH_ON보다 항상 큼)
- **해제 디바운스 프레임**: RELEASE_FRAMES (1 ~ 10 정수)
- **분할 개수**: 3x3 / 4x4 / 5x5 / 랜덤 (3x3 ~ 5x5)
- **스냅 거리**: SNAP_DIST (20 ~ 80 px 슬라이더)
- **최소 캡쳐 크기**: MIN_CAPTURE_SIZE (40 ~ 200 px 슬라이더)
- **효과음 활성화**: 토글
- **자동 IDLE 복귀 시간**: 손 미인식 후 N초 (10 ~ 120 슬라이더)

모든 값은 Zustand store + persist로 localStorage에 자동 저장. 변경 즉시 게임 엔진에 반영.

"기본값 복원" 버튼 제공.

### 4.3 갤러리 화면 (`/admin/gallery`) — 3단계 구현

완성된 퍼즐 작품 목록 표시. IndexedDB에서 조회.

- 그리드 레이아웃 (3~4열)
- 각 썸네일: 완성 이미지 + 완성 일시 + 소요 시간
- 클릭 시 상세 모달: 원본 크기 이미지, 메타데이터, 삭제 버튼
- 페이지네이션 또는 무한 스크롤
- 정렬: 최신순(기본), 소요시간순
- 필터: 날짜 범위, 분할 개수
- "전체 삭제" 버튼 (확인 다이얼로그)

### 4.4 통계 대시보드 (`/admin/stats`) — 4단계 구현

플레이 기록 분석.

**메트릭 카드**:
- 총 완성 횟수
- 총 플레이 시간
- 평균 소요 시간
- 최단/최장 소요 시간

**차트** (Recharts):
- 일별 플레이 횟수 (line chart, 최근 30일)
- 시간대별 분포 (bar chart, 24시간)
- 분할 개수별 평균 소요시간 (bar chart)
- 분할 개수별 완성률 (도넛 차트)

**기간 필터**: 오늘 / 이번 주 / 이번 달 / 전체

## 5. 데이터 모델

### 5.1 설정 (Settings) — localStorage

```typescript
interface Settings {
  // 인식
  pinchOn: number;           // 기본 0.65
  pinchOff: number;          // 기본 0.95
  releaseFrames: number;     // 기본 3
  
  // 퍼즐
  gridMode: 'fixed-3' | 'fixed-4' | 'fixed-5' | 'random';
  snapDist: number;          // 기본 40
  minCaptureSize: number;    // 기본 80
  
  // 환경
  soundEnabled: boolean;     // 기본 true
  autoIdleTimeout: number;   // 기본 30 (초)
}
```

### 5.2 완성한 퍼즐 (Puzzle) — IndexedDB

```typescript
interface PuzzleRecord {
  id: string;                // UUID
  imageBlob: Blob;           // 완성 이미지
  thumbnailBlob: Blob;       // 200x150 썸네일
  gridSize: number;          // 3, 4, 5
  durationMs: number;        // 시작부터 완성까지
  completedAt: number;       // Unix timestamp
}
```

IndexedDB 스토어: `puzzles`, 인덱스: `completedAt`, `gridSize`

### 5.3 플레이 기록 (Session) — IndexedDB

```typescript
interface SessionRecord {
  id: string;
  startedAt: number;         // SELECTING 진입 시각
  completedAt: number | null; // 완성하면 시각, 중도 이탈은 null
  gridSize: number;
  abandoned: boolean;        // 미완성 이탈 여부
}
```

IndexedDB 스토어: `sessions`, 인덱스: `startedAt`, `completedAt`

완성하지 못한 세션도 기록하여 "이탈률" 계산 가능.

## 6. 기술 스택

### 6.1 확정 스택
- **Vite + React 18 + TypeScript** (strict 모드)
- **React Router v6**: 라우팅
- **Zustand**: 전역 상태, persist 미들웨어
- **idb**: IndexedDB Promise 래퍼
- **MediaPipe Hands**: 손 추적 (CDN 로드)
- **Canvas 2D API**: 게임 렌더링
- **Recharts**: 차트 (4단계에서 도입)

### 6.2 의존성 (정확한 버전 고정)

```html
<!-- index.html -->
<script src="https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/hands.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@mediapipe/camera_utils@0.3.1675466862/camera_utils.js"></script>
```

```json
// package.json (주요)
{
  "react": "^18.2.0",
  "react-dom": "^18.2.0",
  "react-router-dom": "^6.20.0",
  "zustand": "^4.4.0",
  "idb": "^8.0.0",
  "recharts": "^2.10.0"  // 4단계에서 추가
}
```

### 6.3 빌드/실행
- 개발: `npm run dev` (Vite dev server, 카메라 접근 가능)
- 빌드: `npm run build` → `dist/` 정적 파일
- 미리보기: `npm run preview`
- 키오스크: Chrome `--kiosk --autoplay-policy=no-user-gesture-required` 옵션

### 6.4 카메라 권한
- `file://` 프로토콜에서는 카메라 접근 차단됨
- 반드시 HTTP/HTTPS 서버로 띄울 것
- 키오스크 배포 시에도 로컬 서버 또는 정적 호스팅 필수

## 7. 프로젝트 구조

```
pinch_puzzle/
├── index.html                  # MediaPipe CDN 로드 포함
├── vite.config.ts
├── tsconfig.json               # strict: true
├── package.json
├── CLAUDE.md                   # Claude Code 작업 가이드
├── PROJECT_SPEC.md             # 이 문서
├── README.md                   # 실행/배포 가이드
├── public/
└── src/
    ├── main.tsx                # React 진입점, 라우터
    ├── App.tsx                 # 레이아웃, 키오스크 가드
    ├── routes/
    │   ├── GameScreen.tsx      # 1단계
    │   ├── SettingsScreen.tsx  # 2단계 (1단계에서 placeholder)
    │   ├── GalleryScreen.tsx   # 3단계 (1단계에서 placeholder)
    │   └── StatsScreen.tsx     # 4단계 (1단계에서 placeholder)
    ├── components/
    │   ├── PhaseBadge.tsx
    │   ├── ScoreDisplay.tsx
    │   ├── StartOverlay.tsx
    │   └── ErrorOverlay.tsx
    ├── engine/                 # ★ React를 모르는 순수 TypeScript
    │   ├── GameEngine.ts       # 메인 루프, 외부 콜백
    │   ├── HandTracker.ts      # MediaPipe 래퍼, 핀치 검출
    │   ├── StateMachine.ts     # 5-phase 전환
    │   ├── Puzzle.ts           # 캡쳐, 셔플, 스냅
    │   ├── Renderer.ts         # Canvas 그리기
    │   ├── types.ts            # 엔진 내부 타입
    │   └── constants.ts        # 튜닝 상수
    ├── store/
    │   ├── settingsStore.ts    # Zustand + persist
    │   └── sessionStore.ts     # 휘발성
    ├── db/
    │   ├── schema.ts           # IndexedDB 스키마
    │   ├── puzzleRepository.ts # 3단계 구현
    │   └── statsRepository.ts  # 4단계 구현
    ├── hooks/
    │   ├── useGameEngine.ts    # Engine ↔ React 연결
    │   ├── useKioskGuard.ts    # 관리자 진입 가드
    │   └── useStats.ts         # 4단계
    ├── types/
    │   ├── index.ts            # 전역 도메인 타입
    │   └── mediapipe.d.ts      # MediaPipe 타입 선언
    └── styles/
        └── globals.css
```

## 8. 튜닝 상수 (기본값)

`src/engine/constants.ts`에 모든 매직 넘버를 모은다.

```typescript
// 캔버스
export const CANVAS_W = 640;
export const CANVAS_H = 480;

// 퍼즐
export const DEFAULT_GRID = 3;
export const SNAP_DIST = 40;
export const MIN_CAPTURE_SIZE = 80;

// 핀치 검출
export const PINCH_ON = 0.65;
export const PINCH_OFF = 0.95;
export const RELEASE_FRAMES = 3;

// 애니메이션
export const TRANSITION_DURATION = 700;     // 셔플 애니메이션 (ms)
export const COMPLETE_RESTART_DELAY = 2000; // 완성 후 새 게임 대기 (ms)
export const COMPLETE_FLASH_PERIOD = 300;   // 깜빡임 주기 (ms)

// 키오스크
export const ADMIN_CLICK_COUNT = 4;
export const ADMIN_CLICK_TIMEOUT = 2000;    // 클릭 간 최대 간격 (ms)
export const ADMIN_HOTSPOT_SIZE = 16;       // 우상단 핫스팟 크기 (px)

// MediaPipe
export const MEDIAPIPE_VERSION = '0.4.1675469240';
export const MAX_HANDS = 2;
export const MIN_DETECTION_CONFIDENCE = 0.6;
export const MIN_TRACKING_CONFIDENCE = 0.6;
export const MODEL_COMPLEXITY = 1;          // 0 (빠름) ~ 1 (정확)

// UI 색상 (RGB 또는 hex)
export const COLOR_HAND_LEFT = 'rgba(216,90,48,0.75)';   // 주황
export const COLOR_HAND_RIGHT = 'rgba(127,119,221,0.75)'; // 보라
export const COLOR_HAND_IDLE = 'rgba(255,255,255,0.4)';   // 흰색 (미핀치)
export const COLOR_CAPTURE_RECT = '#378ADD';              // 파랑
export const COLOR_LOCKED = '#1D9E75';                    // 초록
```

## 9. 구현 단계와 마일스톤

### 1단계: 메인 게임 (현재 작업 대상)
**목표**: 캡쳐 → 셔플 → 맞추기 → 완성의 핵심 게임 루프 동작.

**산출물**:
- 프로젝트 골격 (4화면 폴더 구조 모두 생성, placeholder 포함)
- React Router + 키오스크 가드
- GameEngine 전체 구현
- GameScreen UI

**완료 기준**:
- 양손 핀치로 캡쳐, 9조각 셔플, 다시 맞추기, 완성 판정까지 동작
- 60fps 유지
- 좌우 반전이 정확히 보정되어 캡쳐 이미지가 사용자가 본 그대로
- 우상단 4연속 클릭으로 `/admin/settings`(placeholder) 진입 가능

### 2단계: 설정 화면
**목표**: 관리자가 인식 감도와 분할 개수를 GUI로 튜닝 가능.

**산출물**:
- Zustand settingsStore (persist)
- SettingsScreen 구현
- Engine이 settings 변경 구독

**완료 기준**:
- 슬라이더 조작 시 즉시 게임에 반영
- 새로고침해도 설정 유지
- 기본값 복원 동작

### 3단계: 갤러리
**목표**: 완성한 작품 저장 및 조회.

**산출물**:
- IndexedDB 스키마 및 puzzleRepository
- 완성 시 자동 저장 로직
- GalleryScreen 구현

**완료 기준**:
- 완성 시 이미지가 IndexedDB에 저장됨
- 갤러리에서 썸네일 목록 표시
- 상세 모달, 삭제 기능 동작

### 4단계: 통계 대시보드
**목표**: 플레이 패턴 분석.

**산출물**:
- sessionRepository (세션 시작/종료 추적)
- StatsScreen + Recharts 차트
- useStats 훅

**완료 기준**:
- 메트릭 카드 정확한 값 표시
- 4가지 차트 동작
- 기간 필터 동작

## 10. 비기능 요구사항

### 10.1 성능
- 메인 루프 60fps 유지 (16.6ms/frame 이내)
- MediaPipe 추론 포함 총 처리 시간 < 30ms/frame
- 캔버스 해상도 640x480 (변경 시 성능 영향 큼)
- 메모리 누수 없음 (1시간 연속 운영 시 메모리 증가 < 50MB)

### 10.2 접근성
- 색상만으로 정보 전달하지 않기 (테두리 두께, 텍스트 라벨 병행)
- 안내 텍스트 폰트 크기 16px 이상
- 다크 테마 (전시 환경 조명 고려)

### 10.3 안정성
- 1시간 연속 운영 시 크래시 없음
- 사용자가 떠나도 메모리 정리됨
- MediaPipe 모델 로드 실패 시 명확한 에러 + 재시도 옵션
- 카메라 권한 거부 시 안내 메시지

### 10.4 보안/프라이버시
- 캡쳐된 이미지는 로컬(IndexedDB)에만 저장
- 외부 서버로 전송 없음 (MediaPipe wasm CDN 로드 제외)
- 갤러리 데이터는 관리자만 접근 가능

## 11. 화면 외 동작

### 11.1 키오스크 모드
- 기본 경로 `/`는 `/game`으로 리다이렉트
- 일반 사용자에게 보이는 네비게이션 없음
- F11 풀스크린, ESC 무효화(키오스크 운영 시)
- 우클릭 컨텍스트 메뉴 비활성화

### 11.2 관리자 진입
- 화면 우상단 16x16 픽셀 영역을 2초 이내에 4번 클릭
- 클릭 카운트는 `ADMIN_CLICK_TIMEOUT` 후 리셋
- 진입 시 `/admin/settings`로 이동

### 11.3 자동 IDLE 복귀
- SELECTING/SOLVING 중 손이 30초 이상 미인식되면 IDLE로 복귀
- SOLVING 중 미완성 이탈은 sessionRepository에 `abandoned: true`로 기록 (4단계)
