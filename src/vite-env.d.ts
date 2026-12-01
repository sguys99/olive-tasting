/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Apps Script 웹 앱 실행 주소. 비어 있으면 목 API로 동작 */
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
