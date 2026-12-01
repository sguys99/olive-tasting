/**
 * VANAPLACE 시음회 기록 API (Apps Script 웹 앱)
 *
 * - 컨테이너 바인딩 스크립트 전제: 기록용 스프레드시트의 확장 프로그램 > Apps Script에 붙여넣는다
 * - 시트 ID를 코드에 넣지 않는다 (SpreadsheetApp.getActiveSpreadsheet() 사용)
 * - 처음 한 번 setup()을 실행해 시트 3종과 헤더를 만든다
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
  VERSION: '2026-12-01.1',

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
    BODY_MAX: 4000 // 요청 본문 최대 길이 (문자)
  },

  LOCK_WAIT_MS: 10000, // 쓰기 잠금 획득 대기 시간
  RESULTS_CACHE_SECONDS: 5, // results 집계 캐시 (쓰기 시 즉시 무효화)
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

const TAG_SEPARATOR = ', ';
const CLICK_TYPES = ['shop', 'share'];
const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* =========================================================
 * 초기 설정
 * ======================================================= */

/**
 * 시트 3종을 만들고 헤더를 기록한다. 여러 번 실행해도 안전하다
 * - 이미 있는 데이터는 지우지 않는다
 * - 헤더가 계약과 다르고 데이터가 있으면 멈추고 알린다
 */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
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

    // 열 서식 (2행부터 시트 끝까지)
    const maxRows = sheet.getMaxRows();
    if (maxRows > 1) {
      const formats = COLUMN_FORMATS[name];
      Object.keys(formats).forEach(function (key) {
        const col = headers.indexOf(key) + 1;
        sheet.getRange(2, col, maxRows - 1, 1).setNumberFormat(formats[key]);
      });
    }

    // ratings.hidden: 데이터가 있는 행에 체크박스 적용 (빈 행에는 값을 쓰지 않아 마지막 행 계산이 흐트러지지 않음)
    if (name === 'ratings' && sheet.getLastRow() > 1) {
      const hiddenCol = headers.indexOf('hidden') + 1;
      sheet.getRange(2, hiddenCol, sheet.getLastRow() - 1, 1).setDataValidation(checkboxRule_());
    }
  });

  // 새 스프레드시트의 기본 빈 시트(시트1, Sheet1) 정리
  ss.getSheets().forEach(function (sheet) {
    const name = sheet.getName();
    if (!HEADERS[name] && sheet.getLastRow() === 0 && sheet.getLastColumn() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sheet);
    }
  });

  invalidateAllResults_();
  Logger.log('setup 완료: participants, ratings, clicks 시트 준비됨 (버전 ' + CONFIG.VERSION + ')');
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
  saveRating: handleSaveRating_,
  results: handleResults_,
  updateProfile: handleUpdateProfile_,
  logClick: handleLogClick_
};

/* =========================================================
 * 동작
 * ======================================================= */

/**
 * join: 같은 회차 + 같은 이름 + 같은 전화번호면 기존 참석자 복원, 아니면 신규 등록
 * - 복원은 쓰기 잠금 이후에도 허용, 신규 등록은 거부
 * - 응답에 이름과 전화번호를 넣지 않는다
 */
function handleJoin_(req, eventId, event) {
  const name = cleanName_(req.name);
  const phone = cleanPhone_(req.phone);
  if (req.consentPrivacy !== true) fail_('invalid_input');
  if (typeof req.consentSms !== 'boolean') fail_('invalid_input');

  // 잠금 없이 먼저 찾아본다 (복원은 쓰기가 없음)
  let found = findParticipantByIdentity_(readTable_('participants'), eventId, name, phone);
  if (found) return restoreResponse_(found, eventId, event);

  if (isWriteLocked_(event)) fail_('write_locked');

  return withLock_(function () {
    // 연속 탭으로 같은 사람이 두 번 들어오는 경우를 막기 위해 잠금 안에서 다시 확인
    const table = readTable_('participants');
    found = findParticipantByIdentity_(table, eventId, name, phone);
    if (found) return restoreResponse_(found, eventId, event);

    const id = Utilities.getUuid();
    const now = new Date();
    appendObject_(table, 'participants', {
      id: id,
      event_id: eventId,
      name: escapeCell_(name),
      phone: phone,
      consent_privacy_at: now,
      consent_sms: req.consentSms,
      created_at: now
    });
    invalidateResults_(eventId);
    return { ok: true, token: id, consentSms: req.consentSms, restored: false, ratings: [] };
  });
}

/** saveRating: 참석자 x 제품당 1행 upsert. hidden은 기존 값 유지(신규 false) */
function handleSaveRating_(req, eventId, event) {
  const token = cleanToken_(req.token);
  const product = findProduct_(event, req.productId);
  const rating = req.rating;
  if (rating !== 1 && rating !== 2 && rating !== 3) fail_('invalid_input');
  const tags = cleanTags_(req.tags, product.group);
  const memo = cleanMemo_(req.memo);

  if (isWriteLocked_(event)) fail_('write_locked');
  requireParticipant_(readTable_('participants'), token, eventId);

  return withLock_(function () {
    const table = readTable_('ratings');
    const c = table.col;
    const now = new Date();
    const tagText = tags.join(TAG_SEPARATOR);
    const memoText = escapeCell_(memo);

    let rowIndex = -1;
    for (let i = 0; i < table.rows.length; i++) {
      const r = table.rows[i];
      if (String(r[c.participant_id]) === token && String(r[c.event_id]) === eventId && String(r[c.product_id]) === product.id) {
        rowIndex = i;
        break;
      }
    }

    if (rowIndex >= 0) {
      const rowNumber = rowIndex + 2;
      const sheet = table.sheet;
      sheet.getRange(rowNumber, c.rating + 1).setValue(rating);
      sheet.getRange(rowNumber, c.tags + 1).setValue(tagText);
      sheet.getRange(rowNumber, c.memo + 1).setValue(memoText);
      sheet.getRange(rowNumber, c.updated_at + 1).setValue(now);
    } else {
      const rowNumber = appendObject_(table, 'ratings', {
        participant_id: token,
        event_id: eventId,
        product_id: product.id,
        rating: rating,
        tags: tagText,
        memo: memoText,
        hidden: false,
        updated_at: now
      });
      table.sheet.getRange(rowNumber, c.hidden + 1).setDataValidation(checkboxRule_());
    }

    invalidateResults_(eventId);
    return { ok: true, updatedAt: now.toISOString() };
  });
}

/** results: 열람 가능한 묶음의 집계와 익명 메모 */
function handleResults_(req, eventId, event) {
  const token = cleanToken_(req.token);

  let snapshot = getSnapshot_(eventId, event, true);
  if (!snapshot.ids[token]) {
    // 방금 입장한 참석자가 캐시에 없을 수 있으므로 한 번은 새로 읽어 확인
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
    const table = readTable_('participants');
    const rowIndex = requireParticipant_(table, token, eventId);
    table.sheet.getRange(rowIndex + 2, table.col.consent_sms + 1).setValue(req.consentSms);
    return { ok: true };
  });
}

/** logClick: 자사몰 링크 클릭, 공유 기록 (쓰기 잠금 이후에도 허용) */
function handleLogClick_(req, eventId, event) {
  const token = cleanToken_(req.token);
  const product = findProduct_(event, req.productId);
  if (CLICK_TYPES.indexOf(req.type) < 0) fail_('invalid_input');
  requireParticipant_(readTable_('participants'), token, eventId);

  return withLock_(function () {
    const table = readTable_('clicks');
    appendObject_(table, 'clicks', {
      participant_id: token,
      event_id: eventId,
      product_id: product.id,
      type: req.type,
      created_at: new Date()
    });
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
 */
function getSnapshot_(eventId, event, useCache) {
  const cache = CacheService.getScriptCache();
  const key = resultsCacheKey_(eventId);
  if (useCache) {
    const cached = cache.get(key);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (ignore) {
        // 손상된 캐시는 무시하고 새로 계산
      }
    }
  }

  const snapshot = buildSnapshot_(eventId, event);
  const text = JSON.stringify(snapshot);
  if (text.length < 90000) cache.put(key, text, CONFIG.RESULTS_CACHE_SECONDS);
  return snapshot;
}

function buildSnapshot_(eventId, event) {
  const pTable = readTable_('participants');
  const ids = {};
  let participantCount = 0;
  pTable.rows.forEach(function (r) {
    const id = String(r[pTable.col.id]).trim();
    if (id && String(r[pTable.col.event_id]) === eventId && !ids[id]) {
      ids[id] = 1;
      participantCount++;
    }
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

  const rTable = readTable_('ratings');
  const c = rTable.col;
  rTable.rows.forEach(function (r) {
    const pid = String(r[c.participant_id]).trim();
    const productId = String(r[c.product_id]).trim();
    const product = productById[productId];
    if (!ids[pid] || String(r[c.event_id]) !== eventId || !product) return;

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

function invalidateResults_(eventId) {
  CacheService.getScriptCache().remove(resultsCacheKey_(eventId));
}

function invalidateAllResults_() {
  CacheService.getScriptCache().removeAll(Object.keys(CONFIG.EVENTS).map(resultsCacheKey_));
}

/* =========================================================
 * 참석자, 기록 조회
 * ======================================================= */

function findParticipantByIdentity_(table, eventId, name, phone) {
  const c = table.col;
  for (let i = 0; i < table.rows.length; i++) {
    const r = table.rows[i];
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

/** 토큰이 해당 회차의 참석자인지 확인하고 데이터 행 인덱스(0부터)를 돌려준다 */
function requireParticipant_(table, token, eventId) {
  const c = table.col;
  for (let i = 0; i < table.rows.length; i++) {
    const r = table.rows[i];
    if (String(r[c.id]).trim() === token && String(r[c.event_id]) === eventId) return i;
  }
  return fail_('invalid_token');
}

function restoreResponse_(participant, eventId, event) {
  const table = readTable_('ratings');
  const c = table.col;
  const order = {};
  event.products.forEach(function (p, i) {
    order[p.id] = i;
  });

  const ratings = table.rows
    .filter(function (r) {
      return String(r[c.participant_id]).trim() === participant.id && String(r[c.event_id]) === eventId && order[String(r[c.product_id])] !== undefined;
    })
    .map(function (r) {
      const rating = Number(r[c.rating]);
      return {
        productId: String(r[c.product_id]),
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

/* =========================================================
 * 시트 입출력
 * ======================================================= */

function getSheet_(name) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw new Error('sheet_missing:' + name + ' (setup을 실행했는지 확인)');
  return sheet;
}

/** 시트 전체를 한 번에 읽고 헤더 이름으로 열 위치를 찾는다 */
function readTable_(name) {
  const sheet = getSheet_(name);
  const values = sheet.getDataRange().getValues();
  const header = (values[0] || []).map(function (h) {
    return String(h).trim();
  });
  const col = {};
  header.forEach(function (h, i) {
    if (h && col[h] === undefined) col[h] = i;
  });
  HEADERS[name].forEach(function (h) {
    if (col[h] === undefined) throw new Error('header_missing:' + name + '.' + h);
  });
  return { sheet: sheet, header: header, col: col, rows: values.slice(1) };
}

/** 마지막 행 다음에 한 행을 쓴다. 쓰기 잠금 안에서만 호출한다. 기록한 행 번호를 돌려준다 */
function appendObject_(table, name, obj) {
  const sheet = table.sheet;
  const rowNumber = sheet.getLastRow() + 1;
  if (rowNumber > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 100);

  const width = table.header.length;
  const values = [];
  for (let i = 0; i < width; i++) {
    const key = table.header[i];
    values.push(Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : '');
  }

  // 텍스트 서식을 먼저 지정해 전화번호 앞자리 0과 숫자처럼 보이는 이름, 메모를 보존
  const formats = COLUMN_FORMATS[name];
  Object.keys(formats).forEach(function (key) {
    sheet.getRange(rowNumber, table.col[key] + 1).setNumberFormat(formats[key]);
  });
  sheet.getRange(rowNumber, 1, 1, width).setValues([values]);
  return rowNumber;
}

function checkboxRule_() {
  return SpreadsheetApp.newDataValidation().requireCheckbox().build();
}

/** 쓰기 직렬화. 대기 시간 안에 잠금을 못 얻으면 busy */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_WAIT_MS)) fail_('busy');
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
