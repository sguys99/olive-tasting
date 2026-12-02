/*
 * 취향 카드 시안 공용 가상 데이터 (참석자 한 사람의 기록, 가짜 값)
 * - 기기에는 이름과 전화번호가 남지 않는다(12/1 결정). 카드에 이름을 넣지 않는다
 * - records[]: productId, preference ('3' 매우 좋음, '2' 좋음, '1' 보통, null 미기록), tags(최대 3), memo(60자, 없으면 '')
 * - homePick: "집에서도 즐기고 싶은 한 병"으로 고른 제품 ID (6종 기록 뒤에만 고를 수 있음, 없으면 null)
 * - table: 오늘의 결과 집계 중 카드에 쓸 수 있는 값 (6종 모두 열렸을 때만)
 * - 시나리오는 ?state= 로 고른다
 *   all(기본, 6종 기록 + 한 병 고름) | nopick(6종 기록, 한 병 아직) | partial(4종만 기록, 카드 잠김) | flat(매우 좋음 0개, 태그 적음) | many(매우 좋음 4개)
 * - 시안 3안이 같은 값을 쓴다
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
  var order = ['trofico-4drops', 'vassilakis-mg200', 'vassilakis-eg200', 'valeri-dark', 'castelli-white', 'castelli-dark']

  var base = {
    'trofico-4drops': { preference: '2', tags: ['과일향', '부드러움'], memo: '아이스크림에 뿌리니 과일 향이 살아나요' },
    'vassilakis-mg200': { preference: '2', tags: ['고소함', '부드러움'], memo: '' },
    'vassilakis-eg200': { preference: '3', tags: ['풀향', '매운맛', '쓴맛'], memo: '목 뒤가 칼칼한데 자꾸 생각나요' },
    'valeri-dark': { preference: '3', tags: ['단맛', '숙성향', '진한 점도'], memo: '졸인 무화과 같은 단맛' },
    'castelli-white': { preference: '1', tags: ['산뜻함'], memo: '' },
    'castelli-dark': { preference: '2', tags: ['숙성향', '산미'], memo: '' },
  }

  function records(over) {
    return order.map(function (id) {
      var r = Object.assign({}, base[id], (over && over[id]) || {})
      return { productId: id, preference: r.preference, tags: r.tags, memo: r.memo }
    })
  }

  var scenarios = {
    all: { records: records(), homePick: 'valeri-dark' },
    nopick: { records: records(), homePick: null },
    partial: {
      records: records({ 'castelli-white': { preference: null, tags: [], memo: '' }, 'castelli-dark': { preference: null, tags: [], memo: '' } }),
      homePick: null,
    },
    flat: {
      records: records({
        'vassilakis-eg200': { preference: '2', tags: ['풀향'], memo: '' },
        'valeri-dark': { preference: '2', tags: [], memo: '' },
        'trofico-4drops': { tags: [], memo: '' },
      }),
      homePick: 'vassilakis-mg200',
    },
    many: {
      records: records({ 'trofico-4drops': { preference: '3' }, 'castelli-dark': { preference: '3' } }),
      homePick: 'vassilakis-eg200',
    },
  }

  var m = /[?&]state=(\w+)/.exec(location.search)
  var state = m && scenarios[m[1]] ? m[1] : 'all'

  window.TASTE_FIXTURE = {
    state: state,
    event: {
      eventId: '20261208-picb',
      title: '그리스의 오일과 모데나의 발사믹, 그리고 피아이씨비의 저녁',
      dateLabel: '12.8 TUE 19:00',
      dateShort: '2026.12.8',
      venue: 'PICB',
      // 다음 시음회 안내 (decisions.md 12/2): vanaplace.com 메인, 카드에는 주소 글자만
      nextLink: 'https://vanaplace.com/?utm_source=tasting&utm_medium=card&utm_campaign=20261208_picb',
      nextLabel: 'vanaplace.com',
    },
    products: products,
    order: order,
    records: scenarios[state].records,
    homePick: scenarios[state].homePick,
    // 6종 모두 열렸을 때의 테이블 값 (results/data.js all과 같은 숫자)
    table: { participants: 12, favoriteId: 'valeri-dark', favoriteCount: 7 },
  }
})()
