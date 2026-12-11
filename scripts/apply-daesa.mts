// 로컬 세션에서 만든 자산대사 결과 CSV를 자산관리 사이트(Google Sheets)에 반영.
//
// 사용:
//   node --experimental-strip-types scripts/apply-daesa.mts <결과CSV> [옵션]
//   npm run apply:daesa -- <결과CSV> [옵션]
//
// 입력 형식은 자동 판별한다:
//   • '관리번호' 열이 있으면 → 완성 대장 행으로 보고 그대로 추가/갱신(관리번호 = 키)
//   • '구분/세부' 열이 있으면 → 대사 결과로 보고 아래 옵션 적용
//
// 옵션:
//   (기본)           자산번호가 있는 등재 자산만(보류 제외) — 겹침 없는 완전한 대장
//   --actionable     조치 필요 항목만(누락/미확인/불일치/오기)
//   --all            일치/참고/보류까지 전부
//   --commit         실제 반영(없으면 미리보기 dry-run)
//   --update         이미 있는 항목(관리번호/자산번호)도 덮어씀(기본: 건너뜀)
//   --reason "사유"  수정사유 일괄 지정
//
// ※ 신규 자산 채번은 웹앱이 담당한다(자산 추가 시 자동). 이 CLI는 데이터 반입 전용.
// 환경변수(.env.local 또는 셸): SHEETS_API_URL, SHEETS_API_TOKEN (사이트와 동일)
import { readFileSync } from "node:fs";
import path from "node:path";

function loadEnv() {
  const env: Record<string, string> = { ...process.env } as Record<string, string>;
  try {
    const txt = readFileSync(path.join(process.cwd(), ".env.local"), "utf-8");
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
    }
  } catch { /* .env.local 없으면 셸 환경변수만 사용 */ }
  return env;
}

function readCsv(file: string) {
  const buf = readFileSync(file);
  let txt = new TextDecoder("utf-8").decode(buf);
  if ((txt.match(/�/g) || []).length > 2) {
    try { txt = new TextDecoder("euc-kr").decode(buf); } catch { /* keep utf-8 */ }
  }
  return txt.replace(/^﻿/, "");
}

function parseTable(text: string) {
  const s = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!s) return { headers: [] as string[], rows: [] as Record<string, string>[] };
  const first = s.split("\n", 1)[0] ?? "";
  const d = (first.match(/\t/g) || []).length >= (first.match(/,/g) || []).length ? "\t" : ",";
  const matrix: string[][] = [];
  let row: string[] = [], field = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === d) { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); matrix.push(row); row = []; field = ""; }
    else field += c;
  }
  row.push(field); matrix.push(row);
  const headers = matrix[0].map((h) => h.trim());
  const rows = matrix.slice(1)
    .filter((r) => !(r.length === 1 && r[0].trim() === ""))
    .map((cells) => Object.fromEntries(headers.map((h, i) => [h, (cells[i] ?? "").trim()])));
  return { headers, rows };
}

const pick = (r: Record<string, string>, ...keys: string[]) => { for (const k of keys) { const v = (r[k] ?? "").trim(); if (v) return v; } return ""; };
const isActionable = (detail: string) => /누락|미확인|불일치|오기/.test(detail);

interface Asset {
  mgmtNo: string; tagNo: string; itemName: string; spec: string; category: string;
  status: string; user: string; location: string; unitPrice: number; acquiredAt: string;
  memo: string; editReason: string; editDetail: string; editedAt: string;
  _detail: string; _group: string; _hasAssetNo: boolean; _schoolNo: string;
}

function toAsset(r: Record<string, string>, reason: string): Asset {
  const group = pick(r, "구분"), detail = pick(r, "세부");
  const assetNo = pick(r, "A 자산번호", "자산번호");
  return {
    mgmtNo: assetNo || pick(r, "B 지출문서", "지출문서"),
    tagNo: pick(r, "A RFID", "B RFID", "RFID", "태그번호", "자산태그번호"),
    itemName: pick(r, "A 품명", "B 품명", "품명"),
    spec: pick(r, "A 품목명", "B 규격", "품목명", "규격"),
    category: "",
    status: "정상",
    user: pick(r, "B 사용처", "사용처", "사용자"),
    location: pick(r, "A 사용위치", "B 위치", "사용위치", "위치"),
    unitPrice: Number(pick(r, "A 단가", "B 단가", "단가").replace(/[^\d.-]/g, "")) || 0,
    acquiredAt: pick(r, "A 취득일", "B 취득일", "취득일"),
    memo: [(group || detail) && `[${group}·${detail}]`, pick(r, "메모")].filter(Boolean).join(" / "),
    editReason: reason || "",
    editDetail: "",
    editedAt: reason ? new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) : "",
    _detail: detail,
    _group: group,
    _hasAssetNo: !!assetNo,
    _schoolNo: assetNo,
  };
}

// 완성된 대장 행 CSV(관리번호 열이 이미 있는 경우) → Asset. 추측 없이 그대로 매핑.
function toLedgerAsset(r: Record<string, string>, reason: string): Asset {
  const loc = [pick(r, "장소"), pick(r, "호실")].filter(Boolean).join(" ");
  const schoolNo = pick(r, "자산번호");
  const org = pick(r, "관리기관");
  return {
    mgmtNo: pick(r, "관리번호"),
    tagNo: pick(r, "RFID", "태그번호", "자산태그번호"),
    itemName: pick(r, "품명"),
    spec: pick(r, "규격", "품목명"),
    category: pick(r, "중분류", "대분류"),
    status: "정상",
    user: pick(r, "사용처", "사용자"),
    location: loc,
    unitPrice: Number(pick(r, "취득단가", "단가").replace(/[^\d.-]/g, "")) || 0,
    acquiredAt: pick(r, "취득일"),
    memo: [schoolNo && `학교자산번호 ${schoolNo}`, org && `관리기관 ${org}`].filter(Boolean).join(" / "),
    editReason: reason || "",
    editDetail: "",
    editedAt: reason ? new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) : "",
    _detail: "",
    _group: "",
    _hasAssetNo: !!schoolNo,
    _schoolNo: schoolNo,
  };
}

async function sheetGet(base: string, token: string, tab: string) {
  const res = await fetch(`${base}?token=${encodeURIComponent(token)}&tab=${encodeURIComponent(tab)}`);
  if (!res.ok) throw new Error(`GET ${tab} HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error(data?.error || "시트 응답 오류");
  return data as Record<string, string>[];
}
async function sheetPost(base: string, token: string, body: Record<string, unknown>) {
  const res = await fetch(base, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, ...body }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw new Error(data?.error || `POST HTTP ${res.status}`);
  return data;
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  const commit = args.includes("--commit");
  const all = args.includes("--all");
  const actionable = args.includes("--actionable");
  const update = args.includes("--update");
  const bulk = args.includes("--bulk");
  const ri = args.indexOf("--reason");
  const reason = ri >= 0 ? args[ri + 1] : "";

  if (!file) { console.error("사용: npm run apply:daesa -- <CSV> [--commit --bulk --all --update --reason \"사유\"]"); process.exit(1); }

  const { headers, rows } = parseTable(readCsv(file));
  const ledgerMode = headers.includes("관리번호");
  if (!ledgerMode && !headers.includes("구분")) {
    console.error("형식을 알 수 없습니다. 대사 결과(구분/세부 열) 또는 완성 대장(관리번호 열) CSV가 필요합니다.");
    process.exit(1);
  }

  const parsed = rows.map((r) => (ledgerMode ? toLedgerAsset(r, reason) : toAsset(r, reason)));

  let items: Asset[];
  let label: string;
  if (ledgerMode) {
    items = parsed.filter((a) => a.mgmtNo);
    label = "완성 대장 행(관리번호 포함)";
  } else {
    items = parsed.filter((a) => a.mgmtNo);
    if (all) {
      label = "전체";
    } else if (actionable) {
      items = items.filter((a) => isActionable(a._detail));
      label = "조치 필요만";
    } else {
      items = items.filter((a) => a._hasAssetNo && a._group !== "보류");
      label = "등재자산(자산번호 있음)";
    }
  }

  console.log(`대상: ${items.length}건 (${label})  모드: ${commit ? "반영(commit)" : "미리보기(dry-run)"}`);

  const env = loadEnv();
  const base = env.SHEETS_API_URL, token = env.SHEETS_API_TOKEN;
  if (!base || !token) {
    if (commit) { console.error("\nSHEETS_API_URL / SHEETS_API_TOKEN 가 필요합니다 (.env.local 또는 환경변수)."); process.exit(1); }
    console.log("\n(자격증명 없음 — 매핑 미리보기만. 실제 반영은 .env.local 있는 환경에서 --commit)");
    if (ledgerMode) {
      for (const a of items.slice(0, 5)) console.log(`  + ${a.mgmtNo}  ${a.itemName} · ${a.location} · ${a.unitPrice.toLocaleString()}원`);
      if (items.length > 5) console.log(`  … 외 ${items.length - 5}건`);
    }
    return;
  }

  // 대량 반입(appendMany) — 비운 시트에 빠르게 넣을 때. 중복 검사는 하지 않는다.
  if (bulk) {
    const payloads = items.map((a) => { const { _detail, _group, _hasAssetNo, _schoolNo, ...p } = a; void _detail; void _group; void _hasAssetNo; void _schoolNo; return p; });
    const CHUNK = 300;
    let sent = 0, failed = 0;
    for (let i = 0; i < payloads.length; i += CHUNK) {
      const chunk = payloads.slice(i, i + CHUNK);
      try {
        if (commit) await sheetPost(base, token, { tab: "assets", action: "appendMany", rows: chunk });
        sent += chunk.length;
        console.log(`  ${sent}/${payloads.length}`);
      } catch (e) { failed += chunk.length; console.error(`  청크 실패: ${(e as Error).message}`); }
    }
    console.log(`\n${commit ? "반영" : "예상"}(대량) — 추가 ${sent}${failed ? ` · 실패 ${failed}` : ""}`);
    if (!commit) console.log("실제 반영하려면 --commit 을 붙이세요.");
    return;
  }

  const existing = await sheetGet(base, token, "assets");
  // id 가 숫자 0 인 행도 기존 자산으로 인식해야 하므로 ?? 로 병합한다(|| 는 0 을 "" 로 떨궈 신규로 오판).
  const idByKey = new Map(existing.map((e) => [String(e.mgmtNo ?? "").trim(), String(e.id ?? "")]).filter(([k]) => k));

  let appended = 0, updated = 0, skipped = 0, failed = 0;
  for (const a of items) {
    const { _detail, _group, _hasAssetNo, _schoolNo, ...payload } = a;
    void _detail; void _group; void _hasAssetNo; void _schoolNo;
    const id = idByKey.get(a.mgmtNo.trim());
    try {
      if (id) {
        if (!update) { skipped++; continue; }
        if (commit) await sheetPost(base, token, { tab: "assets", action: "update", row: { id, ...payload } });
        updated++;
      } else {
        if (commit) await sheetPost(base, token, { tab: "assets", action: "append", row: payload });
        appended++;
      }
    } catch (e) {
      failed++;
      if (failed <= 5) console.error(`  실패 ${a.mgmtNo}: ${(e as Error).message}`);
    }
  }

  console.log(`\n${commit ? "반영" : "예상"} — 추가 ${appended} · 수정 ${updated} · 건너뜀(이미있음) ${skipped}${failed ? ` · 실패 ${failed}` : ""}`);
  if (!commit) console.log("실제 반영하려면 --commit 을 붙이세요.");
}

main().catch((e) => { console.error(e); process.exit(1); });
