// 과거 대여내역 입력용 유틸.

/** 다양한 날짜 입력을 YYYY-MM-DD 로 정규화.
 *  허용: 251119 · 20251119 · 25.11.19 · 25-11-19 · 25/11/19 · 2025.11.19 · 2025-11-19 … */
export function parseFlexibleDate(raw: string): string {
  const t = (raw || "").trim();
  if (!t) return "";
  const digits = t.replace(/[^0-9]/g, "");
  let y = "", m = "", d = "";
  if (/^\d{8}$/.test(digits)) {          // yyyymmdd
    y = digits.slice(0, 4); m = digits.slice(4, 6); d = digits.slice(6, 8);
  } else if (/^\d{6}$/.test(digits)) {   // yymmdd
    y = "20" + digits.slice(0, 2); m = digits.slice(2, 4); d = digits.slice(4, 6);
  } else {
    const parts = t.split(/[^0-9]+/).filter(Boolean);
    if (parts.length < 3) return "";
    y = parts[0].length === 2 ? "20" + parts[0] : parts[0];
    m = parts[1]; d = parts[2];
  }
  const Y = parseInt(y, 10), M = parseInt(m, 10), D = parseInt(d, 10);
  if (!Y || M < 1 || M > 12 || D < 1 || D > 31) return "";
  return `${Y}-${String(M).padStart(2, "0")}-${String(D).padStart(2, "0")}`;
}

/** 자산대장의 긴 품명에서 대표 문구만 추출.
 *  줄바꿈·중복공백 정리 후 괄호 설명/쉼표 이후를 버리고, 지나치게 길면 앞부분만. */
export function shortenItemName(raw: string): string {
  let s = (raw || "").replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const cut = s.split(/[(,]/)[0].trim();   // "LG 그램 17 (17Z90…)" → "LG 그램 17"
  s = cut.length >= 3 ? cut : s;           // 너무 짧게 잘리면 전체 유지
  if (s.length > 24) s = s.slice(0, 24).trim();
  return s || raw.trim();
}
