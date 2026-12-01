---
paths:
  - "design/**"
  - "src/components/**"
  - "src/pages/**"
  - "src/styles/**"
  - "src/index.css"
  - "tailwind.config.*"
  - "DESIGN.md"
  - "PRODUCT.md"
---

# 디자인 작업 규칙

## 1. 시안 → 선택 → 구현
- 적용: 새 화면, 새 컴포넌트, 시각 방향이 바뀌는 변경(톤, 레이아웃 구조, 인터랙션 방식)
- 제외: 확정 DESIGN.md를 그대로 따르는 구현, 문구/간격 미세 조정, 버그 수정, 내 기록과 하단 탭(선택 1과 DESIGN.md로 구현 후 스크린샷 확인)
- 적용 여부가 애매하면 한 줄로 물어본다
- 사용자 선택 4회: 선택 1 방향 3안 / 선택 2 기록 카드(선호 선택 + 기록 입력) / 선택 3 결과 시각화 / 선택 4 취향 카드(P2)
- 절차
  1. `design/mockups/<주제>/`에 단독 HTML 2~3개(방향은 3개) + 비교용 `index.html`
  2. 실제 제품명, 실제 이미지(`design/mockups/assets/`의 WebP), 390px 기준. 구조나 접근이 뚜렷이 달라야 한다 (색만 바꾼 변형 금지)
  3. 시안별 의도와 장단점 2~3줄, 추천안 1개, 390x844 스크린샷
  4. 사용자가 선택할 때까지 구현하지 않고, 대신 고르지 않는다. 기다리는 동안 화면과 무관한 작업을 한다. 기한을 넘기면 일정 영향을 즉시 알린다
  5. 선택 결과를 decisions.md에 기록하고 루트 DESIGN.md에 반영한 뒤 구현한다
- 휴대폰 확인: 배포 주소의 `/mockups/` 또는 같은 Wi-Fi의 dev 서버. 어두운 곳에서 밝기를 낮추고 비교하도록 안내

## 2. 디자인 스킬
| 용도 | 스킬 |
|---|---|
| 방향 3안 제작 | 방향마다 다른 스킬 + 서브에이전트: A `/hallmark`, B `/design-taste-frontend`, C `/impeccable` |
| 컴포넌트 시안 (선택 2~4) | `/impeccable` 또는 `/hallmark` (확정 DESIGN.md를 입력으로) |
| 시안 검수 | `/impeccable critique` + `/hallmark audit <경로>` |
| 구현 | DESIGN.md 기준 + `frontend-design`(자동 적용). impeccable 훅이 Edit, Write 후 자동 검출 (settings.local.json) |
| 마감 검수 | `/impeccable audit`, `/impeccable polish`, `/hallmark audit`, design-taste-frontend gate(390px) |
| 화면 문구 | `/humanize-korean` |

- 우선순위: 확정 DESIGN.md > CLAUDE.md 4장과 이 파일 > 스킬 기본값(문서 위치, 테마, 자체 질문 절차)
- hallmark는 기존 디자인에 쓸 때 이름을 직접 불러야 동작한다(`/hallmark audit <경로>`). 전역 설치(`~/.claude/skills`)이므로 다른 기기에서는 설치 확인
- frontend-design은 `.claude/skills/`에 설치된 프로젝트 스킬을 쓴다. 같은 이름의 플러그인은 중복 로드를 막기 위해 비활성
- design-taste-frontend 제약: 390px 모바일만(1440 지적은 waiver에 사유 기록), 스톡 사진 금지(자사 이미지만), 페이지마다 히어로 연출 금지(연출 포인트 4곳만)
- 방향 3안 비교 기간에는 루트에 DESIGN.md를 두지 않는다 (스킬이 확정 시스템으로 오인)
- 스킬이 새 문서(PRODUCT.md 외)를 만들려 하면 먼저 확인받는다

## 3. 구현 품질 기준
- 색, 글꼴, 간격, 반경, 모션은 DESIGN.md 토큰만 사용. CSS 변수와 Tailwind 테마에 연결하고 임의 값은 쓰지 않는다
- 톤은 OS 설정과 무관하게 기본 다크, 사용자가 수동으로 라이트 전환 (선택은 기기에 저장, 12/1 선택 1)
- 타이포: 큰 한글 헤드라인, 위계는 크기와 굵기 2~3단계
- 자간 넓은 영문 대문자 라벨은 브랜드 요소가 필요한 한두 곳(산지, 제품 번호 등)만. 섹션 제목마다 붙는 eyebrow 라벨로 반복하지 않는다 (hallmark 검수에서는 예외로 기록)
- 모바일 우선(360~430px), 한 손 조작, 터치 영역 44px 이상, 입력 글자 16px 이상
- 한 화면에 한 가지 행동, 주요 버튼은 하단 고정
- 어두운 식당 조명 기준: 본문 대비 4.5:1 이상, 눈부심이 적은 배경
- 이미지: 누끼 병 이미지 우선, WebP, 장당 200KB 이하, 크기 지정으로 레이아웃 밀림 방지
- 로딩, 빈 상태, 오류, 저장 중, 오프라인, 결과 잠금 상태까지 디자인한다
- 데스크톱: 본문 폭 제한과 가운데 배치만
- UI 변경 후 Playwright MCP로 390x844 화면을 확인하고 보고한다

## 4. anti-AI-slop (시안과 구현 모두 통과)
- 피할 것: 기본 Tailwind 색, 보라/파랑 그라데이션, 과한 그림자, 둥근 카드의 반복, 이모지 아이콘, UI 키트 느낌, 가운데 정렬 일색, 의미 없는 배지와 아이콘, 모든 요소에 같은 등장 애니메이션, shimmer, glow 테두리, 숫자 카운트업
- 흔한 서체 조합 금지: Pretendard 단독 + 영문 Inter, Noto Sans KR 단독
- 문구: 습니다체 안내문의 기계적 반복, "~해보세요!" 남발, 번역투 금지
- 확인할 것
  - 다른 브랜드 로고를 붙여도 어색하지 않다면 실패로 본다
  - 실제 제품명, 실제 이미지, 실제 문구로 채웠는가
  - 스킬 검수 지적은 수정하거나 수용 사유를 남긴다

## 5. 모션
- 연출 포인트 4곳: 입장, 선호 선택 피드백, 결과 공개, 취향 카드
- 그 외는 150~300ms의 절제된 전환, `prefers-reduced-motion` 존중
- CSS transition, keyframes 우선. Motion 라이브러리는 필요가 확인될 때만 1개 도입(이유를 decisions.md에 기록)
- 외부 컴포넌트는 소스를 복사해 `src/components/motion/`에 두고 토큰에 맞게 고친다. GSAP, Three.js 등 무거운 의존성 금지, 라이선스 확인, 보급형 안드로이드에서 끊김 없어야 함
