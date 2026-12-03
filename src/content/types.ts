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

/**
 * 코스 한 접시 (코스 페이지, decisions.md 2026-12-03). 요리 이름은 pairing[productId].course가 원천이라 여기 두지 않는다
 * note: 이 병을 요리에 어떻게 썼는지 한두 줄(운영팀 제공). 받기 전이면 null이고 화면에 줄을 만들지 않는다
 */
export interface EventCourseItem {
  productId: ProductId
  note: string | null
}

/** 회차 저녁 코스. items는 코스 순서 */
export interface EventCourse {
  /** 코스 페이지 맨 위 대표 사진. 없으면 null */
  image: ImageAsset | null
  items: EventCourseItem[]
}

/**
 * 취향 카드의 다음 시음회 안내 링크 (decisions.md 2026-12-02)
 * 링크는 buildNextEventUrl로 UTM을 붙여 쓴다: url?utm_source=tasting&utm_medium=<utmMedium>&utm_campaign=<회차 utmCampaign>
 */
export interface NextEventLink {
  /** UTM을 붙이기 전 주소. 12/3부터 협업 레스토랑 페이지(해시 주소면 UTM은 # 앞에 붙는다) */
  url: string
  /** 카드 이미지 맨 아래에 찍는 주소 글자 (링크 주소와 따로, 브랜드 주소) */
  cardHost: string
  /** utm_medium 값 (취향 카드: card) */
  utmMedium: string
  /** 링크 글자 */
  label: string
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
  /** 취향 카드의 다음 시음회 안내 링크 */
  nextEvent: NextEventLink
  /** 운영팀 제공 전이면 null */
  pairing: Record<ProductId, EventProductPairing> | null
  /** 코스 페이지 (decisions.md 2026-12-03). 코스가 없는 회차는 null */
  course: EventCourse | null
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
    /** 브라우저 탭 제목. 메인(입장)과 index.html 정적 제목, og:title */
    title: string
    /** 메인 밖 화면의 탭 제목. {page} 화면 이름, {site} title (예: "내 기록, VANAPLACE 시음 노트") */
    titleFormat: string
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
  /** 없는 회차 코드 */
  notFound: { title: string; body: string; link: string }
  /** 공용 컴포넌트 문구 (DESIGN.md 5.2~5.14) */
  ui: UiCopy
  /** 메인(입장) */
  entry: EntryCopy
  /** 오늘의 시음 순서. 묶음 이름, 선호 라벨, 향미 태그는 tasting.json */
  tasting: TastingCopy
  /** 제품 상세. 닫기 라벨은 ui.detailBar */
  detail: DetailCopy
  /** 오늘의 결과 */
  results: ResultsCopy
  /** 내 기록 */
  records: RecordsCopy
  /** 코스 */
  course: CourseCopy
  /** 협업 레스토랑 */
  places: PlacesCopy
  /** 관리자 화면 (plan.md 7-a). 키가 많아 JSON 모양을 그대로 쓴다 */
  admin: (typeof import('./copy.json'))['admin']
  /** 출처와 확인 대기 문구 (TODO(확정 필요)). 화면에 노출하지 않는다 */
  meta: ContentMeta
}

/** 공용 컴포넌트 문구. {이름} 자리는 fillCopy로 채운다 */
export interface UiCopy {
  /** 본문 건너뛰기 링크 */
  skipToContent: string
  /** 새 탭 링크의 읽기 이름 보충 */
  newTabSr: string
  /** 저장 상태 (5.9) */
  /** offline, error는 화면 읽기용 전체 문구. 상단 바에 보이는 글자는 offlineShort, errorShort (360px에서 넘치지 않게, 12/3) */
  save: { saved: string; saving: string; offline: string; error: string; offlineShort: string; errorShort: string }
  /** 데이터 대기 (5.14) */
  loading: string
  /** 기호 레일 nav 이름 (8장) */
  rail: { label: string; pendingSr: string }
  /** 진행률. sr은 읽기 문구, label은 영역 이름, count는 보이는 "n/6". {done}, {total} */
  progress: { sr: string; label: string; count: string }
  /** 상세 상단 바. positionSr은 {index}, {total} */
  /** close: 시음 순서에서 왔을 때, closeRecords: 내 기록에서 왔을 때, closeCourse: 코스에서 왔을 때 */
  detailBar: { close: string; closeRecords: string; closeCourse: string; positionSr: string }
  /** 하단 탭 (5.10) */
  tabs: {
    label: string
    tasting: string
    course: string
    results: string
    records: string
    /** 결과 잠김 부제 */
    resultsLocked: string
    /** 결과 열림 부제 */
    resultsOpen: string
    /** 잠긴 결과 탭을 누르면 뜨는 토스트 */
    resultsLockedToast: string
    /** 오일 결과만 열린 상태의 부제 "오일 열림" (DESIGN.md 5.10) */
    resultsPartial: string
    /** 발사믹 결과만 열린 상태의 부제 "발사믹 열림" (오일보다 발사믹을 먼저 다 기록한 드문 경우) */
    resultsPartialBalsamic: string
  }
  /** 동의 행의 필수, 선택 표시 */
  consent: { required: string; optional: string }
  /** 공통 토스트 (5.11). offline은 연결 끊김, online은 복귀, network는 재전송 대기, generic은 그 밖의 실패 */
  toast: { offline: string; online: string; network: string; generic: string }
  /** 토큰이 서버에 없을 때 (invalid_token) */
  session: {
    expired: string
    /** 등록 실패 뒤 메인(입장)으로 돌아가는 링크 */
    reenter: string
  }
  /** 쓰기 잠금 이후 (write_locked) 공통 안내 */
  writeLocked: string
  /** 회차 안의 없는 화면 경로 */
  pageNotFound: { title: string; link: string }
}

/** 동의 행 하나. details는 펼침 상세 초안, {retention}은 보유 기간 */
export interface ConsentRowCopy {
  label: string
  helper: string
  /** TODO(확정 필요): 운영팀 동의 문구 검토 전 초안 */
  details: string[]
}

/** 코스 페이지 문구 (DESIGN.md 5.17) */
/** 협업 레스토랑 페이지와 결과, 내 기록 아래 진입 블록 (DESIGN.md 5.18). {count} 장소 수, {name} 장소 이름 */
export interface PlacesCopy {
  title: string
  withRounds: string
  others: string
  today: string
  naver: string
  naverSr: string
  pickSr: string
  mapAlt: string
  inset: string
  closeResults: string
  closeRecords: string
  outro: string
  outroUrl: string
  entryTitle: string
  entryBody: string
  entryGo: string
  source: string
}

export interface CourseCopy {
  /** 화면 이름. 탭 제목과 sr-only h1 */
  title: string
  /** 입장 전 손님의 돌아가기 (왼쪽 위) */
  close: string
  /** 병 줄의 읽기 이름 보충. 입장 후 상세로, 입장 전 입장 화면으로 */
  productSr: string
  guestProductSr: string
}

/** 메인(입장) 문구 (5.12) */
export interface EntryCopy {
  /** 한 줄 안내. {lineup} 자리에 lineup을 강조해 넣는다 */
  lead: string
  /** {oil}, {balsamic}은 묶음별 제품 수 */
  lineup: string
  /** 코스 페이지 링크 (회차에 코스가 있을 때만) */
  courseLink: string
  formTitle: string
  /** {guests}는 회차 인원 */
  formNote: string
  name: { label: string; placeholder: string }
  phone: { label: string; placeholder: string; helper: string }
  consent: {
    privacy: ConsentRowCopy
    sms: ConsentRowCopy
    /** TODO(확정 필요): 상세 펼침 버튼 (5.12에 없는 요소) */
    detailsToggle: string
    /** TODO(확정 필요): {contact}는 운영팀 문의처 */
    contact: string
    /** TODO(확정 필요): 상세의 {retention} 값. 비어 있으면 그 줄을 숨긴다 (운영팀 확정 전) */
    retention: string
    /** TODO(확정 필요): contact의 {contact} 값. 비어 있으면 문의 줄을 숨긴다 */
    contactInfo: string
  }
  submit: string
  /** 입력 오류 (validate.ts 오류 코드와 짝). invalidSr은 제출 실패 sr-only 상태 */
  errors: {
    nameRequired: string
    /** {max}는 NAME_MAX */
    nameTooLong: string
    /** =, +, -, @ 로 시작하는 이름 (name_invalid) */
    nameInvalid: string
    phoneRequired: string
    phoneInvalid: string
    consentRequired: string
    invalidSr: string
  }
  /** 다른 기기 복원 후 토스트 */
  restored: string
  /** 저장된 세션으로 다시 열었을 때 토스트 */
  resumed: string
  /** 쓰기 잠금 이후 신규 입장 불가 */
  closed: string
}

/** 시음 순서 문구 (5.6~5.8) */
export interface TastingCopy {
  listLabel: string
  hint: string
  viewProduct: string
  /** 제품 보기 링크의 읽기 이름 보충. {symbol}, {name} */
  viewProductSr: string
  /** 선호 그룹 읽기 이름. {symbol} */
  ratingSr: string
  /** count는 {count} */
  tags: { title: string; count: string; maxToast: string }
  /** count는 {count}. invalid는 memo_invalid */
  memo: { label: string; placeholder: string; note: string; count: string; invalid: string }
  /** {group}은 tasting.json 묶음 이름 */
  nextGroup: string
  unlocked: Record<ProductGroup, string> & { action: string }
  /** 묶음 마지막 병 아래 결과 링크 ("오일 결과 보기 →"). 묶음이 열렸을 때만 (src/lib/tastingFlow.ts groupResultsLink) */
  resultsLink: Record<ProductGroup, string>
  /** {total}은 회차 제품 수 */
  allDone: string
  writeLocked: string
  /**
   * 마지막 병 아래 "기록 마치기"와 결과 한 줄 (src/lib/finish.ts)
   * {total}, {done}, {pending}은 병 수, {symbol}은 제품 기호. *Any는 남은 병 수를 모를 때
   */
  finish: {
    action: string
    sending: string
    saved: string
    savedSome: string
    missing: string
    none: string
    goto: string
    offline: string
    offlineAny: string
    retrying: string
    retryingAny: string
    reenter: string
    closed: string
    invalid: string
  }
}

/** 제품 상세 문구 (5.13) */
export interface DetailCopy {
  sections: { producer: string; metrics: string; pairing: string; recipe: string; myRecord: string }
  /** 어울리는 음식의 2열 라벨 (확정 시안 pairing/b.html): 오늘 코스 메뉴, 집에서(소개서 추천) */
  pairingRows: { course: string; home: string }
  noPairing: string
  noRecord: string
  recordAction: string
  editAction: string
  noTagsMemo: string
  buy: string
  /** 보조 구매 링크. {label}은 ShopLink.label (예: 100ml) */
  buyOption: string
  /** 이전/다음 바. *Sr은 aria-label, {symbol}, {name} */
  nav: {
    label: string
    prev: string
    next: string
    first: string
    last: string
    prevSr: string
    nextSr: string
    prevNoneSr: string
    nextNoneSr: string
  }
}

/** 오늘의 결과 문구 (4.4) */
export interface ResultsCopy {
  title: string
  /**
   * 잠긴 묶음 (5.15). actionFrom: "이어서 기록하기" 읽기 이름 꼬리 {symbol}, {name}
   * recorded, notRecorded: 잠긴 묶음의 병별 읽기 이름 (기록함, 기록 전)
   */
  locked: Record<ProductGroup, string> & { action: string; actionFrom: string; recorded: string; notRecorded: string }
  /** {count} */
  participants: string
  /** {count} */
  responses: string
  /** {time}은 집계 시각 (예: 19:42) */
  updatedAt: string
  /** 이 기기에서는 묶음을 다 기록했지만 서버 반영 전 (잠금 문구 대신) */
  syncing: string
  error: string
  /** lead: 최애 제목 첫 줄(둘째 줄은 제품명). count: {total}명 중 {count}명 (note 뒤에 쉼표로) */
  favorite: { title: string; lead: string; count: string; note: string; locked: string; none: string }
  /** 기록 인원이 참여 인원 절반 미만일 때 묶음 제목 아래. {count} */
  early: string
  distribution: string
  /** 이름표 목록 읽기 이름. {name} */
  distributionOf: string
  /** {label}은 선호 라벨, {count} */
  distributionSr: string
  /** 읽기 이름. 화면에는 짧은 라벨 tagsShort */
  tags: string
  tagsShort: string
  /** {tag}, {count} */
  tagSr: string
  noTags: string
  /** 읽기 이름. 화면에는 짧은 라벨 memosShort */
  memos: string
  memosShort: string
  /** 메모 펼침 {count} / 접기 */
  memoMore: string
  memoLess: string
  noMemos: string
  noResponses: string
  /** 향미와 메모가 모두 없을 때 */
  noTagsMemos: string
  mine: string
}

/** 내 기록 문구 (4.5) */
export interface RecordsCopy {
  title: string
  /** {name}은 이 기기에 저장된 이름 */
  owner: string
  /** {done}, {total} */
  summary: string
  /** 모두 기록했을 때 {total}. "6병 중 6병"의 숫자 반복을 피한다 */
  summaryDone: string
  empty: string
  emptyAction: string
  favorites: string
  noFavorites: string
  /** 시음 순서대로 6종 전체 */
  all: string
  /** 반복되는 링크("제품 보기", "기록 고치기", 구매)에 붙는 읽기용 꼬리. {symbol}, {name} */
  itemSr: string
  /**
   * 나가기 (decisions.md 2026-12-02, 12-03): 탭 화면 상단 바. 확인 한 번 뒤 세션을 지우고 입장 화면으로
   * sending, offline은 {pending}(아직 서버에 가지 않은 병 수), unsaved는 등록 실패 상태
   */
  switch: {
    action: string
    question: string
    note: string
    sending: string
    offline: string
    unsaved: string
    confirm: string
    cancel: string
    busy: string
  }
  /**
   * 문자 수신 동의 변경 (P1, decisions.md 2026-12-02). 체크 행 아래 한 줄
   * note: 바꿀 수 있는 마지막 날({month}, {day}: 쓰기 잠금 일시의 한국 시간), locked: 쓰기 잠금 이후,
   * rejected: 서버가 거부해 되돌아감(쓰기 잠금 외)
   */
  sms: { label: string; helper: string; note: string; locked: string; rejected: string }
  /**
   * 집에서도 즐기고 싶은 한 병 (P2, 선택 4 A안, DESIGN.md 5.16)
   * title은 선반 제목이자 카드 안 문구. hint는 {symbol}, {name}(매우 좋음 첫 병). locked는 6종 기록 전,
   * closed는 쓰기 잠금 뒤, rejected는 서버가 거부해 되돌아감
   * picked는 고른 순간 읽어 주는 짧은 문장: {symbol}, {name}, {josa}(을/를, josaEulReul)
   */
  pick: {
    title: string
    note: string
    hint: string
    none: string
    choose: string
    locked: string
    closed: string
    rejected: string
    picked: string
  }
  /**
   * 취향 카드 (P2, 선택 4 A안, DESIGN.md 5.16). title은 영역의 sr 제목
   * shareText는 {name}, 둘째 줄은 회차 JSON nextEvent.label과 주소. alt는 {symbol}, {name}, {sentence}
   */
  card: {
    title: string
    empty: string
    busy: string
    error: string
    retry: string
    save: string
    share: string
    saved: string
    shareCancel: string
    shareFail: string
    hold: string
    openExternal: string
    note: string
    shareText: string
    alt: string
  }
}

/** 협업 레스토랑의 회차 기록 (places.json). eventId가 있으면 그 회차 당일에 "오늘"로 표시한다 */
export interface PlaceRound {
  /** 정렬용 (YYYY-MM 또는 YYYY-MM-DD) */
  date: string
  label: string
  eventId?: string
}

/** 협업 레스토랑 (plan.md 7-a, decisions.md 2026-12-03). 소개 문구는 자료가 없어 두지 않는다 */
export interface Place {
  id: string
  name: string
  gu: string
  naverUrl: string
  lat: number
  lng: number
  rounds: PlaceRound[]
}

export interface PlacesContent {
  places: Place[]
  meta: ContentMeta
}

/** 서울 지도 (scripts/map/build-seoul-map.py가 만든다. 손으로 고치지 않는다) */
export interface SeoulMap {
  viewBox: [number, number, number, number]
  outline: string
  districts: string
  river: string
  guCenters: Record<string, [number, number]>
  /** 장소 ID → viewBox 좌표 */
  points: Record<string, [number, number]>
  source: string
}
