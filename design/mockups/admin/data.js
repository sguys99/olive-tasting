/*
 * 관리자 시안 공용 가상 데이터 (가짜 이름, 번호 뒤 4자리도 가짜. 12/3)
 * - 응답 모양은 구현할 adminOverview 응답의 초안이다. 시안 3안이 같은 값을 쓴다
 * - 시나리오 ?state=
 *   live(기본, 12/8 19:42 행사 중) | early(19:04 막 시작) | after(12/9 오전, 모두 마침과 구매 클릭)
 *   noresv(예약 명단 없음: reservations 시트가 비었을 때) | pin(PIN 입력 화면) | pinwrong(PIN 틀림, 남은 횟수 3)
 *   pinlocked(5회 틀려 10분 거부) | loading | error(이전 값 유지 + 갱신 실패)
 * - 기호: 오일 ①②③, 발사믹 A B C. 선호 3 매우 좋음, 2 좋음, 1 보통
 * - 관리자 본인도 참석자 중 한 명(isAdmin)이며 일반 참석자처럼 집계한다(decisions.md 12/3)
 */
(function () {
  var products = [
    { id: 'trofico-4drops', symbol: '①', group: 'oil', nameKo: '트로피코 4Drops', img: 'bottle-trofico.webp' },
    { id: 'vassilakis-mg200', symbol: '②', group: 'oil', nameKo: '바실라키스 MG200', img: 'bottle-vassilakis-mg200.webp' },
    { id: 'vassilakis-eg200', symbol: '③', group: 'oil', nameKo: '바실라키스 EG200', img: 'bottle-vassilakis-eg200.webp' },
    { id: 'valeri-dark', symbol: 'A', group: 'balsamic', nameKo: '발레리 다크', img: 'bottle-valeri-dark.webp' },
    { id: 'castelli-white', symbol: 'B', group: 'balsamic', nameKo: '카스텔리 이오티 화이트', img: 'bottle-castelli-white.webp' },
    { id: 'castelli-dark', symbol: 'C', group: 'balsamic', nameKo: '카스텔리 이오티 다크', img: 'bottle-castelli-dark.webp' },
  ]
  var ids = products.map(function (p) { return p.id })

  // 예약 12명 + 예약 없이 온 1명(walk-in). r: 제품 순서대로 선호(0 = 아직 기록 없음), memo: 제품 ID → 메모
  // live 기준 진행. joined: 입장 시각(null = 미입장), active: 마지막 활동
  var people = [
    { name: '홍길동', last4: '0001', reserved: true, joined: '19:01', active: '19:41', r: [3, 2, 3, 3, 2, 0], sms: true, visit: 2, memo: { 'vassilakis-eg200': '목 뒤가 칼칼해요 ㅎㅎ', 'valeri-dark': '졸인 무화과 같은 단맛' } },
    { name: '김철수', last4: '0002', reserved: true, joined: '19:02', active: '19:40', r: [2, 3, 1, 2, 2, 2], sms: false, visit: 1, done: true, memo: { 'vassilakis-mg200': '피자랑 같이 먹으니 딱 좋네요' } },
    { name: '이영희', last4: '0003', reserved: true, joined: '19:02', active: '19:42', r: [3, 2, 2, 3, 0, 0], sms: true, visit: 1, memo: { 'trofico-4drops': '아이스크림에 뿌리니 과일 향이 확 살아나요' } },
    { name: '박영수', last4: '0004', reserved: true, joined: '19:03', active: '19:38', r: [1, 2, 3, 0, 0, 0], sms: true, visit: 3, memo: { 'vassilakis-eg200': '토마토 줄기 냄새 같아요' } },
    { name: '최순자', last4: '0005', reserved: true, joined: '19:05', active: '19:39', r: [2, 2, 3, 2, 1, 0], sms: false, visit: 1, memo: {} },
    { name: '정다운', last4: '0006', reserved: true, joined: '19:06', active: '19:12', r: [3, 0, 0, 0, 0, 0], sms: true, visit: 1, memo: {}, stalled: true },
    { name: '한별', last4: '0007', reserved: true, joined: '19:08', active: '19:42', r: [3, 3, 2, 3, 3, 3], sms: true, visit: 2, done: true, admin: true, memo: { 'valeri-dark': '오늘 제일 좋았어요' } },
    { name: '윤하나', last4: '0008', reserved: true, joined: '19:15', active: '19:41', r: [2, 1, 1, 2, 3, 0], sms: false, visit: 1, memo: { 'castelli-white': '배 향이 나요. 상큼해서 놀람' } },
    { name: '서지혜', last4: '0009', reserved: true, joined: '19:21', active: '19:40', r: [2, 3, 0, 0, 0, 0], sms: true, visit: 1, memo: { 'vassilakis-mg200': '광고 문자 보내지 마세요 010', hiddenId: true } },
    { name: '오민재', last4: '0010', reserved: true, joined: null, active: null, r: [0, 0, 0, 0, 0, 0], sms: false, visit: 0, memo: {} },
    { name: '홍길동', last4: '0011', reserved: true, joined: null, active: null, r: [0, 0, 0, 0, 0, 0], sms: false, visit: 0, memo: {} },
    { name: '강하람', last4: '0012', reserved: true, joined: '19:30', active: '19:42', r: [3, 2, 0, 0, 0, 0], sms: true, visit: 1, memo: {} },
    { name: '문지원', last4: '0013', reserved: false, joined: '19:24', active: '19:41', r: [2, 3, 3, 1, 0, 0], sms: true, visit: 1, memo: { 'vassilakis-eg200': '제 입엔 좀 강했어요' } },
  ]
  // 동명이인(홍길동 0001, 0011): 뒤 4자리로만 구분된다. 시안이 이 경우를 보여야 한다

  var tagsBy = {
    'trofico-4drops': ['과일향', '부드러움'], 'vassilakis-mg200': ['부드러움', '고소함'], 'vassilakis-eg200': ['풀향', '매운맛'],
    'valeri-dark': ['단맛', '숙성향'], 'castelli-white': ['산뜻함', '산미'], 'castelli-dark': ['과일향', '숙성향'],
  }

  function clone(x) { return JSON.parse(JSON.stringify(x)) }

  function build(state) {
    var list = clone(people)
    var now = '2026-12-08T19:42:10+09:00'
    if (state === 'early') {
      now = '2026-12-08T19:04:30+09:00'
      list.forEach(function (p) {
        var t = p.joined ? Number(p.joined.slice(3)) : 99
        if (!p.joined || p.joined.slice(0, 2) !== '19' || t > 4) { p.joined = null; p.active = null; p.r = [0, 0, 0, 0, 0, 0]; p.memo = {}; p.done = false; p.stalled = false }
        else { p.active = '19:04'; p.r = [p.r[0] ? 2 : 0, 0, 0, 0, 0, 0]; p.memo = {}; p.done = false }
      })
    }
    if (state === 'after') {
      now = '2026-12-09T10:15:00+09:00'
      list.forEach(function (p, i) {
        if (!p.joined) return
        p.r = p.r.map(function (v, j) { return v || ((i + j) % 3) + 1 })
        p.done = true; p.stalled = false; p.active = '21:' + String(10 + i).padStart(2, '0')
        p.homePick = ids[(i * 2) % 6]
      })
    }
    var participants = list.map(function (p) {
      var ratings = {}
      ids.forEach(function (id, j) {
        if (!p.r[j]) return
        ratings[id] = { rating: p.r[j], tags: tagsBy[id].slice(0, (j % 2) + 1), memo: p.memo[id] || '', hidden: !!(p.memo.hiddenId && p.memo[id]) }
      })
      return {
        name: p.name, phoneLast4: p.last4, reserved: state === 'noresv' ? null : p.reserved,
        joinedAt: p.joined, lastActiveAt: p.active, recorded: Object.keys(ratings).length, done: !!p.done,
        stalled: !!p.stalled, consentSms: p.sms, visitNo: p.visit, homePick: p.homePick || null, isAdmin: !!p.admin, ratings: ratings,
      }
    })
    if (state === 'noresv') participants = participants.filter(function (p) { return p.joinedAt })

    var byProduct = products.map(function (pr) {
      var counts = { 3: 0, 2: 0, 1: 0 }, memos = []
      participants.forEach(function (p) {
        var r = p.ratings[pr.id]; if (!r) return
        counts[r.rating]++
        if (r.memo) memos.push({ text: r.memo, hidden: r.hidden, by: p.name, last4: p.phoneLast4 })
      })
      return { productId: pr.id, counts: counts, responses: counts[3] + counts[2] + counts[1], memos: memos }
    })

    var after = state === 'after'
    var clicks = {
      shop: after ? { 'valeri-dark': 5, 'vassilakis-eg200': 3, 'trofico-4drops': 2, 'castelli-white': 1 } : { 'vassilakis-mg200': 1 },
      cardSave: after ? 6 : 0, cardShare: after ? 3 : 0,
    }
    var joined = participants.filter(function (p) { return p.joinedAt })
    return {
      ok: true,
      serverVersion: '2026-12-05.1',
      now: now,
      event: { eventId: '20261208-picb', title: '그리스의 오일과 모데나의 발사믹, 그리고 피아이씨비의 저녁', venue: 'PICB', startsAt: '2026-12-08T19:00:00+09:00', guests: 12, writeLockAt: '2026-12-15T23:59:59+09:00' },
      events: [
        { eventId: '20261208-picb', label: '12.8 PICB' },
        { eventId: '20261013-sette', label: '10.13 쎄떼 (가상)' },
      ],
      reservationsLoaded: state !== 'noresv',
      summary: {
        reserved: state === 'noresv' ? null : participants.filter(function (p) { return p.reserved }).length,
        joined: joined.length,
        walkIn: state === 'noresv' ? null : participants.filter(function (p) { return p.joinedAt && !p.reserved }).length,
        done: participants.filter(function (p) { return p.done }).length,
        records: participants.reduce(function (s, p) { return s + p.recorded }, 0),
        memos: byProduct.reduce(function (s, b) { return s + b.memos.length }, 0),
        consentSms: joined.filter(function (p) { return p.consentSms }).length,
        returning: joined.filter(function (p) { return p.visitNo >= 2 }).length,
      },
      groups: { oil: { openFor: joined.filter(function (p) { return p.recorded >= 3 }).length }, balsamic: { openFor: participants.filter(function (p) { return p.done }).length } },
      products: byProduct,
      clicks: clicks,
      participants: participants,
    }
  }

  var q = new URLSearchParams(location.search)
  var state = q.get('state') || 'live'
  window.ADMIN_PRODUCTS = products
  window.ADMIN_STATE = state
  window.ADMIN_DATA = ['loading', 'pin', 'pinwrong', 'pinlocked'].indexOf(state) >= 0 ? null : build(state === 'error' ? 'live' : state)
  window.ADMIN_PIN = state === 'pinwrong' ? { error: 'wrong', remaining: 3 } : state === 'pinlocked' ? { error: 'locked', retryAfterMin: 10 } : null
})()
