/**
 * ============================================================================
 *  전교조 광주지부 업무수첩 — 공유 저장소 (Google Apps Script)
 * ============================================================================
 *
 *  이 스크립트 하나로 임원 여러 명이 같은 업무 데이터를 함께 쓰고,
 *  비서(자동화)가 텔레그램 내용을 읽어 업무수첩에 자동으로 넣을 수 있습니다.
 *
 *  ■ 준비 (5분)
 *   1. https://script.google.com → 새 프로젝트
 *   2. 이 파일 내용을 전부 복사해 코드 편집기에 붙여넣기 (기존 코드는 지움)
 *   3. 아래 SHARED_KEY 값을 임원끼리만 아는 문장으로 바꾸기  ← 앱 설정의 '공유 키'와 같아야 함
 *   4. 저장 → 배포 → 새 배포
 *        · 유형: 웹 앱
 *        · 설명: 업무수첩 공유
 *        · 실행 계정: 나
 *        · 액세스 권한: 모든 사용자   ← 이렇게 해야 휴대폰 브라우저에서 접속됩니다
 *      → 배포 후 나오는 https://script.google.com/macros/s/…/exec 주소를 복사
 *   5. 업무수첩 앱 → 설정 → 공유 저장소에 주소와 공유 키를 넣고 [저장] → [연결 테스트]
 *
 *  ■ 데이터가 저장되는 곳
 *   내 드라이브의 ktu-gwangju-notebook-data.json 파일 하나입니다.
 *   (Google 시트의 셀 5만자 제한을 피하려고 드라이브 파일을 씁니다. 필요하면 드라이브에서 직접 열어 볼 수 있습니다.)
 *   ※ 자료를 지우고 싶으면 이 파일을 휴지통으로 보내면 됩니다. (앱은 빈 상태로 시작)
 *
 *  ■ 앱이 쓰는 주소
 *   GET  ?action=load&key=공유키            → 저장된 자료 읽기
 *   GET  ?action=ping&key=공유키            → 연결 확인
 *   POST (본문 JSON) {action:'save', key, data}  → 병합 저장
 *
 *  ■ 비서(텔레그램 자동 입력)가 쓰는 주소
 *   POST  Content-Type: text/plain  (프리플라이트를 피하려고 text/plain 으로 보냅니다)
 *   {
 *     "action": "add",
 *     "key": "공유키",
 *     "items": [
 *       {"type":"task",  "date":"2026-12-02", "role":"사무처장", "text":"텔레그램: 지부 집행위 14시"},
 *       {"type":"week",  "date":"2026-12-03", "role":"정책실장", "text":"교육정책 토론회 준비"},
 *       {"type":"month", "date":"2026-12-10", "title":"전국대의원대회", "memo":"07:00 광주송정역"},
 *       {"type":"link",  "title":"광주시교육청", "url":"https://www.gen.go.kr", "category":"교육청"},
 *       {"type":"doc",   "title":"텔레그램 공유 자료", "body":"…", "category":"공유"},
 *       {"type":"log",   "logType":"schedule", "date":"2026-12-05", "role":"사무처장", "title":"12/13 선본 해단식", "eventDate":"2026-12-13", "eventTime":"12:00", "status":"applied"},
 *       {"type":"log",   "logType":"draft", "date":"2026-12-05", "role":"사무처장", "title":"장미라 님 질문 답변 초안", "content":"[사무처장] …"},
 *       {"type":"order", "requesterRole":"미디어소통국장", "requesterName":"박새별", "title":"홍보카드 문구", "dueDate":"2026-12-10"},
 *       {"type":"automation", "order":9, "title":"학급 게시판 정리", "scheduleText":"매주 금 16:00", "description":"…", "syncStatus":"added"}
 *     ]
 *   }
 *   → 응답: {"ok":true, "added":2, "items":[…], "data":{…}}
 *
 *   ※ log 의 logType = schedule(일정추가) | draft(답변초안) | other(기타)
 *     order 의 status = pending(대기중) | in_progress(처리중) | done(완료) | needs_approval(강구님 확인필요)
 *     automation 의 syncStatus = synced(작동중) | added(추가됨) | modified(수정됨) | delete_requested(삭제요청) | impossible(불가능)
 *
 *   ※ 비서가 넣은 항목에는 source·byAssistant:true 가 자동으로 붙습니다.
 *     앱에서는 이 표시가 있는 항목을 항상 민트색(배경·테두리·글씨)으로 보여 줍니다.
 *     앱에서 사람이 직접 넣은 항목은 source 가 없어 기존 색 그대로입니다.
 *
 *   같은 add 를 GET 으로도 보낼 수 있습니다(간단한 자동화용):
 *   ?action=add&key=공유키&items=<encodeURIComponent(JSON 배열)>
 *
 *   교권상담실 기록은 개인정보 보호를 위해 add API 로 받지 않습니다.
 *
 *  ■ 참고
 *   · 앱은 GET+POST 모두 text/plain 으로만 주고받습니다. (CORS 프리플라이트 회피)
 *   · 콜백 파라미터(?callback=fn)를 주면 JSONP 로도 응답합니다. (file:// 로 열었을 때 대비)
 *   · 여러 명이 동시에 저장해도 LockService 로 순서를 지켜 병합합니다.
 * ============================================================================
 */

/** 임원끼리만 아는 값으로 바꾸세요. 비워 두면 키 없이도 열립니다(권장하지 않음). */
var SHARED_KEY = 'gwangju-ktu-notebook-2026';

/** 자료를 저장할 드라이브 파일 이름 */
var DATA_FILE_NAME = 'ktu-gwangju-notebook-data.json';

/** 기본 직책 — 앱의 역할 관리 탭에서 바꾸면 앱이 보내는 roles 목록이 이 값을 대신합니다. */
var ROLES = ['지부장', '사무처장', '정책실장', '참교육실장', '미디어소통국장', '총무국장'];
var COLS = ['tasks', 'weekly', 'monthly', 'links', 'docs', 'counsel', 'assistantLogs', 'assistantOrders', 'assistantAutomations', 'councilProposals', 'councilBrags', 'councilPlaces', 'welfareMustApply', 'welfarePartners', 'formDocuments', 'councilEvents'];

function defaultRoles_() {
  return [
    { name: '지부장', color: '#24406b' },
    { name: '사무처장', color: '#0c7691' },
    { name: '정책실장', color: '#2f6d9e' },
    { name: '참교육실장', color: '#3f8b57' },
    { name: '미디어소통국장', color: '#6b4b8a' },
    { name: '총무국장', color: '#b0761f' }
  ];
}
function roleNames_(roles) {
  var list = (Array.isArray(roles) && roles.length) ? roles : defaultRoles_();
  return list.map(function (r) { return String((r && r.name) || r || '').trim(); }).filter(function (n) { return !!n; });
}

/* ────────────────────────── 진입점 ────────────────────────── */
function doGet(e) {
  return handle_(e, 'GET');
}
function doPost(e) {
  return handle_(e, 'POST');
}

function handle_(e, method) {
  var p = (e && e.parameter) || {};
  var body = {};
  if (method === 'POST' && e && e.postData && e.postData.contents) {
    try { body = JSON.parse(e.postData.contents); } catch (err) { body = {}; }
  }
  var action = String(body.action || p.action || 'load');
  var key = (body.key !== undefined && body.key !== null) ? String(body.key) : String(p.key || '');
  var callback = String(p.callback || '');

  if (SHARED_KEY && key !== SHARED_KEY) {
    return respond_({ ok: false, error: '공유 키가 맞지 않습니다.' }, callback);
  }

  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    if (action === 'load' || action === 'ping' || action === 'save' || action === 'add') {
      locked = lock.tryLock(20000);
      if (!locked) return respond_({ ok: false, error: '다른 기기가 저장 중입니다. 잠시 뒤 다시 시도해 주세요.' }, callback);
    }

    if (action === 'ping') {
      var cur = readData_();
      return respond_({ ok: true, service: 'ktu-gwangju-notebook', version: 1, time: new Date().toISOString(), counts: counts_(cur), data: cur }, callback);
    }

    if (action === 'load') {
      return respond_({ ok: true, service: 'ktu-gwangju-notebook', version: 1, time: new Date().toISOString(), data: readData_() }, callback);
    }

    if (action === 'save') {
      var incoming = body.data || body || {};
      var merged = mergeData_(readData_(), incoming);
      writeData_(merged);
      return respond_({ ok: true, savedAt: new Date().toISOString(), data: merged }, callback);
    }

    if (action === 'add') {
      var items = body.items;
      if (!items && p.items) {
        try { items = JSON.parse(p.items); } catch (err2) { items = null; }
      }
      if (!items || !items.length) return respond_({ ok: false, error: 'items 가 비어 있습니다.' }, callback);
      var data = readData_();
      var added = applyAdd_(data, items);
      writeData_(data);
      return respond_({ ok: true, added: added.length, items: added, data: data }, callback);
    }

    return respond_({ ok: false, error: '알 수 없는 action 입니다: ' + action }, callback);
  } catch (err) {
    return respond_({ ok: false, error: String(err && err.message ? err.message : err) }, callback);
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (e2) {} }
  }
}

function respond_(obj, callback) {
  var text = JSON.stringify(obj);
  if (callback && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + text + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}

/* ────────────────────────── 저장소 ────────────────────────── */
function emptyData_() {
  var d = { version: 1, updatedAt: new Date().toISOString(), trash: {}, roles: defaultRoles_(), rolesUpdatedAt: '' };
  COLS.forEach(function (c) { d[c] = []; d.trash[c] = []; });
  return d;
}
function counts_(d) {
  var out = {};
  COLS.forEach(function (c) { out[c] = (d && d[c] && d[c].length) || 0; });
  return out;
}
function readData_() {
  try {
    var it = DriveApp.getFilesByName(DATA_FILE_NAME);
    if (it.hasNext()) {
      var txt = it.next().getBlob().getDataAsString('UTF-8');
      if (!txt) return emptyData_();
      var d = JSON.parse(txt);
      return normalize_(d);
    }
  } catch (e) {
    // 파일이 깨졌더라도 멈추지 않도록 빈 구조로 시작
  }
  return emptyData_();
}
function writeData_(d) {
  var text = JSON.stringify(d);
  var it = DriveApp.getFilesByName(DATA_FILE_NAME);
  if (it.hasNext()) {
    it.next().setContent(text);
  } else {
    DriveApp.createFile(DATA_FILE_NAME, text, MimeType.PLAIN_TEXT);
  }
}
function normalize_(d) {
  var out = emptyData_();
  if (!d || typeof d !== 'object') return out;
  COLS.forEach(function (c) {
    out[c] = Array.isArray(d[c]) ? d[c] : [];
    out.trash[c] = (d.trash && Array.isArray(d.trash[c])) ? d.trash[c] : [];
  });
  out.updatedAt = d.updatedAt || out.updatedAt;
  if (Array.isArray(d.roles) && d.roles.length) out.roles = d.roles;
  out.rolesUpdatedAt = String(d.rolesUpdatedAt || '');
  return out;
}

/* ────────────────────────── 병합 ────────────────────────── */
function itemTime_(x) { return String((x && (x.updatedAt || x.createdAt)) || ''); }
function itemTimeNum_(x) { var t = Date.parse(itemTime_(x)); return isNaN(t) ? 0 : t; }

function mergeData_(local, incoming) {
  var out = emptyData_();
  local = local || emptyData_();
  incoming = incoming || {};
  COLS.forEach(function (c) {
    // 클라이언트가 이 항목을 아예 보내지 않았으면 서버 값을 그대로 둔다 (예: 교권상담실 공유 끔)
    // 단, 삭제 표시만 보낸 경우에는 병합한다.
    var hasCol = !!Object.prototype.hasOwnProperty.call(incoming, c);
    var hasTrash = !!(incoming.trash && Object.prototype.hasOwnProperty.call(incoming.trash, c));
    if (!hasCol && !hasTrash) {
      out[c] = local[c] || [];
      out.trash[c] = (local.trash && local.trash[c]) || [];
      return;
    }
    var map = {};
    (local[c] || []).forEach(function (x) { if (x && x.id) map[x.id] = x; });
    (incoming[c] || []).forEach(function (x) {
      if (!x || !x.id) return;
      var cur = map[x.id];
      if (!cur || itemTimeNum_(x) > itemTimeNum_(cur)) {
        // 비서 작성 표시는 한 번 붙으면 유지한다 (앱이 표시를 모르고 저장해도 잃지 않게).
        if (cur && cur.byAssistant === true && x.byAssistant !== true) x.byAssistant = true;
        map[x.id] = x;
      }
    });
    var tm = {};
    var lt = (local.trash && local.trash[c]) || [];
    var rt = (incoming.trash && incoming.trash[c]) || [];
    lt.forEach(function (t) { if (t && t.id) tm[t.id] = Math.max(tm[t.id] || 0, Date.parse(t.at) || 0); });
    rt.forEach(function (t) { if (t && t.id) tm[t.id] = Math.max(tm[t.id] || 0, Date.parse(t.at) || 0); });

    var list = [];
    Object.keys(map).forEach(function (id) {
      var rec = map[id];
      var recTime = Date.parse(itemTime_(rec)) || 0;
      if (tm[id] && tm[id] >= recTime) return;   // 더 최근에 지운 항목
      list.push(rec);
    });
    out[c] = list;
    out.trash[c] = Object.keys(tm).map(function (id) {
      return { id: id, at: new Date(tm[id]).toISOString() };
    });
  });
  out.updatedAt = new Date().toISOString();
  // 역할 목록은 한 덩어리로 다룬다 — 더 최근에 바뀐 쪽을 따른다.
  var localRolesAt = Date.parse(local.rolesUpdatedAt || '') || 0;
  var inRolesAt = Date.parse(incoming.rolesUpdatedAt || '') || 0;
  if (Array.isArray(incoming.roles) && incoming.roles.length && inRolesAt >= localRolesAt) {
    out.roles = incoming.roles;
    out.rolesUpdatedAt = String(incoming.rolesUpdatedAt || '');
  } else {
    out.roles = (Array.isArray(local.roles) && local.roles.length) ? local.roles : defaultRoles_();
    out.rolesUpdatedAt = String(local.rolesUpdatedAt || '');
  }
  return out;
}

/* ────────────────────────── 비서 자동 입력(add) ────────────────────────── */
function applyAdd_(data, items) {
  var now = new Date().toISOString();
  var added = [];
  (items || []).forEach(function (it) {
    if (!it || typeof it !== 'object') return;
    var type = String(it.type || '').toLowerCase();
    if (type === 'assistantlog' || type === 'assistant_log') type = 'log';
    if (type === 'assistantorder' || type === 'assistant_order') type = 'order';
    var id = 'tg_' + Utilities.getUuid().slice(0, 8);
    var date = validDate_(it.date) || todayStr_();
    var source = String(it.source || 'telegram');
    var rec = null;

    if (type === 'task') {
      rec = {
        id: id, date: date, role: pickRole_(it.role, data.roles), time: validTime_(it.time), text: clean_(it.text, 300),
        done: !!it.done, createdAt: now, updatedAt: now, source: source
      };
      if (!rec.text) rec = null;
    } else if (type === 'week') {
      rec = {
        id: id, date: date, role: pickRole_(it.role, data.roles), text: clean_(it.text, 300),
        createdAt: now, updatedAt: now, source: source
      };
      if (!rec.text) rec = null;
    } else if (type === 'month') {
      rec = {
        id: id, date: date, title: clean_(it.title, 120), memo: clean_(it.memo, 600),
        createdAt: now, updatedAt: now, source: source
      };
      if (!rec.title) rec = null;
    } else if (type === 'link') {
      rec = {
        id: id, title: clean_(it.title, 120), url: clean_(it.url, 500),
        category: clean_(it.category, 40), memo: clean_(it.memo, 400),
        createdAt: now, updatedAt: now, source: source
      };
      if (!rec.title || !rec.url) rec = null;
    } else if (type === 'doc') {
      rec = {
        id: id, title: clean_(it.title, 120), category: clean_(it.category, 40),
        author: clean_(it.author, 60), body: clean_(it.body, 20000), files: [],
        createdAt: now, updatedAt: now, source: source
      };
      if (!rec.title) rec = null;
    } else if (type === 'log') {
      var logType = String(it.logType || it.log_type || 'other').toLowerCase();
      if (logType === '일정추가') logType = 'schedule';
      else if (logType === '답변초안') logType = 'draft';
      else if (logType === '기타') logType = 'other';
      if (['schedule', 'draft', 'other'].indexOf(logType) < 0) logType = 'other';
      rec = {
        id: 'al_' + Utilities.getUuid().slice(0, 8), date: date, type: logType,
        role: pickRole_(it.role, data.roles), title: clean_(it.title || it.text, 160),
        content: clean_(it.content || it.body, 8000), source: source,
        status: String(it.status) === 'applied' ? 'applied' : 'pending',
        eventDate: validDate_(it.eventDate) || '', eventTime: validTime_(it.eventTime) || '',
        linkedTaskId: clean_(it.linkedTaskId, 40), linkedWeeklyId: '', linkedMonthId: '',
        createdAt: now, updatedAt: now
      };
      if (!rec.title) rec = null;
    } else if (type === 'order') {
      var orderStatus = String(it.status || 'pending').toLowerCase();
      if (['pending', 'in_progress', 'done', 'needs_approval'].indexOf(orderStatus) < 0) orderStatus = 'pending';
      rec = {
        id: 'ord_' + Utilities.getUuid().slice(0, 8),
        requesterRole: pickRole_(it.requesterRole || it.role, data.roles),
        requesterName: clean_(it.requesterName, 40), title: clean_(it.title, 160),
        content: clean_(it.content || it.body, 8000), dueDate: validDate_(it.dueDate) || '',
        status: orderStatus, result: clean_(it.result, 4000),
        createdAt: now, updatedAt: now, source: source
      };
      if (!rec.title) rec = null;
    } else if (type === 'automation') {
      var autoStatus = String(it.syncStatus || 'added').toLowerCase();
      if (['synced', 'added', 'modified', 'delete_requested', 'impossible'].indexOf(autoStatus) < 0) autoStatus = 'added';
      rec = {
        id: 'auto_' + Utilities.getUuid().slice(0, 8),
        order: Number(it.order) || 0,
        title: clean_(it.title, 160),
        scheduleText: clean_(it.scheduleText, 80),
        description: clean_(it.description || it.content, 8000),
        syncStatus: autoStatus,
        reply: clean_(it.reply, 4000),
        actionPath: clean_(it.actionPath, 300),
        createdAt: now, updatedAt: now
      };
      if (!rec.title) rec = null;
    }

    if (rec) {
      rec.byAssistant = true;   /* 앱에서 민트색으로 표시하는 '비서 작성' 표시 */
      data[columnFor_(type)].push(rec);
      added.push(rec);
    }
  });
  return added;
}
function columnFor_(type) {
  if (type === 'task') return 'tasks';
  if (type === 'week') return 'weekly';
  if (type === 'month') return 'monthly';
  if (type === 'link') return 'links';
  if (type === 'log') return 'assistantLogs';
  if (type === 'order') return 'assistantOrders';
  if (type === 'automation') return 'assistantAutomations';
  return 'docs';
}
function pickRole_(role, roles) {
  var names = roleNames_(roles);
  var r = String(role || '').trim();
  if (r && names.indexOf(r) >= 0) return r;
  return names[1] || names[0] || '사무처장';
}
function clean_(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max || 500);
}
function validDate_(v) {
  var s = String(v || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  var d = new Date(s + 'T00:00:00');
  if (isNaN(d.getTime())) return '';
  return s;
}
function validTime_(v) {
  var s = String(v || '').trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : '';
}
function todayStr_() {
  try {
    return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  } catch (e) {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
}

/* ────────────────────────── 점검용 ────────────────────────── */
/** 편집기에서 한 번 실행하면 드라이브 파일을 만들고 상태를 로그로 보여 줍니다. */
function testSetup() {
  var d = readData_();
  writeData_(d);
  Logger.log('저장 파일: ' + DATA_FILE_NAME);
  Logger.log('현재 항목 수: ' + JSON.stringify(counts_(d)));
  Logger.log('공유 키 설정됨: ' + (SHARED_KEY ? '예' : '아니오 (누구나 접근 가능)'));
  Logger.log('웹앱 주소는 배포 → 배포 관리에서 확인하세요.');
}
