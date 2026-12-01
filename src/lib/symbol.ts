// 제품 기호 ①②③ A B C (DESIGN.md 3.4)

/** 원문자(①~⑨)면 true. 같은 자리의 A B C보다 1.25배 크게 그린다 (Circled Digit Correction) */
export function isCircledSymbol(symbol: string): boolean {
  return /^[①-⑨]$/u.test(symbol.trim())
}
