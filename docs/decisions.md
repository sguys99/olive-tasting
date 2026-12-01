# 결정 기록

- 형식: 날짜 | 결정 | 이유 (한 줄씩, 최신이 아래)
- 기본 계획 단계의 확정 사항은 basic-plan 2장 표를 따른다

| 날짜 | 결정 | 이유 |
|---|---|---|
| 2026-12-01 | 호스팅은 GitHub Pages + Apps Script + Google Sheets. 응답 지연 체감, 판매 기능, 자체 도메인이 필요해지면 Cloudflare Pages 검토 | DB 구축 없음, 시트가 곧 운영 화면. Firebase, Supabase, Cloudflare는 설정 비용 또는 운영 열람 불편 |
| 2026-12-01 | 디자인 선택은 4회: 선택 1 방향 3안, 선택 2 기록 카드, 선택 3 결과 시각화, 선택 4 취향 카드(P2, 7단계) | 톤만 비교하면 방향 차이가 작고, P2 시안이 P0 일정(12/4)을 막지 않게 함 |
| 2026-12-01 | 방향 3안은 1쪽 브리프 + HTML로 제작하고, 완성 DESIGN.md는 선택된 1안만 작성 | 12/2 하루에 배포, Apps Script 검증과 병행해야 함 |
| 2026-12-01 | 방향 3안은 방향마다 다른 스킬과 서브에이전트로 제작 (A hallmark, B design-taste-frontend, C impeccable) | 세 시안이 서로 닮아가는 것 방지 |
| 2026-12-01 | 확정 DESIGN.md는 저장소 루트에 둔다. 기존 Apple 분석 DESIGN.md는 reference/로 이동 | hallmark, impeccable이 루트 DESIGN.md를 자동으로 읽고 최우선으로 적용함 |
| 2026-12-01 | 루트 PRODUCT.md 허용 (basic-plan 1장 요약) | impeccable은 PRODUCT.md가 없으면 매번 init로 우회함 |
| 2026-12-01 | 디자인 스킬: impeccable, hallmark, design-taste-frontend, humanize-korean 사용. frontend-design, superpowers, figma, eli5 플러그인과 shadcn, sequential-thinking MCP는 비활성. 쓰지 않는 프로젝트 스킬은 .claude/skills-disabled/로 이동 | 스킬 간 지시 충돌 방지, 매 세션 컨텍스트 절약, shadcn은 UI 키트 느낌 |
| 2026-12-01 | 연출 포인트는 4곳(입장, 선호 선택 피드백, 결과 공개, 취향 카드). 모션은 CSS 전환과 keyframes 우선, Motion 라이브러리는 필요가 확인될 때만 도입 | 번들 경량, Magic UI류 효과는 대표적인 AI 사이트 패턴 |
| 2026-12-01 | 커밋은 승인 없이, push는 단계 완료 시 사용자 확인 후 진행 | main push가 곧 행사 주소 배포 |
| 2026-12-01 | 체크 완료 = 선호 선택. 향미 태그와 메모는 선택 사항 | 진행률, 결과 잠금, 서버 검증의 기준이 하나여야 함. 입력 부담 최소화 |
| 2026-12-01 | 다음 회차 알림 신청은 문자 수신 동의(consent_sms)로 통합. notify_next 컬럼 없음 | 선택 동의 범위에 이미 다음 회차 안내가 포함됨 |
| 2026-12-01 | 회차 설정의 기준은 src/content/ JSON. Apps Script는 Code.gs 상단 CONFIG에 회차 코드, 제품 ID, 쓰기 잠금 일시를 복제하고 회차 교체 시 함께 수정 | 서버 검증에 필요, 외부 설정 저장소 없이 단순하게 유지 |
| 2026-12-01 | clicks 시트에 event_id 추가 | 다음 회차에 제품 ID가 겹치면 집계가 섞임 |
| 2026-12-01 | 데스크톱은 본문 폭 제한과 가운데 배치만. 좌측 브랜드 비주얼 2단은 다음 회차 | 참석자 전원이 휴대폰 사용 |
| 2026-12-01 | 웹폰트는 unicode-range 분할을 제공하는 CDN 사용 (Google Fonts 또는 동적 서브셋 CDN). 직접 서브셋 작업 안 함 | 작업 비용 0, 한글 용량 문제 해결 |
| 2026-12-01 | 시안은 GitHub Actions에서 design/mockups/를 dist/mockups/로 복사해 배포. 시안 이미지는 design/mockups/assets/에 WebP 최적화본만 둔다 | Vite 빌드에 포함되지 않고, reference/는 git 제외 |
| 2026-12-01 | frontend-design을 프로젝트 스킬(.claude/skills/)로 설치해 화면, 컴포넌트 구현의 기본 지침으로 사용. 플러그인은 비활성 유지 | 사용자 요청. 플러그인과 함께 켜면 중복 로드 |
| 2026-12-01 | reference/ 자료 색인을 .claude/rules/reference.md에 둔다 | 190MB PDF 등 큰 자료를 필요한 페이지만 열기 위함 |
| 2026-12-01 | 내 기록, 하단 탭은 선택 1 결과와 DESIGN.md를 따라 시안 없이 구현하고 스크린샷으로 확인받는다 | 기존 컴포넌트의 조합이라 별도 시안의 효과가 작음 |
| 2026-12-01 | plan.md 수정본 승인 | 사용자 승인 |
| 2026-12-01 | 저장소는 개인 계정 `sguys99/olive-tasting` 유지, public 전환. 배포 주소 `https://sguys99.github.io/olive-tasting/`, Vite base `/olive-tasting/` | 사용자 선택. 무료 플랜 Pages는 public 저장소 필요, 조직 계정 생성 비용 없이 12/2 첫 배포 가능 (basic-plan 12의 조직 계정 제안 대체) |
| 2026-12-01 | 시트와 Apps Script 소유 계정은 사용자 개인 Gmail. 운영팀에는 시트 편집 권한 공유. 계정 주소는 저장소에 기록하지 않음 | 사용자 선택. 회사 Workspace는 웹 앱 익명 접근이 막힐 위험 |
| 2026-12-01 | 자간 넓은 영문 대문자 라벨은 브랜드 요소가 필요한 한두 곳만 허용, 섹션 eyebrow 반복 금지. hallmark 검수에서는 예외로 기록 | vanaplace.com 브랜드 요소와 hallmark, frontend-design의 AI 패턴 금지 규칙 사이 절충 |
| 2026-12-01 | humanize-korean을 원본 v2.4.8로 갱신하고 실행 에이전트 3종을 .claude/agents/humanize/에 설치 | 기존 v2.3.2는 에이전트가 없어 실행 실패 |
| 2026-12-01 | design-taste-frontend 검수 브라우저는 Playwright Chromium을 CHROME_PATH(.claude/settings.local.json env)로 지정 | WSL에 시스템 Chrome 없음. 기기별 경로라 커밋하지 않음 |
| 2026-12-01 | 방향 3안의 휴대폰 확인은 claude.ai 비공개 아티팩트로 제공 (Pages 배포 전) | 사용자 선택. 저장소와 Pages 설정 변경 없음, WSL dev 서버는 같은 Wi-Fi 접속이 막힘 |
| 2026-12-01 | 선택 1: B 캔들라이트로 확정. 다크, 라이트 두 모드를 만든다 | 사용자 선택. 어두운 식당 조명과 프리미엄 인상에 가장 맞음 (추천안) |
| 2026-12-01 | 모드 전환: 기본 다크(OS 설정 무관) + 화면의 수동 전환, 선택은 localStorage 저장. A, C안은 design/mockups/direction/에 보관 | 사용자 선택. 참석자 다수가 OS 라이트 모드라 OS를 따르면 식당에서 밝은 화면이 뜸 |
| 2026-12-01 | 루트 DESIGN.md 확정 (b.html 실제 CSS 기준, 간격은 4px 척도로 정규화). A, C안은 design/mockups/direction/에 참고로만 보관 | plan.md 1단계 완료 기준 |
| 2026-12-01 | 회차 코드 `20261208-picb`, 접속 주소 `https://sguys99.github.io/olive-tasting/#/e/20261208-picb`. QR은 bitly 단축 주소가 이 주소로 연결 | 모든 화면 경로에 회차가 들어가 다음 회차 이후에도 기록 열람 가능, UTM 캠페인(20261208_picb)과 이름 일치 |
| 2026-12-01 | 첫 배포 화면은 브랜드 대기 화면(b.html 첫 화면 구성, 로고, 회차 정보, 안내 한 줄). 4단계 메인 구현 시 교체 | 사용자 선택. QR 실물 테스트 때 미완성 화면 노출 방지 |
| 2026-12-01 | 쓰기 잠금 2026-12-15 23:59 KST(D+7). Code.gs에 setup()을 두어 시트 3종과 헤더 자동 생성, 설정 안내 문서 제공 | 사용자 선택(추천안). 사용자 작업을 붙여넣기, 실행, 배포로 최소화 |
| 2026-12-01 | 2단계는 세부 항목마다 커밋 후 push | 사용자 지시 (단계 완료 시 push 규칙의 예외) |
| 2026-12-01 | 선호와 태그 전송은 1초 모아 제품별 최신 상태 1건으로 보냄 (메모는 1.5초 디바운스 유지) | 사용자 승인. 실측 쓰기 1건 약 1초 직렬화, 12명 동시 입력 시 최대 12.5초와 busy 발생 |
| 2026-12-01 | 다크 장면 사진은 bg 바탕 + mix-blend-mode lighten으로 합성 | 사용자 승인. 사진의 순흑과 bg 경계의 탁한 띠 제거, 순흑 금지 규칙과 일치 |
| 2026-12-01 | 배포 워크플로는 VITE_API_URL이 비거나 /exec 형식이 아니면 실패 | 운영 빌드가 목 API로 배포되어 기록이 시트에 가지 않는 사고 방지 |
| 2026-12-01 | 모드 버튼을 행동 라벨로 변경: 다크는 해 + "밝게", 라이트는 달 + "어둡게". aria-pressed 제거, 읽기 이름 "밝게 보기"/"어둡게 보기" | 사용자 지시. 라이트에서도 "밝게"가 보여 오류로 인식됨 (DESIGN.md 5.3 수정) |
| 2026-12-01 | Apps Script 잠금 대기 10초 → 13초, 클라이언트 제한 시간 20초 | 사용자 승인. 재측정(v.2)에서 12명 동시 저장 최대 13초, busy 2~6건 |
| 2026-12-01 | 즉시 입장: 휴대폰에서 UUID 토큰을 만들어 바로 시음 화면으로 이동, 등록은 큐로 전송. 등록 전 저장은 보류, 다른 기기 복원 시 토큰 교체와 기록 병합 | 사용자 승인. 동시 입장 시 최대 9초 대기 제거 |
| 2026-12-01 | 링크 미리보기 제작 틀을 design/og/에 보관 (배포 대상 아님) | 사용자 승인. 회차마다 문구만 바꿔 재사용 |
| 2026-12-01 | 즉시 입장의 등록 요청(이름, 전화번호)은 서버 등록 완료 전까지 참석자 본인 기기 localStorage(`vp-queue`)에 보관하고 등록 응답 즉시 삭제 | 사용자 승인. 새로고침, 인앱 전환에도 등록 유지. "전화번호는 시트에만" 원칙의 유일한 예외 |
