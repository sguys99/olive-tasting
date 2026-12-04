// localStorage 접근. 접근이 막히거나(사파리 개인 정보 보호 등) 용량이 차도 예외를 밖으로 내보내지 않는다

export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** 메모리 저장소. localStorage를 못 쓸 때와 테스트에서 쓴다 */
export function createMemoryStorage(initial: Record<string, string> = {}): KeyValueStorage & {
  dump(): Record<string, string>
} {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, String(value)),
    removeItem: (key) => void map.delete(key),
    dump: () => Object.fromEntries(map),
  }
}

/** 브라우저 localStorage. 쓰기 확인에 실패하면 메모리 저장소로 대체 (새로고침하면 사라짐) */
export function getBrowserStorage(): KeyValueStorage {
  try {
    const ls = globalThis.localStorage
    if (ls) {
      const probe = 'vp-probe'
      ls.setItem(probe, '1')
      ls.removeItem(probe)
      return ls
    }
  } catch {
    // 아래 메모리 저장소로
  }
  return createMemoryStorage()
}

/** JSON 읽기. 없거나 손상되었거나 접근 실패면 undefined */
export function readJson(storage: KeyValueStorage, key: string): unknown {
  try {
    const raw = storage.getItem(key)
    return raw === null ? undefined : (JSON.parse(raw) as unknown)
  } catch {
    return undefined
  }
}

/** JSON 쓰기. 실패(용량 초과 등)하면 false */
export function writeJson(storage: KeyValueStorage, key: string, value: unknown): boolean {
  try {
    storage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function readText(storage: KeyValueStorage, key: string): string | null {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

export function writeText(storage: KeyValueStorage, key: string, value: string): void {
  try {
    storage.setItem(key, value)
  } catch {
    // 무시
  }
}

export function removeKey(storage: KeyValueStorage, key: string): void {
  try {
    storage.removeItem(key)
  } catch {
    // 무시
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
