import { cookies } from "next/headers";
import { getLoans, getAssets } from "@/data";
import { verifySession, SESSION_COOKIE } from "@/lib/session";
import { LoansClient } from "@/components/loans/loans-client";

export default async function LoansPage() {
  const [loans, assets, session] = await Promise.all([
    getLoans(),
    getAssets(),
    verifySession((await cookies()).get(SESSION_COOKIE)?.value),
  ]);
  const assetLite = assets.map((a) => ({ mgmtNo: a.mgmtNo, itemName: a.itemName }));
  return <LoansClient loans={loans} assets={assetLite} canArchive={session?.role === "admin"} />;
}
