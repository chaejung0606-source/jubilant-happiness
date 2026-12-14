/**
 * COSS자산관리 — Google Sheets 백엔드 (Apps Script 웹앱)
 *
 * 설치
 *  1) 데이터용 Google Sheet 를 하나 만든다.
 *  2) 확장 프로그램 > Apps Script 를 열고, 이 파일 내용을 전부 붙여넣는다.
 *  3) 톱니(프로젝트 설정) > 스크립트 속성 > 속성 추가: 이름 TOKEN, 값 <임의의 긴 문자열>
 *  4) 상단 함수 목록에서 setup 을 한 번 실행(권한 승인) → 탭/헤더가 생성된다.
 *  5) 배포 > 새 배포 > 유형 '웹 앱' > 실행 '나', 액세스 '모든 사용자' > 배포 → 웹앱 URL 복사.
 *  6) Vercel 환경변수: SHEETS_API_URL=<웹앱 URL>, SHEETS_API_TOKEN=<위 TOKEN 값>
 *
 * 토큰이 맞는 요청만 통과하므로, URL/토큰을 모르면 데이터에 접근할 수 없다.
 */

const SCHEMA = {
  assets:      ["id","mgmtNo","tagNo","itemName","spec","category","status","user","location","unitPrice","acquiredAt","memo","updatedAt"," ","editedAt","editReason","editDetail"],
  loans:       ["id","mgmtNo","itemName","borrower","idNo","affiliation","phone","reason","signature","loanedAt","lendBy","dueAt","returnedAt","returnBy","status","updatedAt","returnerName","returnerIdNo","returnerPhone"],
  consumables: ["id","itemName","spec","unit","qty","safetyQty","location","updatedAt"],
  promo:       ["id","code","name","unit","qty","safetyQty","note","updatedAt"],
  accounts:    ["id","username","password","role","name","updatedAt"],
  borrowers:   ["id","name","idNo","phone","updatedAt"],
};

function tokenOk_(t) {
  var want = PropertiesService.getScriptProperties().getProperty("TOKEN") || "";
  return want && String(t) === want;
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function writeHeader_(sh, headers) {
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  sh.setFrozenRows(1);
  // id 열(1열)을 '일반 텍스트(@)'로 고정 → 숫자처럼 보이는 id 가 숫자/지수(예 '0e12'→0)로 안 바뀜.
  sh.getRange(1, 1, sh.getMaxRows(), 1).setNumberFormat("@");
}

function sheetFor_(tab) {
  var headers = SCHEMA[tab];
  if (!headers) throw new Error("알 수 없는 탭: " + tab);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();

  // 빈 탭: 새 헤더 작성
  if (lastRow < 1 || lastCol < 1) { sh.clear(); writeHeader_(sh, headers); return sh; }

  // 현재 헤더가 스키마와 같으면 그대로
  var cur = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) { return String(v); });
  var same = cur.length === headers.length && headers.every(function (h, i) { return cur[i] === h; });
  if (same) return sh;

  // 스키마가 다르면 '열 이름 기준'으로 기존 데이터를 새 스키마에 맞춰 자동 이전(열 추가/재배치, 데이터 보존)
  var idxByName = {};
  cur.forEach(function (h, i) { if (idxByName[h] == null) idxByName[h] = i; });
  var data = lastRow >= 2 ? sh.getRange(2, 1, lastRow - 1, lastCol).getValues() : [];
  var migrated = data.map(function (row) {
    return headers.map(function (h) { var i = idxByName[h]; return (i != null && i < row.length) ? row[i] : ""; });
  });
  sh.clear();
  writeHeader_(sh, headers);
  if (migrated.length) sh.getRange(2, 1, migrated.length, headers.length).setValues(migrated);
  return sh;
}

/** 숫자/지수로 해석되지 않는 8자 id 생성. */
function genId_() {
  var id = Utilities.getUuid().slice(0, 8);
  if (/^[0-9]+$/.test(id) || /^[0-9]+e[0-9]+$/i.test(id)) id = "a" + id.slice(1);
  return id;
}

function readAll_(tab) {
  var headers = SCHEMA[tab];
  var sh = sheetFor_(tab);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, headers.length).getValues();
  var tz = Session.getScriptTimeZone();
  return values
    .map(function (row) {
      var o = {};
      headers.forEach(function (h, i) {
        var v = row[i];
        o[h] = (v instanceof Date) ? Utilities.formatDate(v, tz, "yyyy-MM-dd") : v;
      });
      return o;
    })
    .filter(function (o) {
      return headers.some(function (h) { return String(o[h] || "").length > 0; });
    });
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    if (!tokenOk_(p.token)) return json_({ error: "unauthorized" });
    if (p.meta) return json_(meta_());
    if (!SCHEMA[p.tab]) return json_({ error: "unknown tab" });
    return json_(readAll_(p.tab));
  } catch (err) {
    return json_({ error: String(err) });
  }
}

/** 앱의 '구글시트' 바로가기용: 이 스크립트가 붙은 시트 주소 + 탭별 gid. 읽기 전용(탭을 만들지 않는다). */
function meta_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var gids = {};
  Object.keys(SCHEMA).forEach(function (tab) {
    var sh = ss.getSheetByName(tab);
    if (sh) gids[tab] = sh.getSheetId();
  });
  return { url: ss.getUrl(), gids: gids };
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (!tokenOk_(body.token)) return json_({ ok: false, error: "unauthorized" });
    var headers = SCHEMA[body.tab];
    if (!headers) return json_({ ok: false, error: "unknown tab" });
    var action = body.action;
    var row = body.row || {};
    var sh = sheetFor_(body.tab);

    if (action === "append") {
      row.id = row.id || genId_();
      row.updatedAt = new Date().toISOString();
      sh.appendRow(headers.map(function (h) { return row[h] != null ? row[h] : ""; }));
      return json_({ ok: true, id: row.id });
    }

    if (action === "appendMany") {
      var rows = body.rows || [];
      if (!rows.length) return json_({ ok: true, count: 0 });
      var start = sh.getLastRow() + 1;
      var now = new Date().toISOString();
      var matrix = rows.map(function (r) {
        r.id = r.id || genId_();
        r.updatedAt = r.updatedAt || now;
        return headers.map(function (h) { return r[h] != null ? r[h] : ""; });
      });
      sh.getRange(start, 1, matrix.length, headers.length).setValues(matrix);
      return json_({ ok: true, count: matrix.length });
    }

    if (action === "update" || action === "delete") {
      if (!row.id) return json_({ ok: false, error: "id 필요" });
      var last = sh.getLastRow();
      if (last < 2) return json_({ ok: false, error: "대상 없음" });
      var idCol = headers.indexOf("id") + 1;
      var ids = sh.getRange(2, idCol, last - 1, 1).getValues();
      var target = -1;
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === String(row.id)) { target = i + 2; break; }
      }
      if (target < 0) return json_({ ok: false, error: "대상 없음" });
      if (action === "delete") { sh.deleteRow(target); return json_({ ok: true }); }
      row.updatedAt = new Date().toISOString();
      var cur = sh.getRange(target, 1, 1, headers.length).getValues()[0];
      var merged = headers.map(function (h, i) { return row[h] != null ? row[h] : cur[i]; });
      sh.getRange(target, 1, 1, headers.length).setValues([merged]);
      return json_({ ok: true });
    }

    return json_({ ok: false, error: "알 수 없는 action" });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/** 최초 1회 실행: 탭/헤더 생성. */
function setup() {
  Object.keys(SCHEMA).forEach(function (tab) { sheetFor_(tab); });
}

/**
 * 1회 실행용 정리: 숫자로 저장된 id 를 텍스트로 바꾸고 id 열 서식을 '@'로 고정.
 *  - 값이 비었거나 '0'(지수 오해석 손상분)이거나 중복이면 새 id 를 부여.
 *  - 그 외 숫자형 id 는 값 그대로 '텍스트'로 보존(앱은 String 비교라 참조 안 깨짐).
 *  반환: 탭별 { 새로부여, 텍스트전환 } 집계.
 */
function fixIds() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var report = {};
  Object.keys(SCHEMA).forEach(function (tab) {
    var headers = SCHEMA[tab];
    var sh = ss.getSheetByName(tab);
    if (!sh) return;
    var idCol = headers.indexOf("id") + 1;
    sh.getRange(1, idCol, sh.getMaxRows(), 1).setNumberFormat("@"); // 앞으로의 쓰기도 텍스트 고정
    var last = sh.getLastRow();
    if (last < 2) { report[tab] = { reassigned: 0, toText: 0 }; return; }
    var rng = sh.getRange(2, idCol, last - 1, 1);
    var vals = rng.getValues();
    var seen = {}, reassigned = 0, toText = 0;
    for (var i = 0; i < vals.length; i++) {
      var raw = vals[i][0];
      var wasNumber = (typeof raw === "number");
      var s = (raw === null || raw === "") ? "" : String(raw);
      if (s === "" || s === "0" || seen[s]) {
        s = genId_();
        while (seen[s]) s = genId_();
        reassigned++;
      } else if (wasNumber) {
        toText++; // 값은 유지, 저장 타입만 텍스트로
      }
      seen[s] = true;
      vals[i][0] = s;
    }
    rng.setValues(vals);
    report[tab] = { reassigned: reassigned, toText: toText };
  });
  return report;
}
