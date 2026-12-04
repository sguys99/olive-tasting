---
name: VANAPLACE 시음 노트, 캔들라이트
description: 촛불처럼 한 번에 한 병만 비춘다. 기본 다크, 수동 라이트
colors:
  # 다크 (기본). 키 = CSS 변수 이름 (--bg 등)
  bg: "#1c1d14"
  bg-2: "#25261b"
  ink: "#f9f1e8"
  text: "#e2d8c9"
  muted: "#b3ae92"
  brown: "#bba692"
  dim: "#9b977d"
  hint: "#75725d"
  line: "#3a3b2d"
  line-2: "#6f705d"
  floor: "#4a4733"
  shade: "#0e0f09"
  gold: "#eaaf06"
  warn: "#e8a184"
  sel: "#6f705d"
  # 라이트 (data-theme="light"). light-x가 같은 CSS 변수 --x를 덮어쓴다
  light-bg: "#f9f1e8"
  light-bg-2: "#f0e6d8"
  light-stage: "#ece2d2"
  light-ink: "#2c2d08"
  light-text: "#3b3a1f"
  light-muted: "#5c5a42"
  light-brown: "#6d5e5c"
  light-dim: "#69654f"
  light-hint: "#86816d"
  light-line: "#dcd1bf"
  light-line-2: "#797d58"
  light-floor: "#d8cab2"
  light-shade: "#a4977d"
  light-gold: "#a87700"
  light-warn: "#a3472a"
  light-sel: "#cccfab"
  # 취향 카드 이미지 (5.16). 모드와 무관하게 다크 값 고정, 라이트에서 덮어쓰지 않는다. Canvas가 CSS 변수에서 읽는다
  card-bg: "#1c1d14"
  card-ink: "#f9f1e8"
  card-text: "#e2d8c9"
  card-muted: "#b3ae92"
  card-brown: "#bba692"
  card-line: "#3a3b2d"
  card-line-2: "#6f705d"
  card-floor: "#4a4733"
  card-shade: "#0e0f09"
typography:
  display: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif", fontSize: "1.875rem", fontWeight: 300, lineHeight: 1.3, letterSpacing: "-0.03em" }
  title: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif", fontSize: "1.5625rem", fontWeight: 400, lineHeight: 1.3, letterSpacing: "-0.025em" }
  lead: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif", fontSize: "1.3125rem", fontWeight: 400, lineHeight: 1.5, letterSpacing: "-0.02em" }
  input-lg: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif", fontSize: "1.1875rem", fontWeight: 400, lineHeight: 1.4, letterSpacing: "-0.01em" }
  heading-sm: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif", fontSize: "1.0625rem", fontWeight: 500, lineHeight: 1.5, letterSpacing: "-0.01em" }
  body: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif", fontSize: "1rem", fontWeight: 400, lineHeight: 1.65, letterSpacing: "0em" }
  body-sm: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif", fontSize: "0.9375rem", fontWeight: 400, lineHeight: 1.5, letterSpacing: "0em" }
  label: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif", fontSize: "0.875rem", fontWeight: 400, lineHeight: 1.5, letterSpacing: "0em" }
  caption: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, system-ui, sans-serif", fontSize: "0.8125rem", fontWeight: 400, lineHeight: 1.5, letterSpacing: "0em" }
  label-en: { fontFamily: "Bricolage Grotesque, Helvetica Neue, Arial, IBM Plex Sans KR, Apple SD Gothic Neo, sans-serif", fontSize: "0.75rem", fontWeight: 500, lineHeight: 1.4, letterSpacing: "0.18em" }
  numeral: { fontFamily: "Bricolage Grotesque, Helvetica Neue, Arial, IBM Plex Sans KR, Apple SD Gothic Neo, sans-serif", fontSize: "1.375rem", fontWeight: 400, lineHeight: 1, letterSpacing: "-0.02em" }
  metric: { fontFamily: "Bricolage Grotesque, Helvetica Neue, Arial, IBM Plex Sans KR, Apple SD Gothic Neo, sans-serif", fontSize: "1.3125rem", fontWeight: 400, lineHeight: 1.35, letterSpacing: "-0.015em" }
  meta-en: { fontFamily: "Bricolage Grotesque, Helvetica Neue, Arial, IBM Plex Sans KR, Apple SD Gothic Neo, sans-serif", fontSize: "0.9375rem", fontWeight: 400, lineHeight: 1.45, letterSpacing: "0.02em" }
  mark-xl: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, sans-serif", fontSize: "5.75rem", fontWeight: 200, lineHeight: 1, letterSpacing: "-0.04em" }
  mark-md: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, sans-serif", fontSize: "1.25rem", fontWeight: 400, lineHeight: 1, letterSpacing: "0em" }
  mark-sm: { fontFamily: "IBM Plex Sans KR, Apple SD Gothic Neo, Malgun Gothic, sans-serif", fontSize: "1.125rem", fontWeight: 400, lineHeight: 1, letterSpacing: "0em" }
rounded:
  none: "0px"
  dot: "50%"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "20px"
  "6": "24px"
  "8": "32px"
  "10": "40px"
  "12": "48px"
  "16": "64px"
  gutter: "24px"
  tab-h: "64px"
  bar-h: "56px"
components:
  button-primary: { backgroundColor: "{colors.bg-2}", textColor: "{colors.ink}", typography: "{typography.body}", rounded: "{rounded.none}", padding: "0 20px", height: "56px" }
  button-line: { backgroundColor: "transparent", textColor: "{colors.ink}", typography: "{typography.body}", rounded: "{rounded.none}", padding: "0 20px", height: "56px" }
  pref-cell: { textColor: "{colors.muted}", typography: "{typography.body-sm}", rounded: "{rounded.none}", height: "56px" }
  pref-cell-selected: { backgroundColor: "{colors.bg-2}", textColor: "{colors.ink}" }
  pref-dot: { backgroundColor: "{colors.gold}", rounded: "{rounded.dot}", size: "6px" }
  tag-chip: { textColor: "{colors.text}", typography: "{typography.body-sm}", rounded: "{rounded.none}", height: "44px" }
  tag-chip-selected: { backgroundColor: "{colors.bg-2}", textColor: "{colors.ink}" }
  input-underline: { backgroundColor: "transparent", textColor: "{colors.ink}", typography: "{typography.input-lg}", rounded: "{rounded.none}", height: "52px" }
  tab-bar: { backgroundColor: "{colors.bg}", textColor: "{colors.muted}", typography: "{typography.body-sm}", height: "64px" }
  toast: { backgroundColor: "{colors.bg-2}", textColor: "{colors.text}", typography: "{typography.label}", rounded: "{rounded.none}", padding: "16px" }
  # 결과 선호 막대 칸 (5.15). 칸 사이 틈 4px
  dist-cell-3: { backgroundColor: "{colors.ink}", rounded: "{rounded.none}", height: "6px" }
  dist-cell-2: { backgroundColor: "{colors.muted}", rounded: "{rounded.none}", height: "6px" }
  dist-cell-1: { backgroundColor: "{colors.line-2}", rounded: "{rounded.none}", height: "2px" }
---

# Design System: VANAPLACE 시음 노트, 캔들라이트

- 출처: `design/mockups/direction/b.html`(실제 CSS)과 `b.md`. 수치는 b.html에서 뽑았고, 간격과 일부 크기는 아래 척도로 정규화했다 (차이는 각 절에 "정규화"로 표시)
- 토큰은 위 frontmatter가 기준이다. 본문은 쓰는 곳과 이유를 설명한다. 구현 단계에서 CSS 변수(`--bg` 등)와 Tailwind 테마에 1:1로 연결한다
- 절 번호는 유지한다. 프로젝트 문서 규칙(번호 절, 부분 읽기) 때문에 표준 8절 대신 10절을 쓰고, Elevation, Shapes는 5.1에 둔다

## 1. Overview (개요)

- 콘셉트: 촛불처럼 한 번에 한 병만 비춘다. 어두운 식당에서 화면이 조명 역할을 하고, 지금 맛보는 병 하나에만 빛이 고인다
- 인상: 올리브 블랙 바탕, 아이보리 글자, 큰 한글 고딕, 병 사진 중심. 구획은 1px 괘선과 여백뿐. 카드, 그림자, 둥근 모서리 없음
- **모드 정책**
  - 기본 다크. OS의 다크/라이트 설정은 보지 않는다 (`prefers-color-scheme` 미사용)
  - 라이트는 화면 오른쪽 위 모드 버튼("밝게")으로만 켠다. 선택은 `localStorage` 키 `vp-theme`(`"dark"` | `"light"`)에 저장, 읽기/쓰기 모두 try/catch
  - `<head>` 인라인 스크립트가 첫 페인트 전에 `<html data-theme>`, `<meta name="color-scheme">`, `<meta name="theme-color">`(다크 #1c1d14, 라이트 #f9f1e8)를 정한다. React 마운트 뒤에 적용하면 깜박이므로 금지
  - 구조, 서체, 모션 성격은 두 모드가 같다. 색 토큰, 메인 사진, 로고, 병 무대 처리만 다르다
- A 에디토리얼, C 크래프트 라벨은 `design/mockups/direction/`에 보관한 참고 자료일 뿐 이 시스템의 일부가 아니다. 거기서 토큰이나 패턴을 가져오지 않는다

## 2. Colors (색)

### 2.1 다크 (기본, 바탕 #1c1d14 대비)

| 토큰 | hex | 역할 | 대비 |
|---|---|---|---|
| bg | #1c1d14 | 올리브 블랙 바탕. 순흑, 청회색 금지 | |
| bg-2 | #25261b | 선택된 칸, 주요 버튼 면, 토스트 | |
| ink | #f9f1e8 | 제목, 선택된 값, 포커스 링 | 15.2:1 (bg-2 13.7) |
| text | #e2d8c9 | 본문. 아이보리를 한 단계 낮춰 눈부심 감소 | 12.1:1 |
| muted | #b3ae92 | 보조 글자, 라벨, 비선택 선호 | 7.6:1 (bg-2 6.8) |
| brown | #bba692 | 날짜 줄, 산지, 오프라인 상태 | 7.3:1 |
| dim | #9b977d | 잠금, 아직 안 연 기호 | 5.8:1 (bg-2 5.2) |
| hint | #75725d | placeholder (15px). 입력하면 사라지는 예시 글이라 4.5:1 예외, 칸 이름은 라벨이 맡는다 | 3.5:1 |
| line | #3a3b2d | 구획 괘선 (장식) | 1.5:1 |
| line-2 | #6f705d | 입력 밑줄, 버튼 선, 강조 괘선 | 3.4:1 (bg-2 3.0) |
| floor | #4a4733 | 병 아래 테이블에 떨어진 빛 타원 | 장식 |
| shade | #0e0f09 | 병 바닥 접지 그림자 | 장식 |
| gold | #eaaf06 | 오일 골드 점 | 8.6:1 |
| warn | #e8a184 | 입력 오류, 테라코타 | 8.0:1 |
| sel | = line-2 | 글자 선택 면 | 면 전용 |

- 면 보조값: `wash-1` rgba(249, 241, 232, .04) 호버, `wash-2` rgba(249, 241, 232, .07) 눌림. 다크에서 stage는 transparent

### 2.2 라이트 (수동, 바탕 #f9f1e8 대비)

| 토큰 | hex | 역할 | 대비 |
|---|---|---|---|
| bg | #f9f1e8 | 포스터 아이보리 바탕 | |
| bg-2 | #f0e6d8 | 선택된 칸, 주요 버튼 면 | |
| stage | #ece2d2 | 병 무대 띠. 흰 캡, 흰 라벨이 바탕에 녹지 않게 | |
| ink | #2c2d08 | 딥 올리브 제목, 선택 값 | 12.6:1 (stage 11.0) |
| text | #3b3a1f | 본문 | 10.4:1 |
| muted | #5c5a42 | 보조 글자 | 6.3:1 (bg-2 5.7, stage 5.5) |
| brown | #6d5e5c | 브랜드 보조 브라운 | 5.5:1 (stage 4.8) |
| dim | #69654f | 잠금 | 5.3:1 (bg-2 4.8, stage 4.6) |
| hint | #86816d | placeholder (15px). 4.5:1 예외 | 3.5:1 |
| line | #dcd1bf | 구획 괘선 (장식) | 1.4:1 |
| line-2 | #797d58 | 올리브 선: 입력 밑줄, 버튼 선 | 3.8:1 (bg-2 3.5) |
| floor, shade | #d8cab2, #a4977d | 빛 웅덩이 대신 병 아래 그늘, 접지 그림자 | 장식 |
| gold | #a87700 | 짙은 황토 골드 점 (#eaaf06은 아이보리에서 1.9:1) | 3.5:1 (bg-2 3.2) |
| warn | #a3472a | 입력 오류 | 5.4:1 (bg-2 4.9) |
| sel | #cccfab | 세이지. 글자 선택 면 | 면 전용 |

- 면 보조값: `wash-1` rgba(44, 45, 8, .04), `wash-2` rgba(44, 45, 8, .07)

### 2.3 색 규칙

- **The One Ember Rule.** gold는 "선택한 선호" 옆 6px 점 하나에만 쓴다 (시음 순서의 선호 칸, 상세와 내 기록의 내 선호). 버튼, 글자, 테두리, 그라데이션, 아이콘, 배경에 쓰지 않는다. 결과 화면의 "내 선택"도 같은 6px 점 하나로만, 위치는 막대가 아니라 내가 고른 칸의 이름 앞 (선택 3 A안, 12/2)
- **결과 막대 칸 색.** 선호 막대(5.15)의 세 칸은 매우 좋음 ink, 좋음 muted, 보통 line-2. 보통은 색에 더해 두께(2px 가운데 선)로도 구분한다(라이트와 어두운 조명에서 muted와 line-2의 명도 차가 작음). gold는 막대 칸에 쓰지 않는다. 이 세 색을 다른 차트, 범례, 배지에 가져가지 않는다
- **Sage Is a Surface.** 세이지 #cccfab는 면 전용(라이트의 글자 선택 면). 글자, 선, 아이콘에 쓰지 않는다 (아이보리 위 1.4:1)
- **Olive Line.** line-2는 3:1을 넘는 경계(입력 밑줄, 버튼 선, 레일 구분선, 강조 괘선)와 큰 글자 장식에만. 본문 글자색으로 쓰지 않는다. line은 장식 괘선 전용
- 오류는 warn 하나. 성공색(초록), 정보색(파랑)은 두지 않는다. 저장 완료는 색이 아니라 문구와 muted 점으로 알린다
- 포커스 링: 2px solid ink, offset 3px. 밑줄 입력은 포커스 시 밑줄을 ink로 바꾸고 `box-shadow: 0 1px 0 ink`로 2px처럼 굵힌다
- 색을 넣지 않는 것: 기호 ①②③ A B C (항상 ink 또는 dim), 그룹 구분(오일/발사믹은 색이 아니라 레일 구분선과 라벨), 진행률, 탭 아이콘, 사진 위 오버레이, 로고
- 새 색이 필요해 보이면 기존 토큰의 투명도 변형이 아니라 이 표에 추가 제안부터 한다

## 3. Typography (타이포)

### 3.1 서체와 로드

- 한글: IBM Plex Sans KR. 영문, 숫자: Bricolage Grotesque (가변 wdth, wght)
- 구현 로드: 같은 출처의 `public/fonts/` (외부 서체 연결 없음). `scripts/fonts/build-fonts.py`가 만들고, @font-face는 생성 파일 `src/styles/webfonts.css`(번들 CSS)
  - Bricolage(`bricolage-grotesque.woff2`, 34KB): Google Fonts latin 파일(opsz 14 고정)에서 wdth 85~90, wght 300~500만 남기고 ASCII, 문장 부호, 콘텐츠의 라틴 기호로 줄임 (78KB → 34KB). 축 범위를 줄이며 글자 폭이 1/1000em 이내로 반올림된다
  - Tasting KR(`tasting-kr-300/400/500.woff2`, 각 32~35KB): IBM Plex Sans KR에서 ASCII, 문장 부호, ①~⑳, 콘텐츠 JSON의 모든 글자, 코드가 만드는 날짜 글자만 남긴 서브셋. 300에는 화살표, 400에는 입력 중 조합 자모(ㄱ~ㅣ)도 넣는다. OFL 예약 이름("Plex") 때문에 이름만 바꿨고 모양, 지표는 같다
  - Tasting KR 200(`tasting-kr-200.woff2`, 6KB): mark-xl 전용, 숫자, A~Z, 원문자만. 그 밖의 글자를 200으로 쓰면 다음 스택의 300으로 그려진다
  - IBM Plex Sans KR(`plex-kr/`, 300, 400, 500): Google Fonts의 unicode-range 조각 94개씩을 고치지 않고 복사(2.4MB, 받는 것은 필요한 조각만). 서브셋에 없는 글자(참석자가 입력한 이름, 메모)를 같은 모양으로 그린다. 조각 목록 `plex-kr.css`는 첫 화면을 막지 않게 `index.html`이 load 뒤에 붙인다
  - preload: 메인(입장) 첫 화면의 Tasting KR 300, 400, 500과 Bricolage. 입장 연출 중 서체 교체가 없게 JS와 함께 받는다 (느린 4G 흉내에서 웹폰트 완료 785ms → 474ms, 첫 페인트 +100ms)
  - 첫 화면 서체 338KB(Google CSS 52KB 별도, 출처 3개) → 134KB(출처 1개)
  - 회차 콘텐츠를 바꾸면 `python3 scripts/fonts/build-fonts.py`를 다시 돌린다. `src/styles/webfonts.test.ts`가 서브셋에 없는 콘텐츠 글자를 잡는다
  - 쓰는 굵기나 폭을 늘리면 스크립트의 범위와 `index.html` preload도 함께 고친다
  - 화살표 ← → ↗: Plex 글자로 통일(5.11). Tasting KR 300에만 넣고, Arrow 컴포넌트가 `font-ko` 300으로 그린다
  - 취향 카드 Canvas(5.16): Canvas는 글꼴이 늦으면 대체 서체로 그려 버린다. 카드 생성 전에 `plex-kr.css`가 붙어 있는지 보고 없으면 런타임에 붙인 뒤(onload까지, 3초 상한) `document.fonts.load`로 Tasting KR(200, 400)과 IBM Plex Sans KR, Bricolage를 카드의 실제 문자열로 받는다. 카드 문구는 콘텐츠 JSON에 있어 Tasting KR 서브셋이 그리고, Plex 조각은 서브셋 밖 글자의 대비
  - 라이선스: 두 서체 모두 SIL OFL 1.1, `public/fonts/OFL-*.txt`
- 시안(b.html)은 Google Fonts에서 opsz 12~96, wdth 75~100, wght 200~700 전체 축과 Plex 600을 받았다. 구현은 위 파일을 따른다
- 대체 스택 (`KR-FB` = "Plex KR Fallback Apple", "Plex KR Fallback Malgun", "Plex KR Fallback Noto", "Plex KR Fallback Roboto")
  - `--f-ko`: "Tasting KR", "IBM Plex Sans KR", KR-FB, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif
  - `--f-en`: "Bricolage Grotesque", "Bricolage Fallback Arial", "Bricolage Fallback Roboto", "Helvetica Neue", Arial, "Tasting KR", "IBM Plex Sans KR", "Apple SD Gothic Neo", sans-serif
  - `--f-mark`: "Tasting KR", "IBM Plex Sans KR", KR-FB, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif
- 글자 밀림 방지: `* Fallback *`은 시스템 서체(local)에 웹폰트 지표를 입힌 이름이다(`src/styles/fonts.css`). size-adjust는 평균 폭 비, ascent, descent, line-gap override는 웹폰트 지표 / size-adjust. Apple SD Gothic Neo, Malgun Gothic은 폭 자료가 없어 세로 지표만 맞춘다
- Bricolage의 폭: 숫자, 카운터, 위치 표시는 `wdth 85`, 그 외 영문(날짜 줄, 그룹 라벨, 영문 제품명, 수치)은 `wdth 90`. 정규화: b.html의 88, 92를 90으로

### 3.2 크기 단계 (본문 16px = 1rem)

| 단계 | px / rem | 행간 | 굵기 | 자간 | 쓰는 곳 |
|---|---|---|---|---|---|
| mark-xl | 92 / 5.75 | 1 | 200 | -.04em | 무대 왼쪽 위 큰 기호 |
| display | 30 / 1.875 | 1.3 | 300 (메인, 탭 화면 제목), 400 (상세) | -.03em | 메인 제목 3줄, 결과와 내 기록 제목, 상세 제품명 |
| title | 25 / 1.5625 | 1.3 | 400 | -.025em | 시음 순서 제품명 |
| numeral | 22 / 1.375 | 1 | 400 | -.02em | 진행률 숫자 (en) |
| lead | 21 / 1.3125 | 1.5 | 400 | -.02em | 상세 특징 한 줄 |
| metric | 21 / 1.3125 | 1.35 | 400 | -.015em | 핵심 수치 값 (en) |
| input-lg | 19 / 1.1875 | 1.4 | 400 | -.01em | 이름, 번호 입력, 내 선호 값 |
| heading-sm | 17 / 1.0625 | 1.5 | 500 | -.01em | 입장 영역 제목. 페어링 본문은 400, 행간 1.7 |
| body | 16 / 1 | 1.65 | 400 | 0 | 본문, 메모 입력, 버튼(500, -.005em). 이야기 단락은 행간 1.8 |
| body-sm | 15 / .9375 | 1.5 | 400 | 0 | 선호 칸, 태그, 특징, 탭, 동의, 상세 소제목(500) |
| meta-en | 15 / .9375 | 1.45 | 300~400 | .02em | 날짜 줄, 위치, 영문 제품명(300), 진행률 분모 |
| label | 14 / .875 | 1.5 | 400 | 0 | 입력 라벨, 안내, 오류, 텍스트 링크, 모드 버튼, 토스트 |
| caption | 13 / .8125 | 1.5 | 400 | 0 | 저장 상태, 동의 보조, 수치 주석, 탭 부제 |
| label-en | 12 / .75 | 1.4 | 500 | .18em | 영문 대문자 그룹명 (화면당 1곳) |

- 정규화: 메인 제목 31px, 행간 1.32 → 30px, 1.3 (상세 30px, 1.28과 통합)
- 위계는 크기와 굵기 2~3단계로만. 색으로 위계를 만들지 않는다 (ink > text > muted 3단계까지)
- **The Thin-Is-Big Rule.** 300 이하 굵기는 30px 이상(display, mark-xl)에만. 작은 글자에 가는 굵기를 쓰면 어두운 조명에서 사라진다

### 3.3 한글 규칙

- `word-break: keep-all`, `overflow-wrap: break-word` 전역
- 제목(h1, h2)은 `text-wrap: balance`, 단락은 `text-wrap: pretty`
- 메인 제목은 의미 단위 줄(`span` 블록 3줄)로 끊고, 강조는 마지막 줄 500 굵기 한 곳
- 영문이 섞인 한글 문장은 한글 서체로 둔다. 영문 서체는 숫자, 날짜, 영문 고유명, 수치에만
- `font-feature-settings: "tnum"`은 기호와 숫자 열에만

### 3.4 기호 ①②③ A B C

- 서체는 항상 `--f-mark`(IBM Plex Sans KR). 엽서, 잔과 같은 형태를 지키기 위해 영문 서체로 바꾸지 않는다
- 색은 ink(현재, 기록됨), text(기록됨 레일), dim(미기록, 비활성). 배지, 원형 테두리, 채움 면을 씌우지 않는다
- 굵기: mark-xl만 200, 작은 기호(레일, 이동 버튼, 다음 안내)는 400
- **Circled Digit Correction.** 원문자 ①②③은 같은 크기의 A B C보다 작아 보이므로 1.25배로 키운다
  - mark-md: A B C 20px, ①②③ 25px (레일, 상세 이전/다음). 정규화: 레일 19/24px → 20/25px
  - mark-sm: A B C 18px, ①②③ 22px (시음 순서의 "다음 ②" 안내)
  - mark-xl 92px은 보정하지 않는다 (큰 크기에서는 차이가 작다)
- 구현: 기호가 ①~⑨이면 `circled` 수정자를 붙이는 함수 하나로 처리 (`/[①-⑨]/`)
- 레일에서 오일과 발사믹 사이는 1px x 18px line-2 세로선, 좌우 8px

## 4. Layout (간격과 그리드)

### 4.1 간격 척도

- 4px 기반, Tailwind 기본 키와 같은 값: 1=4, 2=8, 3=12, 4=16, 5=20, 6=24, 8=32, 10=40, 12=48, 16=64 (px)
- 이 밖의 값은 쓰지 않는다. 정규화 규칙: 가장 가까운 단계로, 같은 거리면 큰 쪽(여백 쪽)으로
- b.html 매핑: 2→4, 6→8, 7→8, 10→12, 14→16, 18→16(입력 위, 무대 띠 아래) 또는 20(섹션 안 첫 여백, 리드 위), 22→24, 26→24, 28→32, 44→48
  - 예: 날짜 줄 아래 18→16, 리드 위 18→20, 상세 섹션 위 괘선 뒤 18→20, 수치 행 위아래 14→16, 동의 행 14→16, 선호 위 22→24, 동의 위 26→24, 상세 특징 위 28→32, 입장 영역 위 44→48, 로고 위 28→32
- 요소 고유 치수(병 높이, 무대 높이, 점 6px, 기록 점 5px, 체크 22px)는 간격 척도가 아니라 컴포넌트 상수로 5장에 둔다

### 4.2 폭과 그리드

- 페이지 좌우 여백 `gutter` 24px. 본문 최대 폭 430px, 가운데 배치. 하단 고정 바도 같은 430px 폭으로 가운데
- 데스크톱은 폭 제한과 가운데 배치만 (2단 레이아웃 없음)
  - 열 밖은 같은 `bg`. 고정 바, 토스트, 상단 바는 본문 열과 같은 좌우. 열보다 넓은 화면(431px 이상)에서만 메인 장면 사진 좌우 끝 `hero-fade-side` 12%를 바탕으로 녹인다 (사진이 네모로 잘려 보이지 않게)
- 그리드: 선호 3칸 균등, 향미 태그 3열 x 2행 간격 8px, 상세 수치 2열(라벨 92px, 값 1fr, 간격 12px), 이전/다음 2칸 균등
- `html`, `body`에 `overflow-x: clip` (가로 스크롤은 시음 트랙만)

### 4.3 고정 영역 높이

| 영역 | 높이 |
|---|---|
| 시음 순서 상단 바 | 1행 44px(위 4px 포함) + 2행 52px, 아래 1px line. sticky |
| 상세 상단 바 | 56px, sticky |
| 시작 버튼 바 | 위 12px + 버튼 56px + 아래 16px + safe-area. 정규화: 아래 14→16 |
| 하단 탭 | `tab-h` 64px + safe-area |
| 상세 이전/다음 | 64px + safe-area |

- 고정 바 아래 본문 여백: `calc(120px + env(safe-area-inset-bottom))`. 시음 트랙은 `calc(tab-h + 32px + safe-area)`
- `scroll-padding-top: 100px`, `scroll-padding-bottom: 132px` (포커스 이동 시 입력이 고정 바에 가리지 않게)
- viewport `viewport-fit=cover`, 화면 높이는 `100svh`. 하단 고정 요소는 모두 `env(safe-area-inset-bottom)`을 더한다

### 4.4 터치

- 터치 영역 44px 이상. 주요 행동(시작, 선호, 구매)은 56px, 이동 바는 64px
- 텍스트 링크와 모드 버튼처럼 글자가 작은 요소도 `min-height: 44px`로 영역을 확보한다
- 한 화면 한 행동, 주요 버튼은 엄지 영역(하단 고정)

## 5. Components (컴포넌트 규칙)

### 5.1 형태와 깊이

- 모서리 0. 원형은 점(선호 점 6px, 저장 점 5px)에만
- 그림자 없음. 깊이는 bg와 bg-2 두 면, 1px 괘선, 병 아래 floor 타원과 shade 접지뿐
- 카드 박스 없음. 구획은 위쪽 1px line 괘선 + 여백

### 5.2 페이지 틀과 상단 바

- 화면 전환은 해시 라우터. 화면이 바뀌면 맨 위로 스크롤
- 메인: 위 440px 장면 사진(아래 62%부터 투명 마스크 페이드, 검정 오버레이 없음), 로고 왼쪽 위(gutter, 위 32px, 폭 112px), 모드 버튼 오른쪽 위. 본문은 사진 위로 64px 겹친다. 날짜 줄(brown, 사이 28px x 1px line-2 선), 제목 3줄, 리드(muted, 최대 30ch)
  - 코스 링크(12/3): 회차에 코스가 있으면 날짜 줄 오른쪽 끝에 텍스트 링크 "오늘 코스 보기 →"(5.11). 터치 44px은 위아래로 겹쳐 잡아(`-my-3`) 폼 위치(5.12 첫 화면 끝)를 움직이지 않는다
- 시음 순서 상단 바: 1행 영문 그룹명(label-en, "Olive oil", "Balsamic", aria-live) + 오른쪽 저장 상태와 모드 버튼(간격 16px. 정규화 18→16), 2행 기호 레일 + 진행률
- 상세 상단 바: 왼쪽 닫기("시음 순서로", X 16px 선 1.2), 오른쪽 그룹 라벨 + "4 / 6" 위치 + 모드 버튼. 제목 위 eyebrow 라벨 없음

### 5.3 모드 버튼 (밝게, 어둡게)

- 모든 화면 오른쪽 위 끝. 고정 바가 없는 화면(메인, 오늘의 결과, 내 기록)은 위 `chrome-top`(16px + safe-t)으로 세로 위치까지 같다(탭을 오가도 움직이지 않게, 12/3). 시음 순서, 상세는 각 상단 바 안 가운데. 누르면 될 모드를 보여 주는 행동 라벨
  - 다크: 해 기호 + "밝게", 읽기 이름 "밝게 보기"
  - 라이트: 달 기호 + "어둡게", 읽기 이름 "어둡게 보기"
  - 글자는 `copy.theme`(toLight, toDark), 읽기 이름은 보이는 글자 + sr-only " 보기"
- 접근성: 일반 `<button>`. 이름이 상태에 따라 바뀌므로 `aria-pressed`를 쓰지 않는다. 기호는 `aria-hidden`
- 기호: 해와 초승달 모두 15px, 선 1.1, 끝과 꺾임 둥글게, 채움 없음. 같은 시각 무게
- 색: 두 모드 모두 muted 글자와 기호, 누름과 hover에 ink. 켜짐 강조 없음(상태 표시가 아니라 행동)
- 폭: 두 면(해 + "밝게", 달 + "어둡게")을 한 칸에 겹쳐 버튼 폭을 긴 쪽에 고정하고 오른쪽 정렬. 바뀌어도 오른쪽 끝과 옆 요소가 움직이지 않는다
- 면 교체: 나가는 면이 t-theme의 절반 동안 사라진 뒤 들어오는 면이 절반 동안 나타난다(합 260ms, ease-light, 겹침 없음). 움직임 줄이기와 `?static`에서는 즉시 교체(7.5)
- 영역 최소 44x44, 좌우 padding 4px, 글자와 기호 간격 8px (정규화 7→8)
- 누르면 `vp-theme` 저장 + `color-scheme`, `theme-color` 메타 갱신 + 7.4 크로스페이드

### 5.4 기호 레일과 진행률

- 버튼 44x48px (터치 최소 44px에 맞춰 40→44), mark-md, 기본 dim. 기록됨(선호 선택): muted + 아래 8px 위치에 12px x 1px 밑선. 현재: ink, `aria-current="true"`(기록됨이면 밑선 유지). 현재 병과 기록한 병 구분, 한 번에 한 병만 비춘다 (12/1 사용자 결정, 기록됨 text → muted)
- 레일은 기록 여부만 보여 준다. 고른 선호를 레일에 표시하지 않는다 (비교는 결과, 내 기록 화면)
- 진행률 `n/6`: 분모 meta-en 15px muted wdth 85, 분자 numeral 22px ink. 카운트업 없이 값만 바뀐다. "기록 완료" 기준은 선호 선택
- 슬라이드 아래 "다음" 줄에는 위치 숫자(1/6)를 두지 않는다. 진행률(기록 수)과 같은 n/6 모양이라 헷갈리고, 현재 병은 레일이 보인다 (12/3 사용자 결정)

- 저장 대기(12/2 사용자 결정): 기록됐지만 서버에 반영되지 않은 병은 밑선을 절반(`--rail-mark-pending-w` 6x1px)으로. 저장 상태가 saving인 동안 5.9와 같은 숨쉬기(900ms, .3↔1), offline, error, 움직임 줄이기에서는 멈춘 절반 밑선. 저장되면 정적인 전체 밑선. 읽기 이름에 ", 저장 중"

### 5.5 제품 무대

- 시음 순서: 무대 288px, 병 높이 236px 아래 정렬(아래 24px), 기호 mark-xl 왼쪽 위(위 16px. 정규화 14→16). 상세: 무대 272px, 병 200px, 기호 위 4px (라이트 16px). 6병 같은 높이
- **The Floor Light Rule.** 빛은 병 뒤 후광이 아니라 위에서 내려와 테이블에 떨어진 납작한 타원이다. 타원 300x52px, 바닥에서 6px, `radial-gradient(closest-side, floor 0%, floor 38%, transparent)`. 병 바닥 접지 120x12px, 바닥에서 20px, shade → transparent
- 타원 세기 = 선호 세기 x 현재 여부: 매우 좋음 1, 좋음 .8, 보통 .62, 미기록 .5. 현재가 아닌 병은 0
- 다크: 무대 면 없음(바탕 그대로), 빛 웅덩이. 라이트: 무대를 화면 폭 띠(stage 색, 좌우 -gutter, 아래 16px)로 깔아 옆 병의 띠와 이어지게, 웅덩이 대신 그늘
- 현재가 아닌 병: 다크 `brightness(.32) saturate(.7)`, 불투명도 .55 / 라이트 `saturate(.45) contrast(.85)`, .42. 아래 글 영역 불투명도 .35. 현재 병만 원래 값

### 5.6 선호 3단계

- 3칸 균등 그리드, 높이 56px, 위아래 1px line, 칸 사이 1px line. 글자 body-sm muted, 글자만 칸 가운데 정렬, 점은 글자 앞 8px에 띄운다(점 자리가 글자를 밀지 않게, 12/3)
- 순서: 매우 좋음, 좋음, 보통 (왼쪽부터). 비선택 칸의 점은 투명, scale .3
- 선택: bg-2 면, ink 글자, gold 점 6px 켜짐. 눌림: wash-1
- `role="group"` + `aria-label="① 선호"`, 각 칸 `aria-pressed`. 하나만 true. 다시 누르면 다른 값으로 바꿀 뿐 해제하지 않는다
- 선택하면 아래 향미와 메모 영역이 열린다(7.3). 선택 해제 UI는 두지 않는다
- 그 병의 첫 선호 선택 뒤, 메모 아래 안내("익명으로 결과에 공유됩니다")가 하단 탭 위 16px에 들어오도록 부드럽게 스크롤한다(이미 보이면 그대로, 움직임 줄이기는 즉시). 토스트(결과 열림 등)가 떠 있으면 토스트 위 16px까지(메모 입력을 가리지 않게, 12/3). 선택 2 A안 (12/2)
- 자동 스크롤을 기다리는 동안(향미, 메모 칸이 열리는 약 340ms) 화면을 만지면(pointerdown) 예약을 취소한다. 만지지 않으면 그대로 스크롤 (12/3)

### 5.7 향미 태그 (최대 3개)

- 머리줄: "느낀 향미"(label muted) + 오른쪽 "n/3"(meta-en wdth 85 text, 메모 "n/60"과 같은 글자 모양, 12/3). 아래 8px
- 3열 x 2행, 간격 8px, 높이 44px, 1px line 테두리, body-sm text
- 선택: ink 테두리, ink 글자, bg-2 면. 3개가 차면 비선택 태그는 dim 글자 (누르면 토스트 "향미는 3개까지 고를 수 있습니다", 선택은 바뀌지 않음)
- `role="group"` + `aria-labelledby`(머리줄), 각 태그 `aria-pressed`. 눌림 `scale(.98)`
- 태그 목록은 묶음별 6개 (`src/content/` JSON)

### 5.8 메모 (60자)

- 라벨 줄: "한 줄 메모"(label muted) + 오른쪽 "n/60"(meta-en wdth 85)
- 밑줄 입력: 높이 52px(정규화 50→52, 이름 입력과 통일), 1px line-2 밑줄, 16px ink, placeholder hint 15px(body-sm) "첫맛, 끝맛, 떠오른 음식" (12/3: dim 16px은 입력 값처럼 보여 변경). 60자 제한은 JS로만(네이티브 maxlength 없음): 한글 조합 중에는 자르지 않고 조합이 끝난 뒤 60자로 자른다. 카운터는 60에서 멈춘다 (12/2 사용자 선택)
- 아래 8px에 caption muted "익명으로 결과에 공유됩니다" (`aria-describedby`로 연결). 생략 금지

### 5.9 저장 상태

| 상태 | 문구 | 표시 |
|---|---|---|
| saved | 저장됨 | caption muted, 5px muted 점 |
| saving | 저장 중 | text 글자, text 점이 900ms 숨쉬기(불투명도 .3 ↔ 1) |
| offline | 오프라인 (읽기 이름 "오프라인, 연결되면 저장") | brown 글자, 속이 빈 1px brown 점 |
| error | 저장 실패 (읽기 이름도 "저장 실패". 재시도해도 안 되는 오류로 요청을 버린 상태라 다시 보내지 않는다, 12/3) | warn 글자, 속이 빈 warn 점 |

- `role="status"`. 입력 뒤 saving → 응답 시 saved. 온라인 복귀 시 재전송 큐 처리 후 saved
- offline은 기기가 오프라인이거나 네트워크 실패로 재시도를 기다릴 때만. 서버가 바쁘거나 응답이 늦어 재시도하는 동안은 saving (12/2 사용자 선택)
- 색만으로 상태를 구분하지 않는다 (문구가 항상 바뀐다)
- 상단 바에 보이는 글자는 짧게, 긴 안내는 sr-only로 (360px에서 상단 바가 넘치지 않게, 12/3 사용자 결정)
- 세션 기준으로 거른다(시음 순서, 내 기록 같은 규칙, `src/lib/tastingFlow.ts` visibleSaveState, 12/3): 등록 실패 세션은 숨김(다시 입장 안내가 맡음). 서버가 쓰기 잠금(write_locked)으로 거부하면(기기 시계로는 아직 열림) 세션을 잠금으로 표시하고 기기 시계 잠금 화면과 같게 그린다: error 대신 서버 확인을 받은 기록만 있으면 저장됨, 아니면 숨김. 입력은 잠기고 토스트 "기록 기간이 끝나 저장하지 못했습니다"를 한 번. 그 밖의 재시도 불가 오류(unknown_event 등)는 error

### 5.10 하단 탭

- 4칸 균등: 시음, 코스, 결과, 내 기록(12/3, 코스가 없는 회차는 코스 칸 없이 3칸). body-sm muted, 현재 탭 ink + 위쪽 가운데 28px x 1px ink 선, `aria-current="page"`
- 아이콘 없음. 글자만
- 결과 탭 부제(caption, 12/2 사용자 선택). 이 기기 기록 기준
  - 모두 잠김: "오일 3종 뒤". 결과 탭 dim 글자 + dim 부제, `aria-disabled="true"`. 누르면 토스트 "오일 3종을 모두 기록하면 결과가 열립니다"
  - 오일만 열림: "오일 열림". 탭은 이미 열려 있어 "발사믹 3종 뒤"처럼 조건을 쓰면 잠긴 탭으로 읽힌다. 발사믹 조건은 결과 화면 안 잠긴 묶음 부제(5.15)가 맡는다
  - 발사믹만 열림(오일보다 발사믹을 먼저 다 기록한 드문 경우): "발사믹 열림". 지금 볼 수 있는 것을 쓰는 같은 원칙
  - 모두 열림: "열림"
- 부제 색: 현재가 아닌 탭은 dim, 현재 탭(`aria-current`)은 muted (결과 화면에서 결과 탭 부제가 dim이면 잠긴 탭처럼 보임)
- 상세 화면에는 탭을 두지 않는다
- 메모 입력 중(키보드가 열린 동안)에는 하단 탭을 숨긴다. 키보드가 닫히면 다시 보인다 (선택 2 A안, 12/2)

### 5.11 버튼과 링크

- 주요 버튼(button-primary): bg-2 면 + 1px muted 선, 56px, 좌우 20px, body 500 ink, 모서리 0. 화면당 하나, 하단 고정
- 선 버튼(button-line): 투명 + 1px line-2 선. 상세의 구매 버튼. 호버: 선 text, 면 wash-1. 눌림: `scale(.985)`, wash-2
- 화살표는 이동(← →)과 새 탭(↗)에만. 화살표는 IBM Plex Sans KR 300 글자(Tasting KR 300, `font-ko`, U+FE0E로 텍스트 표시), 호버 시 3px 오른쪽. Bricolage에는 ↗가 없고 영문 스택이면 기기마다 Arial, Roboto로 달라져 모든 기기에서 같은 Plex 화살표를 쓴다 (12/2 사용자 결정)
- 텍스트 링크("제품 보기"): label text, 1px line-2 밑줄(글자 아래 9px), 호버 시 밑줄 ink, 최소 높이 44px
- 기록 이동 링크("기록 고치기", "이 병 기록하기"): body-sm text, 1px line-2 아래 테두리
- 토스트: 하단 고정 영역(탭, 시작 버튼 바, 이전/다음 바) 위 12px, 고정 영역이 없으면 화면 아래 16px. 좌우 gutter, bg-2 면만(선 없음. 주요 버튼과 구분, 12/1 사용자 결정), label text, 2.2초 뒤 사라짐, `role="status"`
- 토스트 행동(12/2 사용자 승인, E 제안): 결과 열림 토스트("오일 결과가 열렸습니다")에만 문구 오른쪽 텍스트 링크 하나 "결과 보기 →"(label text, line-2 밑줄, 이동 화살표, 44px). 면, 선, 버튼 모양 없음. 누르면 묶음 결과 링크와 같은 동작(남은 기록 전송 후 결과)이고 토스트는 바로 닫힘. 표시 5초(`--toast-hold-action`), 손가락이나 포커스가 올라가 있으면 멈췄다가 떠나면 2.2초. 포커스는 옮기지 않고 읽기는 같은 `role="status"`. 이미 결과 화면이면 행동 없이 문구만

- 기록 마치기(12/2 사용자 결정): 시음 순서 마지막 병의 "다음" 자리에 기록 이동 링크 모양(body-sm text, 1px line-2 밑줄, 44px) 하나. 누르면 남은 기록을 모두 보내고 aria-busy, 5px 점 숨쉬기 + "보내는 중". 결과는 버튼 아래 label 한 줄(role=status, 토스트 아님): 저장 끝 muted, 자동 재전송 text, 오프라인 brown, 사용자가 할 일(다시 입장, 기록 기간 끝, 입력 오류) warn. 점, 아이콘 없음. 기록하지 않은 병이 있으면 기호 목록과 첫 병으로 가는 기록 이동 링크. 저장 실패 안내가 먼저. 기록 기간이 끝나면 "마지막 병" 글자 그대로

- 묶음 결과 링크(12/2 사용자 결정): 묶음 결과가 열리면 그 묶음 마지막 병(뒤에 다음 묶음이 있을 때만, 이번 회차는 ③)의 "다음" 줄 아래에 기록 이동 링크 + 이동 화살표("오일 결과 보기 →") 한 줄. 오른쪽 정렬, 화살표는 밑줄 밖 8px. 한 번 열리면 계속 남는다. 누르면 남은 기록을 모두 보내고(flushAll, 기다리지 않음) 결과로 간다. 회차 마지막 병에는 두지 않는다("기록 마치기"가 끝을 맡음)

### 5.12 입장 폼

- 영역 머리: 괘선 뒤 24px에 제목 줄, 아래 16px + 첫 칸 위 16px. 390x844 첫 화면 끝(시작 바 위끝)이 첫 라벨을 반쯤 자르지 않게 맞춘 값 (12/3)
- 밑줄 입력: 라벨(label muted) 아래 4px, 입력 52px, input-lg ink, 1px line-2 밑줄. 오류 시 밑줄 warn + 아래 8px 오류 문구(label warn)
- 번호는 숫자만 받아 `010-0000-0000`으로 자동 하이픈, `inputmode="numeric"`, `autocomplete="tel"`
- 동의 행: 최소 56px, 위아래 16px, 아래 1px line. 체크 22px 정사각, 1px line-2, 체크 시 ink 면 + bg 색 체크 표시(14px, 선 1.6, b.html 그대로). 보조 문구 caption muted
  - 동의 상세(수집 항목, 이용 목적, 보유 기간): 행마다 오른쪽 "내용 보기" 텍스트 링크(`aria-expanded`)로 행 아래에 펼친다. caption muted 목록, `grid-template-rows` 0fr → 1fr, t-open ease-light. 체크 영역과 링크의 터치 영역을 분리한다 (12/1 사용자 선택)
- 제출 실패: 첫 오류로 포커스 이동 + 가운데로 스크롤, sr-only 상태 "입력하지 않은 항목이 있습니다"
- 내 기록의 문자 수신 동의(P1, 12/2): 같은 동의 행을 그대로 쓴다(스위치 모양 없음). 위 1px line을 더해 위아래 괘선, "(선택)"과 "내용 보기" 없음. 보조 문구 아래 8px에 caption 한 줄 "12월 15일까지 언제든 여기서 바꿀 수 있습니다"(쓰기 잠금 일시, `aria-describedby`)
  - 위치: 전체 기록 아래 64px, 맨 아래. 나가기는 상단 바로 옮김(decisions.md 2026-12-03)
  - 누르면 기기에 바로 반영, 저장 상태는 상단 바(5.9). 쓰기 잠금 이후: 값은 보이고 상자 disabled(켜짐 면 ink → muted, 글자 muted), 아래 줄 "기록 기간이 끝나 여기서는 바꿀 수 없습니다". 서버가 거부하면 값을 되돌리고 write_locked는 잠금 모양, 그 밖은 warn 한 줄. 등록 실패 세션에는 두지 않는다

### 5.13 제품 상세 블록

- 순서: 무대 → 제품명(display 400) → 영문명(meta-en 300 muted, `lang="en"`) → 산지(brown, 앞에 24px x 1px line-2 선) → 특징 한 줄(lead ink, 위 32px) → 섹션들 → 구매 버튼(위 32px)
- 섹션: 위 40px, 1px line 괘선, 안쪽 위 20px, 소제목 body-sm 500 muted(아래 16px). 순서: 생산자와 산지, 핵심 수치, 어울리는 음식, 내 기록
- 이야기: body 행간 1.8 text, 아래 생산자 이름 label muted
- 핵심 수치: 정의 목록 2열, 행마다 위아래 16px + 아래 1px line. 라벨 label muted, 값 metric ink, 기준 주석 caption muted(한글 서체). 자료에 없는 수치는 행을 만들지 않는다
- 어울리는 음식(12/2 시안 B "코스와 집에서"): 핵심 수치와 같은 2열 정의 목록. 1행 "오늘 코스" + 회차 코스 메뉴(heading-sm 400 행간 1.7 text), 1px line 괘선(위아래 16px), 2행 "집에서" + 소개서 추천(body-sm muted). 라벨 label muted
  - 코스만 있으면 1행만, 추천만 있으면 2행만. 둘 다 없으면 body muted "오늘 코스와의 페어링은 행사 당일 테이블에서 안내합니다."
- 내 기록: gold 점 + 선호(input-lg ink), 태그(body-sm, 쉼표 구분), 메모(body text, 왼쪽 1px line-2 + 16px 들여쓰기), 링크 "기록 고치기". 기록 없음: "아직 기록 전입니다" + "이 병 기록하기"
- 구매: 선 버튼 "바나플레이스에서 구매하기 ↗", 새 탭, `rel="noopener"`, 주소는 content JSON(utm 포함)
  - 기본 링크 용량(`shop.label`, 예: 트로피코 "500ml")이 있으면 버튼 안 ↗ 앞에 body-sm muted로, 읽기 이름에도 포함. 다른 용량은 버튼 아래 텍스트 링크 "100ml 구매하기"
- 이전/다음: 하단 고정 2칸, 64px, 칸 사이 1px line, "← ② 이전" / "다음 ④ →", 끝에서는 "처음 병", "마지막 병" + disabled(dim), 화살표 없음(12/3). `aria-label`에 기호와 제품명

### 5.14 로딩, 빈 상태, 오류, 잠금

- 로딩: 스피너, 스켈레톤, shimmer 금지. 레이아웃은 이미지 width/height로 미리 잡고, 데이터 대기 중에는 저장 상태 자리처럼 5px 점 숨쉬기 + caption muted "불러오는 중". 병 이미지가 늦으면 기호와 바닥 빛만 먼저 보인다
- 빈 상태: 한 줄 muted 평서문 + 할 수 있는 행동 링크 하나. 예: "아직 기록 전입니다" + "이 병 기록하기", "향미와 메모는 아직 없습니다"
  - 내 기록 등록 실패 세션: 빈 상태("아직 기록한 병이 없습니다")에 "기록 시작하기"를 두지 않는다. 주 행동은 위 다시 입장 안내의 "이름과 번호 다시 적기" 하나 (12/3)
- 오류: 입력 오류는 필드 아래 warn 한 줄. 서버 오류는 토스트 또는 저장 상태로 알리고 입력을 지우지 않는다. 경고 아이콘, 빨간 면 없음
- 잠금: dim 글자 + 열리는 조건을 부제로 (5.10). 자물쇠 아이콘을 쓰지 않는다
  - 쓰기 잠금(기기 시계 또는 서버 거부, `src/lib/lock.ts` isSessionWriteLocked)이면 기록으로 가는 행동 링크를 두지 않는다: 내 기록과 상세의 "기록 고치기", "이 병 기록하기", 내 기록 빈 상태 "기록 시작하기", 결과의 "이어서 기록하기"(한 병 고르기 5.16과 기록 마치기는 원래 잠금 때 없음). 문구와 값만 남긴다 (12/3)
- 오프라인: 5.9. 입력은 계속 가능해야 한다
- 결과 화면 (5.15, 선택 3 A안)
  - 로딩: 첫 응답 전에는 잠금 여부를 모르므로 본문을 비운다(스켈레톤 없음). 머리의 참여 인원과 사이 선도 숨기고, 집계 시각 자리에 5px text 점 숨쉬기(900ms, .3 ↔ 1) + text 글자 "불러오는 중"만. 20초 갱신 중에는 표시를 바꾸지 않는다(값만 바뀜, 7.4)
  - 오류: 이전 값과 집계 시각("20:14 기준")을 그대로 두고, 머리 날짜 줄 아래 줄(100% 폭)에 warn 글자(날짜 줄과 같은 15px) + 속 빈 1px warn 점 5px "불러오기 실패, 다시 시도하는 중"(5.9 error와 같은 모양, `role="status"`). 응답이 오면 줄을 지운다. 이전 값이 없으면 집계 시각 없이 오류 줄만
    - 이전 값 없는 실패의 묶음 자리(12/3 사용자 결정): 이 기기 기준 열린 묶음(하단 탭 "오일 열림"과 같은 기준)은 열린 묶음과 같은 제목(title ink) + 첫 병 블록 자리(위 1px line, 안쪽 위 24px, 높이 `--result-pending-h` = 괘선 + 24px + 작은 병)에 5px text 점 숨쉬기 + label text "불러오는 중"(live region 없음, 알림은 오류 줄). 응답이 오면 그 자리에 병 블록과 막대가 들어와 제목과 첫 괘선은 움직이지 않는다. 기기 기준 잠긴 묶음은 잠긴 모양 그대로
  - 서버 반영 대기: 이 기기에서는 묶음을 다 기록했는데 서버가 아직 잠김이면 잠금 문구 대신 저장 중 성격으로 알린다(3초 간격 최대 5회 다시 조회, 이후 20초 갱신. `src/lib/resultsView.ts`의 waiting). 잠긴 묶음 모양(5.15) 그대로 두고 조건 부제 자리에 5px text 점 숨쉬기 + text 글자 `copy.results.syncing`, "이어서 기록하기" 없음. 오늘의 최애가 기다리는 중이면 최애 잠김 줄의 둘째 줄을 같은 표시로
  - 빈 값: 기록 0명인 병은 1px line-2 선 하나 + "아직 기록이 없습니다", 향미와 메모가 모두 없으면 "향미와 메모는 아직 없습니다" 한 줄 (5.15)

### 5.15 결과 블록 (선택 3 A안 "한 장 목록", 12/2)

- 출처: `design/mockups/results/a.html`(실제 CSS, JS)과 `a.md`. B, C는 보관 자료일 뿐 토큰이나 패턴을 가져오지 않는다
- 순서: 머리 → 오늘의 최애(6종 열림일 때) → 올리브오일 구역 → 발사믹 구역 → 최애 잠김 줄(6종 미완일 때). 한 번의 세로 스크롤로 열린 병을 위에서 아래로 비교한다
- 결과 화면에서 빛(바닥 타원)이 고이는 병은 오늘의 최애 하나뿐. 병 블록에는 접지 그늘만
- 하단 탭 있음, 본문 아래 여백 `body-bottom`(4.3)

**컴포넌트 상수** (CSS 변수 이름. 기존 `bar-h` 56px, `bottle-h-row` 80px와 겹치지 않게 a.html의 이름을 바꿨다)

| 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| result-bottle-h | 96px | 병 블록의 작은 병 (a.html `--row-bottle-h`). 내 기록 80px보다 한 단계 큼 |
| result-col-w | 44px | 병 블록 왼쪽 칸, 향미와 메모 라벨 열 (a.html `--row-col`). 가장 넓은 MG200을 96px 높이로 줄인 폭 41px 기준 |
| result-bottle-h-off | 72px | 잠긴 묶음의 불 꺼진 병 |
| result-off-mark-h | 32px | 잠긴 병 아래 기호 칸 (위 4px 포함) |
| dist-bar-h | 6px | 선호 막대 높이, 매우 좋음과 좋음 칸 (a.html `--bar-h`) |
| dist-bar-thin | 2px | 보통 칸 두께, 막대 세로 가운데 |
| dist-bar-gap | 4px | 칸 사이 틈 (a.html `--bar-gap`) |
| dist-legend-h | 24px | 칸 이름표 줄 높이 |
| dist-mine-gap | 4px | 내 선택 점과 칸 이름 사이 (12/3) |

- 열 간격 16px(a.html `--row-gap`), 이름표 사이 최소 12px, 병 블록 그늘 48x5px(6장 내 기록과 같음)은 기존 척도와 값 그대로

**머리**
- sticky 상단 바 없음. 위 `chrome-top`(16px + safe-t, 내 기록 로고 줄과 같은 높이, 5.3), 제목 줄 "오늘의 결과"(display 300 ink, 위 4px) + 오른쪽 모드 버튼(5.3, 오른쪽 -4px로 끝 맞춤)
- 아래 12px에 메인 날짜 줄 모양 한 줄(15px, 행간 1.45, brown, 간격 세로 4px 가로 12px): "{n}명 참여" + 28px x 1px line-2 선 + "{hh:mm} 기준"(Asia/Seoul 24시간). 숫자는 meta-en(wdth 85, .02em)
- 집계 시각 자리는 상태 표시를 겸한다(`role="status"`, polite). 로딩, 오류는 5.14

**묶음 구역**
- 위 64px(최애 다음도 64px). 제목 `<h2>` title(25/400 ink), 글자는 content의 묶음 이름("올리브오일", "발사믹")
- early 안내: 묶음 안 병들의 기록 인원 최댓값이 참여 인원의 절반 미만이면(최댓값 x 2 < 참여 인원) 제목 아래 8px에 label muted "먼저 기록한 {count}명의 결과예요"(count = 그 최댓값, en)
- 첫 병 블록은 제목 아래 20px, early 안내가 있으면 안내 아래 16px

**병 블록** (`<article aria-labelledby="제품명">`)
- 블록 사이 24px. 위 1px line 괘선 + 안쪽 위 24px, 아래 8px. 카드 박스 없음
- 윗부분 2열 그리드(`result-col-w` 1fr, 열 간격 16px, 아래 정렬: 병 바닥과 이름표 줄 끝이 맞는다)
  - 왼쪽: 병 누끼 `result-bottle-h`, `width: auto`, 칸 안 가운데 아래 정렬, `alt=""`, `loading="lazy"`, width/height 속성. 바닥 그늘 48x5px(shade → transparent, 병 바닥 아래 3px). 바닥 타원 없음
  - 오른쪽: 제품명 `<h3>`(input-lg 19/400 ink, 앞에 기호 mark-md, 간격 8px, baseline 정렬) → "{count}명 기록"(caption muted, 위 4px, 숫자 en 15px text) → 선호 막대(위 16px) → 이름표 줄(위 8px)
  - "n명 기록"은 0 < 기록 인원 < 참여 인원일 때만. 같으면 머리 "n명 참여"와 같은 사실이고, 0이면 빈 문구가 맡는다
- 아랫부분: 향미, 메모 정의 목록(위 20px), 윗부분과 같은 2열. 항목 사이 12px

**선호 막대**
- 한 줄 가로 막대, 높이 `dist-bar-h`, 칸 사이 `dist-bar-gap`. 순서 매우 좋음 → 좋음 → 보통(왼쪽부터, 5.6과 같음). 모서리 0
- 칸 폭 = 그 선호 인원 비율(`flex: n 1 0px`). 0명 칸은 폭 0이고 뒤 틈도 없앤다(오른쪽 margin `-dist-bar-gap`)
- 칸 색(2.3): 매우 좋음 ink, 좋음 muted, 보통 line-2 + 두께 `dist-bar-thin`(세로 가운데). gold 없음
- 막대는 `aria-hidden`. 읽기는 이름표 목록이 맡는다
- 기록 0명: 막대 대신 1px line-2 선(위 3px, 아래 2px로 6px 자리 유지) + 아래 8px "아직 기록이 없습니다"(15px muted). 이름표 줄 없음

**이름표 줄**
- `<ol aria-label="{제품명} 선호 분포">`, 높이 `dist-legend-h`(행간 24px), caption muted, 줄바꿈 없음
- 항목: 선호 이름 + 간격 8px + 숫자(en 15px. 매우 좋음 ink, 좋음과 보통 text) + sr-only "명". 0명 칸도 이름표는 남긴다
- 배치: 이름표를 자기 칸 시작점(앞 칸 인원 합 / 기록 인원 x 줄 폭)에 둔다
  - 겹치면 오른쪽으로 민다(앞 이름표 끝 + 12px)
  - 마지막 이름표가 줄 밖으로 나가면 오른쪽 끝에 붙이고 가운데 이름표를 그만큼 당긴다
  - 그래도 겹치면 위치 계산을 버리고 왼쪽부터 차례로 놓는다(flex, 간격 16px, transform 초기화)
- 위치는 `left: 0` 고정 + `transform: translateX()`, 바뀔 때 transform만 t-fast. 서체 로드 뒤(`document.fonts.ready`)와 창 크기가 바뀔 때 다시 계산
- 내 선택: 이 기기에서 그 병을 기록했을 때만, 내가 고른 칸의 이름 앞에 gold 6px 점 하나(이름과 간격 `dist-mine-gap` 4px. 이름표 사이 12px보다 좁아 앞 항목의 구분 점으로 읽히지 않게, 12/3. `aria-hidden`) + sr-only "내 선택, ". 막대, 숫자, 글자색은 바꾸지 않는다

**향미, 메모**
- 라벨(dt): 보이는 짧은 이름 "향미", "메모"(label muted, 행간 22px, `aria-hidden`) + sr-only 읽기 이름 "많이 고른 향미", "익명 메모"
- 향미: 많이 고른 상위 3개를 가로로(간격 가로 16px, 줄바꿈 허용) "과일향 6"처럼. 글자 body-sm text, 숫자 en 15px muted 왼쪽 4px + sr-only "명". 행간 22px. 칩, 테두리 없음
- 메모: 최신 2개만 보인다(body-sm text, 행간 22px, 사이 8px). 나머지는 아래 접힌 영역
  - 그 아래 텍스트 링크(5.11) "{count}개 더 보기", 펼치면 "접기". `aria-expanded`, `aria-controls`
  - 펼침: `grid-template-rows` 0fr → 1fr, t-open ease-light. 접힌 동안 안쪽 `visibility: hidden`
  - 링크 위 -4px, 아래 -12px: 44px 터치 영역이 줄 간격을 벌리지 않게
  - 메모는 참석자 입력: 이스케이프 필수, 서브셋 밖 글자는 Plex 조각(3.1)이 그린다
- 한쪽만 없으면 그 칸에 빈 문구("아직 고른 향미가 없습니다", "아직 남긴 메모가 없습니다", 15px muted). 둘 다 없으면 한 행에 "향미와 메모는 아직 없습니다"(dt는 두 읽기 이름을 sr-only로)

**잠긴 묶음**
- 제목 dim, 아래 8px 조건 부제(label muted): `copy.results.locked.oil` / `.balsamic`. 자물쇠 없음(5.14)
- 그 묶음 3병 줄(위 24px, 병 사이 32px, 왼쪽 정렬)
  - 병 `result-bottle-h-off`, 불 꺼진 무대 값(5.5의 `bottle-off`, `bottle-off-o`), 접지 그늘 그대로
  - 병 아래 12px에 기호(mark-md, 칸 높이 32px, 위 4px). 기록 전 dim, 기록함 muted + 칸 바닥 12x1px 밑선(5.4 레일 기록됨과 같은 언어)
  - 병과 기호는 `aria-hidden`. 병마다 sr-only "{기호} {제품명}, 기록함" / "기록 전"
- "이어서 기록하기 →": 기록 이동 링크(5.11. body-sm text, 1px line-2 밑줄 아래 2px, 화살표는 밑줄 밖 8px, 44px), 위 16px
  - 처음 잠긴 묶음에만 하나(모두 잠김이면 오일 아래). 그 묶음에서 기록하지 않은 첫 병의 시음 순서로 이동
  - 읽기 이름 "이어서 기록하기, {기호} {제품명}부터"
- 서버 반영 대기(waiting)는 같은 모양에 부제 자리만 저장 중 표시(5.14)

**오늘의 최애**
- 두 묶음이 모두 열렸을 때만, 머리 아래 32px, 묶음 구역보다 위
- 고르기: 매우 좋음 인원이 가장 많은 병, 같으면 시음 순서 앞. 매우 좋음이 0명이면 최애 잠김 줄 모양에 "아직 매우 좋음을 받은 병이 없습니다"
- 무대: 5.5 시음 순서 무대 그대로(288px, 병 236px 아래 24px, 바닥 타원 300x52px 바닥 6px, 접지 120x12px 바닥 20px, mark-xl 왼쪽 위 16px). 타원 세기 다크 1, 라이트 .9. 라이트는 stage 띠(좌우 -gutter), 큰 기호 왼쪽 gutter. 큰 기호 `aria-hidden`, 병 `alt="{제품명} 병"`, `fetchpriority="high"`. 연출 없이 처음부터 최종 상태
- 제목: 무대 아래 24px, display(30/300 ink) 두 줄 블록. 1줄 "오늘의 최애는", 2줄 제품명 500(3.3 강조 한 곳), 제품명 앞 sr-only 기호
- 아래 12px 한 줄(label muted, 줄바꿈 허용, 가로 간격 8px): `favorite.note` + 쉼표, "{total}명 중 {count}명". total = 그 병의 기록 인원(en 15px), count = 매우 좋음 인원(en 15px, ink 400)
- 최애 잠김 줄(6종 미완): 맨 아래, 위 48px, 1px line 괘선 + 안쪽 위 24px. "오늘의 최애"(heading-sm 17/500 dim) + 아래 4px label muted `favorite.locked`

**갱신, 구조**
- 20초 갱신: 연출 없이 칸 비율(flex-grow)과 이름표 위치(transform)만 t-fast, 숫자, "n명 기록", 집계 시각은 바로 바뀐다(7.4). "n명 기록" 줄은 조건에 따라 생기거나 사라진다
- 제목 구조: `<h1>` 오늘의 결과, `<h2>` 최애와 묶음, `<h3>` 제품명. 본문 건너뛰기 링크
- a.html 맨 아래 "시안 전용" 줄(결과 공개 다시 보기, 20초 갱신 흉내)은 구현하지 않는다

### 5.16 한 병 고르기와 취향 카드 (선택 4 A안 "한 병의 초상", 12/2)

- 출처: `design/mockups/taste-card/a.html`(실제 CSS, Canvas 코드)과 `a.md`. B, C는 보관 자료
- 위치: 내 기록 머리(n/6) 아래 40px, 1px line 괘선 + 안쪽 위 20px. 순서는 한 병 고르기 → 카드 → 선호 분포 → 매우 좋음을 고른 병 → 전체 기록 → 수신 동의(나가기는 상단 바). 기록 0병이면 두지 않는다(빈 상태가 맡음)

**선반 (한 병 고르기)**
- 제목 title(25/400 ink) "집에서도 즐기고 싶은 한 병", 아래 8px label muted 안내 한 줄
- 6병 한 줄: 오일 3칸 | 17px 칸(1x18px line-2 세로선, 아래 8px) | 발사믹 3칸. 칸마다 병 `bottle-h-row`(80px) + 기호 칸 40px(위 12px, mark-sm, 원문자 22px). 버튼 크기 약 54x124px(병 자체가 누르는 대상)
- 병은 기본 불 꺼진 값(`bottle-off`, 5.5). 고른 병만 원래 밝기 + 바닥 빛 1(`pick-floor` 96x16px, 5.5 floor-pool을 80px 병 비율로) + 기호 ink. 접지 48x5px shade는 모든 병
- 권하는 병(아직 안 고름, 매우 좋음 첫 병): 원래 밝기 + 바닥 빛 .5(5.5 미기록 세기), 기호 muted. 매우 좋음이 없으면 권하지 않는다
- 선호 밑선(5.4 기록됨 밑선의 확장): 기호 아래 1px, 길이 = 내 선호 `pref-mark-3/2/1` 20/12/4px, 글자색(currentColor). 기록 전 병은 기호 dim, 밑선 없음. 시음 순서 레일은 그대로(레일은 선호를 보이지 않는다)
- 범례: 선반 아래 12px 오른쪽, caption muted, 밑선 + 선호 이름, 간격 16px, `aria-hidden`
- 라이트: 선반에 stage 띠(좌우 -gutter, 위 16px), 바닥 빛 대신 shade 그늘(높이 10px)
- 고른 병 줄(아래 16px, 44px, `aria-live="polite"`): 왼쪽 mark-sm + 제품명 input-lg ink, 오른쪽 바깥 텍스트 링크 "바나플레이스에서 구매하기 ↗"(용량이 둘이면 "500ml 구매하기", "100ml 구매하기"). 좁으면 두 줄. 매우 좋음 묶음의 구매 링크와 겹쳐도 둘 다 둔다(decisions.md 12/2)
- 아직 안 고름: 권하는 병 안내 label muted + 기록 이동 링크 "이 병으로 고르기"(누르면 그 병을 고르고 포커스를 그 병으로). 매우 좋음이 없으면 "한 병을 골라 주세요"만
- 6종 기록 전: 제목 dim, 조건 습니다체 한 줄, 선반은 누를 수 없는 목록(모든 병 불 꺼짐, 기록 전 병은 불투명도 x.7), 기록한 병만 밑선. "이어서 기록하기 →"(기록 안 한 첫 병으로, 읽기 이름 "{기호} {제품명}부터"). 카드 영역 없음
- 쓰기 잠금 뒤: 고른 병을 그대로 보여 주고 선반은 누를 수 없는 목록, 안내 자리에 잠금 문구. 카드 저장, 공유는 잠금 뒤에도 된다(기록 열람과 같은 성격)
- 서버 거부(잠금 외): 안내 자리에 warn 한 줄, 선반은 서버 값으로 되돌아간다
- gold를 쓰지 않는다(고른 병이지 선호가 아님). hover 밝기 변화 없음(터치 우선, 빛은 고른 병에만). 눌림 `scale(.985)`

**카드 영역**
- 선반 아래 32px. 프레임 4:5, 면 `card-bg`. 다크에서는 1px line 윤곽(카드 바탕과 화면 바탕이 같아서), 라이트에서는 어두운 카드 자체가 경계
- 빈 무대(아직 안 고름): 프레임 가운데 바닥 빛 .5(300x52, `card-floor`, 폭 88% 이하) + 아래 왼쪽 label `card-muted` "한 병을 고르면 이 자리에 카드가 만들어집니다." 버튼 숨김
- 만드는 중: 그리기가 300ms를 넘을 때만 프레임 안 5px 점 숨쉬기 + caption `card-text` "카드를 만드는 중". 그 전에는 빈 무대만. 버튼 `aria-disabled` dim
- 실패(이미지, 서체, Canvas 오류): 프레임 안 label `card-text` "카드를 만들지 못했습니다" + 기록 이동 링크 "다시 만들기". 고른 병은 유지
- 버튼: 선 버튼(button-line) 2칸 "이미지 저장" | "공유하기", 간격 8px, 위 16px. 글자는 다른 선 버튼처럼 왼쪽 정렬(1칸일 때도 같은 모양, 12/3). 비활성(준비 전)은 선 line-2 그대로 글자만 dim. 주요 버튼은 하단 고정에만이라 둘 다 선 버튼. 공유 API가 없으면 저장 1칸
- 상태 한 줄(위 8px, label, `role="status"`): 저장 "카드 이미지를 내려받았습니다"(muted), 공유 취소 muted, 공유 실패 warn
- 아래: 바깥 텍스트 링크 "다음 시음회 안내 보기 ↗"(회차 JSON nextEvent), caption muted "이름과 번호는 카드에 담기지 않습니다."
- 인앱 브라우저(카카오톡, 네이버, UA 판별): 저장 버튼 대신 body text "카드를 길게 눌러 사진에 저장해 주세요." 미리보기는 data URL `<img>` + `-webkit-touch-callout: default`. 카카오톡은 아래에 "기본 브라우저로 열기 ↗"(`kakaotalk://web/openExternal?url=`). 공유 API가 있으면 공유 버튼은 남긴다
- 접근성: 선반 `role="radiogroup"`, 병 `role="radio"` + `aria-checked`, 로빙 tabindex, 화살표로 이동하며 고름, 읽기 이름 "{기호} {제품명}, {선호}". 카드 `<img alt>` "취향 카드. {기호} {제품명}, 집에서도 즐기고 싶은 한 병. {문장}". 영역 제목은 sr-only "취향 카드"

**카드 이미지 (Canvas 2D)**
- 1080x1350(4:5), PNG. 논리 360x450을 3배로 그려 이 문서의 px 값을 그대로 쓴다. 톤은 다크 고정(`card-*`). 라이브러리, DOM 캡처, `ctx.filter` 없음
- 위: 큰 기호(Tasting KR 200, 92px, 자간 -.04em) 왼쪽 위 24px, 로고(logo-light, 폭 96) 오른쪽 위 32px
- 무대: 병 높이 최대 157(=471px, 원본 누끼 472px보다 키우지 않음) 가운데 아래 정렬, 아래 24px. 바닥 빛 타원 300x52(바닥 6px), 접지 120x12(바닥 20px). 5.5 수치 그대로
- 아래에서 위로: 바닥 줄 → 1px `card-line` 괘선(바닥 줄 위 20px) → 내 태그 문장(lead 21 `card-text`, 한 줄) → "집에서도 즐기고 싶은 한 병"(label 14 `card-muted`) → 제품명(display 30 `card-ink`, 넘치면 title 25)
- 바닥 줄 왼쪽: 6기호(18px, 원문자 22px, 간격 14, 오일과 발사믹 사이 1x18 `card-line-2` 세로선) + 기호 아래 선호 밑선 16/10/4px. 고른 병 기호만 `card-ink`, 나머지 `card-muted`. 오른쪽: "2026.12.8  PICB"(Bricolage 13 `card-brown`), 다음 시음회 주소 글자 "vanaplace.com"(`card-muted`)
- 태그 문장: 고른 병의 태그를 먼저, 모자라면 같은 종류(오일은 오일, 발사믹은 발사믹) 병 중 선호가 높은 병(같으면 시음 순서)의 태그로만 채운다(다른 종류 향미가 고른 병의 맛으로 읽히지 않게, 12/3). 병마다 2개, 같은 태그는 한 번, 모두 4개까지. 같은 병의 태그끼리만 "과/와"(받침 규칙)로 잇고 병 사이는 쉼표(다른 병의 태그가 한 쌍으로 읽히지 않게, 12/3. 예: "산뜻함, 단맛과 숙성향"). 한 줄(312px)을 넘으면 뒤에서부터 하나씩 줄인다. 고른 병과 같은 종류 병에 태그가 하나도 없으면 문장 줄 없음
- 이름, 번호, 유형 이름, 수치, 효능은 넣지 않는다

**컴포넌트 상수와 토큰**
- `--pick-floor-w/h` 96x16px, `--pick-contact-w/h` 48x5px, `--pick-sep-col` 17px, `--pick-mark-h` 40px(위 12px 포함), `--pick-shade-h` 10px와 `--pick-shade-y` 4px(라이트 그늘), `--pref-mark-3/2/1` 20/12/4px, `--develop-at` 50% 36%, `--card-enter-from` brightness(.08)(다크 고정), `--card-*`(frontmatter), `--mask` #000(7.4), `--t-develop` 800ms(7.1)

### 5.17 오늘 코스 (12/3 운영진 요청, 시안 A 수정본)

- 출처: `design/mockups/course/a.html`(수정본)과 `a.md` 0절. B, C는 보관 자료
- 경로 `#/e/<회차>/course`. 입장 전후 같은 화면
  - 입장 후: 탭 화면 상단 줄(로고, 저장 상태, 모드 버튼, 5.2) + 하단 탭(코스 칸 현재). 병 줄은 상세로(출처 course, 상세 닫기 "코스로", 뒤로 가기와 같음)
  - 입장 전(메인의 코스 링크): 탭 없이 왼쪽 위 "입장 화면으로"(상세 닫기와 같은 X 16px). 상세는 세션이 있어야 열리므로 병 줄은 입장 화면으로 간다(읽기 이름 "…, 입장한 뒤 볼 수 있습니다")
- 순서: 대표 사진 → 코스 목록. 화면 제목, 리드, 사진 캡션, 코스에 쓰이지 않은 병 안내는 두지 않는다(사용자 지시). 화면 이름은 sr-only h1 "오늘 코스"
- 대표 사진: 화면 맨 위부터 본문 열 폭 전체(gutter 밖), 상단 줄 밑으로 끌어올린다. 파일을 7:5(780x557)로 잘라 흰 접시와 배경을 뺀다. 위 16~104px(`--course-fade-top-from/to`, 모드 버튼과 로고 자리), 아래 마지막 88px(`--course-fade-bottom`)을 마스크로 바탕에 녹인다. 오버레이, 필터, 모서리, 그림자 없음. 431px 이상은 좌우도 `hero-fade-side`로 녹인다
- 목록: 사진 아래 24px(사진이 없으면 48px). 행 사이 32px, 괘선 없음
  - 번호 열 `--course-no-w` 40px: numeral 22px muted(Bricolage wdth 85, tnum), 요리 이름 첫 줄 높이로 기준선 맞춤
  - 요리 이름 title 25px ink
  - 병 줄(위 4px, 44px, 줄 전체가 링크): 기호 mark-sm(원문자 22px) ink, 최소 폭 24px → 제품명 body-sm text → 점선 리더(1px dotted line-2, 남는 폭, 최소 16px, 좌우 4px, 아래로 4px) → 이동 화살표 muted. 호버: 리더와 화살표 ink + 화살표 3px. 눌림 wash-2
  - 요리 설명(운영팀 제공, `course.items[].note`): 있을 때만 위 4px, body-sm muted, 최대 폭 lede. 없으면 줄을 만들지 않는다
- 데이터: 회차 JSON `course`(대표 사진, 코스 순서와 제품 ID, 설명). 요리 이름은 `pairing[제품 ID].course`가 원천(상세 "오늘 코스" 행과 같은 값). 코스가 없는 회차는 탭 칸, 메인 링크 없음, 주소로 오면 회차 첫 화면으로
- 모션: 화면 전환(t-view 불투명도)만. 연출 포인트가 아니다

### 5.18 함께하는 레스토랑 (12/3 선택 6 A "서울 지도와 목록", 이름표 ① 위계)
- 출처: `design/mockups/places/a.html`(`?gu=tone`), 구현 `pages/Places.tsx`, `components/PlacesMap.tsx`, `styles/places.css`
- 지도: 통계청 2013 구 경계를 옅게(line 1px), 한강은 강 북쪽과 남쪽 구가 맞닿은 경계(line `--map-river` 5px). 도심 범위만 잘라(viewBox 320 320 460 370) 열 폭 전체로, 위에 붙는다(sticky). 오른쪽 위 `--map-inset-w` 76px에 서울 전체와 잘라 낸 틀
- 점: `--map-dot` 8px. 회차가 있는 곳 ink 채움, 나머지 속 빈 muted. 오늘 장소만 `--map-ring` 22px 1px ink 고리(5.1 "원형은 점에만"의 예외). 선택은 1.375배, 채우지 않음
- 지나온 선: 확인된 회차를 날짜순으로 잇는 2px ink 곡선 하나. 화면에서 가장 무거운 선
- 이름표(누르는 자리 44px): 식당 이름 body-sm 15px 500 ink + 바탕색 글자 테두리(text-shadow 3겹), 회차 caption brown("10월", "오늘"). 구 이름 label-en 12px 300 dim, 자간 `--map-gu-tracking` .08em. 쎄떼 왼쪽, 더피타하우스 아래로 갈라 놓는다
- 목록: 묶음 이름 앞에 지도와 같은 점(범례). 행 `--place-row-h` 72px, 이름 lead ink, 아래 구 muted + 회차 brown, 오른쪽 "네이버 지도 ↗"(5.11 새 탭). 행과 지도 이름표가 서로 강조(행 bg-2, 이름표 밑줄)
- 진입 블록: 결과 맨 아래, 내 기록의 문자 수신 동의 위. 위 1px line, 왼쪽 제목(title) + 한 줄 + "지도로 보기 →", 오른쪽 `--places-mini-w` 132px 작은 지도(좌우 끝 마스크). 블록 전체가 링크
- 상단: 결과, 내 기록에서 오면 X + "결과로"/"내 기록으로"(뒤로 가기), 주소로 바로 오면 로고와 끝줄 "VANAPLACE 둘러보기 ↗". 하단 탭 없음
- 모션(7.4 예외, decisions.md 12/3): 페이지를 처음 열 때 한 번, 회차 없는 곳 0ms, 첫 회차 150ms, 선 390ms부터 `--map-route-t` 300ms, 다음 회차 690ms(각 t-base 불투명도, 회차 점은 밝기). 움직임 줄이기와 `?static`은 최종 상태

### 5.19 운영 (관리자, 12/3 선택 5 A "운영 일지")
- 출처: `design/mockups/admin/a.html`, 구현 `pages/Admin.tsx`, `styles/admin.css`
- 진입: 관리자 번호로 입장한 기기에만 하단 탭 5번째 칸 "운영"(5.10). 나가기는 다른 탭. PIN은 브라우저를 닫을 때까지 기억
- PIN: 밑줄 입력 하나(Bricolage 숫자, input-lg) + 바로 아래 주요 버튼(하단 고정 예외: 탭 바와 겹침, 키패드 밀림 방지, decisions.md 12/3). 오류는 warn 글자. 확인 중에는 버튼 안 5px 점 숨쉬기 + text 글자 "확인하는 중"(선택 6 A, 12/4)
- 머리: "n명 입장"(display) + 예약 대비 한 줄 + 예외 줄(멈춤 warn dt, 미입장, 5명 이상이면 인원만) + 갱신 줄("HH:MM 기준, 30초마다 갱신" + "새로 고침"). 새로 고침을 누르면 응답까지 시각 자리에 5px 점 숨쉬기 + "불러오는 중", "새로 고침"은 dim으로 막음(선택 6 A). 30초 자동 갱신은 표시를 바꾸지 않는다
- 명단: 입장 순서 고정, 열 `--log-time-w` 48px | 이름 + 번호 뒤 4자리 + 상태 줄 | n/6(numeral) 또는 "마침". 줄 `--log-row-h` 64px, 펼친 줄 wash-1 + 이름 밑줄. 멈춤 상태 줄만 body-sm warn(2.3 warn 쓰임 확장: 운영자가 바로 행동할 예외). 거름 줄은 결과 탭과 같은 위쪽 1px 현재 선
- 펼친 기록: 기호 열 `--log-mark-w` 28px, 제품, 선호, 태그, 메모(내 기록 메모 모양). 숨긴 메모는 dim + 점선 왼쪽 선 + "결과에서 숨김"
- 아래 구역(5.13 괘선): 제품별 선호(5.15 막대 한 줄), 메모, 구매와 카드, 회차와 서버(정의 목록 `--admin-label-w` 112px, 회차는 기본 select)
- 모션: 줄 펼침 t-open(7.3), 나머지 t-fast 상태 변화만

## 6. 이미지

- 형식: WebP, 장당 200KB 이하, `width`, `height` 속성 필수(레이아웃 밀림 방지). 구현 위치 `public/`, 시안 `design/mockups/assets/`
- 병: 배경 없는 누끼만. 무대에서 같은 높이(시음 236px, 상세 200px)로 맞추고 `width: auto`. 테두리, 그림자 필터, 반사 효과를 더하지 않는다
  - 내 기록 매우 좋음 행: `bottle-h-row` 80px, 칸 폭은 가장 넓은 병에 맞춘 높이의 .4배(제품명 정렬). 바닥에는 무대 접지를 같은 비율로 줄인 그늘(48x5px)만, 제품명이 옆에 있어 `alt=""`, `loading="lazy"`
  - 결과 병 블록: `result-bottle-h` 96px, 잠긴 묶음 `result-bottle-h-off` 72px, 오늘의 최애 무대 236px(5.15). 같은 파일을 높이만 바꿔 쓴다
  - 파일: `public/images/bottles/<제품 ID>.webp`, 알파 경계에 꼭 맞게 잘라 위아래 여백 0, 높이 472px(236px의 2배), 폭은 병마다 다름(142~187px). 경로, `width`, `height`, `alt`는 제품 JSON의 `image`
  - 여백이 없으므로 위치 보정 없이 아래 정렬만 하면 6병의 위아래 끝이 맞는다
- 장면: 메인 히어로 한 곳에만. 그 밖의 화면에 장면 사진을 배경으로 깔지 않는다
  - 예외(12/3): 코스 대표 사진(5.17). 배경이 아니라 요리 자체 사진 한 장. `public/images/course/<회차>-<요리>.webp`, 경로와 크기, alt는 회차 JSON `course.image`
- 모드별 메인 장면
  - 다크: `scene-pouring-dark`(860x1120), `object-position: 50% 38%`, `fetchpriority="high"`
  - 라이트: `scene-vassilakis-table`(1600x1067), `object-position: 46% 62%`, `mix-blend-mode: multiply`로 청회색 벽을 아이보리에 물들인다. 사진 틀 배경은 bg
  - 합성: 두 모드 모두 사진 틀 배경은 bg. 다크는 `mix-blend-mode: lighten`(사진의 순흑이 bg로 올라가 페이드 경계의 탁한 띠가 생기지 않음), 라이트는 `multiply`
  - 로고: 다크 `logo-light`, 라이트 `logo-dark`. 폭 96px 이상(메인 112px), 비율 유지, 재타이핑, 색, 그림자 금지
  - 구현: 첫 페인트 전에 모드를 알 수 있으므로 현재 모드의 장면만 렌더한다 (시안은 두 장을 모두 받아 라이트에서 약 40KB 추가)
- 바실라키스 MG200, EG200은 저해상도(자료 원본 병 높이 약 520px, public 누끼 6종은 모두 높이 472px): 화면 표시 높이 236px을 넘기지 않는다. 취향 카드 PNG는 1080x1350 기준 병 471px로 누끼 원본보다 키우지 않는다(5.16, 12/3). TODO(확정 필요): 운영팀 고해상도 누끼
- 발레리 다크는 임시 누끼: 흰 배경 촬영 원본(`다크발사믹.JPG`)에서 행마다 좌우 경계를 잡아 직접 만든 누끼. 투명 유리 부분은 촬영 배경색(밝은 회색)이 그대로 보이고, 바닥은 유리 테두리 높이에서 수평으로 잘랐다. 아래 여백을 없애 시안의 `sink` 보정은 쓰지 않는다. TODO(확정 필요): 운영팀 정식 누끼로 교체
- 대체 텍스트: 병은 "{제품명} 병", 장면은 실제 장면 묘사. 로고는 "VANAPLACE"
- 금지: 스톡, 생성 이미지(포스터 사진 포함), 일러스트, 이모지

## 7. 모션

### 7.1 토큰과 성격

- 성격: 노출. 밝기(`filter: brightness`)와 불투명도만 움직인다. 위치 이동은 6px 이하의 보조 피드백(토스트 6px, 화살표 3px, 눌림 scale)만
- 이징: `ease-light` cubic-bezier(.33, 0, .2, 1) 빛이 천천히 오름 (기본), `ease-out` cubic-bezier(.19, 1, .22, 1) 점 커짐, 화살표
- 시간 토큰

| 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| t-press | 120ms | 버튼 눌림 scale |
| t-fast | 180ms | 색, 테두리, 링크 밑줄 등 일반 상태 변화 |
| t-base | 240ms | 토스트 나타남 |
| t-theme | 260ms | 모드 크로스페이드 |
| t-open | 320ms | 향미 영역 열림, 선호 점 불투명도 |
| t-view | 360ms | 화면 전환(불투명도 0 → 1) |
| t-light | 460ms | 병 노출, 슬라이드 글 영역, 선호 점 크기(정규화 420→460) |
| t-lamp | 620ms | 선호 플레어, 상세 병 점등, 바닥 빛 세기(정규화 600→620) |
| t-enter | 1400ms | 입장 사진 노출 |
| t-line-in | 800ms | 입장 제목 한 줄 (7.2). 시작 `enter-line-at` 350ms + `enter-line-step` 120ms x n |
| t-chrome-in | 500ms | 입장 로고, 모드 버튼, 시작 버튼 페이드. 시작 `enter-chrome-at` 600ms |
| t-copy-in | 600ms | 입장 날짜, 리드, 입력 영역 페이드. 시작 `enter-copy-at` 750ms |
| t-develop | 800ms | 취향 카드 현상 (7.4) |

- CSS transition과 keyframes만. 모션 라이브러리 없음. 결과 공개, 취향 카드도 CSS로 해결하고, 부족하면 decisions.md에 이유를 적고 1개만 도입
- 무한 반복은 저장 중 숨쉬기(900ms alternate) 하나뿐: 상단 저장 상태 점, 레일 저장 대기 밑선, 기록 마치기 보내는 중 점, 결과 불러오는 중과 서버 반영 대기 점(5.14), 취향 카드 만드는 중 점(5.16)

### 7.2 연출 포인트 1: 입장 (b.html 그대로)

- 첫 진입(메인, 해시 없음 또는 `#main`)에만. 화면을 한 번 건드리면(pointerdown, keydown, wheel, touchstart) 즉시 최종 상태, 4초 안전 종료
- 사진: 방사형 마스크 반경 `--lit` 0% → 140%(가장자리 +34% 부드럽게, `@property`), 밝기 `enter-from` → `enter-mid`(45%) → 원래, scale 1.035 → 1. 1400ms ease-light. 중심 다크 54% 38%, 라이트 46% 58%
- 출발값: 다크 `brightness(.08)` → `brightness(.7)`, 라이트 `brightness(1.3) saturate(.2)` → `brightness(1.1) saturate(.65)` (종이 위 사진이 현상되듯)
- 제목 3줄: 350, 470, 590ms 시작(120ms 간격), 각 800ms ease-light, 흐림 3px + brown → 선명
- 로고, 모드 버튼, 시작 버튼: 600ms에 500ms 페이드. 날짜, 리드, 입력 영역: 750ms에 600ms 페이드. 페이드 이징은 ease-light (12/3, CSS 기본 ease에서 정리)
- 시작 버튼이 0.6초에 보여 입장을 막지 않는다. `@property` 미지원 브라우저는 마스크 없이 밝기만 바뀌어도 된다

### 7.3 연출 포인트 2: 선호 선택 피드백 (b.html 그대로)

- 병 플레어: t-lamp ease-light, 35% 지점 `flare`(다크 `brightness(1.22)`, 라이트 `brightness(1.08) saturate(1.12)`) 후 원래로. 다시 고르면 다시 재생
- gold 점: 불투명도 0 → 1(t-open ease-light), scale .3 → 1(t-light ease-out)
- 바닥 빛 세기가 선호만큼 남는다(1 / .8 / .62, t-lamp ease-light)
- 향미와 메모 영역: `grid-template-rows` 0fr → 1fr, t-open ease-light (높이 애니메이션 대신)

### 7.4 연출 포인트 3, 4와 그 밖

- 결과 공개(선택 3 A안 확정, 12/2): 선호 막대(5.15)가 왼쪽에서 오른쪽으로 빛이 번지듯 드러난다
  - 대상: 잠금이 풀린 묶음의 첫 열람 한 번. 본 기록은 묶음 단위(localStorage `vp-results-seen:<회차>`, 본 묶음 이름 배열, 읽기와 쓰기 try/catch). 오일을 본 뒤 발사믹이 열리면 발사믹만 재생
  - 시점: 병 블록마다 IntersectionObserver(threshold .5). 블록이 화면에 절반 들어올 때 그 병의 막대만 재생해 화면 밖에서 소비되지 않게 한다. 한 번 재생한 블록은 관찰을 끊는다
  - 간격: 같은 콜백 배치로 들어온 병끼리 문서 순서로 80ms 간격(`--k` x 80ms). 한 배치는 최대 약 0.8초(620ms + 80ms x 2)
  - 재생 전: 막대만 `visibility: hidden`. 이름표, 숫자, 내 선택 점, 향미, 메모는 처음부터 보인다
  - 모양: 막대에 `mask-image: linear-gradient(90deg, var(--mask) 44%, transparent 56%)`(`--mask`는 알파 기준 #000, 색 아님), `mask-size: 250% 100%`, no-repeat. `mask-position` 100% 0 → 0 0(부드러운 가장자리가 왼쪽부터 번짐) + `filter: reveal-from` → none. t-lamp ease-light, fill both. `-webkit-` 접두 함께. 끝나면(animationend) 클래스를 지워 mask, filter를 남기지 않는다
  - `reveal-from`(새 토큰): 다크 `brightness(.45)`, 라이트 `brightness(1.18) saturate(.3)`(상세 `lamp-from` 라이트와 같은 성격)
  - `clip-path` 대신 mask: 잘린 가장자리보다 "빛이 번지듯"에 가깝다. mask 미지원 브라우저는 밝기만 바뀌어도 된다
  - 본 기록 시점: 묶음의 마지막 병이 재생을 마친 뒤 그 묶음을 본 것으로 기록. 마지막 병까지 내려가지 않고 떠나면 다음 열람에 그 묶음이 처음부터 다시 재생된다
  - 숫자는 카운트업 없이 처음부터 최종값. 최애 무대, 향미, 메모, 잠긴 묶음에는 연출이 없다
  - 20초 갱신: 연출 없이 칸 비율과 이름표 위치만 t-fast, 숫자와 집계 시각은 바로 (5.15)
  - 움직임 줄이기, `?static`: 재생하지 않고 막대를 바로 최종 상태로 그리며 열린 묶음을 모두 본 것으로 기록한다(7.5)
- 취향 카드(선택 4 A안 확정, 12/2): 카드가 한 번 "현상"된다
  - 대상: 회차마다 처음 만들어지는 카드 한 번. 기록 localStorage `vp-card-developed:<회차>`("1", 읽기와 쓰기 try/catch). 이미 고른 병이 있는 채로 처음 열어도 한 번
  - 순서: 누른 병이 불 꺼진 값 → 원래 밝기, 바닥 빛 0 → 1(t-lamp ease-light) → 240ms 뒤 카드와 버튼이 하단 탭 위 16px에 들어오게 부드럽게 내림(5.6 선호 선택 뒤 스크롤과 같은 방식) → 약 760ms에 현상
  - 현상: 병 자리(50% 36%)에서 방사형 마스크가 번진다(입장의 `--lit` 0% → 140%, 가장자리 +34%, `--mask`) + `enter-from` → 원래, `t-develop`(800ms) ease-light. 끝나면(animationend) 클래스를 지운다
  - 다시 고르면: 새 병으로 빛이 옮겨 가고(t-lamp) 카드는 불투명도만 t-view로 바뀐다
  - 저장 이미지에는 모션이 없다. 움직임 줄이기, `?static`: 빛과 카드가 바로 최종 상태, 스크롤 즉시, 현상한 것으로 기록
- 화면 전환: 불투명도만 t-view ease-light. filter는 고정 바의 기준을 바꾸므로 화면 단위에 쓰지 않는다
  - 목록과 상세 사이(시음 순서, 내 기록 ↔ 상세, 12/2): 들어가는 화면의 본문(main)만 이 페이드, 나가는 화면은 즉시 사라진다. 상단 바와 이전/다음 바는 페이드 없이 바로 바뀐다. 병 공유 요소 전환(View Transitions)과 위치 이동은 쓰지 않는다(노출 성격, iOS 18 미만과 인앱 브라우저 미지원). 상세 이전/다음은 본문 페이드 없이 병 점등(아래)만으로 병이 바뀐 것을 알린다
- 상세 병 점등: 80ms 지연 후 t-lamp ease-light, `lamp-from`(다크 `brightness(.15)`, 라이트 `brightness(1.18) saturate(.3)`) + 불투명도 .4 → 원래
- 모드 전환: `<html>`에 `theme-fade` 클래스를 320ms 동안 붙여 background-color, color, border-color, fill, stroke만 t-theme ease-light로 바꾼다. 이미지는 즉시 교체
- 스와이프: 트랙 `scroll-snap-type: x mandatory`, 슬라이드 100% 폭 `scroll-snap-align: center`, `scroll-snap-stop: always`, `overscroll-behavior-x: contain`, 스크롤바 숨김. 60% 이상 보이는 슬라이드가 현재(IntersectionObserver). 다른 병으로 바뀌고 세로로 60px 넘게 내려가 있으면 맨 위로 부드럽게 올린다. 레일 탭은 smooth 스크롤

### 7.5 움직임 줄이기

- `prefers-reduced-motion: reduce` 또는 `?static`: 입장 연출을 건너뛰고(클래스를 붙이지 않음) 모든 animation 없음, transition 1ms, smooth 스크롤 대신 즉시 이동, 모드 크로스페이드 없음, 저장 중 숨쉬기 없음(문구만)
- 최종 상태는 연출이 있을 때와 같아야 한다 (밝기, 점, 열린 영역)

## 8. 접근성

- 대비 하한: 본문과 작은 글자 4.5:1, 입력 경계와 그래픽(gold 점, 밑줄) 3:1. 두 모드의 bg, bg-2, stage 모든 조합에서 2장 표의 수치로 확인. line은 장식 전용이라 정보 전달에 쓰지 않는다
- 어두운 식당 확인: 휴대폰 밝기 30% 이하에서 dim 글자, line-2 밑줄, 현재가 아닌 병이 구분되는지 실기기로 확인 (확인 요청 목록에 포함)
- 포커스: `:focus-visible`에 2px ink 링 + offset 3px. 밑줄 입력은 밑줄 강조로 대체. 본문 건너뛰기 링크 제공
- 입력 글자 16px 이상(iOS 확대 방지). 이름, 번호 19px, 메모 16px
- 모드 버튼: `aria-pressed` 없는 일반 버튼, 이름은 행동("밝게 보기" / "어둡게 보기"), 기호 `aria-hidden`
- 선호: `role="group"` + 기호를 포함한 `aria-label`, 각 칸 `aria-pressed`. 태그: `role="group"` + `aria-labelledby`, `aria-pressed`, 개수 "n/3"을 머리줄에 텍스트로
- 레일: `<nav aria-label="제품 순서">`, 각 기호 버튼 `aria-label="① 트로피코 4Drops"`, 현재 `aria-current`. 큰 기호는 `aria-hidden`이고 제품명 앞에 sr-only 기호
- 저장 상태, 토스트: `role="status"`(polite). 그룹명 `aria-live="polite"`
- 잠긴 탭: `aria-disabled="true"`(포커스는 유지해 이유를 토스트로 알린다)
- 오류: 입력에 `aria-describedby`로 오류와 안내 연결, 제출 실패 시 첫 오류로 포커스

## 9. 문구

- 말투 (12/3 사용자 결정): 종결어미가 있는 화면 문구는 모두 습니다체. 버튼, 탭, 라벨, 상태처럼 종결어미 없는 짧은 문구는 그대로(명사형, 동사형)
- 요청 (12/3): 사용자에게 행동을 부탁하는 문장은 "~해 주세요"로 끝낸다("이름을 적어 주세요", "다시 눌러 주세요"). "~해 주십시오", "~하세요", "~하십시오"는 쓰지 않는다. 확인 질문은 "~하시겠습니까?"
- 기계적 반복 피하기: "~습니다"가 한 덩어리에 셋 이상 이어지면 한 줄을 명사형 제목, 연결어미로 묶은 한 문장 등으로 바꾼다(예: 선반 부제 "고른 병으로 만드는 취향 카드", 토스트 "연결이 불안정해 자동으로 다시 보냅니다")
- 끝 마침표 (12/3): 한 문장짜리 한 줄(안내, 상태, 오류, 토스트, 빈 상태)은 마침표 없음. 두 문장 이상이면 문장마다 마침표(마지막 포함). 여러 문장 단락에 이어 붙는 문장(내 기록 닫기 확인 영역), 제품 소개, 대체 텍스트도 마침표
- 수량 단위 (12/3): 묶음 이름과 함께 셀 때는 "종"(오일 3종, 발사믹 3종), 숫자만으로 병을 셀 때는 "병"(6병, 2병). 모두 기록한 진행 요약은 "6병 모두 기록"
- 산지, 수치, 맛만. 효능 단정 금지. 자료에 없는 수치, 후기를 만들지 않는다
- 버튼은 행동 그대로(동사형), 화살표는 이동과 새 탭에만
- 화면 문구는 모두 `src/content/` JSON. 다듬을 때 `/humanize-korean`
- b.html 실제 문구 예시
  - 버튼: "시음 노트 시작하기", "바나플레이스에서 구매하기", "기록 고치기", "이 병 기록하기"
  - 안내: "한 병에 두세 번 누르면 기록이 끝납니다.", "다른 기기에서 내 기록을 다시 불러올 때만 씁니다", "익명으로 결과에 공유됩니다"
  - 오류: "이름을 적어 주세요", "번호 11자리를 확인해 주세요", "시작하려면 동의가 필요합니다"
  - 제한, 잠금: "향미는 3개까지 고를 수 있습니다", "오일 3종을 모두 기록하면 결과가 열립니다"
  - 빈 상태: "아직 기록 전입니다", "향미와 메모는 아직 없습니다"
  - 저장: "저장됨", "저장 중", "오프라인, 연결되면 저장"
  - placeholder: "첫맛, 끝맛, 떠오른 음식"
- 결과 화면 문구(선택 3 A안, 12/2). 기존 `copy.results`(title, locked, participants, responses, updatedAt, syncing, error, favorite, distributionSr, tags, noTags, memos, noMemos, noResponses, mine)는 그대로 쓰고, 구현 때 `copy.json`에 아래를 더한다
  - 최애 제목 첫 줄: "오늘의 최애는" (둘째 줄은 제품명)
  - 최애 인원: "{total}명 중 {count}명" (`favorite.note` 뒤 쉼표로 이어 붙임)
  - early 안내: "먼저 기록한 {count}명의 결과입니다"
  - 블록 짧은 라벨: "향미", "메모" (읽기 이름은 기존 tags, memos)
  - 메모 펼침: "{count}개 더 보기", "접기"
  - 둘 다 없음: "향미와 메모는 아직 없습니다"
  - 불러오는 중: 기존 `copy.ui.loading` 재사용 (새 문구 아님)
  - 잠긴 병 읽기 이름: "기록함", "기록 전"
  - 하단 탭 결과 부제: `resultsPartial` "발사믹 3종 뒤" → "오일 열림"으로 교체, 발사믹만 열림 "발사믹 열림" 추가 (resultsLocked "오일 3종 뒤", resultsOpen "열림"은 그대로)
  - 쓰지 않음: `refreshing` "새로 불러오는 중"(20초 갱신은 표시 없이 값만 바뀐다), `distribution` "선호 분포"는 이름표 목록 읽기 이름("{제품명} 선호 분포")에만
- 취향 카드 문구(선택 4 A안, 12/2): `copy.records.pick`, `copy.records.card`
  - 선반: "집에서도 즐기고 싶은 한 병"(제목, 카드에도 씀), "고른 병으로 만드는 취향 카드", "매우 좋음을 준 {symbol} {name}부터 보여 드립니다", "한 병을 골라 주세요", "이 병으로 고르기", 잠금 "6병을 모두 기록하면 한 병을 고르고 취향 카드를 만들 수 있습니다", 기록 기간 끝 "기록 기간이 끝나 여기서는 바꿀 수 없습니다", 서버 거부 "고르지 못했습니다. 다시 눌러 주세요."
  - 카드: "취향 카드"(sr 제목), "한 병을 고르면 이 자리에 카드가 만들어집니다", "카드를 만드는 중", "카드를 만들지 못했습니다", "다시 만들기", "이미지 저장", "공유하기", "카드 이미지를 내려받았습니다", "공유를 취소했습니다", "공유하지 못했습니다. 이미지 저장으로 내려받을 수 있습니다.", "카드를 길게 눌러 사진에 저장해 주세요", "기본 브라우저로 열기", "이름과 번호는 카드에 담기지 않습니다"
  - 공유 문구: "VANAPLACE 시음회에서 고른 한 병, {name}" + 줄바꿈 + 다음 시음회 안내 라벨과 링크. 대체 텍스트 "취향 카드. {symbol} {name}, 집에서도 즐기고 싶은 한 병. {sentence}"
  - 재사용: "이어서 기록하기", "{symbol} {name}부터", 구매 링크 문구, 선호 이름, 새 탭 읽기 꼬리, 다음 시음회 라벨(회차 JSON)
- 금지: 느낌표, "~해보세요!", "특별한", "완벽한" 같은 수식어, 이모지, 번역투("~를 통해", "~하는 것이 가능합니다"), 습니다체 안내의 기계적 반복, 섹션마다 붙는 영문 eyebrow

## 10. Do's and Don'ts (금지 패턴)

### Do
- 한 화면에 한 병, 한 행동. 빛은 현재 병 하나에만 (결과 화면은 오늘의 최애 하나에만)
- 큰 한글 제목과 넓은 여백으로 고급스러움을 만든다
- 실제 제품명, 실제 병 이미지, 실제 수치로 채운다
- 새 값이 필요하면 토큰을 먼저 제안하고 이 문서에 추가한 뒤 쓴다

### Don't
- 병 뒤 방사형 glow 후광, glow 테두리, 네온, 빛나는 그림자 금지. 빛은 바닥 타원뿐
- gold를 점 외에 쓰지 않는다 (버튼, 텍스트 강조, 테두리, 그라데이션, 진행 막대, 결과 분포 막대, 아이콘)
- 결과 화면에 원형 차트, 퍼센트 숫자, 순위 배지, 칸마다 다른 색 범례를 두지 않는다. 분포는 막대 한 줄과 칸 아래 이름, 인원수로만(5.15)
- 기호 ①②③ A B C에 원형 배지, 채움 칩, 색 구분을 씌우지 않는다
- 카드 박스, 그림자, 둥근 모서리, 반투명 유리 효과 금지
- 순흑(#000) 바탕, 청회색 다크, 기본 Tailwind 색, 보라/파랑 그라데이션 금지
- 사진 위 검정 그라데이션 오버레이 금지 (아래 마스크 페이드만)
- 스피너, 스켈레톤 shimmer, 숫자 카운트업, 모든 요소에 같은 등장 애니메이션 금지. 연출은 4곳만 (결과 공개는 막대에만, 최애 무대와 글은 정지)
- 영문 대문자 자간 라벨은 화면당 1곳(그룹명). 날짜 줄 대문자는 포스터 표기라 예외
- 아이콘으로 장식하지 않는다. 쓰는 아이콘은 해(밝게), 달(어둡게), X(닫기), 체크(동의), 화살표 ← → ↗뿐
- Pretendard 단독 + Inter, Noto Sans KR 단독 조합 금지. 서체는 3.1의 두 가지만
- 가운데 정렬 일색 금지. 본문, 제목은 왼쪽 정렬, 가운데는 선호 칸과 무대 병만
- 다른 브랜드 로고를 붙여도 어색하지 않다면 실패로 본다
