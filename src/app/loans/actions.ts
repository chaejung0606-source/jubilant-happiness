"use server";

import { createLoan, createLoansMany, returnLoan, returnLoansMany, updateLoan, deleteLoan, type LoanInput } from "@/data";
import { revalidatePath, revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { verifySession, SESSION_COOKIE } from "@/lib/session";

function revalidateLoans() {
  revalidateTag("sheets");
  revalidatePath("/loans");
  revalidatePath("/");
}

/** 대여 정보 수정은 자산관리자(admin)만 허용 — 서버에서 세션 역할을 직접 확인한다. */
async function requireAdmin(): Promise<void> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await verifySession(token);
  if (!session || session.role !== "admin") {
    throw new Error("자산관리자만 대여 정보를 수정할 수 있습니다.");
  }
}

export async function createLoanAction(input: LoanInput): Promise<{ ok: boolean; error?: string }> {
  try {
    await createLoan(input);
    revalidateLoans();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "대여 처리에 실패했습니다." };
  }
}

export async function createLoansAction(inputs: LoanInput[]): Promise<{ ok: number; fail: number; error?: string }> {
  try {
    if (!inputs.length) throw new Error("대여할 물품이 없습니다.");
    const r = await createLoansMany(inputs);
    revalidateLoans();
    return { ok: r.ok, fail: r.fail, error: r.errors[0] };
  } catch (e) {
    return { ok: 0, fail: inputs.length, error: e instanceof Error ? e.message : "대여 처리에 실패했습니다." };
  }
}

export async function returnLoansAction(ids: string[], returnedAt: string, returnBy?: string): Promise<{ ok: number; fail: number; error?: string }> {
  try {
    if (!ids.length) throw new Error("반납할 건이 없습니다.");
    const r = await returnLoansMany(ids, returnedAt, returnBy);
    revalidateLoans();
    return { ok: r.ok, fail: r.fail, error: r.errors[0] };
  } catch (e) {
    return { ok: 0, fail: ids.length, error: e instanceof Error ? e.message : "반납 처리에 실패했습니다." };
  }
}

export async function returnLoanAction(id: string, returnedAt: string, returnBy?: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!id) throw new Error("대여 식별자(id)가 없어 반납 처리를 할 수 없습니다.");
    await returnLoan(id, returnedAt, returnBy);
    revalidateLoans();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "반납 처리에 실패했습니다." };
  }
}

export async function updateLoanAction(id: string, input: LoanInput): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    if (!id) throw new Error("대여 식별자(id)가 없습니다.");
    await updateLoan(id, input);
    revalidateLoans();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "수정에 실패했습니다." };
  }
}

export async function deleteLoanAction(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!id) throw new Error("대여 식별자(id)가 없습니다.");
    await deleteLoan(id);
    revalidateLoans();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "삭제에 실패했습니다." };
  }
}
