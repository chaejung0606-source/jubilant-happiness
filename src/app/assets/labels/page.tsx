import { QrCode } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { LabelSheet } from "@/components/assets/label-sheet";
import { getAssets } from "@/data";

export default async function LabelsPage() {
  const assets = await getAssets();
  const lite = assets.map((a) => ({ mgmtNo: a.mgmtNo, itemName: a.itemName, location: a.location, acquiredAt: a.acquiredAt, tagNo: a.tagNo }));
  return (
    <>
      <div className="no-print">
        <PageHeader title="QR 라벨 인쇄" description="자산에 붙일 QR 라벨(관리번호) 출력" icon={<QrCode className="h-6 w-6" />} />
      </div>
      <LabelSheet assets={lite} />
    </>
  );
}
