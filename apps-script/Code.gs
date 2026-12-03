/**
 * VANAPLACE 시음회 기록 API (Apps Script 웹 앱)
 *
 * - 컨테이너 바인딩 스크립트 전제: 기록용 스프레드시트의 확장 프로그램 > Apps Script에 붙여넣는다
 * - 시트 ID를 코드에 넣지 않는다 (SpreadsheetApp.getActiveSpreadsheet() 사용)
 * - 처음 한 번 setup()을 실행해 시트 5종(participants, ratings, clicks, events, reservations), 헤더, 열 서식을 만든다 (코드를 바꾼 뒤에도 다시 실행, 여러 번 실행해도 안전)
 * - 테스트 데이터 정리: 편집기에서 deleteTestData() 실행. 행사 전 전체 정리는 deleteAllData() (시작한 회차의 기록이 있으면 멈춤)
 * - 시트에서 행을 직접 지우거나 끼워 넣었다면 setup()을 한 번 실행한다 (행 번호 할당기와 참석자 목록을 시트 기준으로 다시 맞춤)
 * - results는 시트 대신 Script Properties의 기록 상태(rec:)로 집계한다. 시트의 기록이나 hidden을 직접 고쳤다면 setup()을 실행해야 결과에 반영된다
 *   (메모 숨김은 관리자 화면을 쓰면 바로 반영. 2026-12-04.3)
 * - 코드를 고친 뒤에는 배포 관리 > 수정 > 새 버전으로 재배포해야 반영된다 (README.md 참고)
 * - 런타임: V8
 *
 * @OnlyCurrentDoc
 */

/**
 * 회차 설정
 * - 기준은 src/content/ JSON이다. 회차를 교체하거나 추가할 때 이 값도 함께 수정한다
 * - 지난 회차는 EVENTS에 남겨 두면 내 기록 열람과 결과 조회가 계속 동작한다 (쓰기는 writeLockAt 이후 거부)
 * - 모든 회차를 스프레드시트 하나에 쌓는다. 시트의 행은 event_id로 회차를 구분하고, 회차의 장소와 일시는 events 시트에 있다
 * - JSON과 어긋나면 src/api/code-gs.test.ts가 실패한다
 */
const CONFIG = {
  VERSION: '2026-12-04.3',

  // 결과 잠금: 'group' = 묶음(oil, balsamic)별 3종 완료 시 그 묶음 열람, 'all' = 6종 모두 완료 시 전체 열람
  RESULT_UNLOCK: 'group',

  // 묶음 순서 (results 응답의 groups 키)
  GROUPS: ['oil', 'balsamic'],

  // 향미 태그 허용 목록 (한국어 라벨 그대로 저장)
  TAGS: {
    oil: ['풀향', '과일향', '고소함', '쓴맛', '매운맛', '부드러움'],
    balsamic: ['단맛', '산미', '과일향', '숙성향', '진한 점도', '산뜻함']
  },

  // 회차 코드별 설정. writeLockAt 이후 join(신규), saveRating, updateProfile(수신 동의, 집에서도 즐기고 싶은 한 병) 거부
  // - 회차 코드: 날짜 8자리-장소 약칭. 같은 장소에서 같은 날 두 번이면 끝에 -2 (예 20270112-picb-2)
  // - startsAt, venue, title, guests는 events 시트 표시용 (setup이 이 값으로 events 시트를 다시 쓴다. 2026-12-03.2)
  EVENTS: {
    '20261208-picb': {
      startsAt: '2026-12-08T19:00:00+09:00',
      venue: 'PICB',
      title: '그리스의 오일과 모데나의 발사믹, 그리고 피아이씨비의 저녁',
      guests: 12,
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
  PREFORMAT_ROWS: 2000, // setup에서 숫자 형식(텍스트 '@', 일시)을 미리 적용해 두는 시트 행 수 (1행 헤더 포함). 체크박스는 미리 깔지 않음
  TIME_ZONE: 'Asia/Seoul', // 시트 표시용 시간대 (setup에서 적용)
  DATE_FORMAT: 'yyyy-mm-dd hh:mm:ss'
};

/**
 * 시트 헤더 (순서 고정, API 계약 기준)
 * - 새 열은 맨 뒤에만 덧붙인다. setup이 기존 시트의 1행 끝에 빠진 헤더를 채운다 (기존 열과 행은 그대로)
 * - participants 한 행 = 회차 한 번의 참석. 같은 사람이 여러 회차에 오면 회차마다 행과 id가 따로 생긴다
 * - participants.home_pick: 집에서도 즐기고 싶은 한 병 (회차 제품 ID, 없으면 빈 칸. 2026-12-02.6)
 * - participants.visit_no: 같은 전화번호의 몇 번째 회차인지 (입장 때 기록, 1부터. 2026-12-03.2)
 * - participants.consent_sms: 전화번호 단위로 가장 최근 값. 바뀌면 같은 번호의 다른 행도 같은 값으로 맞춘다 (2026-12-03.2)
 */
const HEADERS = {
  participants: ['id', 'event_id', 'name', 'phone', 'consent_privacy_at', 'consent_sms', 'created_at', 'home_pick', 'visit_no'],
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
    created_at: CONFIG.DATE_FORMAT,
    home_pick: '@'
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

/**
 * 회차 정보 시트 (운영팀 열람용, 2026-12-03.2)
 * - setup이 CONFIG.EVENTS로 내용을 모두 다시 쓴다 (시작 일시 순). 직접 고친 값은 다음 setup에서 사라진다
 * - API는 이 시트를 읽지 않는다. 다른 시트의 event_id로 회차의 장소와 일시를 찾아보는 용도
 * - HEADERS에 넣지 않는다: 행 번호 할당기, deleteTestData, 헤더 계약 확인 대상이 아니다
 */
const EVENTS_SHEET = 'events';
const EVENT_HEADERS = ['event_id', 'starts_at', 'venue', 'title', 'guests', 'write_lock_at', 'products'];

const TAG_SEPARATOR = ', ';
/**
 * clicks.type 허용 목록
 * - shop: 자사몰 링크, share: 제품 공유 (제품 ID 필수)
 * - card_save: 취향 카드 저장, card_share: 취향 카드 공유 (제품 ID 없음, 빈 칸으로 기록. 2026-12-02.6)
 */
const CLICK_TYPES = ['shop', 'share', 'card_save', 'card_share'];
const CARD_CLICK_TYPES = ['card_save', 'card_share'];
const TEST_NAME_MARK = '테스트'; // deleteTestData 대상: 이름에 이 문자열이 들어간 참석자
const CACHE_VALUE_MAX = 90000; // CacheService 값 한도(100KB) 아래로 유지
const ROW_GROWTH = 100; // 미리 확보한 행을 다 쓴 경우 한 번에 늘리는 행 수
const ROW_MARGIN = 20; // 행을 늘리는 기준 여유 (할당할 마지막 행 뒤로 서식 있는 빈 행을 이만큼 남긴다)
const PROPERTY_VALUE_MAX = 8500; // ScriptProperties 값 한도(9KB) 아래로 유지. 참석자 id 목록이 넘으면 시트 확인만 쓴다
const NEXT_ROW_KEY = 'nextRow:'; // + 시트 이름: 다음 새 행 번호 (행 번호 할당기)
const IDS_KEY = 'ids:'; // + 회차 코드: 참석자 id 목록 JSON (토큰 확인용, 이름과 전화번호 없음)
// 기록 상태 (2026-12-04.3): results가 시트를 읽지 않도록 참석자별 최신 기록을 속성에 함께 쓴다 (이름과 전화번호 없음)
const REC_KEY = 'rec:'; // + 회차 코드 + ':' + 참석자 id: { 제품 id: [rating, tags, memo, hidden, 수정 시각 ms] } JSON
const RECS_READY_KEY = 'recsReady:'; // + 회차 코드: '1'이면 기록 상태와 참석자 id 목록이 시트와 맞춰져 있다 (setup 등이 맞춘다)
const SELF_HEAL_LOCK_WAIT_MS = 2000; // 시트에서 찾은 참석자를 속성 목록에 보탤 때의 잠금 대기 (못 얻으면 보태지 않고 진행)
const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 회차 코드 형식: 날짜 8자리 + 영소문자, 숫자, 하이픈 (예 20261208-picb). CONFIG.EVENTS 조회 전에 거른다 (2026-12-03.1)
const EVENT_ID_PATTERN = /^\d{8}-[a-z0-9-]{1,32}$/;
// 보이지 않는 서식 문자: 방향 제어(U+202A~202E, U+2066~2069, U+200E, U+200F), 폭 없는 문자(U+200B~200D, U+2060, U+FEFF)
// 시트 표시가 뒤집히거나 같아 보이는 다른 이름이 생기지 않게 이름에서 지운다. 메모는 이모지 결합(U+200D)만 남긴다
const INVISIBLE_FORMAT_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const INVISIBLE_FORMAT_CHARS_EXCEPT_ZWJ = /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/* =========================================================
 * 초기 설정과 운영 함수 (편집기에서 수동 실행)
 * ======================================================= */

/**
 * 시트 3종을 만들고 헤더, 열 서식, 기록 행의 hidden 체크박스를 적용한다. 여러 번 실행해도 안전하다
 * - 이미 있는 데이터는 지우지 않는다
 * - 헤더가 계약과 다르고 데이터가 있으면 멈추고 알린다
 * - 숫자 형식(텍스트 '@', 일시)은 여기서 PREFORMAT_ROWS행까지 미리 적용한다 (셀 내용이 아니므로 빈 셀로 남음)
 * - ratings.hidden 체크박스는 미리 깔지 않는다: 빈 셀에 체크박스를 넣으면 값이 FALSE가 되어 내용으로 잡힌다.
 *   새 기록 행은 저장할 때 그 행에만 붙인다
 * - 2026-12-02.2까지의 setup이 깔아 둔 체크박스는 여기서 정리한다 (1열이 빈 행의 hidden 칸: 검증과 값 삭제, 기록 행: 체크박스 유지)
 * - 행 번호 할당기(nextRow:시트)를 1열 기준 마지막 데이터 행 + 1로, 회차별 참석자 id 목록(ids:회차)을 시트 기준으로 다시 맞춘다
 *   (시트에서 행을 직접 지운 뒤에 실행하면 빈 행 없이 이어 쓰고, 지운 참석자는 토큰 확인에서 빠진다)
 *   행사 중 기록이 몰리는 동안에는 실행하지 않는다 (잠금 안이지만 실행 직전 기록이 시트 읽기에 늦게 보일 수 있음)
 * - 기록 중인 요청과 겹치지 않도록 쓰기 잠금 안에서 실행한다
 */
function setup() {
  resetSheetCache_();
  withLock_(setupSheets_, CONFIG.ADMIN_LOCK_WAIT_MS);
  invalidateAllCaches_();
  Logger.log('setup 완료: participants, ratings, clicks, events, reservations 시트 준비됨 (버전 ' + CONFIG.VERSION + ')');
}

function setupSheets_() {
  const ss = spreadsheet_();
  ss.setSpreadsheetTimeZone(CONFIG.TIME_ZONE);

  Object.keys(HEADERS).forEach(function (name) {
    const headers = HEADERS[name];
    const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    // 새 열을 덧붙일 자리가 없으면 오른쪽에 열을 늘린다 (기존 열은 그대로)
    const maxColumns = sheet.getMaxColumns();
    if (maxColumns < headers.length) sheet.insertColumnsAfter(maxColumns, headers.length - maxColumns);

    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    const current = headerRange.getValues()[0].map(function (v) {
      return String(v).trim();
    });
    const isBlank = current.every(function (v) {
      return v === '';
    });
    const isSame = current.join('|') === headers.join('|');

    if (!isSame) {
      // 앞쪽 헤더가 계약과 같고 뒤쪽 새 열만 비어 있으면(이전 버전 시트) 헤더만 덧붙인다. 새 열에 값이 있으면 멈춘다
      const appended = appendedHeaderCount_(current, headers);
      const canAppend = appended > 0 && isColumnBlockEmpty_(sheet, headers.length - appended + 1, appended);
      if (!canAppend && !isBlank && sheet.getLastRow() > 1) {
        throw new Error(name + ' 시트의 1행 헤더가 계약과 다릅니다. 데이터를 보존하기 위해 멈춥니다. 헤더를 확인해 주세요.');
      }
      headerRange.setValues([headers]);
      if (canAppend) Logger.log(name + ' 시트에 새 열 ' + headers.slice(headers.length - appended).join(', ') + ' 추가');
    }
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);

    // 행 수를 확보하고 2행부터 시트 끝까지 숫자 형식을 적용 (기존 행 포함, 값은 건드리지 않음)
    const maxRows = sheet.getMaxRows();
    if (maxRows < CONFIG.PREFORMAT_ROWS) sheet.insertRowsAfter(maxRows, CONFIG.PREFORMAT_ROWS - maxRows);
    applyRowFormats_(sheet, name, 2, sheet.getMaxRows() - 1);
    if (name === 'ratings') resetHiddenCheckboxes_(sheet);
  });

  rebuildProperties_();
  writeEventsSheet_(ss);
  ensureReservationsSheet_(ss);

  // 새 스프레드시트의 기본 빈 시트(시트1, Sheet1) 정리
  ss.getSheets().forEach(function (sheet) {
    const name = sheet.getName();
    if (!HEADERS[name] && sheet.getLastRow() === 0 && sheet.getLastColumn() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sheet);
    }
  });
}

/**
 * events 시트를 CONFIG.EVENTS 내용으로 다시 쓴다 (setup 전용)
 * - 지난 회차도 CONFIG에 남아 있으므로 모든 회차가 한 행씩 나온다. 같은 장소가 여러 행에 나와도 정상
 * - 직접 고치지 않도록 경고형 보호를 건다 (편집하면 경고만 뜨고 막지는 않음)
 */
function writeEventsSheet_(ss) {
  const sheet = ss.getSheetByName(EVENTS_SHEET) || ss.insertSheet(EVENTS_SHEET);
  const rows = eventRows_(CONFIG.EVENTS);
  sheet.clearContents();
  sheet.getRange(1, 1, 1, EVENT_HEADERS.length).setValues([EVENT_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  if (rows.length) {
    sheet.getRange(2, 1, rows.length, 1).setNumberFormat('@');
    sheet.getRange(2, EVENT_HEADERS.indexOf('starts_at') + 1, rows.length, 1).setNumberFormat(CONFIG.DATE_FORMAT);
    sheet.getRange(2, EVENT_HEADERS.indexOf('write_lock_at') + 1, rows.length, 1).setNumberFormat(CONFIG.DATE_FORMAT);
    sheet.getRange(2, 1, rows.length, EVENT_HEADERS.length).setValues(rows);
  }
  if (!sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) {
    sheet.protect().setDescription('setup이 CONFIG로 다시 씀 (직접 고치지 않음)').setWarningOnly(true);
  }
}

/** CONFIG.EVENTS → events 시트 행 (EVENT_HEADERS 순서, 시작 일시 순) */
function eventRows_(events) {
  return Object.keys(events)
    .map(function (id) {
      const e = events[id];
      return [
        id,
        new Date(e.startsAt),
        e.venue,
        e.title,
        e.guests,
        new Date(e.writeLockAt),
        e.products
          .map(function (p) {
            return p.id;
          })
          .join(', ')
      ];
    })
    .sort(function (a, b) {
      return a[1].getTime() - b[1].getTime();
    });
}

/**
 * 1행 헤더가 계약의 앞부분과 같고 그 뒤 칸이 모두 비어 있으면 비어 있는 뒤쪽 칸 수(덧붙일 새 열 수), 아니면 0
 * 예: 이전 버전 participants(7열) → home_pick 1개
 */
function appendedHeaderCount_(current, headers) {
  let k = 0;
  while (k < headers.length && current[k] === headers[k]) k++;
  if (k === 0 || k === headers.length) return 0;
  for (let i = k; i < headers.length; i++) {
    if (current[i] !== '') return 0;
  }
  return headers.length - k;
}

/** 2행부터 마지막 행까지 startCol부터 count개 열이 모두 비어 있는지 (새 열을 덧붙여도 기존 값과 섞이지 않는지) */
function isColumnBlockEmpty_(sheet, startCol, count) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return true;
  return sheet
    .getRange(2, startCol, lastRow - 1, count)
    .getValues()
    .every(function (row) {
      return row.every(function (v) {
        return String(v).trim() === '';
      });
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
 * - 주인 없는 ratings, clicks 행(participants에 없는 참석자 id)도 함께 지운다
 *   (참석자 행을 시트에서 직접 지웠거나 12/2 이전 덮어쓰기 버그로 남은 기록)
 * - 행사 중에는 실행하지 않는다 (방금 입장한 참석자가 늦은 읽기로 안 보이면 그 기록을 주인 없음으로 지울 수 있음)
 * - 편집기에서 수동 실행 전용 (doPost로 노출하지 않음)
 * - 로그에는 삭제 건수만 남긴다 (이름, 전화번호는 남기지 않음)
 */
function deleteTestData() {
  resetSheetCache_();
  const counts = withLock_(function () {
    const pTable = readColumns_('participants', 'name');
    const c = COL.participants;
    const ids = {};
    const kept = {};
    const pRows = [];
    pTable.rows.forEach(function (r, i) {
      const id = String(r[c.id]).trim();
      if (unescapeCell_(r[c.name]).normalize('NFC').indexOf(TEST_NAME_MARK) < 0) {
        if (id) kept[id] = true;
        return;
      }
      pRows.push(i + 2);
      if (id) ids[id] = true;
    });

    const rTable = readColumns_('ratings', 'participant_id');
    const rRows = rowsToDelete_(rTable.rows, COL.ratings.participant_id, ids, kept);
    const cTable = readColumns_('clicks', 'participant_id');
    const cRows = rowsToDelete_(cTable.rows, COL.clicks.participant_id, ids, kept);

    deleteRowNumbers_(pTable.sheet, 'participants', pRows);
    deleteRowNumbers_(rTable.sheet, 'ratings', rRows);
    deleteRowNumbers_(cTable.sheet, 'clicks', cRows);
    // 행이 위로 당겨졌으므로 할당기와 참석자 목록을 시트 기준으로 다시 맞춘다
    SpreadsheetApp.flush();
    rebuildProperties_();
    return { participants: pRows.length, ratings: rRows.length, clicks: cRows.length };
  }, CONFIG.ADMIN_LOCK_WAIT_MS);

  invalidateAllCaches_();
  Logger.log('deleteTestData 완료: participants ' + counts.participants + '행, ratings ' + counts.ratings + '행, clicks ' + counts.clicks + '행 삭제');
}

/**
 * 모든 기록 삭제 (행사 전 정리 전용, 편집기에서 수동 실행. doPost로 노출하지 않음, 2026-12-04.2)
 * - participants, ratings, clicks의 2행부터 모두 지운다. 1행 헤더, events, reservations 시트는 그대로
 * - 이미 시작한 회차(startsAt이 지남)의 참석자 행이 하나라도 있으면 아무것도 지우지 않고 멈춘다 (실제 행사 기록 보호)
 *   그때 시험 기록만 지우려면 deleteTestData를 쓴다
 * - 지운 뒤 행 번호 할당기와 참석자 목록을 빈 시트 기준으로 다시 맞춘다 (setup을 따로 돌리지 않아도 됨)
 * - 로그에는 삭제 건수만 남긴다
 */
function deleteAllData() {
  resetSheetCache_();
  const counts = withLock_(function () {
    const started = startedParticipantCount_(readColumns_('participants', 'event_id').rows, CONFIG.EVENTS, Date.now());
    if (started > 0) {
      throw new Error('이미 시작한 회차의 참석자 ' + started + '명의 기록이 있어 멈춥니다. 시험 기록만 지우려면 deleteTestData를 실행해 주세요.');
    }
    const out = {};
    Object.keys(HEADERS).forEach(function (name) {
      const table = readColumns_(name, HEADERS[name][0]);
      const rows = [];
      for (let r = 2; r <= table.lastDataRow; r++) rows.push(r);
      deleteRowNumbers_(table.sheet, name, rows);
      out[name] = rows.length;
    });
    SpreadsheetApp.flush();
    rebuildProperties_();
    return out;
  }, CONFIG.ADMIN_LOCK_WAIT_MS);

  invalidateAllCaches_();
  Logger.log('deleteAllData 완료: participants ' + counts.participants + '행, ratings ' + counts.ratings + '행, clicks ' + counts.clicks + '행 삭제');
}

/** 시작 일시가 지난 회차(now 기준)의 참석자 행 수. CONFIG에 없는 회차 행은 세지 않는다 (순수 함수) */
function startedParticipantCount_(rows, events, now) {
  const c = COL.participants;
  let n = 0;
  rows.forEach(function (r) {
    const eventId = String(r[c.event_id]);
    if (!String(r[c.id]).trim() || !hasOwn_(events, eventId)) return;
    if (Date.parse(events[eventId].startsAt) <= now) n++;
  });
  return n;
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
    // 일반 객체 조회는 constructor, __proto__ 같은 상속 속성에도 참이 되므로 자기 속성만 본다 (2026-12-03.1)
    if (!hasOwn_(HANDLERS, action)) fail_('invalid_input');
    const handler = HANDLERS[action];

    if (typeof req.eventId !== 'string') fail_('invalid_input');
    if (!EVENT_ID_PATTERN.test(req.eventId) || !hasOwn_(CONFIG.EVENTS, req.eventId)) fail_('unknown_event');
    const event = CONFIG.EVENTS[req.eventId];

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
  logClick: handleLogClick_,
  adminOverview: handleAdminOverview_,
  adminSetHidden: handleAdminSetHidden_
};

/* =========================================================
 * 동작
 * 원칙: 입력 검증과 토큰 확인은 잠금 밖에서, 잠금 안에서는 중복 판정에 필요한 열만 읽고 값만 쓴다
 * 새 행의 위치는 시트를 읽어 정하지 않는다. 행 번호 할당기(allocateRows_)가 잠금 안에서 ScriptProperties 카운터로 정한다
 * (2026-12-02.2, .3 실측: 잠금 + flush를 써도 다음 실행의 시트 읽기와 appendRow가 직전 실행의 쓰기를 못 보는 경우가 있어
 *  같은 행을 덮어썼다. 시트 내용으로 쓰기 위치를 정하는 방식은 모두 이 위험이 있다)
 * ======================================================= */

/**
 * join: 같은 회차 + 같은 이름 + 같은 전화번호면 기존 참석자 복원, 아니면 신규 등록
 * - 복원은 쓰기 잠금 이후에도 허용, 신규 등록은 거부
 * - clientToken(선택): 휴대폰이 미리 만든 UUID. 신규 등록 때 아직 쓰이지 않은 값이면 그대로 id로 쓴다
 *   (낙관적 입장: 휴대폰은 응답 전에 이 토큰으로 기록을 쌓아 둔다). 형식이 어긋나거나 이미 쓰인 값이면 서버 UUID
 * - 같은 clientToken으로 다시 오면(재전송) 이름과 전화번호가 같으므로 복원으로 응답한다 (멱등)
 * - 같은 이름 + 번호 행이 여러 개면 위쪽 첫 행 기준 (findParticipantByIdentity_)
 * - 응답에 이름과 전화번호를 넣지 않는다
 * - 잠금 안에서 한 번만 읽는다 (복원도 잠금을 거치지만 입장은 회차당 수십 건이라 대기 영향이 작다)
 * - 새 행은 할당기가 준 행에 쓰고, 같은 잠금 안에서 참석자 id 목록(ids:회차)에 보탠다. 토큰 확인은 이 목록을 먼저 본다
 * - 시트 읽기가 직전 입장을 놓친 상태에서 같은 clientToken이 다시 오면(재전송) 목록에 있으므로 이미 등록된 것으로 보고 복원으로 응답한다
 * - 응답의 homePick: 집에서도 즐기고 싶은 한 병 (회차 제품 ID 또는 null. 2026-12-02.6)
 * - 신규 등록 때 visit_no(같은 번호의 몇 번째 회차)를 적고, 같은 번호의 다른 행 수신 동의를 이번 값으로 맞춘다 (2026-12-03.2)
 *   복원은 동의를 쓰지 않는다 (복원 때 켠 동의는 휴대폰이 updateProfile로 보낸다)
 */
function handleJoin_(req, eventId, event) {
  const name = cleanName_(req.name);
  const phone = cleanPhone_(req.phone);
  if (req.consentPrivacy !== true) fail_('invalid_input');
  if (typeof req.consentSms !== 'boolean') fail_('invalid_input');
  const clientToken = cleanClientToken_(req.clientToken);

  if (isWriteLocked_(event)) {
    // 쓰기 잠금 이후에는 복원만 한다 (쓰기가 없으므로 잠금 없이 읽음)
    const found = findParticipantByIdentity_(readParticipants_().rows, event, eventId, name, phone);
    if (!found) fail_('write_locked');
    return withAdminFlag_(restoreResponse_(found, eventId, event), phone);
  }

  const outcome = withLock_(function () {
    // 연속 탭, 재전송, 다른 기기 입장으로 같은 사람이 두 번 등록되지 않도록 잠금 안에서 확인
    const table = readParticipants_();
    const found = findParticipantByIdentity_(table.rows, event, eventId, name, phone);
    if (found) return { found: found };

    const props = PropertiesService.getScriptProperties();
    const known = readIdList_(props, eventId);
    const tokenOnSheet = clientToken !== null && hasParticipantId_(table.rows, clientToken);
    if (clientToken && !tokenOnSheet && known.indexOf(clientToken) >= 0) {
      // 목록에는 있는데 시트 읽기에 아직 안 보이는 경우: 같은 기기의 재전송으로 보고 복원 응답 (UUID라 다른 사람과 겹칠 일은 사실상 없음)
      return { found: { id: clientToken, consentSms: req.consentSms, homePick: null } };
    }

    // 시트에서 다른 사람(이름, 번호가 다름)이 이미 쓴 clientToken이면 서버 UUID (id는 회차와 무관하게 유일)
    const id = clientToken && !tokenOnSheet ? clientToken : Utilities.getUuid();
    const now = new Date();
    const row = {
      id: id,
      event_id: eventId,
      name: escapeCell_(name),
      phone: phone,
      consent_privacy_at: now,
      consent_sms: req.consentSms,
      created_at: now
    };
    // visit_no 열이 아직 없으면(setup 전) 빈 칸으로 둔다. 값을 쓰면 setup이 새 열을 덧붙이지 못하고 멈춘다
    if (table.width > COL.participants.visit_no) row.visit_no = visitNoOf_(table.rows, phone, eventId);
    writeNewRows_(table, 'participants', [row]);
    syncConsentByPhone_(table, samePhoneRows_(table.rows, phone), req.consentSms);
    known.push(id);
    writeIdList_(props, eventId, known);
    return { id: id };
  });

  // 복원 응답 조립(ratings 읽기)과 캐시 무효화는 잠금을 푼 뒤에 한다
  if (outcome.found) return withAdminFlag_(restoreResponse_(outcome.found, eventId, event), phone);
  invalidateResults_(eventId);
  return withAdminFlag_({ ok: true, token: outcome.id, consentSms: req.consentSms, homePick: null, restored: false, ratings: [] }, phone);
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
 * - 잠금 한 번, 읽기 한 번, 기존 행 고치기는 연속 행끼리 묶어 쓰고 새 행은 한 블록으로 한 번에. 응답의 updatedAt은 모든 항목에 같다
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
 * 참석자 x 제품당 1행 upsert (잠금 한 번). 기존 행은 rating~updated_at만 고치고 hidden은 그대로, 새 행은 할당기가 준 행에 한 블록으로
 * 같은 참석자 x 제품의 중복 행을 막기 위해 ratings는 잠금 안에서 읽는다
 * 시트 읽기가 직전 저장을 놓치면 중복 행이 생길 수 있다(덮어쓰기는 없음). 그때는 대표 행(updated_at이 가장 늦은 행,
 * latestRatingRows_)을 고치고, 집계와 복원도 대표 행만 쓴다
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

    const updates = [];
    const fresh = [];
    items.forEach(function (item) {
      const i = rowOf[item.productId];
      if (i !== undefined) {
        // rating부터 updated_at까지. hidden은 방금 읽은 값을 그대로 다시 쓴다
        updates.push({ row: i + 2, values: [item.rating, item.tagText, item.memoText, table.rows[i][c.hidden], now] });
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
    writeRowRuns_(table.sheet, c.rating + 1, updates);
    writeNewRows_(table, 'ratings', fresh);
    updateRec_(eventId, token, function (rec) {
      items.forEach(function (item) {
        // hidden은 기록 상태의 값(관리자 화면이 함께 고침) → 없으면 방금 읽은 시트 값 → 새 행은 false
        const prev = rec[item.productId];
        const i = rowOf[item.productId];
        const hidden = Array.isArray(prev) ? prev[3] === true : i !== undefined && toBool_(table.rows[i][c.hidden]);
        rec[item.productId] = [item.rating, item.tagText, item.memoText, hidden, now.getTime()];
      });
    });
    return now;
  });
}

/** results: 열람 가능한 묶음의 집계와 익명 메모 */
function handleResults_(req, eventId, event) {
  const token = cleanToken_(req.token);

  let snapshot = getSnapshot_(eventId, event, true);
  if (!snapshot.ids[token]) {
    // 스냅숏에 없으면: 방금 입장한 참석자일 수 있다
    // 참석자 id만 가볍게 확인하고(속성 목록 → 시트), 참석자일 때만 캐시를 건너뛰고 다시 계산한다 (잘못된 토큰에 전체 재계산을 하지 않음)
    // 다시 계산한 스냅숏에도 없으면(시트 읽기가 늦음) 그 참석자의 기록은 아직 안 보이는 것으로 보고 그대로 응답한다
    if (!isParticipant_(token, eventId)) fail_('invalid_token');
    if (snapshot.fromCache) snapshot = getSnapshot_(eventId, event, false);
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

/**
 * updateProfile: 문자 수신 동의, 집에서도 즐기고 싶은 한 병 변경
 * - consentSms(boolean), homePick(회차 제품 ID 또는 null = 지우기)은 각각 선택이고 둘 중 하나는 있어야 한다
 *   (휴대폰 큐가 두 변경을 한 요청으로 합쳐 보낼 수 있다. 없는 필드는 시트 값을 건드리지 않는다)
 * - 한 병은 6종 기록 뒤에 고르는 화면 규칙이지만 서버는 기록 수를 확인하지 않는다 (ratings 읽기를 더하지 않음, 값은 제품 ID 검증만)
 * - 쓰기 잠금 이후 거부
 */
function handleUpdateProfile_(req, eventId, event) {
  const token = cleanToken_(req.token);
  const hasConsent = req.consentSms !== undefined;
  const hasPick = req.homePick !== undefined;
  if (!hasConsent && !hasPick) fail_('invalid_input');
  if (hasConsent && typeof req.consentSms !== 'boolean') fail_('invalid_input');
  const pick = hasPick && req.homePick !== null ? findProduct_(event, req.homePick).id : '';
  if (isWriteLocked_(event)) fail_('write_locked');

  return withLock_(function () {
    // 행 번호가 필요하므로 잠금 안에서 읽는다 (한 병을 쓸 때만 home_pick까지: 헤더 확인으로 잘못된 열에 쓰지 않게)
    // 같은 id 행이 여러 개면(재전송이 겹쳐 생긴 중복) 모두 고쳐 어느 행을 봐도 같은 값이 되게 한다
    // 수신 동의는 같은 전화번호의 다른 행(다른 회차 포함)도 같은 값으로 맞춘다 (2026-12-03.2)
    const table = readColumns_('participants', hasPick ? 'home_pick' : 'consent_sms');
    const rowIndexes = findParticipantRows_(table.rows, token, eventId);
    if (!rowIndexes.length) {
      // 참석자 목록에는 있는데 시트 읽기가 아직 그 행을 못 보면 busy로 돌려 휴대폰이 잠시 뒤 다시 보내게 한다
      if (readIdList_(PropertiesService.getScriptProperties(), eventId).indexOf(token) >= 0) fail_('busy');
      fail_('invalid_token');
    }
    rowIndexes.forEach(function (i) {
      if (hasConsent) table.sheet.getRange(i + 2, COL.participants.consent_sms + 1).setValue(req.consentSms);
      if (hasPick) table.sheet.getRange(i + 2, COL.participants.home_pick + 1).setValue(pick);
    });
    if (hasConsent) {
      const phone = normalizeStoredPhone_(table.rows[rowIndexes[0]][COL.participants.phone]);
      const others = phone
        ? samePhoneRows_(table.rows, phone).filter(function (i) {
            return rowIndexes.indexOf(i) < 0;
          })
        : [];
      syncConsentByPhone_(table, others, req.consentSms);
    }
    return { ok: true };
  });
}

/**
 * logClick: 자사몰 링크 클릭, 공유, 취향 카드 저장과 공유 기록 (쓰기 잠금 이후에도 허용)
 * - shop, share: 회차 제품 ID 필수
 * - card_save, card_share: 제품 ID 없음 (빈 칸으로 기록). productId를 보내면 invalid_input
 */
function handleLogClick_(req, eventId, event) {
  const token = cleanToken_(req.token);
  if (CLICK_TYPES.indexOf(req.type) < 0) fail_('invalid_input');
  let productId = '';
  if (CARD_CLICK_TYPES.indexOf(req.type) >= 0) {
    if (req.productId !== undefined && req.productId !== null && req.productId !== '') fail_('invalid_input');
  } else {
    productId = findProduct_(event, req.productId).id;
  }
  requireParticipantId_(token, eventId);

  return withLock_(function () {
    // 1열만 읽어 헤더를 확인하고, 새 행은 할당기가 준 행에
    const table = readColumns_('clicks', 'participant_id');
    writeNewRows_(table, 'clicks', [
      {
        participant_id: token,
        event_id: eventId,
        product_id: productId,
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
/* =========================================================
 * 관리자 (2026-12-04.1, plan.md 7-a, decisions.md 12/3)
 * - 관리자 = 입장한 참석자 중 전화번호가 Script Properties ADMIN_PHONES(숫자, 쉼표 구분)에 있는 사람
 * - 관리자 동작은 토큰 + PIN(Script Properties ADMIN_PIN)을 함께 확인한다. 둘 다 저장소에 쓰지 않는다
 * - PIN을 5회 연속 틀리면 10분 동안 모든 PIN 확인을 거부한다 (Script Properties adminPin)
 * - 응답에 이름과 전화번호 뒤 4자리를 넣는 유일한 동작이다 (전체 번호는 넣지 않음)
 * - 조회는 잠금 없이 읽기만, 메모 숨김만 쓰기 잠금 안에서 쓴다
 * ======================================================= */

const ADMIN_PIN_KEY = 'adminPin';
const ADMIN_PIN_MAX_FAILS = 5;
const ADMIN_PIN_LOCK_MS = 10 * 60 * 1000;
const PIN_PATTERN = /^\d{4,8}$/;
const REF_PATTERN = /^[0-9a-f]{16}$/;
const RESERVATIONS_SHEET = 'reservations';
const RESERVATION_HEADERS = ['event_id', 'name', 'phone', 'note'];

/** ADMIN_PHONES 속성 값 → 010 번호 숫자 목록 (형식이 어긋난 항목은 버린다) */
function parseAdminPhones_(text) {
  return String(text || '')
    .split(/[,\s]+/)
    .map(function (s) {
      return s.replace(/\D/g, '');
    })
    .filter(function (s) {
      return /^010\d{7,8}$/.test(s);
    });
}

function adminPhones_() {
  return parseAdminPhones_(PropertiesService.getScriptProperties().getProperty('ADMIN_PHONES'));
}

/** join 응답에 관리자 표시를 붙인다 (관리자가 아니면 필드 없음) */
function withAdminFlag_(resp, phone) {
  if (adminPhones_().indexOf(phone) >= 0) resp.admin = true;
  return resp;
}

/**
 * PIN 판정 (순수 함수). state: { fails, until } 또는 null, now: ms
 * 반환: { ok, state(다음 저장값), error?, remaining?, retryAfterSec? }
 */
function checkPin_(state, pin, expected, now) {
  const s = state && typeof state === 'object' ? state : { fails: 0, until: 0 };
  const fails = Number(s.fails) || 0;
  const until = Number(s.until) || 0;
  if (until > now) return { ok: false, state: s, error: 'pin_locked', retryAfterSec: Math.ceil((until - now) / 1000) };
  if (typeof pin === 'string' && PIN_PATTERN.test(pin) && PIN_PATTERN.test(expected) && pin === expected) {
    return { ok: true, state: { fails: 0, until: 0 } };
  }
  const next = fails + 1;
  if (next >= ADMIN_PIN_MAX_FAILS) {
    return { ok: false, state: { fails: 0, until: now + ADMIN_PIN_LOCK_MS }, error: 'pin_locked', retryAfterSec: ADMIN_PIN_LOCK_MS / 1000 };
  }
  return { ok: false, state: { fails: next, until: 0 }, error: 'pin_wrong', remaining: ADMIN_PIN_MAX_FAILS - next };
}

/**
 * 관리자 확인: 토큰의 참석자(회차 무관)가 관리자 번호인지, PIN이 맞는지
 * - 성공이면 null, PIN 실패면 응답 객체({ ok: false, error, ... })를 돌려준다
 * - 관리자가 아니거나 설정이 없으면 forbidden (PIN 실패 횟수에 넣지 않는다)
 */
function requireAdmin_(req, pRows) {
  const token = cleanToken_(req.token);
  const c = COL.participants;
  let phone = '';
  for (let i = 0; i < pRows.length; i++) {
    if (String(pRows[i][c.id]).trim() === token) {
      phone = normalizeStoredPhone_(pRows[i][c.phone]);
      break;
    }
  }
  const props = PropertiesService.getScriptProperties();
  const expected = String(props.getProperty('ADMIN_PIN') || '').trim();
  if (!phone || adminPhones_().indexOf(phone) < 0 || !PIN_PATTERN.test(expected)) fail_('forbidden');

  let state = null;
  try {
    state = JSON.parse(props.getProperty(ADMIN_PIN_KEY) || 'null');
  } catch (ignore) {
    state = null;
  }
  const result = checkPin_(state, req.pin, expected, Date.now());
  // 바뀐 경우만 쓴다 (성공이 이어지면 쓰기 없음)
  if (JSON.stringify(result.state) !== JSON.stringify(state || { fails: 0, until: 0 })) {
    props.setProperty(ADMIN_PIN_KEY, JSON.stringify(result.state));
  }
  if (result.ok) return null;
  const out = { ok: false, error: result.error };
  if (result.remaining !== undefined) out.remaining = result.remaining;
  if (result.retryAfterSec !== undefined) out.retryAfterSec = result.retryAfterSec;
  return out;
}

/** 참석자 id → 관리자 화면용 참조값 (토큰을 화면에 내보내지 않기 위해 SHA-256 앞 16자리) */
function participantRef_(id) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(id))
    .slice(0, 8)
    .map(function (b) {
      return ((b + 256) % 256).toString(16).padStart(2, '0');
    })
    .join('');
}

/**
 * 예약 명단: reservations 시트의 이 회차 행 [{ name, phone }]. 시트가 없거나 1행 헤더가 다르면 null
 * - 운영팀이 붙여넣는 시트라 서식을 강제하지 않는다. 번호는 숫자만 비교, 번호가 없으면 이름으로 맞춘다
 */
function readReservations_(eventId) {
  const sheet = spreadsheet_().getSheetByName(RESERVATIONS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const values = sheet.getRange(1, 1, sheet.getLastRow(), RESERVATION_HEADERS.length - 1).getValues();
  for (let i = 0; i < RESERVATION_HEADERS.length - 1; i++) {
    if (String(values[0][i]).trim() !== RESERVATION_HEADERS[i]) {
      console.warn('reservations 시트 1행 헤더 확인 필요');
      return null;
    }
  }
  return values
    .slice(1)
    .filter(function (r) {
      return String(r[0]).trim() === eventId && String(r[1]).trim();
    })
    .map(function (r) {
      return { name: unescapeCell_(r[1]).trim(), phone: normalizeStoredPhone_(r[2]) };
    });
}

/** setup: reservations 시트가 없으면 헤더만 만든다 (있으면 내용을 건드리지 않음). 번호 열은 텍스트 서식 */
function ensureReservationsSheet_(ss) {
  if (ss.getSheetByName(RESERVATIONS_SHEET)) return;
  const sheet = ss.insertSheet(RESERVATIONS_SHEET);
  sheet.getRange(1, 1, 1, RESERVATION_HEADERS.length).setValues([RESERVATION_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  sheet.getRange(2, 1, CONFIG.PREFORMAT_ROWS - 1, 3).setNumberFormat('@');
}

/**
 * 관리자 조회 응답 본문 (순수 함수: 시트 행을 받아 조립. 집계, 멈춤 판정은 클라이언트 src/lib/admin.ts)
 * - pRows: participants(visit_no까지), rRows: ratings(updated_at까지), cRows: clicks(created_at까지)
 * - reservations: readReservations_ 결과(null이면 예약 명단 없음), adminList: 관리자 번호 목록, refOf: id → 참조값
 */
function buildAdminOverview_(eventId, event, pRows, rRows, cRows, reservations, adminList, refOf) {
  const pc = COL.participants;
  const rc = COL.ratings;
  const cc = COL.clicks;
  const products = {};
  event.products.forEach(function (p) {
    products[p.id] = true;
  });
  const loaded = !!(reservations && reservations.length);
  const resvPhones = {};
  const resvNames = {};
  if (loaded) {
    reservations.forEach(function (r) {
      if (r.phone) resvPhones[r.phone] = true;
      else resvNames[r.name] = true;
    });
  }

  const people = [];
  const byId = {};
  pRows.forEach(function (r) {
    const id = String(r[pc.id]).trim();
    if (!id || String(r[pc.event_id]) !== eventId || byId[id]) return;
    const phone = normalizeStoredPhone_(r[pc.phone]);
    const name = unescapeCell_(r[pc.name]).trim();
    const joined = toTime_(r[pc.created_at]);
    const visit = Number(r[pc.visit_no]);
    const p = {
      ref: refOf(id),
      name: name,
      last4: phone.slice(-4),
      reserved: loaded ? !!(resvPhones[phone] || resvNames[name]) : null,
      joinedAt: joined ? new Date(joined).toISOString() : '',
      lastActiveAt: joined,
      consentSms: toBool_(r[pc.consent_sms]),
      visitNo: visit > 0 ? visit : null,
      homePick: storedHomePick_(r[pc.home_pick], event),
      isAdmin: adminList.indexOf(phone) >= 0,
      ratings: [],
      phone_: phone
    };
    byId[id] = p;
    people.push(p);
  });

  latestRatingRows_(rRows, eventId, null).forEach(function (index) {
    const r = rRows[index];
    const p = byId[String(r[rc.participant_id]).trim()];
    const productId = String(r[rc.product_id]).trim();
    const rating = Number(r[rc.rating]);
    if (!p || !products[productId] || (rating !== 1 && rating !== 2 && rating !== 3)) return;
    const t = toTime_(r[rc.updated_at]);
    if (t > p.lastActiveAt) p.lastActiveAt = t;
    p.ratings.push({
      productId: productId,
      rating: rating,
      tags: splitTags_(r[rc.tags]),
      memo: unescapeCell_(r[rc.memo]).trim(),
      hidden: toBool_(r[rc.hidden]),
      updatedAt: toIso_(r[rc.updated_at])
    });
  });

  const clicks = { shop: {}, share: {}, cardSave: 0, cardShare: 0 };
  cRows.forEach(function (r) {
    const p = byId[String(r[cc.participant_id]).trim()];
    if (!p || String(r[cc.event_id]) !== eventId) return;
    const t = toTime_(r[cc.created_at]);
    if (t > p.lastActiveAt) p.lastActiveAt = t;
    const type = String(r[cc.type]).trim();
    const productId = String(r[cc.product_id]).trim();
    if ((type === 'shop' || type === 'share') && products[productId]) {
      clicks[type][productId] = (clicks[type][productId] || 0) + 1;
    } else if (type === 'card_save') clicks.cardSave++;
    else if (type === 'card_share') clicks.cardShare++;
  });

  const joinedPhones = {};
  const joinedNames = {};
  people.forEach(function (p) {
    if (p.phone_) joinedPhones[p.phone_] = true;
    joinedNames[p.name] = true;
  });
  const absent = loaded
    ? reservations
        .filter(function (r) {
          return r.phone ? !joinedPhones[r.phone] : !joinedNames[r.name];
        })
        .map(function (r) {
          return { name: r.name, last4: r.phone.slice(-4) };
        })
    : [];

  people.sort(function (a, b) {
    return a.joinedAt < b.joinedAt ? -1 : a.joinedAt > b.joinedAt ? 1 : 0;
  });
  return {
    reservationsLoaded: loaded,
    participants: people.map(function (p) {
      const out = {};
      Object.keys(p).forEach(function (k) {
        if (k !== 'phone_') out[k] = p[k];
      });
      out.lastActiveAt = p.lastActiveAt ? new Date(p.lastActiveAt).toISOString() : '';
      return out;
    }),
    absent: absent,
    clicks: clicks
  };
}

/** adminOverview: 회차 하나의 참석, 기록, 메모(숨김 포함), 클릭, 예약 대비 입장. eventId는 보고 싶은 회차(관리자 토큰의 회차와 달라도 됨) */
function handleAdminOverview_(req, eventId, event) {
  const pRows = readParticipants_().rows;
  const denied = requireAdmin_(req, pRows);
  if (denied) return denied;
  const body = buildAdminOverview_(
    eventId,
    event,
    pRows,
    readColumns_('ratings', 'updated_at').rows,
    readColumns_('clicks', 'created_at').rows,
    readReservations_(eventId),
    adminPhones_(),
    participantRef_
  );
  body.ok = true;
  body.serverVersion = CONFIG.VERSION;
  body.now = new Date().toISOString();
  body.event = {
    eventId: eventId,
    startsAt: event.startsAt,
    venue: event.venue,
    title: event.title,
    guests: event.guests,
    writeLockAt: event.writeLockAt
  };
  body.events = Object.keys(CONFIG.EVENTS)
    .map(function (id) {
      return { eventId: id, startsAt: CONFIG.EVENTS[id].startsAt, venue: CONFIG.EVENTS[id].venue };
    })
    .sort(function (a, b) {
      return a.startsAt < b.startsAt ? 1 : -1;
    });
  return body;
}

/** adminSetHidden: 참석자(ref) x 제품의 메모 숨김을 켜고 끈다. 같은 참석자 x 제품의 중복 행도 모두 같은 값으로. 쓰기 잠금 이후에도 허용 */
function handleAdminSetHidden_(req, eventId, event) {
  const pTable = readParticipants_();
  const denied = requireAdmin_(req, pTable.rows);
  if (denied) return denied;
  if (typeof req.ref !== 'string' || !REF_PATTERN.test(req.ref) || typeof req.hidden !== 'boolean') fail_('invalid_input');
  const productId = findProduct_(event, req.productId).id;

  let participantId = null;
  participantIdsOf_(pTable.rows, eventId).forEach(function (id) {
    if (participantRef_(id) === req.ref) participantId = id;
  });
  if (!participantId) fail_('invalid_input');

  const changed = withLock_(function () {
    const table = readColumns_('ratings', 'updated_at');
    const c = COL.ratings;
    let count = 0;
    table.rows.forEach(function (r, i) {
      if (
        String(r[c.participant_id]).trim() === participantId &&
        String(r[c.event_id]) === eventId &&
        String(r[c.product_id]).trim() === productId
      ) {
        table.sheet.getRange(i + 2, c.hidden + 1).setValue(req.hidden);
        count++;
      }
    });
    if (count) {
      updateRec_(eventId, participantId, function (rec) {
        if (Array.isArray(rec[productId])) rec[productId][3] = req.hidden;
      });
    }
    return count;
  });
  if (!changed) fail_('invalid_input');
  invalidateResults_(eventId);
  return { ok: true, hidden: req.hidden };
}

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
  return snapshot;
}

/**
 * 기록 상태가 준비된 회차(recsReady:회차)는 속성만 한 번 읽어 집계한다. 시트를 읽지 않는다 (2026-12-04.3)
 * - 참석자 = 속성 목록(ids:회차), 기록 = 기록 상태(rec:회차:id). 둘 다 쓰기 잠금 안에서 시트 쓰기와 함께 고친다
 * - 준비 표시가 없으면(setup 전, 지난 회차, 속성 한도 초과) 이전처럼 시트를 읽는다:
 *   참석자는 시트의 id와 속성 목록의 합집합 (시트 읽기가 방금 입장한 참석자를 놓쳐도 인원과 토큰 확인에 들어가게)
 * 속성 목록과 기록 상태는 setup, deleteTestData, deleteAllData가 시트 기준으로 다시 맞추므로 지운 참석자는 남지 않는다
 */
function buildSnapshot_(eventId, event) {
  const all = PropertiesService.getScriptProperties().getProperties();
  const fromProps = all[RECS_READY_KEY + eventId] === '1';
  const sheetIds = fromProps ? [] : participantIdsOf_(readColumns_('participants', 'event_id').rows, eventId);
  const ids = {};
  let participantCount = 0;
  sheetIds
    .concat(parseIdList_(all[IDS_KEY + eventId]))
    .forEach(function (id) {
      if (hasOwn_(ids, id)) return;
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
  const ratingRows = fromProps ? recRows_(all, eventId) : readColumns_('ratings', 'updated_at').rows;
  const c = COL.ratings;
  latestRatingRows_(ratingRows, eventId, null).forEach(function (index) {
    const r = ratingRows[index];
    const pid = String(r[c.participant_id]).trim();
    const productId = String(r[c.product_id]).trim();
    const product = hasOwn_(productById, productId) ? productById[productId] : null;
    if (!hasOwn_(ids, pid) || !product) return;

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

/** setup, deleteTestData 뒤에 모든 회차의 집계 캐시를 비운다 */
function invalidateAllCaches_() {
  CacheService.getScriptCache().removeAll(Object.keys(CONFIG.EVENTS).map(resultsCacheKey_));
}

/* =========================================================
 * 참석자, 기록 조회
 * ======================================================= */

/**
 * 토큰 확인: 속성 목록(ids:회차) → 없으면 시트
 * - 속성 목록은 join이 쓰기 잠금 안에서 보태므로 시트 읽기가 늦어도 방금 입장한 참석자가 통과한다
 *   (2026-12-02.3까지의 캐시 목록은 시트 읽기 결과로 덮어써져 방금 입장한 참석자가 빠지는 일이 있었음)
 * - 시트에서만 찾은 참석자(속성 목록 도입 전 입장 등)는 잠금을 짧게 얻어 목록에 보탠다. 못 얻으면 보태지 않고 통과
 * - 시트에서 참석자 행을 직접 지운 경우 setup을 실행해야 목록에서 빠진다 (deleteTestData는 스스로 맞춤)
 */
function isParticipant_(token, eventId) {
  const props = PropertiesService.getScriptProperties();
  if (readIdList_(props, eventId).indexOf(token) >= 0) return true;
  const ids = participantIdsOf_(readColumns_('participants', 'event_id').rows, eventId);
  if (ids.indexOf(token) < 0) return false;

  const lock = LockService.getScriptLock();
  if (lock.tryLock(SELF_HEAL_LOCK_WAIT_MS)) {
    try {
      const known = readIdList_(props, eventId);
      if (known.indexOf(token) < 0) {
        known.push(token);
        writeIdList_(props, eventId, known);
      }
    } finally {
      lock.releaseLock();
    }
  }
  return true;
}

function requireParticipantId_(token, eventId) {
  if (!isParticipant_(token, eventId)) fail_('invalid_token');
}

/** 회차 참석자 id 목록 (속성). 없거나 손상되면 빈 목록 (그때는 시트 확인으로 넘어감) */
function readIdList_(props, eventId) {
  return parseIdList_(props.getProperty(IDS_KEY + eventId));
}

function parseIdList_(text) {
  if (!text) return [];
  try {
    const list = JSON.parse(text);
    return Array.isArray(list) ? list : [];
  } catch (ignore) {
    return [];
  }
}

/**
 * 회차 참석자 id 목록을 쓴다. 쓰기 잠금 안에서만 호출한다 (읽고 보태고 쓰는 사이에 다른 입장이 끼지 않도록)
 * 값 한도를 넘으면 쓰지 않고 경고만 남긴다 (목록은 "있다" 판단에만 쓰므로 일부만 있어도 안전, 나머지는 시트 확인)
 */
function writeIdList_(props, eventId, ids) {
  const text = JSON.stringify(ids);
  if (text.length > PROPERTY_VALUE_MAX) {
    console.warn('ids_property_full event=' + eventId + ' count=' + ids.length);
    // 목록이 모자라면 results가 속성만으로 인원을 셀 수 없으므로 시트 집계로 돌린다
    props.deleteProperty(RECS_READY_KEY + eventId);
    return false;
  }
  props.setProperty(IDS_KEY + eventId, text);
  return true;
}

/**
 * 참석자 한 명의 기록 상태(rec:회차:id)를 fn(rec)으로 고친다. 쓰기 잠금 안에서만 호출한다 (2026-12-04.3)
 * - 준비 표시가 없는 회차면 아무것도 하지 않는다 (results가 시트를 읽음)
 * - 값이 손상됐거나 한도를 넘거나 저장에 실패하면 준비 표시를 지워 results를 시트 집계로 돌린다
 *   (집계가 틀린 채 남지 않게. 시트 쓰기는 이미 끝났으므로 요청은 성공으로 둔다. setup을 실행하면 다시 준비된다)
 */
function updateRec_(eventId, participantId, fn) {
  const props = PropertiesService.getScriptProperties();
  const readyKey = RECS_READY_KEY + eventId;
  if (props.getProperty(readyKey) !== '1') return;
  const key = REC_KEY + eventId + ':' + participantId;
  try {
    const rec = JSON.parse(props.getProperty(key) || '{}');
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) throw new Error('rec_corrupt');
    fn(rec);
    const text = JSON.stringify(rec);
    if (text.length > PROPERTY_VALUE_MAX) throw new Error('rec_full');
    props.setProperty(key, text);
  } catch (err) {
    console.warn('rec_fallback event=' + eventId + ' message=' + (err && err.message));
    props.deleteProperty(readyKey);
  }
}

/** ratings 시트 행 → 참석자별 기록 상태 { 참석자 id: { 제품 id: [rating, tags, memo, hidden, 수정 시각 ms] } } (순수 함수, 2026-12-04.3) */
function recsFromRows_(rows, eventId) {
  const c = COL.ratings;
  const out = Object.create(null);
  latestRatingRows_(rows, eventId, null).forEach(function (i) {
    const r = rows[i];
    const pid = String(r[c.participant_id]).trim();
    if (!out[pid]) out[pid] = Object.create(null);
    out[pid][String(r[c.product_id]).trim()] = [
      Number(r[c.rating]),
      String(r[c.tags]),
      String(r[c.memo]),
      toBool_(r[c.hidden]),
      toTime_(r[c.updated_at])
    ];
  });
  return out;
}

/** 속성 전체(getProperties 결과)에서 그 회차의 기록 상태 → ratings 시트 행 모양 (buildSnapshot_이 시트 행처럼 집계). 손상된 값은 건너뛴다 (순수 함수) */
function recRows_(all, eventId) {
  const prefix = REC_KEY + eventId + ':';
  const rows = [];
  Object.keys(all).forEach(function (key) {
    if (key.indexOf(prefix) !== 0) return;
    let rec;
    try {
      rec = JSON.parse(all[key]);
    } catch (ignore) {
      return;
    }
    if (!rec || typeof rec !== 'object') return;
    const pid = key.slice(prefix.length);
    Object.keys(rec).forEach(function (productId) {
      const v = rec[productId];
      if (Array.isArray(v)) rows.push([pid, eventId, productId, v[0], v[1], v[2], v[3] === true, new Date(v[4])]);
    });
  });
  return rows;
}

/**
 * 행 번호 할당기, 참석자 id 목록, 기록 상태를 시트 기준으로 다시 맞춘다 (setup, deleteTestData, deleteAllData 전용, 쓰기 잠금 안)
 * - nextRow:시트 = 1열 기준 마지막 데이터 행 + 1
 * - ids:회차 = participants 시트의 그 회차 id (CONFIG.EVENTS에 없는 회차의 목록은 지운다)
 * - rec:회차:id, recsReady:회차 = 모두 지우고 쓰기 잠금 전 회차만 ratings 시트로 다시 만든다 (2026-12-04.3)
 *   쓰기 잠금이 지난 회차는 시트가 더 바뀌지 않으므로 results가 시트를 읽는다 (속성 저장 공간 500KB를 아낀다)
 */
function rebuildProperties_() {
  const props = PropertiesService.getScriptProperties();
  Object.keys(HEADERS).forEach(function (name) {
    props.setProperty(NEXT_ROW_KEY + name, String(readColumns_(name, HEADERS[name][0]).lastDataRow + 1));
  });
  const pRows = readColumns_('participants', 'event_id').rows;
  const rRows = readColumns_('ratings', 'updated_at').rows;
  Object.keys(props.getProperties()).forEach(function (key) {
    const staleIds = key.indexOf(IDS_KEY) === 0 && !hasOwn_(CONFIG.EVENTS, key.slice(IDS_KEY.length));
    if (staleIds || key.indexOf(REC_KEY) === 0 || key.indexOf(RECS_READY_KEY) === 0) props.deleteProperty(key);
  });
  Object.keys(CONFIG.EVENTS).forEach(function (eventId) {
    props.deleteProperty(IDS_KEY + eventId);
    const listed = writeIdList_(props, eventId, participantIdsOf_(pRows, eventId));
    if (!listed || isWriteLocked_(CONFIG.EVENTS[eventId])) return;
    const recs = recsFromRows_(rRows, eventId);
    const values = {};
    Object.keys(recs).forEach(function (pid) {
      values[REC_KEY + eventId + ':' + pid] = JSON.stringify(recs[pid]);
    });
    props.setProperties(values);
    props.setProperty(RECS_READY_KEY + eventId, '1');
  });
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

/**
 * 같은 회차 + 이름 + 전화번호의 첫 참석자: { id, consentSms, homePick }
 * rows는 readParticipants_ 결과 (home_pick 열이 없는 시트면 homePick은 null)
 */
function findParticipantByIdentity_(rows, event, eventId, name, phone) {
  const c = COL.participants;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (
      String(r[c.event_id]) === eventId &&
      unescapeCell_(r[c.name]).trim() === name &&
      normalizeStoredPhone_(r[c.phone]) === phone &&
      String(r[c.id]).trim()
    ) {
      return { id: String(r[c.id]).trim(), consentSms: toBool_(r[c.consent_sms]), homePick: storedHomePick_(r[c.home_pick], event) };
    }
  }
  return null;
}

/** 시트의 home_pick 값 → 회차 제품 ID 또는 null (빈 칸, 운영팀이 고친 모르는 값은 null) */
function storedHomePick_(value, event) {
  const id = value === null || value === undefined ? '' : String(value).trim();
  if (!id) return null;
  for (let i = 0; i < event.products.length; i++) {
    if (event.products[i].id === id) return id;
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

/** participants 행 중 전화번호가 같은 행의 인덱스(0부터) 목록. 1열(id)이 빈 행은 건너뛴다 (2026-12-03.2) */
function samePhoneRows_(rows, phone) {
  const c = COL.participants;
  const out = [];
  rows.forEach(function (r, i) {
    if (String(r[c.id]).trim() && normalizeStoredPhone_(r[c.phone]) === phone) out.push(i);
  });
  return out;
}

/** 이번 회차가 이 전화번호의 몇 번째 회차인지: 같은 번호가 참석한 다른 회차 수 + 1 (2026-12-03.2) */
function visitNoOf_(rows, phone, eventId) {
  const c = COL.participants;
  const seen = {};
  samePhoneRows_(rows, phone).forEach(function (i) {
    const id = String(rows[i][c.event_id]);
    if (id !== eventId) seen[id] = true;
  });
  return Object.keys(seen).length + 1;
}

/**
 * 수신 동의를 전화번호 단위로 맞춘다: indexes 행 중 consent_sms가 value와 다른 행만 고친다. 쓰기 잠금 안에서만 호출한다
 * - 지난 회차(쓰기 잠금 이후) 행도 고친다. 동의 철회가 지난 회차 행에 남아 명단에 섞이지 않게 (2026-12-03.2)
 * - table은 consent_sms 열까지 읽은 readColumns_ 결과
 */
function syncConsentByPhone_(table, indexes, value) {
  const c = COL.participants;
  indexes.forEach(function (i) {
    if (toBool_(table.rows[i][c.consent_sms]) !== value) table.sheet.getRange(i + 2, c.consent_sms + 1).setValue(value);
  });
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
      return hasOwn_(order, String(r[c.product_id]).trim());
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

  return {
    ok: true,
    token: participant.id,
    consentSms: participant.consentSms,
    homePick: participant.homePick || null,
    restored: true,
    ratings: ratings
  };
}

/** 데이터 행 중 참석자 id가 ids에 있는 행의 시트 행 번호 목록 */
/** 지울 기록 행 번호: 테스트 참석자의 행 + 남는 참석자(kept)에 없는 주인 없는 행. 1열이 빈 행(틈)은 건너뛴다 */
function rowsToDelete_(rows, colIndex, ids, kept) {
  const out = [];
  rows.forEach(function (r, i) {
    const id = String(r[colIndex]).trim();
    if (id && (ids[id] || !kept[id])) out.push(i + 2);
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
 *   중간에 1열이 빈 행(할당기 틈, 운영팀이 내용만 지운 행)이 있을 수 있다. 읽는 쪽은 모두 1열이 빈 행을 건너뛴다
 * - lastDataRow: 1열이 채워진 마지막 시트 행 번호 (데이터가 없으면 1). 새 행 위치는 이 값이 아니라 할당기가 정하고,
 *   이 값은 할당기가 실제보다 뒤처졌는지 확인하는 데만 쓴다 (allocateRows_)
 */
function readColumns_(name, lastKey) {
  const sheet = getSheet_(name);
  const headers = HEADERS[name];
  const width = headers.indexOf(lastKey) + 1;
  const values = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), width).getValues();
  for (let i = 0; i < width; i++) {
    if (String(values[0][i]).trim() !== headers[i]) {
      const err = new Error('header_mismatch:' + name + '.' + headers[i] + ' (1행 헤더 이름과 순서 확인)');
      err.column = headers[i];
      throw err;
    }
  }
  const lastDataRow = lastKeyRow_(values);
  return { sheet: sheet, lastDataRow: lastDataRow, rows: values.slice(1, lastDataRow), width: width };
}

/**
 * join용 participants 읽기: visit_no 열까지. 새 버전을 배포하고 setup을 아직 안 돌려 뒤쪽 새 열(home_pick, visit_no)의
 * 헤더가 없으면 그 앞 열까지만 읽는다 (입장이 막히지 않게. homePick은 null, visit_no는 빈 칸). 다른 열이 어긋나면 그대로 오류
 * - 결과의 width로 어느 열까지 읽었는지 확인한다
 */
function readParticipants_() {
  try {
    return readColumns_('participants', 'visit_no');
  } catch (err) {
    if (!err || (err.column !== 'visit_no' && err.column !== 'home_pick')) throw err;
    console.warn(err.column + ' 열 없음: setup을 실행해 주세요');
    const headers = HEADERS.participants;
    return readColumns_('participants', headers[headers.indexOf(err.column) - 1]);
  }
}

/** 읽은 값(1행 헤더 포함)에서 1열이 비어 있지 않은 마지막 행 번호. 데이터가 없으면 1 (헤더) */
function lastKeyRow_(values) {
  for (let i = values.length - 1; i >= 1; i--) {
    if (String(values[i][0]).trim() !== '') return i + 1;
  }
  return 1;
}

/**
 * 새 행들을 할당기가 준 연속 행에 setValues 한 번으로 쓴다. 쓰기 잠금 안에서만 호출한다 (table: 잠금 안에서 읽은 readColumns_ 결과)
 * - ratings는 그 블록의 hidden 칸에 체크박스를 한 번에 적용한다 (값은 방금 쓴 FALSE. 행 번호를 알므로 다시 읽어 확인하지 않음)
 * - 숫자 형식(텍스트 '@', 일시)은 setup과 ensureRowCapacity_가 미리 적용한 행에 쓴다
 */
function writeNewRows_(table, name, objs) {
  if (!objs.length) return;
  const headers = HEADERS[name];
  const values = objs.map(function (obj) {
    return headers.map(function (key) {
      return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : '';
    });
  });
  const start = allocateRows_(table, name, values.length);
  table.sheet.getRange(start, 1, values.length, headers.length).setValues(values);
  if (name === 'ratings') table.sheet.getRange(start, COL.ratings.hidden + 1, values.length, 1).setDataValidation(checkboxRule_());
}

/**
 * 행 번호 할당기: 새 행 count개를 쓸 첫 행 번호를 돌려주고 카운터(nextRow:시트)를 count만큼 올린다. 쓰기 잠금 안에서만 호출한다
 * - LockService로 직렬화한 ScriptProperties 읽기, 쓰기는 실행 사이에 바로 보이므로(Apps Script의 표준 원자 카운터 방식)
 *   시트 읽기가 직전 실행의 쓰기를 못 봐도 두 실행이 같은 행을 받지 않는다
 * - 카운터를 먼저 올리고 시트에 쓴다. 쓰기가 실패하면 빈 행(틈)이 남을 뿐 다음 요청이 그 행을 덮어쓰지 않는다
 * - 카운터가 없으면(첫 실행) 1열 기준 마지막 데이터 행 + 1로 시작한다 (이때만 시트 읽기 결과로 위치를 정함)
 * - 잠금 안에서 읽은 마지막 데이터 행이 카운터 이상이면(운영팀이 아래에 행을 직접 넣거나 끼워 넣음) 그 아래로 건너뛴다.
 *   시트 읽기가 늦으면 이 값은 작게만 보이므로 카운터를 되돌리는 일은 없다
 * - 카운터가 시트 최대 행보다 크면(운영팀이 행을 많이 지움) 마지막 데이터 행 + 1로 다시 맞춘다
 * - 카운터가 실제보다 크면 1열이 빈 행이 생길 뿐 덮어쓰기는 없다. setup을 실행하면 다시 맞춰진다
 */
function allocateRows_(table, name, count) {
  const props = PropertiesService.getScriptProperties();
  const key = NEXT_ROW_KEY + name;
  const seen = table.lastDataRow + 1;
  let next = parseInt(props.getProperty(key), 10);
  if (!(next >= 2)) {
    next = seen;
  } else if (next < seen) {
    console.warn('row_counter_behind sheet=' + name + ' counter=' + next + ' seen=' + seen);
    next = seen;
  }
  if (next + count - 1 > CONFIG.PREFORMAT_ROWS / 2 && next > table.sheet.getMaxRows() + 1) {
    console.warn('row_counter_beyond_sheet sheet=' + name + ' counter=' + next);
    next = seen;
  }
  props.setProperty(key, String(next + count));
  ensureRowCapacity_(table.sheet, name, next + count - 1);
  return next;
}

/**
 * 기존 행 고치기를 연속 행끼리 묶어 setValues 한 번씩으로 쓴다 (updates: [{ row, values }], 같은 열 너비)
 * 한 참석자의 기록은 보통 묶음(3병)마다 연속 행이라 3건이 한 번에 쓰인다
 */
function writeRowRuns_(sheet, startCol, updates) {
  if (!updates.length) return;
  const sorted = updates.slice().sort(function (a, b) {
    return a.row - b.row;
  });
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].row === sorted[j - 1].row + 1) j++;
    sheet.getRange(sorted[i].row, startCol, j - i, sorted[i].values.length).setValues(
      sorted.slice(i, j).map(function (u) {
        return u.values;
      })
    );
    i = j;
  }
}

/**
 * 쓸 행이 숫자 형식을 미리 적용한 범위 안에 들도록 시트 행 수를 확인하고, 모자라면 행을 늘려 같은 형식을 적용한다
 * - 형식이 없는 행에 쓰면 전화번호 앞자리 0이 사라질 수 있다
 * - lastRowAfter: 이번에 쓸 마지막 행. PREFORMAT_ROWS의 절반 이하에서는 확인하지 않는다 (getMaxRows 호출 생략)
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
 * - 체크박스(데이터 검증)는 여기서 적용하지 않는다: 빈 칸의 체크박스는 FALSE 값으로 내용이 되어 운영팀에게 빈 기록처럼 보인다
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
 * - flush는 유지한다: 잠금을 풀기 전에 쓰기를 확정해 다음 요청이 최신 행을 읽을 가능성을 높인다
 *   (그래도 늦게 보이는 경우가 실측되어, 새 행 위치는 시트 읽기가 아니라 할당기(allocateRows_)가 정한다.
 *    늦은 읽기의 영향은 join 중복 등록, 같은 참석자 x 제품 중복 행으로 한정되고 읽는 쪽이 대표 행 하나만 쓴다)
 * - 잠금은 할당기 카운터, 참석자 목록의 읽고 쓰기와 중복 판정, upsert(기존 행 고치기)를 위해 둔다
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

/** 자기 속성만 확인 (Object.prototype의 constructor, toString, __proto__ 등은 거짓) */
function hasOwn_(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function charLength_(s) {
  return Array.from(s).length;
}

/**
 * 이름: 제어 문자와 보이지 않는 서식 문자 제거, trim 후 1~20자
 * - =, +, -, @ 로 시작하면 거부한다. 시트 안에서는 escapeCell_로 막히지만 CSV나 xlsx로 내려받아 엑셀에서 열면 수식으로 실행될 수 있다
 *   (탭, CR로 시작하는 값은 제어 문자 제거 단계에서 지워진 뒤 첫 글자로 판정)
 */
function cleanName_(value) {
  if (typeof value !== 'string') fail_('invalid_input');
  const name = value
    .normalize('NFC')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(INVISIBLE_FORMAT_CHARS, '')
    .trim();
  const len = charLength_(name);
  if (len < 1 || len > CONFIG.LIMITS.NAME_MAX) fail_('invalid_input');
  if (/^[=+\-@]/.test(name)) fail_('invalid_input');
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

/**
 * 메모: trim 후 최대 60자, 빈 문자열 허용. 줄바꿈 외 제어 문자, 보이지 않는 서식 문자(이모지 결합 U+200D 제외) 제거
 * - 수식 주입은 escapeCell_로 막는다 (자유 입력이라 거부하지 않음)
 */
function cleanMemo_(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') fail_('invalid_input');
  const memo = value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
    .replace(INVISIBLE_FORMAT_CHARS_EXCEPT_ZWJ, '')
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
