// 시트 행(문자열 맵) → 앱 타입 매핑 + 상태 톤 계산.
import type { AssetRow, LoanRow, ConsumableRow, PromoRow, AccountRow } from "@/lib/dummy";
import { normRole } from "@/lib/roles";
import type { Tone } from "@/lib/status";

type Raw = Record<string, unknown>;

/** 계정 행 매핑 — 비밀번호(해시)는 목록에 내보내지 않는다. */
export function toAccountRow(r: Raw): AccountRow {
  return {
    id: String(r.id ?? "").trim(),
    username: String(r.username ?? "").trim(),
    role: normRole(String(r.role ?? "")),
    name: String(r.name ?? "").trim(),
    updatedAt: String(r.updatedAt ?? "").trim(),
  };
}

const s = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => {
  const x = Number(String(v ?? "").replace(/[,\s₩]/g, ""));
  return Number.isFinite(x) ? x : 0;
};

/**
 * 날짜를 한국시간(KST) 기준 YYYY-MM-DD 로 정규화한다.
 * - 이미 'YYYY-MM-DD' 면 그대로 둔다.
 * - UTC 인스턴트(끝에 Z 또는 ±HH:MM 오프셋, 예: "2026-12-20T15:00:00.000Z")는 KST(+9h)로 바꿔 하루 밀림을 교정한다.
 * - 타임존 없는 날짜/일시(예: "2026-12-21 00:00:00")는 '선두 날짜부'만 취해 이동시키지 않는다.
 * 시트가 날짜를 ISO 문자열/Date 로 돌려줘도 화면·내보내기·QR·정렬에서 일관된 날짜가 나오게 한다.
 */
export function kstDateOnly(v: unknown): string {
  const sv = String(v ?? "").trim();
  if (!sv) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(sv)) return sv; // 이미 날짜만
  const hasTz = /[zZ]$/.test(sv) || /[+-]\d{2}:?\d{2}$/.test(sv);
  if (hasTz) {
    const d = new Date(sv);
    if (!Number.isNaN(d.getTime())) return new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  }
  const m = sv.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/); // 선두 날짜부만(이동 없음)
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const d2 = new Date(sv);
  return Number.isNaN(d2.getTime()) ? sv : new Date(d2.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
}

export const ASSET_STATUS_OPTIONS = [
  "정상", "사용중", "보관중", "대여중", "점검필요", "수리중", "분실", "폐기예정",
] as const;

const ASSET_TONE: Record<string, Tone> = {
  정상: "mint", 보관중: "mint",
  사용중: "purple",
  대여중: "sky",
  점검필요: "apricot",
  수리중: "coral", 분실: "coral", 폐기예정: "coral", 폐기: "coral",
};
export function assetTone(status: string): Tone {
  return ASSET_TONE[status] ?? "slate";
}

/** KST 기준 오늘(YYYY-MM-DD). */
function todayKst(): string {
  const now = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

export function toAssetRow(r: Raw): AssetRow {
  const status = s(r.status) || "정상";
  return {
    id: s(r.id) || undefined,
    mgmtNo: s(r.mgmtNo),
    tagNo: s(r.tagNo),
    spec: s(r.spec),
    itemName: s(r.itemName),
    category: s(r.category),
    status,
    statusTone: assetTone(status),
    user: s(r.user) || null,
    location: s(r.location),
    unitPrice: num(r.unitPrice),
    acquiredAt: kstDateOnly(r.acquiredAt),
    memo: s(r.memo),
    editedAt: s(r.editedAt),
    editReason: s(r.editReason),
    editDetail: s(r.editDetail),
  };
}

export function toLoanRow(r: Raw): LoanRow {
  const dueAt = s(r.dueAt);
  const returnedAt = s(r.returnedAt);
  const overdue = !returnedAt && !!dueAt && dueAt < todayKst();
  const stored = s(r.status);
  const status = returnedAt ? "반납완료" : overdue ? "연체" : stored || "대여중";
  return {
    id: s(r.id),
    mgmtNo: s(r.mgmtNo),
    itemName: s(r.itemName),
    borrower: s(r.borrower),
    idNo: s(r.idNo),
    affiliation: s(r.affiliation),
    phone: s(r.phone),
    reason: s(r.reason),
    signature: s(r.signature),
    loanedAt: s(r.loanedAt),
    lendBy: s(r.lendBy),
    dueAt,
    returnedAt,
    returnBy: s(r.returnBy),
    status,
    overdue,
    returnerName: s(r.returnerName),
    returnerIdNo: s(r.returnerIdNo),
    returnerPhone: s(r.returnerPhone),
  };
}

export function toConsumableRow(r: Raw): ConsumableRow {
  const qty = num(r.qty);
  const safetyQty = num(r.safetyQty);
  const { status, tone } = stockState(qty, safetyQty, "소진");
  return {
    itemName: s(r.itemName),
    spec: s(r.spec),
    qty,
    safetyQty,
    unit: s(r.unit) || "개",
    status,
    statusTone: tone,
  };
}

export function toPromoRow(r: Raw): PromoRow {
  const qty = num(r.qty);
  const safetyQty = num(r.safetyQty);
  const { status, tone } = stockState(qty, safetyQty, "품절");
  return {
    code: s(r.code),
    name: s(r.name),
    qty,
    safetyQty,
    unit: s(r.unit) || "개",
    status,
    statusTone: tone,
  };
}

/** 수량 vs 안전재고 → 상태/톤. emptyLabel: 0일 때 라벨(소진/품절). */
function stockState(qty: number, safety: number, emptyLabel: string): { status: string; tone: Tone } {
  if (qty <= 0) return { status: emptyLabel, tone: "coral" };
  if (qty <= safety) return { status: emptyLabel === "품절" ? "재고 주의" : "부족", tone: "apricot" };
  return { status: "정상", tone: "mint" };
}
