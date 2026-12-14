import { cookies } from "next/headers";
import { getAssets, getBorrowers, getLoans } from "@/data";
import { verifySession, SESSION_COOKIE } from "@/lib/session";
import { LoanArchiveClient } from "@/components/loans/loan-archive-client";

export default async function LoanArchivePage() {
  const [assets, borrowers, loans, session] = await Promise.all([
    getAssets(),
    getBorrowers(),
    getLoans(),
    verifySession((await cookies()).get(SESSION_COOKIE)?.value),
  ]);
  const assetLite = assets.map((a) => ({ mgmtNo: a.mgmtNo, itemName: a.itemName }));
  // 관리자(처리 담당자) 자동완성 후보 — 기존 대여건의 관리자 이름 모음
  const managers = Array.from(
    new Set(loans.map((l) => (l.lendBy || "").trim()).filter(Boolean))
  ).slice(0, 30);
  return (
    <LoanArchiveClient
      assets={assetLite}
      borrowers={borrowers}
      managers={managers}
      defaultManager={session?.username || ""}
    />
  );
}
