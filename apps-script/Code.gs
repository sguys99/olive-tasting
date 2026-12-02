/**
 * VANAPLACE 시음회 기록 API (Apps Script 웹 앱)
 *
 * - 컨테이너 바인딩 스크립트 전제: 기록용 스프레드시트의 확장 프로그램 > Apps Script에 붙여넣는다
 * - 시트 ID를 코드에 넣지 않는다 (SpreadsheetApp.getActiveSpreadsheet() 사용)
 * - 처음 한 번 setup()을 실행해 시트 3종, 헤더, 열 서식을 만든다 (코드를 바꾼 뒤에도 다시 실행, 여러 번 실행해도 안전)
 * - 테스트 데이터 정리: 편집기에서 deleteTestData() 실행
 * - 코드를 고친 뒤에는 배포 관리 > 수정 > 새 버전으로 재배포해야 반영된다 (README.md 참고)
 * - 런타임: V8
 *
 * @OnlyCurrentDoc
 */

/**
 * 회차 설정
 * - 기준은 src/content/ JSON이다. 회차를 교체하거나 추가할 때 이 값도 함께 수정한다
 * - 지난 회차는 EVENTS에 남겨 두면 내 기록 열람과 결과 조회가 계속 동작한다 (쓰기는 writeLockAt 이후 거부)
 */
const CONFIG = {
  VERSION: '2026-12-02.3',

  // 결과 잠금: 'group' = 묶음(oil, balsamic)별 3종 완료 시 그 묶음 열람, 'all' = 6종 모두 완료 시 전체 열람
  RESULT_UNLOCK: 'group',

  // 묶음 순서 (results 응답의 groups 키)
  GROUPS: ['oil', 'balsamic'],

  // 향미 태그 허용 목록 (한국어 라벨 그대로 저장)
  TAGS: {
    oil: ['풀향', '과일향', '고소함', '쓴맛', '매운맛', '부드러움'],
    balsamic: ['단맛', '산미', '과일향', '숙성향', '진한 점도', '산뜻함']
  },

  // 회차 코드별 설정. writeLockAt 이후 join(신규), saveRating, updateProfile 거부
  EVENTS: {
    '20261208-picb': {
      writeLockAt: '2026-12-15T23:59:59+09:00',
      products: [
        { id: 'trofico-4drops', group: 'oil' },
        { id: 'vassilakis-mg200', group: 'oil' },
        { id: 'vassilakis-eg200', group: 'oil' },
        { id: 'valeri-dark', group: 'balsamic' },
        { id: 'castelli-white', group: 'balsamic' },
        { id: 'castelli-dark', group: 'balsamic' }
      ]
    }
  },

  LIMITS: {
    NAME_MAX: 20,
    MEMO_MAX: 60,
    TAGS_MAX: 3,
    BATCH_MAX: 6, // saveRatings 한 요청의 최대 항목 수 (한 회차 제품 수)
    BODY_MAX: 4000 // 요청 본문 최대 길이 (문자). saveRatings 6건 최대 약 3000자
  },

  LOCK_WAIT_MS: 13000, // 쓰기 잠금 획득 대기 시간 (12명 동시 저장 실측 최대 13초. 클라이언트 응답 대기 20초보다 짧게)
  ADMIN_LOCK_WAIT_MS: 30000, // 운영 함수(deleteTestData)의 잠금 대기 시간
  RESULTS_CACHE_SECONDS: 5, // results 집계 캐시 (쓰기 시 즉시 무효화)
  IDS_CACHE_SECONDS: 300, // 토큰 확인용 참석자 id 목록 캐시 (신규 입장 시 갱신)
  PREFORMAT_ROWS: 2000, // setup에서 숫자 형식(텍스트 '@', 일시)을 미리 적용해 두는 시트 행 수 (1행 헤더 포함). 체크박스는 미리 깔지 않음
  TIME_ZONE: 'Asia/Seoul', // 시트 표시용 시간대 (setup에서 적용)
  DATE_FORMAT: 'yyyy-mm-dd hh:mm:ss'
};

/** 시트 헤더 (순서 고정, API 계약 기준) */
const HEADERS = {
  participants: ['id', 'event_id', 'name', 'phone', 'consent_privacy_at', 'consent_sms', 'created_at'],
  ratings: ['participant_id', 'event_id', 'product_id', 'rating', 'tags', 'memo', 'hidden', 'updated_at'],
  clicks: ['participant_id', 'event_id', 'product_id', 'type', 'created_at']
};

/** 열별 서식: 텍스트('@')는 앞자리 0 보존과 자동 변환 방지, 일시는 운영팀 가독성 */
const COLUMN_FORMATS = {
  participants: {
    id: '@',
    event_id: '@',
    name: '@',
    phone: '@',
    consent_privacy_at: CONFIG.DATE_FORMAT,
    created_at: CONFIG.DATE_FORMAT
  },
  ratings: {
    participant_id: '@',
    event_id: '@',
    product_id: '@',
    tags: '@',
    memo: '@',
    updated_at: CONFIG.DATE_FORMAT
  },
  clicks: {
    participant_id: '@',
    event_id: '@',
    product_id: '@',
    type: '@',
    created_at: CONFIG.DATE_FORMAT
  }
};

/** 시트별 열 위치 (0부터). 헤더 순서는 계약으로 고정 */
const COL = Object.keys(HEADERS).reduce(function (acc, name) {
  acc[name] = {};
  HEADERS[name].forEach(function (h, i) {
    acc[name][h] = i;
  });
  return acc;
}, {});

const TAG_SEPARATOR = ', ';
const CLICK_TYPES = ['shop', 'share'];
const TEST_NAME_MARK = '테스트'; // deleteTestData 대상: 이름에 이 문자열이 들어간 참석자
const CACHE_VALUE_MAX = 90000; // CacheService 값 한도(100KB) 아래로 유지
const ROW_GROWTH = 100; // 미리 확보한 행을 다 쓴 경우 한 번에 늘리는 행 수
const ROW_MARGIN = 20; // 행을 늘리는 기준 여유 (잠금 안에서 읽은 마지막 행 뒤에 다른 값이 남아 있어도 서식 있는 행에 붙도록)
const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* =========================================================
 * 초기 설정과 운영 함수 (편집기에서 수동 실행)
 * ======================================================= */

/**
 * 시트 3종을 만들고 헤더, 열 서식, 기록 행의 hidden 체크박스를 적용한다. 여러 번 실행해도 안전하다
 * - 이미 있는 데이터는 지우지 않는다
 * - 헤더가 계약과 다르고 데이터가 있으면 멈추고 알린다
 * - 숫자 형식(텍스트 '@', 일시)은 여기서 PREFORMAT_ROWS행까지 미리 적용한다
 *   숫자 형식은 셀 내용이 아니므로 getLastRow()와 appendRow의 위치에 영향이 없다 (빈 셀로 남음)
 * - ratings.hidden 체크박스는 미리 깔지 않는다: 빈 셀에 체크박스를 넣으면 값이 FALSE가 되어 내용으로 잡히고,
 *   getLastRow()와 appendRow가 그 아래(2000행 이후)를 끝으로 본다. 새 기록 행은 append 직후 그 행에만 붙인다
 * - 2026-12-02.2까지의 setup이 깔아 둔 체크박스는 여기서 정리한다 (1열이 빈 행의 hidden 칸: 검증과 값 삭제, 기록 행: 체크박스 유지)
 * - 기록 중인 요청과 겹치지 않도록 쓰기 잠금 안에서 실행한다
 */
function setup() {
  resetSheetCache_();
  withLock_(setupSheets_, CONFIG.ADMIN_LOCK_WAIT_MS);
  invalidateAllCaches_();
  Logger.log('setup 완료: participants, ratings, clicks 시트 준비됨 (버전 ' + CONFIG.VERSION + ')');
}

function setupSheets_() {
  const ss = spreadsheet_();
  ss.setSpreadsheetTimeZone(CONFIG.TIME_ZONE);

  Object.keys(HEADERS).forEach(function (name) {
    const headers = HEADERS[name];
    const sheet = ss.getSheetByName(name) || ss.insertSheet(name);

    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    const current = headerRange.getValues()[0].map(function (v) {
      return String(v).trim();
    });
    const isBlank = current.every(function (v) {
      return v === '';
    });
    const isSame = current.join('|') === headers.join('|');

    if (!isSame) {
      if (!isBlank && sheet.getLastRow() > 1) {
        throw new Error(name + ' 시트의 1행 헤더가 계약과 다릅니다. 데이터를 보존하기 위해 멈춥니다. 헤더를 확인해 주세요.');
      }
      headerRange.setValues([headers]);
    }
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);

    // 행 수를 확보하고 2행부터 시트 끝까지 숫자 형식을 적용 (기존 행 포함, 값은 건드리지 않음)
    const maxRows = sheet.getMaxRows();
    if (maxRows < CONFIG.PREFORMAT_ROWS) sheet.insertRowsAfter(maxRows, CONFIG.PREFORMAT_ROWS - maxRows);
    applyRowFormats_(sheet, name, 2, sheet.getMaxRows() - 1);
    if (name === 'ratings') resetHiddenCheckboxes_(sheet);
  });

  // 새 스프레드시트의 기본 빈 시트(시트1, Sheet1) 정리
  ss.getSheets().forEach(function (sheet) {
    const name = sheet.getName();
    if (!HEADERS[name] && sheet.getLastRow() === 0 && sheet.getLastColumn() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sheet);
    }
  });
}

/**
 * ratings.hidden 칸의 체크박스를 기록 행에만 남긴다 (setup 전용)
 * - 1열(participant_id)이 빈 행: 데이터 검증과 값(FALSE)을 지운다. 그래야 getLastRow()가 마지막 기록 행을 가리킨다
 * - 기록 행: 기존 값(운영팀이 체크한 TRUE 포함)을 그대로 두고 체크박스를 적용한다. 빈 값이면 FALSE
 * - 순서: 검증을 먼저 지운 뒤 값을 쓴다 (체크박스가 남은 칸에 빈 값을 쓰면 FALSE로 남을 수 있음)
 */
function resetHiddenCheckboxes_(sheet) {
  const numRows = sheet.getMaxRows() - 1;
  if (numRows < 1) return;
  const keys = sheet.getRange(2, 1, numRows, 1).getValues();
  const range = sheet.getRange(2, COL.ratings.hidden + 1, numRows, 1);
  const current = range.getValues();
  const rule = checkboxRule_();
  const values = [];
  const rules = [];
  keys.forEach(function (k, i) {
    const isRecord = String(k[0]).trim() !== '';
    values.push([isRecord ? toBool_(current[i][0]) : '']);
    rules.push([isRecord ? rule : null]);
  });
  range.clearDataValidations();
  range.setValues(values);
  range.setDataValidations(rules);
}

/**
 * 이름에 "테스트"가 들어간 참석자와 그 참석자의 ratings, clicks 행을 지운다
 * - 편집기에서 수동 실행 전용 (doPost로 노출하지 않음)
 * - 로그에는 삭제 건수만 남긴다 (이름, 전화번호는 남기지 않음)
 */
function deleteTestData() {
  resetSheetCache_();
  const counts = withLock_(function () {
    const pTable = readColumns_('participants', 'name');
    const c = COL.participants;
    const ids = {};
    const pRows = [];
    pTable.rows.forEach(function (r, i) {
      if (unescapeCell_(r[c.name]).normalize('NFC').indexOf(TEST_NAME_MARK) < 0) return;
      pRows.push(i + 2);
      const id = String(r[c.id]).trim();
      if (id) ids[id] = true;
    });

    const rTable = readColumns_('ratings', 'participant_id');
    const rRows = rowsWithParticipant_(rTable.rows, COL.ratings.participant_id, ids);
    const cTable = readColumns_('clicks', 'participant_id');
    const cRows = rowsWithParticipant_(cTable.rows, COL.clicks.participant_id, ids);

    deleteRowNumbers_(pTable.sheet, 'participants', pRows);
    deleteRowNumbers_(rTable.sheet, 'ratings', rRows);
    deleteRowNumbers_(cTable.sheet, 'clicks', cRows);
    return { participants: pRows.length, ratings: rRows.length, clicks: cRows.length };
  }, CONFIG.ADMIN_LOCK_WAIT_MS);

  invalidateAllCaches_();
  Logger.log('deleteTestData 완료: participants ' + counts.participants + '행, ratings ' + counts.ratings + '행, clicks ' + counts.clicks + '행 삭제');
}

/* =========================================================
 * 웹 앱 진입점
 * ======================================================= */

/** 상태 확인용 */
function doGet() {
  return json_({ ok: true, service: 'olive-tasting', version: CONFIG.VERSION });
}

/** 본문: text/plain JSON 문자열 */
function doPost(e) {
  let action = 'unknown';
  resetSheetCache_();
  try {
    const raw = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '';
    if (!raw || raw.length > CONFIG.LIMITS.BODY_MAX) fail_('invalid_input');

    let req;
    try {
      req = JSON.parse(raw);
    } catch (parseError) {
      fail_('invalid_input');
    }
    if (!req || typeof req !== 'object' || Array.isArray(req)) fail_('invalid_input');

    action = typeof req.action === 'string' ? req.action : 'unknown';
    const handler = HANDLERS[action];
    if (!handler) fail_('invalid_input');

    if (typeof req.eventId !== 'string') fail_('invalid_input');
    const event = CONFIG.EVENTS[req.eventId];
    if (!event) fail_('unknown_event');

    return json_(handler(req, req.eventId, event));
  } catch (err) {
    if (err && err.apiCode) return json_({ ok: false, error: err.apiCode });
    // 개인정보가 섞이지 않도록 동작 이름과 오류 메시지만 남긴다 (요청 본문은 기록하지 않음)
    console.error('server_error action=' + action + ' message=' + (err && err.message));
    return json_({ ok: false, error: 'server_error' });
  }
}

const HANDLERS = {
  join: handleJoin_,
  saveRating: handleSaveRating_, // 하위 호환: 2026-12-02.2 이전 휴대폰 캐시와 1건 전송
  saveRatings: handleSaveRatings_,
  results: handleResults_,
  updateProfile: handleUpdateProfile_,
  logClick: handleLogClick_
};

/* =========================================================
 * 동작
 * 원칙: 입력 검증과 토큰 확인은 잠금 밖에서, 잠금 안에서는 중복 판정에 필요한 열만 읽고 값만 쓴다 (새 행은 appendRow)
 * ======================================================= */

/**
 * join: 같은 회차 + 같은 이름 + 같은 전화번호면 기존 참석자 복원, 아니면 신규 등록
 * - 복원은 쓰기 잠금 이후에도 허용, 신규 등록은 거부
 * - clientToken(선택): 휴대폰이 미리 만든 UUID. 신규 등록 때 아직 쓰이지 않은 값이면 그대로 id로 쓴다
 *   (낙관적 입장: 휴대폰은 응답 전에 이 토큰으로 기록을 쌓아 둔다). 형식이 어긋나거나 이미 쓰인 값이면 서버 UUID
 * - 같은 clientToken으로 다시 오면(재전송) 이름과 전화번호가 같으므로 복원으로 응답한다 (멱등)
 * - 같은 이름 + 번호 행이 여러 개면 위쪽 첫 행 기준 (findParticipantByIdentity_)
 * - 응답에 이름과 전화번호를 넣지 않는다
 * - 2026-12-02.3: 잠금 밖 선행 읽기를 없앴다. 동시 입장 시험에서 잠금 안 재확인 읽기가 직전 실행의 쓰기를 놓쳐
 *   같은 행을 덮어쓴 일이 있었고, 같은 실행에서 같은 범위를 두 번 읽는 구조가 의심되어 잠금 안에서 한 번만 읽는다
 *   (복원도 잠금을 거치지만 입장은 회차당 수십 건이라 대기 영향이 작다). 새 행은 appendRow로 시트가 위치를 정한다
 */
function handleJoin_(req, eventId, event) {
  const name = cleanName_(req.name);
  const phone = cleanPhone_(req.phone);
  if (req.consentPrivacy !== true) fail_('invalid_input');
  if (typeof req.consentSms !== 'boolean') fail_('invalid_input');
  const clientToken = cleanClientToken_(req.clientToken);

  if (isWriteLocked_(event)) {
    // 쓰기 잠금 이후에는 복원만 한다 (쓰기가 없으므로 잠금 없이 읽음)
    const found = findParticipantByIdentity_(readColumns_('participants', 'consent_sms').rows, eventId, name, phone);
    if (!found) fail_('write_locked');
    return restoreResponse_(found, eventId, event);
  }

  const outcome = withLock_(function () {
    // 연속 탭, 재전송, 다른 기기 입장으로 같은 사람이 두 번 등록되지 않도록 잠금 안에서 확인
    const table = readColumns_('participants', 'consent_sms');
    const found = findParticipantByIdentity_(table.rows, eventId, name, phone);
    if (found) return { found: found };

    // 다른 사람이 이미 쓴 clientToken이면 서버 UUID (id는 회차와 무관하게 유일)
    const id = clientToken && !hasParticipantId_(table.rows, clientToken) ? clientToken : Utilities.getUuid();
    const now = new Date();
    appendRecords_(table, 'participants', [
      {
        id: id,
        event_id: eventId,
        name: escapeCell_(name),
        phone: phone,
        consent_privacy_at: now,
        consent_sms: req.consentSms,
        created_at: now
      }
    ]);
    return { id: id, ids: participantIdsOf_(table.rows, eventId).concat(id) };
  });

  // 복원 응답 조립(ratings 읽기)과 캐시 갱신은 잠금을 푼 뒤에 한다
  if (outcome.found) return restoreResponse_(outcome.found, eventId, event);
  invalidateResults_(eventId);
  putParticipantIds_(eventId, outcome.ids);
  return { ok: true, token: outcome.id, consentSms: req.consentSms, restored: false, ratings: [] };
}

/** saveRating: 참석자 x 제품당 1행 upsert. hidden은 기존 값 유지(신규 false) */
function handleSaveRating_(req, eventId, event) {
  const token = cleanToken_(req.token);
  const item = cleanRatingItem_(req, event);

  if (isWriteLocked_(event)) fail_('write_locked');
  requireParticipantId_(token, eventId);

  const updatedAt = upsertRatings_(token, eventId, [item]);
  invalidateResults_(eventId);
  return { ok: true, updatedAt: updatedAt.toISOString() };
}

/**
 * saveRatings: 여러 제품을 한 요청으로 upsert (휴대폰이 쌓인 기록을 묶어 보낸다. 2026-12-02.2부터)
 * - 본문: { action, token, eventId, items: [{ productId, rating, tags, memo }] } 1~BATCH_MAX건
 * - 같은 제품이 여러 번이면 마지막 값
 * - 검증은 saveRating과 같고, 하나라도 잘못되면 아무것도 쓰지 않고 전체 invalid_input
 *   (휴대폰이 입력 규칙으로 미리 걸러 거의 생기지 않는다. 생기면 휴대폰이 한 건씩 saveRating으로 다시 보내 가려낸다)
 * - 잠금 한 번, 읽기 한 번, 새 행은 건마다 appendRow. 응답의 updatedAt은 모든 항목에 같다
 */
function handleSaveRatings_(req, eventId, event) {
  const token = cleanToken_(req.token);
  const raw = req.items;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > CONFIG.LIMITS.BATCH_MAX) fail_('invalid_input');
  const byProduct = {};
  const order = [];
  raw.forEach(function (value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail_('invalid_input');
    const item = cleanRatingItem_(value, event);
    if (!Object.prototype.hasOwnProperty.call(byProduct, item.productId)) order.push(item.productId);
    byProduct[item.productId] = item;
  });

  if (isWriteLocked_(event)) fail_('write_locked');
  requireParticipantId_(token, eventId);

  const updatedAt = upsertRatings_(
    token,
    eventId,
    order.map(function (id) {
      return byProduct[id];
    })
  );
  invalidateResults_(eventId);
  return { ok: true, updatedAt: updatedAt.toISOString() };
}

/** saveRating 항목 검증과 시트 값 변환: 제품, 선호, 태그, 메모 순서 */
function cleanRatingItem_(value, event) {
  const product = findProduct_(event, value.productId);
  const rating = value.rating;
  if (rating !== 1 && rating !== 2 && rating !== 3) fail_('invalid_input');
  const tags = cleanTags_(value.tags, product.group);
  const memo = cleanMemo_(value.memo);
  return { productId: product.id, rating: rating, tagText: tags.join(TAG_SEPARATOR), memoText: escapeCell_(memo) };
}

/**
 * 참석자 x 제품당 1행 upsert (잠금 한 번). 기존 행은 rating~updated_at만 고치고 hidden은 그대로, 새 행은 appendRow로 시트 끝에
 * 같은 참석자 x 제품의 중복 행을 막기 위해 ratings는 잠금 안에서 읽는다
 * 그래도 중복 행이 생겨 있으면 대표 행(updated_at이 가장 늦은 행, latestRatingRows_)을 고친다. 집계와 복원도 대표 행만 쓴다
 */
function upsertRatings_(token, eventId, items) {
  return withLock_(function () {
    const table = readColumns_('ratings', 'updated_at');
    const c = COL.ratings;
    const now = new Date();

    // 제품별 대표 행
    const rowOf = {};
    latestRatingRows_(table.rows, eventId, token).forEach(function (i) {
      rowOf[String(table.rows[i][c.product_id]).trim()] = i;
    });

    const fresh = [];
    items.forEach(function (item) {
      const i = rowOf[item.productId];
      if (i !== undefined) {
        // rating부터 updated_at까지 연속 열을 한 번에 쓴다. hidden은 방금 읽은 값을 그대로 다시 쓴다
        const hidden = table.rows[i][c.hidden];
        table.sheet
          .getRange(i + 2, c.rating + 1, 1, c.updated_at - c.rating + 1)
          .setValues([[item.rating, item.tagText, item.memoText, hidden, now]]);
      } else {
        fresh.push({
          participant_id: token,
          event_id: eventId,
          product_id: item.productId,
          rating: item.rating,
          tags: item.tagText,
          memo: item.memoText,
          hidden: false,
          updated_at: now
        });
      }
    });
    appendRecords_(table, 'ratings', fresh);
    return now;
  });
}

/** results: 열람 가능한 묶음의 집계와 익명 메모 */
function handleResults_(req, eventId, event) {
  const token = cleanToken_(req.token);

  let snapshot = getSnapshot_(eventId, event, true);
  if (!snapshot.ids[token]) {
    // 캐시된 스냅숏에 없으면: 방금 입장한 참석자일 수 있다
    // 참석자 id만 가볍게 확인하고, 참석자일 때만 전체를 다시 계산한다 (잘못된 토큰에 전체 재계산을 하지 않음)
    if (!snapshot.fromCache || !isParticipant_(token, eventId)) fail_('invalid_token');
    snapshot = getSnapshot_(eventId, event, false);
    if (!snapshot.ids[token]) fail_('invalid_token');
  }

  const rated = {};
  (snapshot.rated[token] || []).forEach(function (pid) {
    rated[pid] = true;
  });
  const isDone = function (group) {
    return event.products
      .filter(function (p) {
        return group === null || p.group === group;
      })
      .every(function (p) {
        return rated[p.id];
      });
  };
  const allDone = isDone(null);

  const groups = {};
  CONFIG.GROUPS.forEach(function (group) {
    const unlocked = CONFIG.RESULT_UNLOCK === 'all' ? allDone : isDone(group);
    groups[group] = {
      unlocked: unlocked,
      products: unlocked
        ? event.products
            .filter(function (p) {
              return p.group === group;
            })
            .map(function (p) {
              return snapshot.products[p.id];
            })
        : []
    };
  });

  return { ok: true, participants: snapshot.participants, updatedAt: snapshot.generatedAt, groups: groups };
}

/** updateProfile: 문자 수신 동의 변경 */
function handleUpdateProfile_(req, eventId, event) {
  const token = cleanToken_(req.token);
  if (typeof req.consentSms !== 'boolean') fail_('invalid_input');
  if (isWriteLocked_(event)) fail_('write_locked');

  return withLock_(function () {
    // 행 번호가 필요하므로 잠금 안에서 id, event_id 두 열만 읽는다
    // 같은 id 행이 여러 개면(재전송이 겹쳐 생긴 중복) 모두 고쳐 어느 행을 봐도 같은 값이 되게 한다
    const table = readColumns_('participants', 'event_id');
    const rowIndexes = findParticipantRows_(table.rows, token, eventId);
    if (!rowIndexes.length) fail_('invalid_token');
    rowIndexes.forEach(function (i) {
      table.sheet.getRange(i + 2, COL.participants.consent_sms + 1).setValue(req.consentSms);
    });
    return { ok: true };
  });
}

/** logClick: 자사몰 링크 클릭, 공유 기록 (쓰기 잠금 이후에도 허용) */
function handleLogClick_(req, eventId, event) {
  const token = cleanToken_(req.token);
  const product = findProduct_(event, req.productId);
  if (CLICK_TYPES.indexOf(req.type) < 0) fail_('invalid_input');
  requireParticipantId_(token, eventId);

  return withLock_(function () {
    // 1열만 읽어 헤더를 확인하고, 새 행은 appendRow로 시트 끝에
    const table = readColumns_('clicks', 'participant_id');
    appendRecords_(table, 'clicks', [
      {
        participant_id: token,
        event_id: eventId,
        product_id: product.id,
        type: req.type,
        created_at: new Date()
      }
    ]);
    return { ok: true };
  });
}

/* =========================================================
 * 결과 집계와 캐시
 * ======================================================= */

/**
 * 회차 집계 스냅숏. 쓰기(join 신규, saveRating) 때 즉시 무효화하고, 그 외에는 짧게 캐시한다
 * - 운영팀의 hidden 변경은 캐시 시간(RESULTS_CACHE_SECONDS) 안에 반영된다
 * - 캐시에는 이름과 전화번호를 넣지 않는다 (참석자 id와 집계만)
 * - 캐시에서 꺼낸 경우 fromCache = true (응답에는 쓰지 않음)
 */
function getSnapshot_(eventId, event, useCache) {
  const cache = CacheService.getScriptCache();
  const key = resultsCacheKey_(eventId);
  if (useCache) {
    const cached = cache.get(key);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        parsed.fromCache = true;
        return parsed;
      } catch (ignore) {
        // 손상된 캐시는 무시하고 새로 계산
      }
    }
  }

  const snapshot = buildSnapshot_(eventId, event);
  const text = JSON.stringify(snapshot);
  if (text.length < CACHE_VALUE_MAX) cache.put(key, text, CONFIG.RESULTS_CACHE_SECONDS);
  putParticipantIds_(eventId, Object.keys(snapshot.ids));
  return snapshot;
}

function buildSnapshot_(eventId, event) {
  const pTable = readColumns_('participants', 'event_id');
  const ids = {};
  let participantCount = 0;
  participantIdsOf_(pTable.rows, eventId).forEach(function (id) {
    ids[id] = 1;
    participantCount++;
  });

  const productById = {};
  const products = {};
  const memoLists = {};
  event.products.forEach(function (p) {
    productById[p.id] = p;
    products[p.id] = { productId: p.id, counts: { '3': 0, '2': 0, '1': 0 }, responses: 0, tags: [], memos: [] };
    memoLists[p.id] = [];
  });
  const tagCounts = {};
  const rated = {};

  // 참석자 x 제품의 대표 행(가장 늦은 updated_at)만 센다 (동시 저장으로 중복 행이 생겨도 한 번만)
  const rTable = readColumns_('ratings', 'updated_at');
  const c = COL.ratings;
  latestRatingRows_(rTable.rows, eventId, null).forEach(function (index) {
    const r = rTable.rows[index];
    const pid = String(r[c.participant_id]).trim();
    const productId = String(r[c.product_id]).trim();
    const product = productById[productId];
    if (!ids[pid] || !product) return;

    const rating = Number(r[c.rating]);
    if (rating !== 1 && rating !== 2 && rating !== 3) return;

    const agg = products[productId];
    agg.counts[String(rating)]++;
    agg.responses++;
    (rated[pid] = rated[pid] || []).push(productId);

    const allowed = CONFIG.TAGS[product.group] || [];
    splitTags_(r[c.tags]).forEach(function (tag) {
      if (allowed.indexOf(tag) < 0) return;
      const k = productId + '\u0000' + tag;
      tagCounts[k] = (tagCounts[k] || 0) + 1;
    });

    const memo = unescapeCell_(r[c.memo]).trim();
    if (memo && !toBool_(r[c.hidden])) {
      memoLists[productId].push({ text: memo, time: toTime_(r[c.updated_at]) });
    }
  });

  event.products.forEach(function (p) {
    const allowed = CONFIG.TAGS[p.group] || [];
    products[p.id].tags = allowed
      .map(function (tag, order) {
        return { tag: tag, count: tagCounts[p.id + '\u0000' + tag] || 0, order: order };
      })
      .filter(function (t) {
        return t.count > 0;
      })
      .sort(function (a, b) {
        return b.count - a.count || a.order - b.order;
      })
      .map(function (t) {
        return { tag: t.tag, count: t.count };
      });
    products[p.id].memos = memoLists[p.id]
      .sort(function (a, b) {
        return b.time - a.time;
      })
      .map(function (m) {
        return m.text;
      });
  });

  return {
    generatedAt: new Date().toISOString(),
    participants: participantCount,
    ids: ids,
    rated: rated,
    products: products
  };
}

function resultsCacheKey_(eventId) {
  return 'results:' + CONFIG.VERSION + ':' + eventId;
}

function idsCacheKey_(eventId) {
  return 'ids:' + CONFIG.VERSION + ':' + eventId;
}

function invalidateResults_(eventId) {
  CacheService.getScriptCache().remove(resultsCacheKey_(eventId));
}

/** setup, deleteTestData 뒤에 모든 회차의 집계와 참석자 id 캐시를 비운다 */
function invalidateAllCaches_() {
  const eventIds = Object.keys(CONFIG.EVENTS);
  CacheService.getScriptCache().removeAll(eventIds.map(resultsCacheKey_).concat(eventIds.map(idsCacheKey_)));
}

/* =========================================================
 * 참석자, 기록 조회
 * ======================================================= */

/**
 * 참석자 id 목록 캐시 (토큰 확인용, 이름과 전화번호 없음)
 * - "있다"는 판단에만 쓴다. 캐시에 없으면 시트에서 다시 읽으므로 방금 입장한 참석자도 통과한다
 * - 시트에서 참석자 행을 직접 지운 경우 IDS_CACHE_SECONDS 동안 남을 수 있다 (deleteTestData, setup은 즉시 비움)
 */
function isParticipant_(token, eventId) {
  const cached = CacheService.getScriptCache().get(idsCacheKey_(eventId));
  if (cached) {
    try {
      if (JSON.parse(cached).indexOf(token) >= 0) return true;
    } catch (ignore) {
      // 손상된 캐시는 무시하고 시트에서 확인
    }
  }
  const ids = participantIdsOf_(readColumns_('participants', 'event_id').rows, eventId);
  putParticipantIds_(eventId, ids);
  return ids.indexOf(token) >= 0;
}

function requireParticipantId_(token, eventId) {
  if (!isParticipant_(token, eventId)) fail_('invalid_token');
}

function putParticipantIds_(eventId, ids) {
  const text = JSON.stringify(ids);
  if (text.length < CACHE_VALUE_MAX) CacheService.getScriptCache().put(idsCacheKey_(eventId), text, CONFIG.IDS_CACHE_SECONDS);
}

/** 해당 회차 참석자 id 목록 (중복, 빈 값 제외) */
function participantIdsOf_(rows, eventId) {
  const c = COL.participants;
  const seen = {};
  const ids = [];
  rows.forEach(function (r) {
    const id = String(r[c.id]).trim();
    if (id && String(r[c.event_id]) === eventId && !seen[id]) {
      seen[id] = true;
      ids.push(id);
    }
  });
  return ids;
}

function findParticipantByIdentity_(rows, eventId, name, phone) {
  const c = COL.participants;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (
      String(r[c.event_id]) === eventId &&
      unescapeCell_(r[c.name]).trim() === name &&
      normalizeStoredPhone_(r[c.phone]) === phone &&
      String(r[c.id]).trim()
    ) {
      return { id: String(r[c.id]).trim(), consentSms: toBool_(r[c.consent_sms]) };
    }
  }
  return null;
}

/** 회차와 무관하게 participants에 이 id가 있는지 */
function hasParticipantId_(rows, id) {
  const c = COL.participants;
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][c.id]).trim().toLowerCase() === id) return true;
  }
  return false;
}

/** 토큰에 해당하는 참석자의 데이터 행 인덱스(0부터) 목록. 보통 1개, 없으면 빈 배열 */
function findParticipantRows_(rows, token, eventId) {
  const c = COL.participants;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][c.id]).trim() === token && String(rows[i][c.event_id]) === eventId) out.push(i);
  }
  return out;
}

/**
 * ratings 데이터 행 중 참석자 x 제품마다 대표 행 하나의 인덱스(0부터) 목록 (시트 위에서 아래 순서)
 * - 대표 행: updated_at이 가장 늦은 행, 같으면 아래쪽 행 (append는 늘 아래에 붙으므로 나중에 쓴 행)
 * - 정상이면 참석자 x 제품당 1행이라 그대로다. 동시성으로 중복 행이 생겨도 집계, 복원, upsert가 같은 행을 보게 한다
 * - participantId가 있으면 그 참석자 행만, null이면 회차 전체
 */
function latestRatingRows_(rows, eventId, participantId) {
  const c = COL.ratings;
  const best = {};
  rows.forEach(function (r, i) {
    const pid = String(r[c.participant_id]).trim();
    if (!pid || String(r[c.event_id]) !== eventId) return;
    if (participantId !== null && pid !== participantId) return;
    const key = pid + '\u0000' + String(r[c.product_id]).trim();
    const time = toTime_(r[c.updated_at]);
    if (!best[key] || time >= best[key].time) best[key] = { index: i, time: time };
  });
  return Object.keys(best)
    .map(function (key) {
      return best[key].index;
    })
    .sort(function (a, b) {
      return a - b;
    });
}

function restoreResponse_(participant, eventId, event) {
  const rows = readColumns_('ratings', 'updated_at').rows;
  const c = COL.ratings;
  const order = {};
  event.products.forEach(function (p, i) {
    order[p.id] = i;
  });

  // 제품마다 대표 행(가장 늦은 updated_at) 하나만
  const ratings = latestRatingRows_(rows, eventId, participant.id)
    .map(function (index) {
      return rows[index];
    })
    .filter(function (r) {
      return order[String(r[c.product_id]).trim()] !== undefined;
    })
    .map(function (r) {
      const rating = Number(r[c.rating]);
      return {
        productId: String(r[c.product_id]).trim(),
        rating: rating === 1 || rating === 2 || rating === 3 ? rating : null,
        tags: splitTags_(r[c.tags]),
        memo: unescapeCell_(r[c.memo]),
        updatedAt: toIso_(r[c.updated_at])
      };
    })
    .filter(function (x) {
      return x.rating !== null;
    })
    .sort(function (a, b) {
      return order[a.productId] - order[b.productId];
    });

  return { ok: true, token: participant.id, consentSms: participant.consentSms, restored: true, ratings: ratings };
}

/** 데이터 행 중 참석자 id가 ids에 있는 행의 시트 행 번호 목록 */
function rowsWithParticipant_(rows, colIndex, ids) {
  const out = [];
  rows.forEach(function (r, i) {
    if (ids[String(r[colIndex]).trim()]) out.push(i + 2);
  });
  return out;
}

/* =========================================================
 * 시트 입출력
 * ======================================================= */

/** 한 번의 실행 안에서 스프레드시트와 시트 객체를 다시 찾지 않도록 보관한다 (doPost, setup 시작 시 초기화) */
let sheetCache_ = {};

function resetSheetCache_() {
  sheetCache_ = {};
}

function spreadsheet_() {
  return sheetCache_.__ss || (sheetCache_.__ss = SpreadsheetApp.getActiveSpreadsheet());
}

function getSheet_(name) {
  if (sheetCache_[name]) return sheetCache_[name];
  const sheet = spreadsheet_().getSheetByName(name);
  if (!sheet) throw new Error('sheet_missing:' + name + ' (setup을 실행했는지 확인)');
  return (sheetCache_[name] = sheet);
}

/**
 * 1열부터 lastKey 열까지만 1행(헤더)과 데이터를 한 번에 읽는다
 * - 헤더 순서는 계약으로 고정되어 있으므로 읽은 열의 헤더가 다르면 오류로 멈춘다 (잘못된 열에 쓰지 않도록)
 * - rows는 1열(id, participant_id)이 채워진 마지막 행까지만 돌려준다 (아래쪽에 남은 빈 행, 잡음 값 제외)
 * - 읽은 값으로 새 행 위치를 정하지 않는다. 새 행은 appendRecords_(appendRow)가 시트 끝에 붙인다
 *   (2026-12-02.2까지 이 값 + 1 행에 썼더니 동시 입장에서 같은 행을 덮어쓴 일이 있었음)
 * - sheetLastRow: 읽은 시점의 getLastRow(). 행 수 확보(ensureRowCapacity_) 판단에만 쓴다
 */
function readColumns_(name, lastKey) {
  const sheet = getSheet_(name);
  const headers = HEADERS[name];
  const width = headers.indexOf(lastKey) + 1;
  const values = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), width).getValues();
  for (let i = 0; i < width; i++) {
    if (String(values[0][i]).trim() !== headers[i]) {
      throw new Error('header_mismatch:' + name + '.' + headers[i] + ' (1행 헤더 이름과 순서 확인)');
    }
  }
  return { sheet: sheet, sheetLastRow: values.length, rows: values.slice(1, lastKeyRow_(values)) };
}

/** 읽은 값(1행 헤더 포함)에서 1열이 비어 있지 않은 마지막 행 번호. 데이터가 없으면 1 (헤더) */
function lastKeyRow_(values) {
  for (let i = values.length - 1; i >= 1; i--) {
    if (String(values[i][0]).trim() !== '') return i + 1;
  }
  return 1;
}

/**
 * 새 행을 시트 끝에 appendRow로 붙인다. 쓰기 잠금 안에서만 호출한다 (table: 잠금 안에서 읽은 readColumns_ 결과)
 * - appendRow는 시트 서버가 마지막 내용 행 아래 위치를 정하고 쓰는 원자적 동작이다. 읽은 값으로 행 번호를 정하지 않으므로
 *   잠금 안 읽기가 직전 실행의 쓰기를 놓쳐도 기존 행을 덮어쓰지 않는다. 여러 건이면 건마다 appendRow
 * - 숫자 형식(텍스트 '@', 일시)은 setup과 ensureRowCapacity_가 미리 적용한 행에 붙는다
 * - ratings는 붙인 행의 hidden 칸에만 체크박스를 적용한다 (attachHiddenCheckboxes_)
 */
function appendRecords_(table, name, objs) {
  if (!objs.length) return;
  const sheet = table.sheet;
  ensureRowCapacity_(sheet, name, table.sheetLastRow + objs.length);
  const headers = HEADERS[name];
  const values = objs.map(function (obj) {
    return headers.map(function (key) {
      return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : '';
    });
  });
  values.forEach(function (row) {
    sheet.appendRow(row);
  });
  if (name === 'ratings') attachHiddenCheckboxes_(sheet, values);
}

/**
 * 방금 붙인 ratings 행들의 hidden 칸에 체크박스를 적용한다 (값은 appendRow로 쓴 FALSE)
 * - 행 번호: 잠금 안에서 append 직후의 getLastRow(). appendRow는 마지막 내용 행 바로 아래에 붙이고,
 *   앱의 모든 쓰기는 같은 잠금 안에서만 하므로 그 사이에 다른 요청의 행이 끼지 않는다. 마지막 n행이 방금 붙인 행이다
 * - 운영팀이 같은 순간 시트를 직접 고치는 경우까지 막으려고 1열과 product_id가 방금 쓴 값과 같은지 확인한 뒤 적용한다
 *   다르면 체크박스만 건너뛴다 (기록은 이미 저장됨. setup을 다시 실행하면 기록 행 전체에 체크박스가 붙는다)
 */
function attachHiddenCheckboxes_(sheet, values) {
  const c = COL.ratings;
  const count = values.length;
  const start = sheet.getLastRow() - count + 1;
  if (start < 2) return;
  const written = sheet.getRange(start, 1, count, c.product_id + 1).getValues();
  const same = written.every(function (r, i) {
    return String(r[c.participant_id]) === String(values[i][c.participant_id]) && String(r[c.product_id]) === String(values[i][c.product_id]);
  });
  if (!same) {
    console.warn('hidden_checkbox_skipped rows=' + count);
    return;
  }
  sheet.getRange(start, c.hidden + 1, count, 1).setDataValidation(checkboxRule_());
}

/**
 * 붙일 행이 숫자 형식을 미리 적용한 범위 안에 들도록 시트 행 수를 확인하고, 모자라면 행을 늘려 같은 형식을 적용한다
 * - appendRow도 시트 끝에서는 행을 스스로 늘리지만, 그 행에는 텍스트 형식이 없어 전화번호 앞자리 0이 사라질 수 있다
 * - lastRowAfter: 붙인 뒤 예상 마지막 행. PREFORMAT_ROWS의 절반 이하에서는 확인하지 않는다 (getMaxRows 호출 생략)
 */
function ensureRowCapacity_(sheet, name, lastRowAfter) {
  if (lastRowAfter <= CONFIG.PREFORMAT_ROWS / 2) return;
  const maxRows = sheet.getMaxRows();
  if (lastRowAfter + ROW_MARGIN > maxRows) addFormattedRows_(sheet, name, ROW_GROWTH + Math.max(0, lastRowAfter - maxRows));
}

/** 시트 끝에 행을 추가하고 숫자 형식을 적용한다 */
function addFormattedRows_(sheet, name, count) {
  const maxRows = sheet.getMaxRows();
  sheet.insertRowsAfter(maxRows, count);
  applyRowFormats_(sheet, name, maxRows + 1, count);
}

/**
 * startRow부터 numRows행에 열별 숫자 형식을 적용한다 (값은 바꾸지 않음)
 * - 체크박스(데이터 검증)는 여기서 적용하지 않는다: 빈 칸의 체크박스는 FALSE 값으로 내용이 되어 getLastRow()를 아래로 끌어내린다
 */
function applyRowFormats_(sheet, name, startRow, numRows) {
  if (numRows < 1) return;
  const headers = HEADERS[name];
  const formats = COLUMN_FORMATS[name];
  Object.keys(formats).forEach(function (key) {
    sheet.getRange(startRow, headers.indexOf(key) + 1, numRows, 1).setNumberFormat(formats[key]);
  });
}

/** 시트 행 번호 목록을 아래에서부터 연속 구간 단위로 지운다. 지운 뒤에도 PREFORMAT_ROWS행(숫자 형식 적용)을 유지한다 */
function deleteRowNumbers_(sheet, name, rowNumbers) {
  if (!rowNumbers.length) return;
  // 형식이 적용된 행 수를 유지하고, 고정 행 외 모든 행을 지우는 오류를 피하기 위해 먼저 늘려 둔다
  const shortage = CONFIG.PREFORMAT_ROWS + rowNumbers.length - sheet.getMaxRows();
  if (shortage > 0) addFormattedRows_(sheet, name, shortage);

  const sorted = rowNumbers.slice().sort(function (a, b) {
    return b - a;
  });
  let i = 0;
  while (i < sorted.length) {
    const end = sorted[i];
    let start = end;
    while (i + 1 < sorted.length && sorted[i + 1] === start - 1) {
      i++;
      start--;
    }
    sheet.deleteRows(start, end - start + 1);
    i++;
  }
}

function checkboxRule_() {
  return SpreadsheetApp.newDataValidation().requireCheckbox().build();
}

/**
 * 쓰기 직렬화. 대기 시간 안에 잠금을 못 얻으면 busy
 * - flush는 유지한다: 잠금을 풀기 전에 쓰기를 확정해야 다음 요청이 잠금 안에서 최신 행을 읽는다
 *   (빼면 join 중복 등록, 같은 참석자 x 제품 중복 행이 생길 수 있음. 확정 비용은 어차피 실행 끝에 치르는 비용)
 * - 새 행 위치는 잠금이 아니라 appendRow가 보장한다. 잠금은 중복 판정과 upsert(기존 행 고치기)를 위해 둔다
 */
function withLock_(fn, waitMs) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs || CONFIG.LOCK_WAIT_MS)) fail_('busy');
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/* =========================================================
 * 입력 검증과 변환
 * ======================================================= */

function fail_(code) {
  const err = new Error(code);
  err.apiCode = code;
  throw err;
}

function charLength_(s) {
  return Array.from(s).length;
}

/** 이름: trim 후 1~20자, 제어 문자 제거 */
function cleanName_(value) {
  if (typeof value !== 'string') fail_('invalid_input');
  const name = value.normalize('NFC').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  const len = charLength_(name);
  if (len < 1 || len > CONFIG.LIMITS.NAME_MAX) fail_('invalid_input');
  return name;
}

/** 전화번호: 숫자만 남겨 10~11자리, 010으로 시작 */
function cleanPhone_(value) {
  if (typeof value !== 'string') fail_('invalid_input');
  const digits = value.replace(/\D/g, '');
  if (!/^010\d{7,8}$/.test(digits)) fail_('invalid_input');
  return digits;
}

/** 시트에 숫자로 저장된 경우(앞자리 0 손실)까지 고려해 비교용 숫자 문자열로 바꾼다 */
function normalizeStoredPhone_(value) {
  let digits = String(value === null || value === undefined ? '' : value).replace(/\D/g, '');
  if (typeof value === 'number' && digits && digits.charAt(0) !== '0') digits = '0' + digits;
  return digits;
}

/** 메모: trim 후 최대 60자, 빈 문자열 허용. 줄바꿈 외 제어 문자 제거 */
function cleanMemo_(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') fail_('invalid_input');
  const memo = value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
    .trim();
  if (charLength_(memo) > CONFIG.LIMITS.MEMO_MAX) fail_('invalid_input');
  return memo;
}

/** 태그: 묶음별 허용 목록, 최대 3개, 중복 불가 */
function cleanTags_(value, group) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > CONFIG.LIMITS.TAGS_MAX) fail_('invalid_input');
  const allowed = CONFIG.TAGS[group] || [];
  const seen = {};
  value.forEach(function (tag) {
    if (typeof tag !== 'string' || allowed.indexOf(tag) < 0 || seen[tag]) fail_('invalid_input');
    seen[tag] = true;
  });
  return value.slice();
}

function cleanToken_(value) {
  if (typeof value !== 'string' || !TOKEN_PATTERN.test(value)) fail_('invalid_token');
  return value.toLowerCase();
}

/** join의 clientToken: UUID 형식이면 소문자로, 없거나 어긋나면 null (오류로 막지 않고 서버 UUID로 대체) */
function cleanClientToken_(value) {
  if (typeof value !== 'string' || !TOKEN_PATTERN.test(value)) return null;
  return value.toLowerCase();
}

function findProduct_(event, productId) {
  if (typeof productId !== 'string') fail_('invalid_input');
  for (let i = 0; i < event.products.length; i++) {
    if (event.products[i].id === productId) return event.products[i];
  }
  return fail_('invalid_input');
}

function isWriteLocked_(event) {
  return Date.now() > Date.parse(event.writeLockAt);
}

/** 수식 주입 방지: =, +, -, @ 로 시작하면 앞에 ' 를 붙인다 */
function escapeCell_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/** escapeCell_로 붙인 ' 가 값에 남아 있으면 떼어 낸다 */
function unescapeCell_(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /^'[=+\-@]/.test(s) ? s.slice(1) : s;
}

function splitTags_(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return s
    .split(',')
    .map(function (t) {
      return t.trim();
    })
    .filter(function (t) {
      return t !== '';
    });
}

function toBool_(value) {
  if (value === true) return true;
  if (value === false || value === null || value === undefined) return false;
  return /^(true|1)$/i.test(String(value).trim());
}

function isDate_(value) {
  return Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime());
}

function toTime_(value) {
  if (isDate_(value)) return value.getTime();
  const t = Date.parse(String(value));
  return isNaN(t) ? 0 : t;
}

function toIso_(value) {
  if (isDate_(value)) return value.toISOString();
  const t = Date.parse(String(value));
  return isNaN(t) ? '' : new Date(t).toISOString();
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
