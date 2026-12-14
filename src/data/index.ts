// 데이터 접근 계층. 시트가 설정돼 있으면 Google Sheets, 아니면 더미.
// 읽기 실패 시에도 앱이 죽지 않도록 더미로 폴백한다.
import {
  ASSETS, LOANS, CONSUMABLES, PROMO, ACCOUNTS, BORROWERS,
  type AssetRow, type LoanRow, type ConsumableRow, type PromoRow, type AccountRow, type BorrowerRow, type Role,
} from "@/lib/dummy";
import { sheetsConfigured, sheetGet, sheetWrite, sheetMeta, type SheetTab } from "@/server/sheets";
import { toAssetRow, toLoanRow, toConsumableRow, toPromoRow, toAccountRow, toBorrowerRow } from "./map";
import { normRole } from "@/lib/roles";

export { sheetsConfigured };

/**
 * 연결된 구글시트의 주소(새 탭 바로가기용). tab 을 주면 그 탭(#gid)으로 바로 연다.
 * 미설정·구버전 Code.gs·읽기 실패면 null — 화면은 설정 > 데이터 연동 안내로 대신한다.
 */
// 바로가기 기본 시트 주소(환경변수 SHEETS_DOC_URL 로 덮어쓰기 가능, 배포 후엔 meta_ 가 우선).
// 비밀 아님(접근 권한은 구글 공유 설정으로 통제됨).
const DEFAULT_SHEET_URL = "https://docs.google.com/spreadsheets/d/1oU8t1o-9FPF51-GiEgWcWgs-J2c2-2mcz-iv-HQoe-M/edit";

export async function getSheetUrl(tab?: SheetTab): Promise<string | null> {
  // 환경변수 폴백(SHEETS_DOC_URL): meta 미지원(구버전 Code.gs)이어도 바로가기 동작
  const envRaw = (process.env.SHEETS_DOC_URL || DEFAULT_SHEET_URL).trim();
  const envUrl = /^https:\/\/docs\.google\.com\/spreadsheets\//.test(envRaw) ? envRaw.split("#")[0] : null;

  if (sheetsConfigured()) {
    try {
      const meta = await sheetMeta();
      // 구글 문서 주소만 링크로 쓴다(응답이 오염돼도 임의 주소·javascript: 로 보내지 않도록)
      if (meta && /^https:\/\/docs\.google\.com\//.test(meta.url)) {
        const base = meta.url.split("#")[0];
        const gid = tab ? meta.gids[tab] : undefined;
        return Number.isInteger(gid) ? `${base}#gid=${gid}` : base;
      }
    } catch (e) {
      console.warn("[data] getSheetUrl meta 실패(환경변수 폴백 시도):", e);
    }
  }
  return envUrl; // meta 미지원/실패·미연동이면 환경변수 주소로
}

export async function getAssets(): Promise<AssetRow[]> {
  if (!sheetsConfigured()) return ASSETS;
  try {
    return (await sheetGet("assets")).map(toAssetRow);
  } catch (e) {
    console.warn("[data] getAssets 폴백(더미):", e);
    return ASSETS;
  }
}

export async function getLoans(): Promise<LoanRow[]> {
  if (!sheetsConfigured()) return LOANS;
  try {
    return (await sheetGet("loans")).map(toLoanRow);
  } catch (e) {
    console.warn("[data] getLoans 폴백(더미):", e);
    return LOANS;
  }
}

export async function getConsumables(): Promise<ConsumableRow[]> {
  if (!sheetsConfigured()) return CONSUMABLES;
  try {
    return (await sheetGet("consumables")).map(toConsumableRow);
  } catch (e) {
    console.warn("[data] getConsumables 폴백(더미):", e);
    return CONSUMABLES;
  }
}

export async function getPromo(): Promise<PromoRow[]> {
  if (!sheetsConfigured()) return PROMO;
  try {
    return (await sheetGet("promo")).map(toPromoRow);
  } catch (e) {
    console.warn("[data] getPromo 폴백(더미):", e);
    return PROMO;
  }
}

export interface AssetInput {
  mgmtNo: string;
  tagNo?: string;
  spec?: string;
  itemName: string;
  category: string;
  status: string;
  user: string;
  location: string;
  unitPrice: number;
  acquiredAt: string;
  memo?: string;
  // 대장 우측 수정기록 열
  editedAt?: string;
  editReason?: string;
  editDetail?: string;
}

/** 자산 1건 추가. 시트 미설정이면 에러를 던진다(폼에서 안내). */
export async function createAsset(input: AssetInput): Promise<void> {
  if (!sheetsConfigured()) {
    throw new Error("시트 연동이 아직 설정되지 않았습니다. 설정 > 데이터 연동을 참고하세요.");
  }
  await sheetWrite("assets", "append", { ...input });
}

/** 자산 1건 수정(id 기준). */
export async function updateAsset(id: string, input: AssetInput): Promise<void> {
  if (!sheetsConfigured()) {
    throw new Error("시트 연동이 아직 설정되지 않았습니다.");
  }
  await sheetWrite("assets", "update", { id, ...input });
}

/** 자산 1건 삭제(id 기준). */
export async function deleteAsset(id: string): Promise<void> {
  if (!sheetsConfigured()) {
    throw new Error("시트 연동이 아직 설정되지 않았습니다.");
  }
  await sheetWrite("assets", "delete", { id });
}

/** 여러 자산을 순차 추가(대사 결과 일괄 반영). 실패는 집계만 하고 계속 진행. */
export async function createAssetsMany(
  inputs: AssetInput[]
): Promise<{ ok: number; fail: number; errors: string[] }> {
  if (!sheetsConfigured()) {
    throw new Error("시트 연동이 아직 설정되지 않았습니다. 설정 > 데이터 연동을 참고하세요.");
  }
  let ok = 0;
  let fail = 0;
  const errors: string[] = [];
  for (const inp of inputs) {
    try {
      await sheetWrite("assets", "append", { ...inp });
      ok++;
    } catch (e) {
      fail++;
      if (errors.length < 5) errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { ok, fail, errors };
}

// ── 대여(loans) ───────────────────────────────────────────────
export interface LoanInput {
  mgmtNo: string;
  itemName: string;
  borrower: string;
  idNo?: string;
  affiliation?: string;
  phone?: string;
  reason?: string;
  signature?: string;
  loanedAt: string;
  lendBy?: string;
  dueAt: string;
  returnedAt?: string;
  returnBy?: string;
  status?: string;
  returnerName?: string;
  returnerIdNo?: string;
  returnerPhone?: string;
}

const LOANS_NOT_READY = "시트 연동이 아직 설정되지 않았습니다. 설정 > 데이터 연동을 참고하세요.";

/** 대여 처리(새 대여 1건 추가). */
export async function createLoan(input: LoanInput): Promise<void> {
  if (!sheetsConfigured()) throw new Error(LOANS_NOT_READY);
  await sheetWrite("loans", "append", { ...input, status: input.status || "대여중" });
}

/** 여러 자산을 한 번에 대여(공통 대여자 정보로 N건 생성). 실패는 집계만. */
export async function createLoansMany(
  inputs: LoanInput[]
): Promise<{ ok: number; fail: number; errors: string[] }> {
  if (!sheetsConfigured()) throw new Error(LOANS_NOT_READY);
  let ok = 0, fail = 0;
  const errors: string[] = [];
  for (const inp of inputs) {
    try {
      await sheetWrite("loans", "append", { ...inp, status: inp.status || "대여중" });
      ok++;
    } catch (e) {
      fail++;
      if (errors.length < 5) errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { ok, fail, errors };
}

/** 반납 처리(반납일·반납 확인자 기록 + 상태 반납완료). */
export async function returnLoan(id: string, returnedAt: string, returnBy?: string): Promise<void> {
  if (!sheetsConfigured()) throw new Error(LOANS_NOT_READY);
  await sheetWrite("loans", "update", { id, returnedAt, returnBy: returnBy || "", status: "반납완료" });
}

/** 여러 건 일괄 반납. */
export async function returnLoansMany(
  ids: string[], returnedAt: string, returnBy?: string
): Promise<{ ok: number; fail: number; errors: string[] }> {
  if (!sheetsConfigured()) throw new Error(LOANS_NOT_READY);
  let ok = 0, fail = 0;
  const errors: string[] = [];
  for (const id of ids) {
    try {
      await sheetWrite("loans", "update", { id, returnedAt, returnBy: returnBy || "", status: "반납완료" });
      ok++;
    } catch (e) {
      fail++;
      if (errors.length < 5) errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { ok, fail, errors };
}

/** 대여 1건 수정(id 기준). */
export async function updateLoan(id: string, input: LoanInput): Promise<void> {
  if (!sheetsConfigured()) throw new Error(LOANS_NOT_READY);
  await sheetWrite("loans", "update", { id, ...input });
}

/** 대여 1건 삭제(id 기준). */
export async function deleteLoan(id: string): Promise<void> {
  if (!sheetsConfigured()) throw new Error(LOANS_NOT_READY);
  await sheetWrite("loans", "delete", { id });
}

// ── 계정(accounts) ────────────────────────────────────────────
export interface AccountInput {
  username: string;
  password?: string; // 해시(서버 액션에서 해시 후 전달)
  role: Role;
  name: string;
}

const ACCOUNTS_NOT_READY = "시트 연동이 아직 설정되지 않았습니다. 설정 > 데이터 연동을 참고하세요.";

/** 계정 목록(비밀번호 제외). 연동 전이면 더미, 연동됐으나 읽기 실패(예: accounts 탭 없음)면 빈 목록. */
export async function getAccounts(): Promise<AccountRow[]> {
  if (!sheetsConfigured()) return ACCOUNTS;
  try {
    return (await sheetGet("accounts")).map(toAccountRow);
  } catch (e) {
    console.warn("[data] getAccounts: accounts 탭 읽기 실패(미배포 가능):", e);
    return [];
  }
}

/** username 으로 계정 1건(비밀번호 해시 포함) 조회 — 로그인 검증용. */
export async function getAccountByUsername(
  username: string
): Promise<{ id: string; username: string; password: string; role: Role; name: string } | null> {
  if (!sheetsConfigured()) return null;
  const u = username.trim().toLowerCase();
  const rows = await sheetGet("accounts");
  const r = rows.find((x) => String(x.username ?? "").trim().toLowerCase() === u);
  if (!r) return null;
  return {
    id: String(r.id ?? ""),
    username: String(r.username ?? ""),
    password: String(r.password ?? ""),
    role: normRole(String(r.role ?? "")),
    name: String(r.name ?? ""),
  };
}

export async function createAccount(input: AccountInput): Promise<void> {
  if (!sheetsConfigured()) throw new Error(ACCOUNTS_NOT_READY);
  await sheetWrite("accounts", "append", { ...input });
}

export async function updateAccount(id: string, input: Partial<AccountInput>): Promise<void> {
  if (!sheetsConfigured()) throw new Error(ACCOUNTS_NOT_READY);
  await sheetWrite("accounts", "update", { id, ...input });
}

export async function deleteAccount(id: string): Promise<void> {
  if (!sheetsConfigured()) throw new Error(ACCOUNTS_NOT_READY);
  await sheetWrite("accounts", "delete", { id });
}

// ── 대여자 목록(borrowers) ────────────────────────────────────
/** 대여자 마스터 목록. 연동 전이면 더미, 읽기 실패(미배포)면 빈 목록. */
export async function getBorrowers(): Promise<BorrowerRow[]> {
  if (!sheetsConfigured()) return BORROWERS;
  try {
    return (await sheetGet("borrowers")).map(toBorrowerRow);
  } catch (e) {
    console.warn("[data] getBorrowers: borrowers 탭 읽기 실패(미배포 가능):", e);
    return [];
  }
}

/** 대여자 저장(이름+사번/학번 동일하면 전화 등 갱신, 아니면 신규 추가). 멱등. */
export async function upsertBorrower(input: BorrowerRow): Promise<void> {
  if (!sheetsConfigured()) throw new Error("시트 연동이 아직 설정되지 않았습니다.");
  const name = (input.name || "").trim();
  if (!name) return;
  const idNo = (input.idNo || "").trim();
  const rows = await sheetGet("borrowers").catch(() => [] as Record<string, unknown>[]);
  const match = rows.find((r) => {
    const rn = String(r.name ?? "").trim();
    const ri = String(r.idNo ?? "").trim();
    return rn === name && (idNo ? ri === idNo : true);
  });
  const payload = { name, idNo, phone: (input.phone || "").trim() };
  if (match && match.id) {
    await sheetWrite("borrowers", "update", { id: String(match.id), ...payload });
  } else {
    await sheetWrite("borrowers", "append", payload);
  }
}
