"use server";

import { cookies } from "next/headers";
import { revalidatePath, revalidateTag } from "next/cache";
import { verifySession, SESSION_COOKIE } from "@/lib/session";
import { createLoan, upsertBorrower, type LoanInput } from "@/data";
import { parseFlexibleDate } from "@/lib/loan-archive";

async function requireAdmin() {
  const s = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!s || s.role !== "admin") throw new Error("자산관리자만 사용할 수 있습니다.");
}

function revalidate() {
  revalidateTag("sheets");
  revalidatePath("/loans");
}

export interface ArchivePerson { name: string; idNo?: string; phone?: string }
export interface ArchiveRow {
  mgmtNo: string;
  itemName: string;
  loanedAt: string;
  reason?: string;
  manager?: string;   // 관리자(처리 담당자)
  returnedAt?: string;
  borrower: ArchivePerson;
  returner?: ArchivePerson;
}

/** 대여자 1명 저장(자동완성용) — 폼에서 새 사람 입력 시 즉시 목록에 반영. */
export async function saveBorrowerAction(p: ArchivePerson): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    await upsertBorrower({ name: p.name, idNo: p.idNo, phone: p.phone });
    revalidate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "저장 실패" };
  }
}

/** 과거 대여내역 여러 건을 한 번에 입력. 대여자/반납자는 목록에 자동 저장. */
export async function createArchiveLoansAction(
  rows: ArchiveRow[]
): Promise<{ ok: number; fail: number; error?: string }> {
  try {
    await requireAdmin();
    if (!rows.length) throw new Error("입력할 행이 없습니다.");

    let ok = 0, fail = 0;
    const errors: string[] = [];
    const savedBorrowers = new Set<string>();

    for (const r of rows) {
      try {
        const mgmtNo = (r.mgmtNo || "").trim();
        const borrower = r.borrower;
        if (!mgmtNo) throw new Error("관리번호 누락");
        if (!borrower || !(borrower.name || "").trim()) throw new Error("대여자 누락");

        const loanedAt = parseFlexibleDate(r.loanedAt);
        const returnedAt = r.returnedAt ? parseFlexibleDate(r.returnedAt) : "";
        const returner = r.returner && (r.returner.name || "").trim() ? r.returner : borrower;

        const input: LoanInput = {
          mgmtNo,
          itemName: (r.itemName || "").trim(),
          borrower: borrower.name.trim(),
          idNo: (borrower.idNo || "").trim(),
          phone: (borrower.phone || "").trim(),
          reason: (r.reason || "").trim(),
          loanedAt,
          lendBy: (r.manager || "").trim(),
          dueAt: "",
          returnedAt,
          returnBy: (r.manager || "").trim(),
          status: returnedAt ? "반납완료" : "대여중",
          returnerName: returner.name.trim(),
          returnerIdNo: (returner.idNo || "").trim(),
          returnerPhone: (returner.phone || "").trim(),
        };
        await createLoan(input);
        ok++;

        // 대여자·반납자 목록 저장(세션 내 중복 저장 방지)
        for (const p of [borrower, returner]) {
          const key = (p.name || "").trim() + "|" + (p.idNo || "").trim();
          if (p.name && !savedBorrowers.has(key)) {
            savedBorrowers.add(key);
            await upsertBorrower({ name: p.name, idNo: p.idNo, phone: p.phone }).catch(() => {});
          }
        }
      } catch (e) {
        fail++;
        if (errors.length < 5) errors.push(e instanceof Error ? e.message : String(e));
      }
    }
    revalidate();
    return { ok, fail, error: errors[0] };
  } catch (e) {
    return { ok: 0, fail: rows.length, error: e instanceof Error ? e.message : "입력 실패" };
  }
}
