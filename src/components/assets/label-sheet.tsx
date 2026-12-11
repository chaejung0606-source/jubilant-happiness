"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Printer, ArrowLeft, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type AssetLite = { mgmtNo: string; itemName: string; location?: string };

/** 관리번호를 QR(SVG)로 — 동기 렌더(인쇄 선명). */
function QrSvg({ value, size = 96 }: { value: string; size?: number }) {
  const { count, data } = React.useMemo(() => {
    const qr = QRCode.create(value || " ", { errorCorrectionLevel: "M" });
    return { count: qr.modules.size, data: qr.modules.data as unknown as Uint8Array };
  }, [value]);
  const rects: React.ReactNode[] = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (data[r * count + c]) rects.push(<rect key={r * count + c} x={c} y={r} width={1} height={1} />);
    }
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${count} ${count}`} shapeRendering="crispEdges">
      <rect width={count} height={count} fill="#fff" />
      <g fill="#000">{rects}</g>
    </svg>
  );
}

const SIZES = {
  소: { label: "소 (많이)", qr: 72, w: "38mm", fs: "7px" },
  중: { label: "중 (기본)", qr: 96, w: "48mm", fs: "8px" },
  대: { label: "대 (잘 읽힘)", qr: 128, w: "62mm", fs: "10px" },
} as const;
type SizeKey = keyof typeof SIZES;

export function LabelSheet({ assets }: { assets: AssetLite[] }) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [size, setSize] = React.useState<SizeKey>("중");
  // QR 에 담을 사이트 주소(이 라벨을 만든 환경 기준 — 프리뷰/프로덕션 자동).
  const [origin, setOrigin] = React.useState("");
  React.useEffect(() => { try { setOrigin(window.location.origin); } catch { /* noop */ } }, []);
  const linkFor = (mgmtNo: string) => (origin ? `${origin}/loans?code=${encodeURIComponent(mgmtNo)}` : mgmtNo);

  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = assets.filter((a) => a.mgmtNo);
    return q ? list.filter((a) => (a.mgmtNo + " " + a.itemName + " " + (a.location ?? "")).toLowerCase().includes(q)) : list;
  }, [assets, query]);

  const s = SIZES[size];

  return (
    <>
      {/* 인쇄 시 앱 셸·컨트롤 숨기고 라벨만 */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #label-print-area, #label-print-area * { visibility: visible !important; }
          #label-print-area { position: absolute; left: 0; top: 0; width: 100%; }
          .no-print { display: none !important; }
          @page { margin: 8mm; }
        }
      `}</style>

      <div className="no-print mb-5 flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => router.push("/assets")}><ArrowLeft className="h-4 w-4" /> 자산으로</Button>
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="관리번호·품명·장소로 필터" />
        </div>
        <div className="flex items-center gap-1.5">
          {(Object.keys(SIZES) as SizeKey[]).map((k) => (
            <button
              key={k}
              onClick={() => setSize(k)}
              className={"rounded-full px-3 py-1.5 text-xs font-medium " + (size === k ? "bg-primary text-primary-foreground" : "bg-card ring-1 ring-black/[0.06] text-muted-foreground hover:bg-accent")}
            >
              {SIZES[k].label}
            </button>
          ))}
        </div>
        <span className="text-sm text-muted-foreground">{rows.length}건</span>
        <Button size="sm" className="ml-auto" onClick={() => window.print()}><Printer className="h-4 w-4" /> 인쇄</Button>
      </div>

      <p className="no-print mb-4 text-xs leading-relaxed text-muted-foreground">
        라벨지(또는 A4 출력 후 재단)에 <b className="text-foreground">100% 배율</b>로 인쇄하세요. 각 라벨의 QR은 <b className="text-foreground">대여·반납 바로가기 링크</b>를 담고 있어,
        휴대폰 <b className="text-foreground">기본 카메라</b>로만 찍어도 이 사이트의 대여·반납 화면이 열리며 해당 자산이 자동으로 대여 담김(또는 대여중이면 반납 선택)됩니다. 앱을 먼저 열 필요가 없습니다.
      </p>

      <div id="label-print-area" className="flex flex-wrap gap-2">
        {rows.map((a, i) => (
          <div
            key={(a.mgmtNo || i) + ""}
            className="flex items-center gap-2 rounded-lg border border-black/[0.12] bg-white p-2"
            style={{ width: s.w, breakInside: "avoid" }}
          >
            <QrSvg value={linkFor(a.mgmtNo)} size={s.qr} />
            <div className="min-w-0 leading-tight" style={{ fontSize: s.fs }}>
              <div className="truncate font-bold text-black">{a.itemName || "-"}</div>
              <div className="break-all font-mono text-black/70">{a.mgmtNo}</div>
              {a.location && <div className="truncate text-black/50">{a.location}</div>}
            </div>
          </div>
        ))}
        {rows.length === 0 && <p className="no-print py-10 text-center text-muted-foreground">인쇄할 자산이 없습니다.</p>}
      </div>
    </>
  );
}
