/*
 * 결과 시안 공용 가상 데이터 (12명, 가짜 값)
 * - 응답 모양은 src/lib/results.ts ResultsResponse와 같다: participants, updatedAt, groups.{oil,balsamic}.{unlocked, products[]}
 * - products[]: productId, counts {'3' 매우 좋음, '2' 좋음, '1' 보통}, responses, tags [{tag, count}] (많은 순), memos [최신순]
 * - 시나리오는 ?state= 로 고른다: oil(기본, 오일만 열림) | all(6종 완료, 오늘의 최애) | none(모두 잠김) | early(막 열림, 3명) | loading | error
 * - 시안 3안이 같은 값을 쓴다. 숫자를 바꾸면 세 시안이 함께 바뀐다
 */
(function () {
  var products = {
    'trofico-4drops': { symbol: '①', group: 'oil', nameKo: '트로피코 4Drops', img: 'bottle-trofico.webp', w: 178 },
    'vassilakis-mg200': { symbol: '②', group: 'oil', nameKo: '바실라키스 MG200', img: 'bottle-vassilakis-mg200.webp', w: 187 },
    'vassilakis-eg200': { symbol: '③', group: 'oil', nameKo: '바실라키스 EG200', img: 'bottle-vassilakis-eg200.webp', w: 184 },
    'valeri-dark': { symbol: 'A', group: 'balsamic', nameKo: '발레리 다크', img: 'bottle-valeri-dark.webp', w: 151 },
    'castelli-white': { symbol: 'B', group: 'balsamic', nameKo: '카스텔리 이오티 화이트', img: 'bottle-castelli-white.webp', w: 142 },
    'castelli-dark': { symbol: 'C', group: 'balsamic', nameKo: '카스텔리 이오티 다크', img: 'bottle-castelli-dark.webp', w: 142 },
  }

  // 12명 모두 기록한 최종 집계
  var full = {
    'trofico-4drops': {
      counts: { 3: 5, 2: 5, 1: 2 },
      tags: [['과일향', 7], ['부드러움', 6], ['풀향', 4], ['고소함', 2]],
      memos: ['아이스크림에 뿌리니 과일 향이 확 살아나요', '생각보다 순해서 빵에 찍어 먹고 싶어요', '끝에 살짝 고소함이 남아요'],
    },
    'vassilakis-mg200': {
      counts: { 3: 4, 2: 6, 1: 2 },
      tags: [['부드러움', 8], ['고소함', 6], ['과일향', 3], ['풀향', 2]],
      memos: ['피자랑 같이 먹으니 딱 좋네요', '매일 쓰기 좋은 맛', '둥글고 편안해요. 집에 두고 싶음', '셋 중에 제일 무난했어요'],
    },
    'vassilakis-eg200': {
      counts: { 3: 6, 2: 2, 1: 4 },
      tags: [['풀향', 8], ['쓴맛', 6], ['매운맛', 6], ['과일향', 1]],
      memos: ['목 뒤가 칼칼해요 ㅎㅎ', '토마토 줄기 냄새 같아요', '제 입엔 좀 강했어요', '샐러드에 뿌리면 최고일 듯', '이게 진짜 올리브 맛이구나'],
    },
    'valeri-dark': {
      counts: { 3: 7, 2: 4, 1: 1 },
      tags: [['단맛', 8], ['숙성향', 7], ['진한 점도', 6], ['과일향', 2]],
      memos: ['졸인 무화과 같은 단맛', '숟가락으로 떠먹고 싶을 만큼 진해요', '오늘 제일 좋았어요', '치즈에 올려 보고 싶다'],
    },
    'castelli-white': {
      counts: { 3: 3, 2: 6, 1: 3 },
      tags: [['산뜻함', 8], ['산미', 7], ['과일향', 4], ['단맛', 1]],
      memos: ['화이트 발사믹은 처음 먹어 봐요', '배 향이 나요. 상큼해서 놀람', '닭 요리랑 잘 맞았어요'],
    },
    'castelli-dark': {
      counts: { 3: 5, 2: 5, 1: 2 },
      tags: [['과일향', 6], ['숙성향', 5], ['단맛', 5], ['진한 점도', 2]],
      memos: ['A보다 덜 달고 깔끔해요', '나무 향이 은은하게 남아요'],
    },
  }

  // 발사믹 진행 중(9명 기록)일 때 오일은 10명 기록
  var oilPartial = {
    'trofico-4drops': { counts: { 3: 4, 2: 4, 1: 2 }, tags: [['과일향', 6], ['부드러움', 5], ['풀향', 3], ['고소함', 1]], memos: full['trofico-4drops'].memos.slice(0, 2) },
    'vassilakis-mg200': { counts: { 3: 3, 2: 5, 1: 2 }, tags: [['부드러움', 7], ['고소함', 5], ['과일향', 2], ['풀향', 1]], memos: full['vassilakis-mg200'].memos.slice(0, 3) },
    'vassilakis-eg200': { counts: { 3: 5, 2: 2, 1: 3 }, tags: [['풀향', 7], ['매운맛', 5], ['쓴맛', 5]], memos: full['vassilakis-eg200'].memos.slice(0, 4) },
  }

  // 막 열렸을 때: 3명만 기록
  var oilEarly = {
    'trofico-4drops': { counts: { 3: 1, 2: 2, 1: 0 }, tags: [['과일향', 2], ['부드러움', 1]], memos: [] },
    'vassilakis-mg200': { counts: { 3: 2, 2: 1, 1: 0 }, tags: [['부드러움', 2]], memos: ['피자랑 같이 먹으니 딱 좋네요'] },
    'vassilakis-eg200': { counts: { 3: 1, 2: 0, 1: 2 }, tags: [], memos: [] },
  }

  function toProducts(ids, table) {
    return ids.map(function (id) {
      var r = table[id]
      return {
        productId: id,
        counts: { '3': r.counts[3], '2': r.counts[2], '1': r.counts[1] },
        responses: r.counts[3] + r.counts[2] + r.counts[1],
        tags: r.tags.map(function (t) { return { tag: t[0], count: t[1] } }),
        memos: r.memos.slice(),
      }
    })
  }

  var OIL = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200']
  var BAL = ['valeri-dark', 'castelli-white', 'castelli-dark']
  var at = '2026-12-08T20:14:00+09:00'

  var scenarios = {
    oil: { participants: 12, updatedAt: at, groups: { oil: { unlocked: true, products: toProducts(OIL, oilPartial) }, balsamic: { unlocked: false, products: [] } } },
    all: { participants: 12, updatedAt: '2026-12-08T20:52:00+09:00', groups: { oil: { unlocked: true, products: toProducts(OIL, full) }, balsamic: { unlocked: true, products: toProducts(BAL, full) } } },
    none: { participants: 12, updatedAt: at, groups: { oil: { unlocked: false, products: [] }, balsamic: { unlocked: false, products: [] } } },
    early: { participants: 7, updatedAt: '2026-12-08T19:41:00+09:00', groups: { oil: { unlocked: true, products: toProducts(OIL, oilEarly) }, balsamic: { unlocked: false, products: [] } } },
  }

  // 이 기기 참석자(나)의 선호. 3 매우 좋음, 2 좋음, 1 보통
  var mine = { 'trofico-4drops': 2, 'vassilakis-mg200': 3, 'vassilakis-eg200': 1, 'valeri-dark': 3, 'castelli-white': 2, 'castelli-dark': 3 }
  // 시나리오별로 내가 기록한 병 (잠금 부제, "이어서 기록하기" 대상)
  var mineDone = {
    oil: ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark'],
    all: OIL.concat(BAL),
    none: ['trofico-4drops', 'vassilakis-mg200'],
    early: OIL.slice(),
  }

  window.RESULTS_FIXTURE = {
    products: products,
    order: OIL.concat(BAL),
    groupLabels: { oil: '올리브오일', balsamic: '발사믹' },
    ratingLabels: { '3': '매우 좋음', '2': '좋음', '1': '보통' },
    scenarios: scenarios,
    mine: mine,
    mineDone: mineDone,
    // 오늘의 최애: 매우 좋음 수가 가장 많은 병, 동률이면 시음 순서가 앞선 병 (lib/results.ts pickFavorite)
    favorite: 'valeri-dark',
    copy: {
      title: '오늘의 결과',
      participants: '{count}명 참여',
      responses: '{count}명 기록',
      updatedAt: '{time} 기준',
      lockedOil: '오일 3종을 모두 기록하면 결과가 열립니다',
      lockedBalsamic: '발사믹 3종을 모두 기록하면 결과가 열립니다',
      lockedAction: '이어서 기록하기',
      favoriteTitle: '오늘의 최애',
      favoriteNote: '매우 좋음을 가장 많이 받은 병',
      favoriteLocked: '6병을 모두 기록하면 오늘의 최애가 열립니다',
      tags: '많이 고른 향미',
      memos: '익명 메모',
      noMemos: '아직 남긴 메모가 없어요',
      noTags: '아직 고른 향미가 없어요',
      mine: '내 선택',
      error: '불러오기 실패, 다시 시도하는 중',
      loading: '불러오는 중',
    },
  }
})()
