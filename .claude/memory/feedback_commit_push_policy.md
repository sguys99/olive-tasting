---
name: 커밋과 push 정책
description: 커밋은 승인 없이 작게 진행, push는 단계 완료 시 사용자 확인 후 진행 (main push = 행사 주소 배포)
type: feedback
---

커밋은 한 가지 변경 단위로 승인 없이 진행한다. push는 단계를 마칠 때 사용자에게 확인을 받은 뒤 진행한다.

**Why:** main push가 곧 실제 행사 주소 배포이므로 배포 시점은 사용자가 통제한다. 2026-12-01 결정 (CLAUDE.md 7장, docs/decisions.md).

**How to apply:** 작업 단위가 끝나면 `npm run check` 통과 후 커밋한다. push는 "push할까요?"로 확인받는다. 12/7 코드 동결 이후에는 모든 push에 승인이 필요하다.
