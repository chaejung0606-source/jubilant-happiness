// 노트북 대여 현황 시트의 '번호'(1~45)로 노트북을 식별한다.
// 번호가 곧 대여·반납 시 관리번호 칸에 입력하는 숫자다(내역에도 숫자로 표시).
// 번호 → 품명은 범위로 결정(자산관리대장 규칙). 대장의 인치 표기 오기 4건도 여기서 올바르게 교정됨.
//   1~5   LG 그램 16 (16Z90SP)      · 대장연번 178~182
//   6~22  LG 그램 17 (17ZG90S)      · 대장연번 183~199
//   23~43 LG 그램 15 (15ZG90S)      · 대장연번 765~785
//   44~45 LG 그램 프로 17 (17Z90TR) · 대장연번 802~803

export type NotebookLite = { mgmtNo: string; itemName: string };

/** 노트북 번호 → 품명. 노트북 번호가 아니면 null. */
export function notebookName(n: number): string | null {
  if (!Number.isInteger(n)) return null;
  if (n >= 1 && n <= 5) return "LG 그램 16";
  if (n >= 6 && n <= 22) return "LG 그램 17";
  if (n >= 23 && n <= 43) return "LG 그램 15";
  if (n >= 44 && n <= 45) return "LG 그램 프로 17";
  return null;
}

/** 입력(숫자 문자열)이 노트북 번호면 {mgmtNo, itemName} 반환, 아니면 null. */
export function resolveNotebook(code: string): NotebookLite | null {
  const t = (code || "").trim();
  if (!/^\d+$/.test(t)) return null;
  const name = notebookName(parseInt(t, 10));
  return name ? { mgmtNo: t, itemName: name } : null;
}

/** 대여 검색/스캔에 쓸 노트북 전체 목록(번호 1~45). */
export const NOTEBOOKS: NotebookLite[] = Array.from({ length: 45 }, (_, i) => i + 1)
  .map((n) => ({ mgmtNo: String(n), itemName: notebookName(n) as string }));

/** 대장연번(전체 관리번호 [S]…의 S)이 노트북이면 번호(연번)로 역산, 아니면 null. */
function notebookNoFromLedgerSerial(s: number): number | null {
  if (s >= 178 && s <= 199) return s - 177;   // LG 그램 16/17
  if (s >= 765 && s <= 785) return s - 742;   // LG 그램 15
  if (s >= 802 && s <= 803) return s - 758;   // LG 그램 프로 17
  return null;
}

/** 관리번호가 노트북이면 번호(연번) 문자열, 아니면 null. (자산 목록에서 연번 별도 표시용) */
export function notebookNo(mgmtNo: string): string | null {
  const t = (mgmtNo || "").trim();
  const m = t.match(/^\[(\d+)\]/);
  if (m) {
    const n = notebookNoFromLedgerSerial(parseInt(m[1], 10));
    if (n !== null) return String(n);
  }
  if (/^\d+$/.test(t)) return t;   // 이미 번호(연번)
  return null;
}

/** 대여내역 표시용 관리번호 — 노트북이면 항상 번호(연번), 그 외는 원본 관리번호 그대로. */
export function displayMgmtNo(mgmtNo: string): string {
  const t = (mgmtNo || "").trim();
  if (/^\d+$/.test(t)) return t;              // 이미 번호(연번)
  const m = t.match(/^\[(\d+)\]/);            // [S]… 전체 관리번호
  if (m) {
    const num = notebookNoFromLedgerSerial(parseInt(m[1], 10));
    if (num !== null) return String(num);     // 노트북 → 번호로 표시
  }
  return t;
}
