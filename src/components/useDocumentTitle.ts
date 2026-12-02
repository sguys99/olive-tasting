// 화면별 브라우저 탭 제목 (document.title)
// - 형식은 copy.json site.titleFormat (예: "내 기록, VANAPLACE 시음 노트"). 화면 이름이 없으면 site.title만
// - 데스크톱 탭과 방문 기록, 휴대폰 브라우저의 공유 시트(페이지 제목), 화면 읽기 프로그램이 쓴다
// - 링크 미리보기(og)와는 무관하다. 크롤러는 해시 경로를 구분하지 못해 index.html의 정적 제목, og 태그 하나만 읽는다
import { useEffect } from 'react'
import { copy, fillCopy } from '../content/index.ts'

export function documentTitle(page?: string): string {
  return page ? fillCopy(copy.site.titleFormat, { page, site: copy.site.title }) : copy.site.title
}

export function useDocumentTitle(page?: string): void {
  useEffect(() => {
    document.title = documentTitle(page)
  }, [page])
}
