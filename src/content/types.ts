// 콘텐츠 타입. JSON 원본(src/content/**/*.json)의 형태와 화면에서 쓰는 형태를 정의한다
// ID와 값은 API 계약, apps-script/Code.gs의 CONFIG와 같아야 한다

/** 제품 묶음. 결과 잠금과 향미 태그 목록의 단위 */
export type ProductGroup = 'oil' | 'balsamic'

/** 선호 3단계. 3 매우 좋음, 2 좋음, 1 보통 */
export type Rating = 1 | 2 | 3

export type OilFlavorTag = '풀향' | '과일향' | '고소함' | '쓴맛' | '매운맛' | '부드러움'
export type BalsamicFlavorTag = '단맛' | '산미' | '과일향' | '숙성향' | '진한 점도' | '산뜻함'
/** 향미 태그. 한국어 라벨 문자열을 그대로 저장한다 */
export type FlavorTag = OilFlavorTag | BalsamicFlavorTag

/** 제품 ID (예: trofico-4drops). 회차가 바뀌어도 같은 제품은 같은 ID를 쓴다 */
export type ProductId = string

/** 결과 잠금 방식. group은 묶음 3종 완료 시 그 묶음, all은 6종 완료 시 전체 */
export type ResultUnlock = 'group' | 'all'

/**
 * 화면에 노출하지 않는 관리용 정보
 * - sources: 문구, 수치의 출처 (소개서 페이지 등)
 * - pending: 운영팀 확인이 필요한 항목 (TODO(확정 필요))
 */
export interface ContentMeta {
  sources: string[]
  pending: string[]
}

export interface ProductMetric {
  label: string
  value: string
  /** 기준값 등 보조 설명 */
  note?: string
}

export interface ShopLink {
  /** 자사몰 상품 번호 (shop_view/?idx=N) */
  idx: number
  /** 용량 등 링크 구분 표기. 링크가 하나면 null */
  label: string | null
}

export interface ProductShop extends ShopLink {
  /** 보조 링크 (예: 다른 용량) */
  extra: ShopLink[]
}

export interface Product {
  id: ProductId
  /** 시음 기호: ①②③ 또는 A, B, C */
  symbol: string
  group: ProductGroup
  nameKo: string
  nameEn: string
  producer: string
  origin: string
  /** 한 줄 특징 */
  tagline: string
  /** 생산자, 산지, 맛 이야기 (습니다체) */
  story: string
  metrics: ProductMetric[]
  /** 소개서 기준 일반 추천 페어링. 회차별 코스 페어링은 TastingEvent.pairing */
  suggestedPairing: string | null
  /**
   * 병 누끼 (public/images/bottles/<제품 ID>.webp). 알파 경계에 꼭 맞게 잘라 여백이 없으므로
   * 고정 높이 + width: auto로 그리면 6병의 위아래 끝이 맞는다. alt는 "{제품명} 병"
   */
  image: ImageAsset
  shop: ProductShop
  meta: ContentMeta
}

export interface EventGroup {
  group: ProductGroup
  /** 시음 순서대로 나열한 제품 ID */
  productIds: ProductId[]
}

/** 회차별 제품 페어링, 집에서 해볼 요리 (운영팀 제공) */
export interface EventProductPairing {
  course: string | null
  recipe: string | null
}

/** 회차 JSON 원본 형태 */
export interface EventData {
  /** 회차 코드. QR 주소 #/e/<eventId> */
  eventId: string
  title: string
  /** 메인 제목을 의미 단위로 끊은 줄 (DESIGN.md 3.3). 공백으로 이으면 title과 같다. 마지막 줄이 강조 */
  titleLines: string[]
  eyebrow: string
  subtitle: string
  /** 시작 일시 (ISO 8601, KST) */
  startsAt: string
  /** 화면용 날짜 표기 */
  dateLabel: string
  venue: { name: string }
  guests: number
  /** 시음 순서. 묶음 순서대로, 묶음 안은 제품 순서대로 */
  groups: EventGroup[]
  /** 이 일시 이후 신규 입장, 기록 저장, 동의 변경 잠금 (ISO 8601, KST) */
  writeLockAt: string
  resultUnlock: ResultUnlock
  /** 자사몰 링크 utm_campaign 값 */
  utmCampaign: string
  /** 운영팀 제공 전이면 null */
  pairing: Record<ProductId, EventProductPairing> | null
  meta: ContentMeta
}

/** 화면에서 쓰는 회차. order는 groups를 펼친 시음 순서 */
export interface TastingEvent extends EventData {
  order: ProductId[]
}

export interface RatingOption {
  value: Rating
  label: string
}

/** 회차와 무관한 공통 시음 콘텐츠 (tasting.json) */
export interface TastingContent {
  groupLabels: Record<ProductGroup, string>
  /** 영문 그룹명 (시음 순서, 상세 상단 바의 label-en. DESIGN.md 5.2) */
  groupLabelsEn: Record<ProductGroup, string>
  flavorTags: {
    oil: OilFlavorTag[]
    balsamic: BalsamicFlavorTag[]
  }
  /** 높은 값부터 */
  ratings: RatingOption[]
  shop: {
    baseUrl: string
    utmSource: string
    utmMedium: string
  }
}

/** 이미지 한 장. src는 public/ 기준 상대 경로, 화면에서는 assetUrl()로 base를 붙인다 */
export interface ImageAsset {
  src: string
  width: number
  height: number
  alt: string
}

/** 회차와 무관한 화면 문구와 브랜드 자산 (copy.json) */
export interface SiteCopy {
  site: {
    /** 브라우저 탭 제목 */
    title: string
    /** 브랜드 사이트 주소 (UTM 없음) */
    brandUrl: string
  }
  brand: {
    logo: {
      alt: string
      width: number
      height: number
      /** 어두운 바탕용 (밝은 워드마크) */
      onDark: string
      /** 밝은 바탕용 (어두운 워드마크) */
      onLight: string
    }
    /** 메인 장면 사진. 모드마다 한 장 */
    scene: { dark: ImageAsset; light: ImageAsset }
  }
  theme: {
    /** 모드 버튼의 보이는 글자: 다크일 때 (누르면 라이트) */
    toLight: string
    /** 모드 버튼의 보이는 글자: 라이트일 때 (누르면 다크) */
    toDark: string
    /** 읽기 이름 보충 ("밝게" + " 보기" = "밝게 보기") */
    srSuffix: string
  }
  /** 브랜드 대기 화면 (4단계 메인 구현 전). {day}는 회차 날짜 */
  waiting: { note: string }
  /** 없는 회차 코드 */
  notFound: { title: string; body: string; link: string; linkSrSuffix: string }
  /** 공용 컴포넌트 문구 (DESIGN.md 5.2~5.14) */
  ui: UiCopy
}

/** 공용 컴포넌트 문구. {이름} 자리는 fillCopy로 채운다 */
export interface UiCopy {
  /** 본문 건너뛰기 링크 */
  skipToContent: string
  /** 새 탭 링크의 읽기 이름 보충 */
  newTabSr: string
  /** 저장 상태 (5.9) */
  save: { saved: string; saving: string; offline: string; error: string }
  /** 데이터 대기 (5.14) */
  loading: string
  /** 기호 레일 nav 이름 (8장) */
  rail: { label: string }
  /** 진행률 읽기 문구. {done}, {total} */
  progress: { sr: string }
  /** 상세 상단 바. positionSr은 {index}, {total} */
  detailBar: { close: string; positionSr: string }
  /** 하단 탭 (5.10) */
  tabs: {
    label: string
    tasting: string
    results: string
    records: string
    /** 결과 잠김 부제 */
    resultsLocked: string
    /** 결과 열림 부제 */
    resultsOpen: string
    /** 잠긴 결과 탭을 누르면 뜨는 토스트 */
    resultsLockedToast: string
  }
  /** 동의 행의 필수, 선택 표시 */
  consent: { required: string; optional: string }
}
