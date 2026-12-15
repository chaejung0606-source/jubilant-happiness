// 과거 대여관리대장(파싱·전개된 CSV)을 loans 탭에 일괄 반입.
// 사용(로컬에서, 사이트와 동일한 .env.local 필요):
//   미리보기:  npm run import:loans -- loans-import.csv
//   실제 반영:  npm run import:loans -- loans-import.csv --commit
//
// CSV 헤더: mgmtNo,itemName,borrower,idNo,phone,reason,loanedAt,lendBy,returnedAt,returnBy,status,returnerName,returnerIdNo,returnerPhone
// (반납자 열 returnerName/IdNo/Phone 는 Code.gs loans 스키마에 해당 열이 배포돼 있어야 저장됨)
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
  } catch { /* .env.local 없으면 셸 환경변수만 */ }
  return env;
}

function parseCsv(text: string) {
  const s = text.replace(/^﻿/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!s) return [] as Record<string, string>[];
  const matrix: string[][] = [];
  let row: string[] = [], field = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); matrix.push(row); row = []; field = ""; }
    else field += c;
  }
  row.push(field); matrix.push(row);
  const headers = matrix[0].map((h) => h.trim());
  return matrix.slice(1)
    .filter((r) => !(r.length === 1 && r[0].trim() === ""))
    .map((cells) => Object.fromEntries(headers.map((h, i) => [h, (cells[i] ?? "").trim()])));
}

async function main() {
  const args = process.argv.slice(2);
  const commit = args.includes("--commit");
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) { console.error("CSV 파일 경로를 지정하세요. 예: npm run import:loans -- loans-import.csv"); process.exit(1); }

  const env = loadEnv();
  const BASE = env.SHEETS_API_URL, TOKEN = env.SHEETS_API_TOKEN ?? "";
  if (!BASE) { console.error("SHEETS_API_URL 미설정(.env.local 확인)"); process.exit(1); }

  const rows = parseCsv(readFileSync(file, "utf-8"));
  if (!rows.length) { console.error("CSV 에 행이 없습니다."); process.exit(1); }

  const loans = rows.map((r) => ({
    mgmtNo: r.mgmtNo || "", itemName: r.itemName || "",
    borrower: r.borrower || "", idNo: r.idNo || "", affiliation: "", phone: r.phone || "",
    reason: r.reason || "", signature: "",
    loanedAt: r.loanedAt || "", lendBy: r.lendBy || "", dueAt: "",
    returnedAt: r.returnedAt || "", returnBy: r.returnBy || "",
    status: r.status || (r.returnedAt ? "반납완료" : "대여중"),
    returnerName: r.returnerName || "", returnerIdNo: r.returnerIdNo || "", returnerPhone: r.returnerPhone || "",
  }));

  console.log(`읽음: ${loans.length}건 (반납완료 ${loans.filter((l) => l.status === "반납완료").length} · 대여중 ${loans.filter((l) => l.status !== "반납완료").length})`);
  console.log("예시 3건:");
  for (const l of loans.slice(0, 3)) console.log(`  [${l.mgmtNo}] ${l.itemName} · ${l.borrower} · 대여 ${l.loanedAt} 반납 ${l.returnedAt || "-"}`);

  if (!commit) { console.log("\n미리보기입니다. 실제 반영하려면 --commit 을 붙이세요."); return; }

  const CHUNK = 100;
  let done = 0;
  for (let i = 0; i < loans.length; i += CHUNK) {
    const slice = loans.slice(i, i + CHUNK);
    const res = await fetch(BASE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: TOKEN, tab: "loans", action: "appendMany", rows: slice }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) throw new Error(data?.error || `HTTP ${res.status}`);
    done += data.count ?? slice.length;
    console.log(`  반입 ${done}/${loans.length}`);
  }
  console.log(`\n완료 — ${done}건 추가했습니다.`);
}

main().catch((e) => { console.error("실패:", e instanceof Error ? e.message : e); process.exit(1); });
