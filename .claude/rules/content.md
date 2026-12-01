---
paths:
  - "src/content/**"
---

# 콘텐츠와 화면 문구 규칙

- 제품명, 문구, 자사몰 링크, 회차 정보는 `src/content/` JSON에만 둔다
- 제품 설명: 소개서 PDF와 자사몰 상세 기준. 건강 효능을 단정하지 않고 산지, 수치, 맛 중심. 자료에 없는 수치는 비워 두고 보고한다
- 자사몰 링크: `https://vanaplace.com/shop_view/?idx=N&utm_source=tasting&utm_medium=qr&utm_campaign=<회차>` (상품 번호는 basic-plan 8.1)
- 화면 문구
  - Em dash 기호를 쓰지 않는다
  - 키워드 나열에 중간점 대신 쉼표, "와/과", "/"를 쓴다
  - 습니다체로 단정하고 자연스럽게. 예: "기록이 저장되었습니다.", "오일 3종을 모두 기록하면 결과가 열립니다."
  - 문구 사전을 만들거나 크게 고친 뒤 `/humanize-korean`으로 AI 말투를 검수한다
- 회차 교체 시 `apps-script/Code.gs`의 `CONFIG`(회차 코드, 제품 ID, 쓰기 잠금 일시)도 함께 수정한다
- 콘텐츠 JSON을 바꾸면 `python3 scripts/fonts/build-fonts.py`로 웹폰트 서브셋을 다시 만든다 (`npm run test`의 webfonts.test.ts가 빠진 글자를 잡는다, DESIGN.md 3.1)
