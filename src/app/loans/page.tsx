import { cookies } from "next/headers";
import { getLoans, getAssets } from "@/data";
import { LoansClient } from "@/components/loans/loans-client";
import { verifySession, SESSION_COOKIE } from "@/lib/session";

export default async function LoansPage() {
  const [loans, assets, token] = await Promise.all([
    getLoans(),
    getAssets(),
    cookies().then((c) => c.get(SESSION_COOKIE)?.value),
  ]);
  const session = await verifySession(token);
  const isAdmin = session?.role === "admin";
  const assetLite = assets.map((a) => ({ mgmtNo: a.mgmtNo, itemName: a.itemName, tagNo: a.tagNo }));
  return <LoansClient loans={loans} assets={assetLite} isAdmin={isAdmin} />;
}
