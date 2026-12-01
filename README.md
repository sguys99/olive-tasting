# VANAPLACE 시음회 웹페이지

시음회 참석자가 자기 휴대폰으로 오일, 발사믹 6종을 식별하고 선호와 향미를 기록한 뒤 테이블 결과를 함께 보는 모바일 웹페이지입니다.

- 첫 적용: 2026-12-08(화) 19:00 PICB
- 구조: GitHub Pages(Vite + React + TypeScript + Tailwind) → Apps Script 웹 앱 → Google Sheets

## 문서

| 문서 | 내용 |
|---|---|
| [docs/basic-plan.md](docs/basic-plan.md) | 기본 계획 (무엇을, 왜) |
| [docs/plan.md](docs/plan.md) | 상세 작업 계획, 진행 현황 |
| [docs/decisions.md](docs/decisions.md) | 결정 기록 |
| [PRODUCT.md](PRODUCT.md) | 제품 맥락 (디자인 스킬 입력) |
| `DESIGN.md` | 확정된 디자인 시스템 (방향 선택 후 생성) |

## 시작

```bash
npm install
cp .env.example .env.local   # VITE_API_URL을 비우면 목 API로 동작
npm run dev
npm run check                # typecheck + lint + test + build
```

## 라이선스

Apache 2.0. [LICENSE](LICENSE) 참고.
