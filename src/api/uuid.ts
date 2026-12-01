// 참석자 토큰(UUID v4) 만들기
// 낙관적 입장: 휴대폰이 토큰을 먼저 만들어 join의 clientToken으로 보낸다 (서버가 그 값을 participants.id로 쓴다)

/** 16바이트 → UUID v4 문자열 (버전, 변형 비트를 맞춘다) */
function formatUuid(bytes: ArrayLike<number>): string {
  const b = Array.from({ length: 16 }, (_, i) => (bytes[i] ?? 0) & 0xff)
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80
  const s = b.map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`
}

/** 난수 함수로 만드는 UUID v4 (목 API 시드처럼 재현이 필요할 때, crypto가 없을 때) */
export function createUuid(random: () => number): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16))
  hex[12] = '4'
  hex[16] = ((parseInt(hex[16] ?? '0', 16) & 0x3) | 0x8).toString(16)
  const s = hex.join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`
}

export interface CryptoLike {
  randomUUID?: () => string
  getRandomValues?: (array: Uint8Array<ArrayBuffer>) => unknown
}

/**
 * 입장 토큰. crypto.randomUUID → getRandomValues → Math.random 순서
 * randomUUID는 보안 컨텍스트(https, localhost)에서만 있다. LAN 주소의 http 개발 서버는 getRandomValues로 만든다
 */
export function createClientToken(source: CryptoLike | undefined = globalThis.crypto): string {
  try {
    if (typeof source?.randomUUID === 'function') return source.randomUUID().toLowerCase()
    if (typeof source?.getRandomValues === 'function') {
      const bytes = new Uint8Array(16)
      source.getRandomValues(bytes)
      return formatUuid(bytes)
    }
  } catch {
    // 아래 대체 방식으로
  }
  return createUuid(Math.random)
}
