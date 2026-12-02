#!/usr/bin/env node
// 동시 입력 시뮬레이션 (plan.md 8단계, 12/2 시험의 재현용)
// - 참석자마다 독립 브라우저 컨텍스트(시크릿, 390x844)를 열고, 동시에 입장한 뒤 정해진 시간 안에 6병을 기록한다
// - 저장 완료 판정은 앱이 기기에 남기는 값으로 한다: 세션 등록 완료(registered), 6병 모두 서버 저장 시각(updatedAt),
//   재전송 큐(vp-queue) 비어 있음, 한 병을 골랐으면 서버 확인 값(homePickSynced)이 같음
// - Apps Script 호출(POST)은 네트워크에서 가로채 동작별 ok, busy, timeout, 오류를 센다
//   목 API(로컬 dev)는 네트워크가 없으므로 개발 로그([api] mock ...)로 센다
// - 전화번호는 가짜(010-0000-00NN)만 쓰고 콘솔과 결과 파일에 남기지 않는다
// - 이름은 "<prefix>01"~. prefix에 "테스트"가 있어야 한다 (Code.gs deleteTestData가 지우는 대상)
//
// 사용
//   node scripts/load-test.mjs                                   배포 주소, 12명, 10초
//   node scripts/load-test.mjs --url http://localhost:5182/olive-tasting/#/e/20261208-picb --users 3 --window 3
//   옵션: --users N  --prefix 부하테스트  --window 초  --timeout 초  --headed  --home-pick  --no-finish
//         --out 결과.json  --api-match script.google  --mock-fail busy:0.3 (목 API 실패 주입)
//   브라우저: 환경 변수 CHROME_PATH (없으면 --chrome 경로)

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'

const DEFAULT_URL = 'https://sguys99.github.io/olive-tasting/#/e/20261208-picb'
const POLL_MS = 250
const VIEWPORT = { width: 390, height: 844 }

// ---------- 인자 ----------

const { values: args } = parseArgs({
  options: {
    url: { type: 'string', default: DEFAULT_URL },
    users: { type: 'string', default: '12' },
    prefix: { type: 'string', default: '부하테스트' },
    window: { type: 'string', default: '10' },
    timeout: { type: 'string', default: '90' },
    headed: { type: 'boolean', default: false },
    'home-pick': { type: 'boolean', default: false },
    'no-finish': { type: 'boolean', default: false },
    out: { type: 'string' },
    'api-match': { type: 'string', default: 'script.google' },
    'mock-fail': { type: 'string' },
    chrome: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
})

if (args.help) {
  const lines = readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1)
  console.log(lines.slice(0, lines.findIndex((l) => !l.startsWith('//'))).join('\n'))
  process.exit(0)
}

const userCount = Number(args.users)
const windowMs = Number(args.window) * 1000
const timeoutMs = Number(args.timeout) * 1000
if (!Number.isInteger(userCount) || userCount < 1 || userCount > 99) fatal('--users는 1~99')
if (!(windowMs >= 0) || !(timeoutMs > 0)) fatal('--window, --timeout은 초 단위 숫자')
if (!args.prefix.includes('테스트')) fatal('--prefix에 "테스트"가 있어야 합니다 (deleteTestData 대상)')

const eventId = decodeURIComponent(args.url.match(/#\/e\/([^/?#]+)/)?.[1] ?? '')
if (!eventId) fatal('--url에 회차 경로(#/e/<회차 코드>)가 없습니다')

const executablePath = args.chrome ?? process.env.CHROME_PATH
if (!executablePath) fatal('브라우저 경로가 없습니다. CHROME_PATH 또는 --chrome')

// ---------- 회차 콘텐츠 (src/content가 기준) ----------

const contentDir = new URL('../src/content/', import.meta.url)
const readContent = (path) => JSON.parse(readFileSync(new URL(path, contentDir), 'utf8'))

let event
try {
  event = readContent(`events/${eventId}.json`)
} catch {
  fatal(`src/content/events/${eventId}.json이 없습니다`)
}
const copy = readContent('copy.json')
const tasting = readContent('tasting.json')
const products = event.groups.flatMap((g) => g.productIds).map((id) => readContent(`products/${id}.json`))

// 화면 문구 (접근성 이름으로 찾는다)
const label = {
  name: copy.entry.name.label,
  phone: copy.entry.phone.label,
  privacy: copy.entry.consent.privacy.label,
  submit: copy.entry.submit,
  memo: copy.tasting.memo.label,
  finish: copy.tasting.finish.action,
  recordsTab: copy.ui.tabs.records,
  ratingGroup: (p) => copy.tasting.ratingSr.replace('{symbol}', p.symbol),
  nextPrefix: copy.detail.nav.nextSr.split('{')[0].trim(),
}
const ratingLabel = new Map(tasting.ratings.map((r) => [r.value, r.label]))

// ---------- 도움 함수 ----------

function fatal(message) {
  console.error(`오류: ${message}`)
  process.exit(1)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)))
const pad2 = (n) => String(n).padStart(2, '0')
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const sec = (ms) => (ms === undefined || ms === null ? '-' : (ms / 1000).toFixed(1))

/** 사용자 번호로 정해지는 의사 난수 (같은 인자면 같은 기록) */
function seeded(seed) {
  let s = seed * 2654435761 >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 6병 기록 계획: 선호, 태그 1~2개, 짧은 메모 */
function planRecords(index) {
  const rand = seeded(index + 1)
  const memos = ['첫맛이 부드러워요', '끝맛이 길어요', '샐러드에 어울릴 듯', '향이 진해요', '산뜻해요', '빵에 찍어 먹고 싶어요']
  return products.map((p, i) => {
    const tags = [...tasting.flavorTags[p.group]].sort(() => rand() - 0.5).slice(0, rand() < 0.5 ? 1 : 2)
    const rating = [3, 2, 1][Math.floor(rand() * 3)]
    return { product: p, rating, tags, memo: `${memos[(index + i) % memos.length]} ${pad2(index + 1)}` }
  })
}

/** 페이지 안에서 저장 상태 읽기 (localStorage만 본다. 이름, 전화번호는 세션에 없다) */
function readSaveState(id) {
  const parse = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? 'null')
    } catch {
      return null
    }
  }
  const session = parse(`vp-session:${id}`)
  const queue = parse('vp-queue')
  const records = Object.values(session?.records ?? {})
  return {
    hasSession: Boolean(session),
    registration: session?.registration ?? null,
    joinError: session?.joinError ?? null,
    rated: records.filter((r) => r && r.rating !== undefined && r.rating !== null).length,
    saved: records.filter((r) => r && r.rating !== undefined && r.rating !== null && r.updatedAt).length,
    queued: Array.isArray(queue?.entries) ? queue.entries.length : 0,
    homePick: session?.homePick ?? null,
    homePickSynced: session?.homePickSynced ?? null,
  }
}

// ---------- 요청 집계 ----------

function createCounter() {
  return { requests: 0, ok: 0, busy: 0, timeout: 0, network: 0, other: 0, byAction: {} }
}

function countResult(counter, action, outcome, ms) {
  counter.requests += 1
  const kind = outcome === 'ok' ? 'ok' : outcome === 'busy' || outcome === 'timeout' || outcome === 'network' ? outcome : 'other'
  counter[kind] += 1
  const a = (counter.byAction[action] ??= { requests: 0, ok: 0, fail: {}, maxMs: 0 })
  a.requests += 1
  if (kind === 'ok') a.ok += 1
  else a.fail[outcome] = (a.fail[outcome] ?? 0) + 1
  if (Number.isFinite(ms)) a.maxMs = Math.max(a.maxMs, Math.round(ms))
}

/** Apps Script 호출 관찰: POST → 302 → 최종 응답(JSON). 요청 본문은 action, items 수만 읽는다 */
function watchNetwork(context, counter, apiMatch) {
  const started = new WeakMap()
  const rootOf = (req) => {
    let r = req
    while (r.redirectedFrom()) r = r.redirectedFrom()
    return r
  }
  const isApi = (req) => req.method() === 'POST' && req.url().includes(apiMatch)
  const actionOf = (req) => {
    try {
      const body = JSON.parse(req.postData() ?? '{}')
      return body.action === 'saveRatings' ? `saveRatings(${body.items?.length ?? '?'})` : String(body.action)
    } catch {
      return 'unknown'
    }
  }
  context.on('request', (req) => {
    if (isApi(req)) started.set(req, Date.now())
  })
  context.on('requestfinished', async (req) => {
    const root = rootOf(req)
    if (!isApi(root)) return
    const res = await req.response().catch(() => null)
    if (!res || (res.status() >= 300 && res.status() < 400)) return // 리다이렉트 중간 단계
    const ms = Date.now() - (started.get(root) ?? Date.now())
    let outcome = `http_${res.status()}`
    if (res.ok()) {
      try {
        const body = JSON.parse(await res.text())
        outcome = body.ok === true ? 'ok' : String(body.error ?? 'server_error')
      } catch {
        outcome = 'not_json'
      }
    }
    countResult(counter, actionOf(root), outcome, ms)
  })
  context.on('requestfailed', (req) => {
    const root = rootOf(req)
    if (!isApi(root)) return
    const ms = Date.now() - (started.get(root) ?? Date.now())
    // 앱이 20초에 abort하면 timeout, 그 밖의 끊김은 network
    const aborted = /abort/i.test(req.failure()?.errorText ?? '')
    countResult(counter, actionOf(root), aborted && ms >= 19_000 ? 'timeout' : 'network', ms)
  })
}

/** 목 API 개발 로그: "[api] mock saveRatings ok 512ms" */
function watchMockLog(page, counter) {
  page.on('console', (msg) => {
    const m = msg.text().match(/^\[api\] mock (\S+) (\S+) (\d+)ms/)
    if (m) countResult(counter, m[1], m[2], Number(m[3]))
  })
}

// ---------- 참석자 한 명 ----------

function createUser(browser, index) {
  const name = `${args.prefix}${pad2(index + 1)}`
  const phone = `010-0000-00${pad2(index + 1)}` // 가짜 번호. 출력하지 않는다
  const plan = planRecords(index)
  const counter = createCounter()
  const result = {
    name,
    ok: false,
    error: null,
    enterMs: null, // 시작 버튼 → 시음 화면
    registeredMs: null, // 시작 버튼 → 서버 등록 확인
    recordMs: null, // 시음 화면 → 마지막 탭
    saveLagMs: null, // 마지막 탭 → 저장 완료
    savedCount: 0,
    pageErrors: 0,
    counter,
  }
  let context
  let page
  let submitAt = 0
  let lastTapAt = 0
  let stopPoll = false
  let pollDone

  async function prepare() {
    context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: 'ko-KR',
      timezoneId: 'Asia/Seoul',
      reducedMotion: 'reduce',
    })
    if (args['mock-fail']) {
      await context.addInitScript((v) => localStorage.setItem('vp-mock:fail', v), args['mock-fail'])
    }
    watchNetwork(context, counter, args['api-match'])
    page = await context.newPage()
    watchMockLog(page, counter)
    page.on('pageerror', () => (result.pageErrors += 1))
    await page.goto(args.url, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    await page.getByLabel(label.name, { exact: true }).fill(name)
    await page.getByLabel(label.phone, { exact: true }).fill(phone)
    await page.getByRole('checkbox', { name: new RegExp(escapeRe(label.privacy)) }).check({ force: true })
  }

  /** 등록, 저장 완료 시각을 따로 기록하는 감시 (기록 입력과 동시에 돈다) */
  function startPolling() {
    pollDone = (async () => {
      while (!stopPoll) {
        const s = await page.evaluate(readSaveState, eventId).catch(() => null)
        const now = Date.now()
        if (s) {
          result.savedCount = s.saved
          result.lastState = s
          if (result.registeredMs === null && s.registration === 'registered') result.registeredMs = now - submitAt
          if (s.registration === 'failed') result.error ??= `등록 실패(${s.joinError ?? '?'})`
          const pickOk = !args['home-pick'] || (s.homePick !== null && s.homePickSynced === s.homePick)
          if (lastTapAt && s.registration === 'registered' && s.saved === products.length && s.queued === 0 && pickOk) {
            result.saveLagMs = now - lastTapAt
            result.ok = true
            return
          }
        }
        await sleep(POLL_MS)
      }
    })()
  }

  async function run(startAt) {
    const offset = Math.round(Math.random() * 500) // 동시 탭이 기계적으로 겹치지 않게 사람마다 조금씩
    submitAt = Date.now()
    await page.getByRole('button', { name: label.submit }).click()
    await page.waitForURL(/\/tasting/, { timeout: 30_000 })
    const enteredAt = Date.now()
    result.enterMs = enteredAt - submitAt
    startPolling()

    // 6병을 window 안에 고르게: 병마다 선호 → 태그 → 메모 → 다음
    const slot = windowMs / products.length
    const at = (i, f) => sleep(startAt + offset + slot * (i + f) - Date.now())
    for (const [i, rec] of plan.entries()) {
      const p = rec.product
      const slide = page.getByRole('region', { name: `${p.symbol} ${p.nameKo}`, exact: true })
      await at(i, 0)
      await slide
        .getByRole('group', { name: label.ratingGroup(p), exact: true })
        .getByRole('button', { name: ratingLabel.get(rec.rating), exact: true })
        .click()
      for (const [k, tag] of rec.tags.entries()) {
        await at(i, 0.2 + k * 0.15)
        await slide.getByRole('button', { name: tag, exact: true }).click()
      }
      await at(i, 0.55)
      await slide.getByLabel(label.memo, { exact: true }).fill(rec.memo)
      lastTapAt = Date.now()
      if (i < plan.length - 1) {
        await at(i, 0.85)
        await slide.getByRole('button', { name: new RegExp(`^${escapeRe(label.nextPrefix)}`) }).click()
      }
    }
    result.lastRecordTapAt = lastTapAt

    if (!args['no-finish']) {
      const last = plan[plan.length - 1].product
      await page
        .getByRole('region', { name: `${last.symbol} ${last.nameKo}`, exact: true })
        .getByRole('button', { name: label.finish, exact: true })
        .click()
      lastTapAt = Date.now()
    }

    if (args['home-pick']) {
      // 매우 좋음을 준 첫 병, 없으면 첫 병
      const pick = (plan.find((r) => r.rating === 3) ?? plan[0]).product
      await page.getByRole('link', { name: new RegExp(`^${escapeRe(label.recordsTab)}`) }).click()
      await page.getByRole('radio', { name: new RegExp(`^${escapeRe(`${pick.symbol} ${pick.nameKo}`)},`) }).click()
      lastTapAt = Date.now()
    }
    result.recordMs = lastTapAt - enteredAt
  }

  async function waitSaved() {
    if (!pollDone) return
    let timer
    const timedOut = new Promise((resolve) => (timer = setTimeout(() => resolve('timeout'), timeoutMs)))
    const outcome = await Promise.race([pollDone.then(() => 'done'), timedOut])
    clearTimeout(timer)
    stopPoll = true
    await pollDone.catch(() => {})
    if (outcome === 'timeout' && !result.ok) {
      const s = result.lastState
      result.error ??= s
        ? `시간 초과(저장 ${s.saved}/${products.length}, 큐 ${s.queued}, 등록 ${s.registration})`
        : '시간 초과'
    }
  }

  async function close() {
    stopPoll = true
    await context?.close().catch(() => {})
  }

  return { result, prepare, run, waitSaved, close }
}

// ---------- 표 출력 ----------

/** 한글은 두 칸으로 세어 열을 맞춘다 */
function width(s) {
  let w = 0
  for (const ch of String(s)) w += /[ᄀ-ᇿ　-鿿가-힯＀-￯]/.test(ch) ? 2 : 1
  return w
}

function printTable(headers, rows) {
  const widths = headers.map((h, c) => Math.max(width(h), ...rows.map((r) => width(r[c]))))
  const line = (cells) => cells.map((v, c) => String(v) + ' '.repeat(widths[c] - width(v))).join('  ')
  console.log(line(headers))
  console.log(widths.map((w) => '-'.repeat(w)).join('  '))
  for (const r of rows) console.log(line(r))
}

// ---------- 실행 ----------

async function main() {
  const startedAt = new Date()
  console.log(`회차 ${eventId}, ${userCount}명, 기록 ${args.window}초, 저장 대기 ${args.timeout}초`)
  console.log(`주소 ${args.url}`)
  console.log(`이름 ${args.prefix}01~${pad2(userCount)}${args['home-pick'] ? ', 한 병 고르기 포함' : ''}${args['no-finish'] ? ', 기록 마치기 생략' : ''}`)

  const browser = await chromium.launch({ executablePath, headless: !args.headed })
  const users = Array.from({ length: userCount }, (_, i) => createUser(browser, i))

  try {
    // 1) 모두 입장 폼까지 채워 두고
    const prepared = await Promise.allSettled(users.map((u) => u.prepare()))
    prepared.forEach((p, i) => {
      if (p.status === 'rejected') users[i].result.error = `준비 실패: ${firstLine(p.reason)}`
    })
    const ready = users.filter((u) => !u.result.error)
    console.log(`입장 폼 준비 ${ready.length}/${userCount}. 동시에 시작합니다`)

    // 2) 동시에 시작 버튼 → 기록
    const startAt = Date.now() + 300
    await sleep(startAt - Date.now())
    const runs = await Promise.allSettled(ready.map((u) => u.run(startAt + 1500)))
    runs.forEach((r, i) => {
      if (r.status === 'rejected') ready[i].result.error = `입력 실패: ${firstLine(r.reason)}`
    })
    console.log(`입력 끝 (${sec(Date.now() - startAt)}초). 저장 완료를 기다립니다`)

    // 3) 저장 완료까지
    await Promise.all(ready.map((u) => u.waitSaved()))
  } finally {
    await Promise.all(users.map((u) => u.close()))
    await browser.close()
  }

  const results = users.map((u) => u.result)
  const rows = results.map((r) => [
    r.name,
    sec(r.enterMs),
    sec(r.registeredMs),
    sec(r.recordMs),
    sec(r.saveLagMs),
    `${r.savedCount}/${products.length}`,
    r.counter.requests,
    r.counter.requests - r.counter.ok,
    r.counter.busy,
    r.counter.timeout,
    r.counter.network + r.counter.other,
    r.ok ? '' : (r.error ?? '미완료'),
  ])
  console.log('')
  printTable(['참석자', '입장', '등록', '기록', '탭→저장', '저장', '요청', '재시도', 'busy', 'timeout', '오류', '실패'], rows)
  console.log('(시간은 초. 입장: 시작 버튼→시음 화면, 등록: 시작 버튼→서버 등록 확인, 기록: 시음 화면→마지막 탭, 탭→저장: 마지막 탭→모두 저장됨)')

  const lags = results.map((r) => r.saveLagMs).filter((v) => v !== null)
  const total = (key) => results.reduce((n, r) => n + r.counter[key], 0)
  const byAction = {}
  for (const r of results) {
    for (const [action, a] of Object.entries(r.counter.byAction)) {
      const t = (byAction[action] ??= { requests: 0, ok: 0, fail: {}, maxMs: 0 })
      t.requests += a.requests
      t.ok += a.ok
      t.maxMs = Math.max(t.maxMs, a.maxMs)
      for (const [k, v] of Object.entries(a.fail)) t.fail[k] = (t.fail[k] ?? 0) + v
    }
  }
  const summary = {
    saved: results.reduce((n, r) => n + r.savedCount, 0),
    expected: userCount * products.length,
    completedUsers: results.filter((r) => r.ok).length,
    avgSaveLagMs: lags.length ? Math.round(lags.reduce((a, b) => a + b, 0) / lags.length) : null,
    maxSaveLagMs: lags.length ? Math.max(...lags) : null,
    requests: total('requests'),
    busy: total('busy'),
    timeout: total('timeout'),
    network: total('network'),
    otherErrors: total('other'),
    pageErrors: results.reduce((n, r) => n + r.pageErrors, 0),
    byAction,
  }

  console.log('')
  console.log(`저장 ${summary.saved}/${summary.expected}건, 완료 ${summary.completedUsers}/${userCount}명`)
  console.log(`마지막 탭 → 저장 완료: 평균 ${sec(summary.avgSaveLagMs)}초, 최대 ${sec(summary.maxSaveLagMs)}초`)
  console.log(
    `요청 ${summary.requests}건: busy ${summary.busy}, timeout ${summary.timeout}, network ${summary.network}, 기타 오류 ${summary.otherErrors}` +
      (summary.requests === 0 ? ' (요청을 못 봤습니다. --api-match 또는 목 API 개발 로그 확인)' : ''),
  )
  for (const [action, a] of Object.entries(byAction).sort()) {
    const fails = Object.entries(a.fail).map(([k, v]) => `${k} ${v}`).join(', ')
    console.log(`  ${action}: ${a.ok}/${a.requests} ok, 최장 ${sec(a.maxMs)}초${fails ? `, 실패 ${fails}` : ''}`)
  }
  if (summary.pageErrors) console.log(`페이지 스크립트 오류 ${summary.pageErrors}건`)

  if (args.out) {
    mkdirSync(dirname(args.out), { recursive: true })
    const options = { url: args.url, users: userCount, prefix: args.prefix, window: args.window, timeout: args.timeout, homePick: args['home-pick'], finish: !args['no-finish'] }
    writeFileSync(args.out, JSON.stringify({ startedAt: startedAt.toISOString(), options, summary, users: results }, null, 2))
    console.log(`결과 파일 ${args.out}`)
  }

  process.exitCode = summary.completedUsers === userCount ? 0 : 1
}

function firstLine(err) {
  return String(err?.message ?? err).split('\n')[0]
}

// 오류 전체(호출 기록)에는 입력값이 들어갈 수 있어 첫 줄만 찍는다
main().catch((err) => {
  console.error(`오류: ${firstLine(err)}`)
  process.exit(1)
})
