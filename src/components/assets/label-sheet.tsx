"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Printer, ArrowLeft, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type AssetLite = { mgmtNo: string; itemName: string; location?: string };

/** 폼텍 3105 — A4 21칸(3열×7행). 공식 규격(mm). */
const FT = {
  code: "3105",
  labelW: 63.5,
  labelH: 38.1,
  marginTop: 15.8,
  marginLeft: 8,
  colGap: 2.5, // 가로간격 66mm − 라벨너비 63.5mm
  cols: 3,
  perPage: 21,
} as const;

/** 보조금(RISE) 자산 재원 표기 문구 — 연도/과제번호 변경 시 여기만 수정. */
const FUNDING_NOTE =
  "본 장비·기자재는 교육부 및 강원특별자치도의 지역혁신중심 대학지원체계(RISE) 사업비를 받아 구입한 것입니다.";

/** 관리번호 딥링크 → QR(SVG, 벡터·동기 렌더로 인쇄 선명). 크기는 래퍼가 mm로 지정. */
function QrSvg({ value }: { value: string }) {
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
    <svg width="100%" height="100%" viewBox={`0 0 ${count} ${count}`} shapeRendering="crispEdges" preserveAspectRatio="xMidYMid meet">
      <rect width={count} height={count} fill="#fff" />
      <g fill="#000">{rects}</g>
    </svg>
  );
}

export function LabelSheet({ assets }: { assets: AssetLite[] }) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [showFund, setShowFund] = React.useState(true);
  // QR 에 담을 사이트 주소(이 라벨을 만든 환경 기준 — 프리뷰/프로덕션 자동).
  const [origin, setOrigin] = React.useState("");
  React.useEffect(() => { try { setOrigin(window.location.origin); } catch { /* noop */ } }, []);
  const linkFor = (mgmtNo: string) => (origin ? `${origin}/loans?code=${encodeURIComponent(mgmtNo)}` : mgmtNo);

  const rows = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = assets.filter((a) => a.mgmtNo);
    return q ? list.filter((a) => (a.mgmtNo + " " + a.itemName + " " + (a.location ?? "")).toLowerCase().includes(q)) : list;
  }, [assets, query]);

  const pages = Math.max(1, Math.ceil(rows.length / FT.perPage));

  return (
    <>
      <style>{`
        /* 화면 미리보기 — 실제 라벨 비율(mm) 그대로 보여준다. */
        .ft-sheet {
          display: grid;
          grid-template-columns: repeat(${FT.cols}, ${FT.labelW}mm);
          column-gap: ${FT.colGap}mm;
          row-gap: 0;
          align-content: start;
          width: max-content;
        }
        .ft-label {
          width: ${FT.labelW}mm;
          height: ${FT.labelH}mm;
          box-sizing: border-box;
          padding: 2mm 2.4mm;
          display: flex;
          flex-direction: column;
          gap: 1mm;
          overflow: hidden;
          break-inside: avoid;
          border: 1px dashed rgba(0,0,0,0.18);
          background: #fff;
          color: #000;
        }
        .ft-top { display: flex; gap: 2.2mm; flex: 1 1 auto; min-height: 0; }
        .ft-qr { width: 24mm; height: 24mm; flex: 0 0 auto; }
        .ft-info { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; justify-content: center; }
        .ft-name { font-weight: 700; font-size: 8pt; line-height: 1.15; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .ft-no { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 7pt; line-height: 1.2; word-break: break-all; margin-top: 0.6mm; }
        .ft-loc { font-size: 6pt; line-height: 1.2; color: rgba(0,0,0,0.62); margin-top: 0.4mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ft-fund { font-size: 5pt; line-height: 1.18; color: rgba(0,0,0,0.78); border-top: 0.2mm solid rgba(0,0,0,0.25); padding-top: 0.6mm; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }

        @media print {
          @page { size: A4; margin: ${FT.marginTop}mm 0mm 0mm ${FT.marginLeft}mm; }
          html, body { background: #fff !important; }
          /* 앱 셸·본문 여백 제거 — 라벨이 용지 좌상단 기준으로 흐르도록 */
          aside, header { display: none !important; }
          main, main > div { max-width: none !important; margin: 0 !important; padding: 0 !important; background: #fff !important; }
          .no-print { display: none !important; }
          .ft-scroll { overflow: visible !important; padding: 0 !important; }
          .ft-label { border: none !important; }
        }
      `}</style>

      <div className="no-print mb-5 flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={() => router.push("/assets")}><ArrowLeft className="h-4 w-4" /> 자산으로</Button>
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="관리번호·품명·장소로 필터" />
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-full bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground ring-1 ring-black/[0.06]">
          <input type="checkbox" checked={showFund} onChange={(e) => setShowFund(e.target.checked)} className="h-3.5 w-3.5 accent-primary" />
          재원문구 포함
        </label>
        <span className="text-sm text-muted-foreground">{rows.length}건 · {pages}장</span>
        <Button size="sm" className="ml-auto" onClick={() => window.print()}><Printer className="h-4 w-4" /> 인쇄</Button>
      </div>

      <p className="no-print mb-4 text-xs leading-relaxed text-muted-foreground">
        <b className="text-foreground">폼텍 3105</b>(A4 21칸, 라벨 63.5×38.1mm) 용지에 맞춘 레이아웃입니다. 인쇄 대화상자에서 용지 <b className="text-foreground">A4</b>,
        배율 <b className="text-foreground">100%(맞춤 없음)</b>, 여백 <b className="text-foreground">없음</b>으로 설정하세요. 첫 장은 일반 용지에 시험 출력해 라벨 칸과 맞는지 확인 후 라벨지에 인쇄하길 권합니다.
        각 QR은 <b className="text-foreground">대여·반납 바로가기 링크</b>를 담아, 휴대폰 기본 카메라로 찍으면 앱을 거치지 않고 해당 자산의 대여·반납 화면이 바로 열립니다.
        {showFund && <> 각 라벨 하단에는 <b className="text-foreground">RISE 재원 표기 문구</b>가 인쇄됩니다.</>}
      </p>

      <div className="ft-scroll overflow-x-auto pb-2">
        <div id="label-print-area" className="ft-sheet">
          {rows.map((a, i) => (
            <div key={(a.mgmtNo || i) + ""} className="ft-label">
              <div className="ft-top">
                <div className="ft-qr"><QrSvg value={linkFor(a.mgmtNo)} /></div>
                <div className="ft-info">
                  <div className="ft-name">{a.itemName || "-"}</div>
                  <div className="ft-no">{a.mgmtNo}</div>
                  {a.location && <div className="ft-loc">{a.location}</div>}
                </div>
              </div>
              {showFund && <div className="ft-fund">{FUNDING_NOTE}</div>}
            </div>
          ))}
          {rows.length === 0 && <p className="py-10 text-center text-muted-foreground">인쇄할 자산이 없습니다.</p>}
        </div>
      </div>
    </>
  );
}
