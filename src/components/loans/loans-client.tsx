"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Search, Plus, X, Check, Loader2, Undo2, Trash2, PackagePlus, Camera, Pencil } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { SoftCard } from "@/components/cards/soft-card";
import { StatusBadge } from "@/components/badges/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/form-controls";
import { SignaturePad } from "@/components/ui/signature-pad";
import { CameraScanner } from "@/components/ui/camera-scanner";
import { createLoansAction, returnLoansAction, deleteLoanAction, updateLoanAction } from "@/app/loans/actions";
import { NOTEBOOKS, displayMgmtNo, notebookNo } from "@/lib/notebooks";
import { kstDateOnly } from "@/data/map";
import { todayKst } from "@/lib/diff";
import type { LoanRow } from "@/lib/dummy";
import type { Tone } from "@/lib/status";

type AssetLite = { mgmtNo: string; itemName: string; tagNo?: string };
type Tab = "active" | "returned" | "all" | "notebook";

// 공통 대여자 정보(물품은 selectedAssets 로 별도 다중 관리)
const EMPTY = {
  borrower: "", idNo: "", affiliation: "", phone: "",
  reason: "", signature: "", loanedAt: "", lendBy: "", dueAt: "",
};
type Form = typeof EMPTY;

const statusTone = (s: string): Tone => (s === "반납완료" ? "slate" : s === "연체" ? "coral" : "sky");

// 대여 확인자(처리 담당자) 드롭다운 기본 옵션 — 직접 입력도 그대로 가능.
const LEND_BY_OPTIONS = ["임채정", "김민숙", "허아름", "방석훈", "황승재", "방주희", "전상철"];

/** 반납예정일 기준 D-day. */
function dday(dueAt: string): { label: string; tone: Tone; near: boolean; over: boolean } {
  if (!dueAt) return { label: "—", tone: "slate", near: false, over: false };
  const t = new Date(todayKst() + "T00:00:00").getTime();
  const d = new Date(dueAt + "T00:00:00").getTime();
  if (!Number.isFinite(d)) return { label: "—", tone: "slate", near: false, over: false };
  const diff = Math.round((d - t) / 86400000);
  if (diff < 0) return { label: `D+${-diff}`, tone: "coral", near: false, over: true };
  if (diff === 0) return { label: "D-DAY", tone: "coral", near: true, over: false };
  if (diff <= 3) return { label: `D-${diff}`, tone: "apricot", near: true, over: false };
  return { label: `D-${diff}`, tone: "mint", near: false, over: false };
}

/** 스캔값 정규화: QR이 딥링크 URL(`/l?c=…`, `/loans?code=…`)이면 코드만 뽑고, 아니면 그대로. */
function extractScanCode(raw: string): string {
  const t = (raw || "").trim();
  if (!t) return t;
  try {
    if (/^https?:\/\//i.test(t) || t.startsWith("/")) {
      const u = new URL(t, "https://x");
      const c = u.searchParams.get("c") || u.searchParams.get("code");
      if (c) return c.trim();
    }
  } catch {
    /* URL 파싱 실패 시 아래 폴백 */
  }
  const m = t.match(/[?&](?:c|code)=([^&\s]+)/);
  if (m) {
    try {
      return decodeURIComponent(m[1]).trim();
    } catch {
      return m[1].trim();
    }
  }
  return t;
}

export function LoansClient({ loans, assets, isAdmin = false }: { loans: LoanRow[]; assets: AssetLite[]; isAdmin?: boolean }) {
  const router = useRouter();
  const [tab, setTab] = React.useState<Tab>("active");
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const [form, setForm] = React.useState<Form>({ ...EMPTY, loanedAt: todayKst() });
  const [busy, setBusy] = React.useState<string>(""); // id 또는 "new" / "bulk"
  const [error, setError] = React.useState("");
  const [confirmId, setConfirmId] = React.useState("");

  // 대여 물품 다중 선택
  const [selected, setSelected] = React.useState<AssetLite[]>([]);
  const [pickOpen, setPickOpen] = React.useState(false);
  const [pickQuery, setPickQuery] = React.useState("");
  const [manualName, setManualName] = React.useState("");
  const [manualMgmt, setManualMgmt] = React.useState("");

  // 반납: 단건 인라인 + 다건 체크
  const [returnId, setReturnId] = React.useState("");
  const [returnBy, setReturnBy] = React.useState("");
  const [checked, setChecked] = React.useState<Set<string>>(new Set());
  const [bulkBy, setBulkBy] = React.useState("");

  // 카메라 QR 스캔: "off" | "lend"(대여 담기) | "return"(반납 선택)
  const [scanMode, setScanMode] = React.useState<"off" | "lend" | "return">("off");
  const borrowerRef = React.useRef<HTMLInputElement>(null);
  // 스캔 '완료' → 스캐너를 닫고 대여자 정보 입력으로 이동(스크롤·포커스).
  function finishLendScan() {
    setScanMode("off");
    setTimeout(() => {
      borrowerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      borrowerRef.current?.focus();
    }, 120);
  }
  // QR 딥링크(?code=)로 자동 담김/선택됐을 때 안내
  const [flash, setFlash] = React.useState("");
  // 스캔 반납: 대여중 자산을 스캔하면 대여자 본인 확인 모달을 띄운다(같은 대여자 물품 일괄 반납 지원)
  const [scanReturnLoan, setScanReturnLoan] = React.useState<LoanRow | null>(null);
  const [scanPick, setScanPick] = React.useState<Set<string>>(new Set());
  // 더블클릭 세부정보 모달(대여 건/그룹)
  const [detail, setDetail] = React.useState<{ key: string; head: LoanRow; items: LoanRow[]; mgmtNos: string[] } | null>(null);
  // 세부정보 모달 내 수정(자산관리자 전용)
  const [editing, setEditing] = React.useState(false);
  const [editForm, setEditForm] = React.useState({ borrower: "", idNo: "", affiliation: "", phone: "", loanedAt: "", dueAt: "", lendBy: "", reason: "" });
  const [editBusy, setEditBusy] = React.useState(false);

  function startEdit(l: LoanRow) {
    setEditForm({
      borrower: l.borrower ?? "", idNo: l.idNo ?? "", affiliation: l.affiliation ?? "", phone: l.phone ?? "",
      loanedAt: kstDateOnly(l.loanedAt), dueAt: kstDateOnly(l.dueAt), lendBy: l.lendBy ?? "", reason: l.reason ?? "",
    });
    setError(""); setEditing(true);
  }

  async function saveEdit() {
    if (!detail) return;
    if (!editForm.borrower.trim()) { setError("대여자 이름은 필수입니다."); return; }
    setEditBusy(true); setError("");
    const shared = {
      borrower: editForm.borrower.trim(), idNo: editForm.idNo.trim(), affiliation: editForm.affiliation.trim(),
      phone: editForm.phone.trim(), loanedAt: editForm.loanedAt, dueAt: editForm.dueAt,
      lendBy: editForm.lendBy.trim(), reason: editForm.reason.trim(),
    };
    // 그룹 내 각 대여 기록에 공통 정보를 반영(품명·관리번호는 각 건 그대로 유지, 병합 저장).
    let fail = 0; let firstErr = "";
    for (const it of detail.items) {
      if (!it.id) { fail++; continue; }
      const r = await updateLoanAction(it.id, { mgmtNo: it.mgmtNo, itemName: it.itemName, ...shared });
      if (!r.ok) { fail++; if (!firstErr) firstErr = r.error ?? "수정 실패"; }
    }
    setEditBusy(false);
    if (fail) { setError(firstErr || `${fail}건 수정 실패`); return; }
    setEditing(false); setDetail(null);
    router.refresh();
  }

  const selectedKeys = React.useMemo(() => new Set(selected.map((a) => a.mgmtNo + "|" + a.itemName)), [selected]);
  // 대여 검색 대상 = 실제 자산 + 노트북(번호 1~45로 인식). 노트북은 번호가 곧 관리번호.
  const lendAssets = React.useMemo(() => [...assets, ...NOTEBOOKS], [assets]);
  const assetByMgmt = React.useMemo(() => {
    const m = new Map<string, AssetLite>();
    for (const a of lendAssets) if (a.mgmtNo) m.set(a.mgmtNo.trim(), a);
    return m;
  }, [lendAssets]);
  // 관리번호 → RFID(태그번호). 대여/반납 검색에서 자산번호(RFID)로도 찾게 한다.
  const tagByMgmt = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const a of assets) if (a.mgmtNo && a.tagNo) m.set(a.mgmtNo.trim(), a.tagNo.trim().toLowerCase());
    return m;
  }, [assets]);
  const activeLoanByMgmt = React.useMemo(() => {
    const m = new Map<string, LoanRow>();
    for (const l of loans) if (l.status !== "반납완료" && l.mgmtNo && !m.has(l.mgmtNo.trim())) m.set(l.mgmtNo.trim(), l);
    return m;
  }, [loans]);

  // QR 딥링크(?code=관리번호) 진입 — 앱을 거치지 않고 카메라로 찍어 들어온 경우
  // 해당 자산을 자동으로 대여 담기(미대여) 또는 반납 선택(대여중)한다.
  const deepLinkDone = React.useRef(false);
  React.useEffect(() => {
    if (deepLinkDone.current) return;
    let code = "";
    try { code = new URLSearchParams(window.location.search).get("code") || ""; } catch { return; }
    if (!code) return;
    deepLinkDone.current = true;
    const key = code.trim();
    const loan = activeLoanByMgmt.get(key);
    if (loan && loan.id) {
      // 대여중 → 대여자 본인 확인 모달(같은 대여자 물품 일괄 반납 선택 가능)
      setTab("active");
      setScanReturnLoan(loan);
      setScanPick(new Set([loan.id]));
    } else if (loan) {
      setFlash(`반납 불가 — ${loan.itemName}: 식별자 없음(시트 연동 필요)`);
    } else {
      const a = assetByMgmt.get(key);
      if (a) {
        setSelected([a]);
        setOpen(true);
        setFlash(`대여 담김 — ${a.itemName} · 대여자 정보를 입력하고 대여하세요.`);
      } else {
        setFlash(`미등록 관리번호: ${key.slice(0, 32)}`);
      }
    }
    // 새로고침 시 재적용 방지 — 주소에서 code 제거
    try { window.history.replaceState(null, "", "/loans"); } catch { /* noop */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 대여 스캔 미리보기: 코드가 어떤 물품인지(담기 전) 확인용 — 상태를 바꾸지 않는다. */
  function describeLend(code: string): { ok: boolean; label: string; message?: string } {
    const key = extractScanCode(code);
    const a = assetByMgmt.get(key);
    if (!a) return { ok: false, label: "", message: `미등록 관리번호: ${key.slice(0, 24)}` };
    const lent = activeLoanByMgmt.get(a.mgmtNo.trim());
    if (lent) return { ok: false, label: a.itemName, message: `이미 대여중: ${a.itemName}${lent.borrower ? ` (${lent.borrower})` : ""} — 반납 후 대여하세요` };
    if (selectedKeys.has(a.mgmtNo + "|" + a.itemName)) return { ok: false, label: a.itemName, message: `이미 담김: ${a.itemName}` };
    return { ok: true, label: a.itemName };
  }
  /** 대여 스캔: 관리번호 QR → 선택 목록에 담기. */
  function scanLend(code: string) {
    const key = extractScanCode(code);
    const a = assetByMgmt.get(key);
    if (!a) return { ok: false, message: `미등록 관리번호: ${key.slice(0, 24)}` };
    const lent = activeLoanByMgmt.get(a.mgmtNo.trim());
    if (lent) return { ok: false, message: `이미 대여중: ${a.itemName}${lent.borrower ? ` (${lent.borrower})` : ""} — 반납 후 대여하세요` };
    if (selectedKeys.has(a.mgmtNo + "|" + a.itemName)) return { ok: false, message: `이미 담김: ${a.itemName}` };
    setSelected((s) => [...s, a]);
    return { ok: true, message: `담음: ${a.itemName}` };
  }
  /** 반납 스캔: 관리번호 QR → 반납 대상 체크. */
  function scanReturn(code: string) {
    const key = extractScanCode(code);
    const l = activeLoanByMgmt.get(key);
    if (!l) return { ok: false, message: `대여중 아님: ${key.slice(0, 24)}` };
    if (!l.id) return { ok: false, message: "식별자 없음(시트 연동 필요)" };
    if (checked.has(l.id)) return { ok: false, message: `이미 선택: ${l.itemName}` };
    setChecked((c) => { const n = new Set(c); n.add(l.id as string); return n; });
    return { ok: true, message: `반납 선택: ${l.itemName}` };
  }
  const pickResults = React.useMemo(() => {
    const q = pickQuery.trim().toLowerCase();
    const base = q
      ? lendAssets.filter((a) => a.mgmtNo.toLowerCase().includes(q) || a.itemName.toLowerCase().includes(q))
      : lendAssets;
    return base.filter((a) => !selectedKeys.has(a.mgmtNo + "|" + a.itemName)).slice(0, 40);
  }, [lendAssets, pickQuery, selectedKeys]);

  const counts = React.useMemo(() => {
    let active = 0, returned = 0;
    for (const l of loans) {
      if (l.status === "반납완료") returned += 1;
      else active += 1;
    }
    return { active, returned, all: loans.length };
  }, [loans]);

  // 노트북(번호 1~45) 대여현황 집계: 현재 대여 중(미반납, 연번 기준 중복 제거) / 대여 가능(45 − 대여 중)
  const nbStats = React.useMemo(() => {
    const out = new Set<string>();
    let activeLoans = 0;
    for (const l of loans) {
      if (l.status === "반납완료") continue;
      const no = notebookNo(l.mgmtNo || "");
      if (!no) continue;
      activeLoans += 1;
      out.add(no);
    }
    const lent = out.size;
    return { total: NOTEBOOKS.length, lent, available: Math.max(0, NOTEBOOKS.length - lent), activeLoans };
  }, [loans]);

  const rows = React.useMemo(() => {
    // 공백·쉼표로 나눈 여러 검색어 → 하나라도(OR) 어느 필드에 포함되면 매칭(여러 명 동시 검색)
    const terms = query.trim().toLowerCase().split(/[\s,]+/).filter(Boolean);
    return loans
      .filter((l) =>
        tab === "active" ? l.status !== "반납완료"
        : tab === "returned" ? l.status === "반납완료"
        : tab === "notebook" ? (l.status !== "반납완료" && notebookNo(l.mgmtNo || "") !== null)
        : true)
      .filter((l) => {
        if (terms.length === 0) return true;
        // RFID(태그번호)로도 검색 — 관리번호로 자산을 찾아 태그번호를 검색 대상에 포함
        const tag = l.mgmtNo ? (tagByMgmt.get(l.mgmtNo.trim()) ?? "") : "";
        const fields = [l.mgmtNo, l.itemName, l.borrower, l.idNo, l.affiliation, l.phone, tag].map((v) => (v ?? "").toLowerCase());
        return terms.some((t) => fields.some((f) => f.includes(t)));
      })
      // 기본 정렬: 대여일(loanedAt) 최신순. 날짜 없는 건은 뒤로.
      .sort((a, b) => (b.loanedAt || "").localeCompare(a.loanedAt || ""));
  }, [loans, tab, query, tagByMgmt]);

  const checkableIds = React.useMemo(() => rows.filter((l) => l.status !== "반납완료" && l.id).map((l) => l.id as string), [rows]);

  // 같은 대여자(이름+학번/사번)·같은 날·같은 품명을 한 행으로 합친다(개별 기록은 그대로 유지).
  // 관리번호 칸에는 그 품명으로 대여한 개별 식별자들을 모두 표시(노트북이면 연번, 그 외는 관리번호).
  const mergedRows = React.useMemo(() => {
    const map = new Map<string, LoanRow[]>();
    const order: string[] = [];
    for (const l of rows) {
      const bucket = l.status === "반납완료" ? "R" : "A";
      const k = [l.borrower || "", l.idNo || "", l.loanedAt || "", l.itemName || "", bucket].join("|#|");
      if (!map.has(k)) { map.set(k, []); order.push(k); }
      map.get(k)!.push(l);
    }
    return order.map((k) => {
      const items = map.get(k)!;
      return {
        key: k, items, head: items[0],
        ids: items.filter((l) => l.id).map((l) => l.id as string),
        mgmtNos: items.map((l) => l.mgmtNo).filter(Boolean),
      };
    });
  }, [rows]);

  function toggleRowCheck(ids: string[]) {
    if (!ids.length) return;
    setChecked((c) => {
      const n = new Set(c);
      const allIn = ids.every((id) => n.has(id));
      ids.forEach((id) => (allIn ? n.delete(id) : n.add(id)));
      return n;
    });
  }
  async function doReturnRow(key: string, ids: string[]) {
    if (!ids.length) { setError("식별자가 없어 반납할 수 없습니다(시트 연동 필요)."); return; }
    setError(""); setBusy(key);
    const r = await returnLoansAction(ids, todayKst(), returnBy.trim());
    setBusy("");
    if (r.ok === 0) { setError(r.error || "반납 처리에 실패했습니다."); return; }
    setReturnId(""); setReturnBy("");
    router.refresh();
  }
  async function doDeleteRow(key: string, ids: string[]) {
    if (!ids.length) return;
    setError(""); setBusy(key);
    let fail = 0;
    for (const id of ids) { const r = await deleteLoanAction(id); if (!r.ok) fail++; }
    setBusy(""); setConfirmId("");
    if (fail) setError(`${fail}건 삭제에 실패했습니다.`);
    router.refresh();
  }

  function set<K extends keyof Form>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }
  function addAsset(a: AssetLite) {
    const lent = activeLoanByMgmt.get(a.mgmtNo.trim());
    if (lent) { setFlash(`이미 대여중 — ${a.itemName}${lent.borrower ? ` (${lent.borrower})` : ""}. 반납 후 다시 대여하세요.`); return; }
    setSelected((s) => (selectedKeys.has(a.mgmtNo + "|" + a.itemName) ? s : [...s, a]));
    setPickQuery("");
  }
  function addManual() {
    const name = manualName.trim();
    if (!name) return;
    const mg = manualMgmt.trim();
    const lent = mg ? activeLoanByMgmt.get(mg) : undefined;
    if (lent) { setFlash(`이미 대여중 — ${lent.itemName}${lent.borrower ? ` (${lent.borrower})` : ""}. 반납 후 다시 대여하세요.`); return; }
    setSelected((s) => [...s, { mgmtNo: mg, itemName: name }]);
    setManualName(""); setManualMgmt("");
  }
  function removeAsset(i: number) {
    setSelected((s) => s.filter((_, idx) => idx !== i));
  }
  function resetForm() {
    setForm({ ...EMPTY, loanedAt: todayKst() });
    setSelected([]); setPickQuery(""); setManualName(""); setManualMgmt("");
  }

  async function submitLoan(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (selected.length === 0) { setError("대여 물품을 1개 이상 선택하세요."); return; }
    if (!form.borrower.trim() || !form.dueAt) { setError("대여자·반납예정일은 필수입니다."); return; }
    // 이미 대여중(미반납)인 물품은 재대여 불가 — 반납 후 대여해야 한다.
    const blocked = selected.filter((a) => a.mgmtNo && activeLoanByMgmt.has(a.mgmtNo.trim()));
    if (blocked.length > 0) { setError(`이미 대여중인 물품은 재대여할 수 없습니다: ${blocked.map((b) => b.itemName).join(", ")}. 반납 후 대여하세요.`); return; }
    setBusy("new");
    const shared = {
      borrower: form.borrower.trim(), idNo: form.idNo.trim(), affiliation: form.affiliation.trim(),
      phone: form.phone.trim(), reason: form.reason.trim(), signature: form.signature,
      loanedAt: form.loanedAt || todayKst(), lendBy: form.lendBy.trim(), dueAt: form.dueAt,
    };
    const inputs = selected.map((a) => ({ mgmtNo: a.mgmtNo, itemName: a.itemName, ...shared }));
    const r = await createLoansAction(inputs);
    setBusy("");
    if (r.ok === 0) { setError(r.error || "대여 처리에 실패했습니다."); return; }
    if (r.fail > 0) setError(`${r.ok}건 등록, ${r.fail}건 실패: ${r.error ?? ""}`);
    resetForm();
    setOpen(false);
    router.refresh();
  }

  async function doBulkReturn() {
    const ids = [...checked];
    if (!ids.length) return;
    setError("");
    setBusy("bulk");
    const r = await returnLoansAction(ids, todayKst(), bulkBy.trim());
    setBusy("");
    if (r.ok === 0) { setError(r.error || "반납 처리에 실패했습니다."); return; }
    setChecked(new Set()); setBulkBy("");
    router.refresh();
  }

  // 스캔한 대여건과 같은 대여자(이름+학번/사번)가 현재 대여 중인 전체 목록
  const scanSiblings = React.useMemo(() => {
    if (!scanReturnLoan) return [] as LoanRow[];
    const bk = (scanReturnLoan.borrower || "") + "|" + (scanReturnLoan.idNo || "");
    return loans.filter((l) => l.status !== "반납완료" && l.id && (l.borrower || "") + "|" + (l.idNo || "") === bk);
  }, [loans, scanReturnLoan]);

  function closeScanReturn() { setScanReturnLoan(null); setScanPick(new Set()); setReturnBy(""); setError(""); }

  async function confirmScanReturn() {
    const ids = [...scanPick];
    if (!ids.length) { setError("반납할 물품을 1개 이상 선택하세요."); return; }
    if (!returnBy.trim()) { setError("반납 확인자를 입력하세요."); return; }
    setError(""); setBusy("scan");
    const r = await returnLoansAction(ids, todayKst(), returnBy.trim());
    setBusy("");
    if (r.fail > 0 && r.ok === 0) { setError(r.error || "반납 처리에 실패했습니다."); return; }
    setScanReturnLoan(null); setScanPick(new Set()); setReturnBy("");
    setFlash(`반납 완료 — ${r.ok}건${r.fail ? ` · 실패 ${r.fail}건` : ""}`);
    router.refresh();
  }

  function toggleAll() {
    setChecked((c) => (c.size === checkableIds.length && checkableIds.length > 0 ? new Set() : new Set(checkableIds)));
  }

  const TabBtn = ({ k, label, n }: { k: Tab; label: string; n: number }) => (
    <button
      onClick={() => { setTab(k); setChecked(new Set()); }}
      className={
        "rounded-full px-4 py-1.5 text-sm font-medium transition-colors " +
        (tab === k ? "bg-primary text-primary-foreground shadow-pill" : "text-muted-foreground hover:bg-accent")
      }
    >
      {label} <span className="tabular-nums opacity-70">{n}</span>
    </button>
  );

  const SectionTitle = ({ n, children }: { n: number; children: React.ReactNode }) => (
    <div className="mb-3 mt-1 flex items-center gap-2">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-pastel-lavender text-[12px] font-bold text-pastel-lavenderInk">{n}</span>
      <h3 className="text-sm font-bold text-foreground">{children}</h3>
    </div>
  );

  return (
    <>
      <PageHeader
        title="대여 및 반납"
        description="자산 대여·반납 처리와 대여내역 관리"
        icon={<ArrowLeftRight className="h-6 w-6" />}
        actions={
          <Button onClick={() => { setOpen((v) => !v); setError(""); }}>
            {open ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {open ? "닫기" : "대여 처리"}
          </Button>
        }
      />

      {flash && (
        <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl bg-pastel-mint px-4 py-3 text-sm text-pastel-mintInk shadow-soft">
          <span className="flex items-center gap-2"><Camera className="h-4 w-4 shrink-0" /> {flash}</span>
          <button type="button" onClick={() => setFlash("")} aria-label="닫기" className="shrink-0 rounded-lg p-1 hover:bg-black/5"><X className="h-4 w-4" /></button>
        </div>
      )}

      {open && (
        <SoftCard className="mb-5">
          <form onSubmit={submitLoan} className="space-y-6">
            {/* ① 대여 물품 (다중) */}
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionTitle n={1}>대여 물품 <span className="ml-1 text-xs font-normal text-muted-foreground">여러 개 선택 가능</span></SectionTitle>
                <Button type="button" variant="outline" size="sm" onClick={() => { setError(""); setScanMode("lend"); }}>
                  <Camera className="h-4 w-4" /> 카메라 스캔
                </Button>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <div>
                  <Field label="자산 검색" hint="클릭하면 아래 목록에 담깁니다">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        className="pl-9"
                        value={pickQuery}
                        onChange={(e) => { setPickQuery(e.target.value); setPickOpen(true); }}
                        onFocus={() => setPickOpen(true)}
                        onBlur={() => setTimeout(() => setPickOpen(false), 150)}
                        placeholder="예: 노트북  또는  [1]202407315011B0000142"
                      />
                      {pickOpen && pickResults.length > 0 && (
                        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-2xl bg-card p-1 shadow-soft-lg ring-1 ring-black/[0.08]">
                          {pickResults.map((a) => {
                            const lent = a.mgmtNo ? activeLoanByMgmt.get(a.mgmtNo.trim()) : undefined;
                            return (
                            <li key={a.mgmtNo + a.itemName}>
                              <button
                                type="button"
                                disabled={!!lent}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => addAsset(a)}
                                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm enabled:hover:bg-accent disabled:cursor-not-allowed disabled:opacity-55"
                                title={lent ? `대여중${lent.borrower ? ` · ${lent.borrower}` : ""} — 반납 후 대여 가능` : undefined}
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <span className="truncate font-medium text-foreground">{a.itemName || "(품명 없음)"}</span>
                                  {lent && <span className="shrink-0 rounded-md bg-pastel-coral px-1.5 py-0.5 text-[11px] font-semibold text-pastel-coralInk">대여중</span>}
                                </span>
                                <span className="shrink-0 font-mono text-[12px] text-muted-foreground">{a.mgmtNo}</span>
                              </button>
                            </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </Field>
                  <div className="mt-3 flex items-end gap-2">
                    <Field label="직접 추가" hint="목록에 없을 때" className="flex-1">
                      <Input value={manualName} onChange={(e) => setManualName(e.target.value)} placeholder="품명" />
                    </Field>
                    <Input value={manualMgmt} onChange={(e) => setManualMgmt(e.target.value)} placeholder="관리번호(선택)" className="w-40" />
                    <Button type="button" variant="outline" onClick={addManual}><PackagePlus className="h-4 w-4" />추가</Button>
                  </div>
                </div>

                {/* 선택된 물품 목록 */}
                <div className="rounded-2xl bg-muted/30 p-3 ring-1 ring-black/[0.04]">
                  <div className="mb-2 flex items-center justify-between px-1">
                    <span className="text-[13px] font-semibold text-foreground">선택된 물품 <span className="text-primary">{selected.length}</span>건</span>
                    {selected.length > 0 && <button type="button" onClick={() => setSelected([])} className="text-[12px] text-muted-foreground hover:text-foreground">모두 비우기</button>}
                  </div>
                  {selected.length === 0 ? (
                    <p className="px-1 py-6 text-center text-[13px] text-muted-foreground">검색해서 물품을 담아주세요.</p>
                  ) : (
                    <ul className="max-h-56 space-y-1.5 overflow-auto">
                      {selected.map((a, i) => (
                        <li key={a.mgmtNo + a.itemName + i} className="flex items-center justify-between gap-2 rounded-xl bg-card px-3 py-2 shadow-soft">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-foreground">{a.itemName || "(품명 없음)"}</div>
                            <div className="truncate font-mono text-[11px] text-muted-foreground">{a.mgmtNo || "관리번호 없음"}</div>
                          </div>
                          <button type="button" onClick={() => removeAsset(i)} className="shrink-0 rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground" title="제거">
                            <X className="h-4 w-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>

            {/* ② 대여 일자 */}
            <section>
              <SectionTitle n={2}>대여 일자</SectionTitle>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="대여일" required>
                  <Input type="date" value={form.loanedAt} onChange={(e) => set("loanedAt", e.target.value)} />
                </Field>
                <Field label="반납예정일" required>
                  <Input type="date" value={form.dueAt} onChange={(e) => set("dueAt", e.target.value)} />
                </Field>
                <Field label="대여 확인자" hint="직접 입력 또는 선택">
                  <Input list="lendByOptions" value={form.lendBy} onChange={(e) => set("lendBy", e.target.value)} placeholder="담당자 이름 (직접 입력·선택)" />
                  <datalist id="lendByOptions">
                    {LEND_BY_OPTIONS.map((n) => <option key={n} value={n} />)}
                  </datalist>
                </Field>
              </div>
            </section>

            {/* ③ 대여자 정보 */}
            <section>
              <SectionTitle n={3}>대여자 정보 <span className="ml-1 text-xs font-normal text-muted-foreground">선택한 물품 전체에 공통 적용</span></SectionTitle>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="대여자" required>
                  <Input ref={borrowerRef} value={form.borrower} onChange={(e) => set("borrower", e.target.value)} placeholder="홍길동" />
                </Field>
                <Field label="학번/사번">
                  <Input value={form.idNo} onChange={(e) => set("idNo", e.target.value)} placeholder="202412345 / S2024..." />
                </Field>
                <Field label="소속">
                  <Input value={form.affiliation} onChange={(e) => set("affiliation", e.target.value)} placeholder="데이터보안학과" />
                </Field>
                <Field label="연락처">
                  <Input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="010-0000-0000" />
                </Field>
                <Field label="사유" className="lg:col-span-2">
                  <Input value={form.reason} onChange={(e) => set("reason", e.target.value)} placeholder="현장 조사" />
                </Field>
                <Field label="대여자 서명" hint="직접 그리기" className="sm:col-span-2 lg:col-span-3">
                  <SignaturePad value={form.signature} onChange={(v) => set("signature", v)} />
                </Field>
              </div>
            </section>

            {error && <p className="text-sm text-pastel-coralInk">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => { setOpen(false); setError(""); }}>취소</Button>
              <Button type="submit" disabled={busy === "new"}>
                {busy === "new" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {selected.length > 1 ? `${selected.length}건 대여 등록` : "대여 등록"}
              </Button>
            </div>
          </form>
        </SoftCard>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1.5">
          <TabBtn k="active" label="대여중·연체" n={counts.active} />
          <TabBtn k="returned" label="반납완료" n={counts.returned} />
          <TabBtn k="all" label="전체" n={counts.all} />
          <TabBtn k="notebook" label="노트북 현황" n={nbStats.lent} />
        </div>
        <Button variant="outline" size="sm" onClick={() => { setError(""); setTab("active"); setScanMode("return"); }}>
          <Camera className="h-4 w-4" /> 카메라 반납
        </Button>
        <div className="relative ml-auto min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="학번·이름·품명·관리번호·RFID(자산번호) 검색 (여러 명은 띄어쓰기·쉼표)" />
        </div>
      </div>

      {/* 노트북 현황 요약 — '노트북 현황' 탭에서 현재 대여 / 대여 가능(총 45대) 집계 */}
      {tab === "notebook" && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-2xl bg-pastel-coral/40 px-4 py-2.5 ring-1 ring-black/[0.04]">
            <span className="text-sm text-pastel-coralInk">현재 대여 노트북</span>
            <span className="text-lg font-bold tabular-nums text-pastel-coralInk">{nbStats.lent}</span>
            <span className="text-xs text-pastel-coralInk/70">대</span>
          </div>
          <div className="flex items-center gap-2 rounded-2xl bg-pastel-mint/50 px-4 py-2.5 ring-1 ring-black/[0.04]">
            <span className="text-sm text-pastel-mintInk">대여 가능 노트북</span>
            <span className="text-lg font-bold tabular-nums text-pastel-mintInk">{nbStats.available}</span>
            <span className="text-xs text-pastel-mintInk/70">대</span>
          </div>
          <span className="text-xs text-muted-foreground">총 {nbStats.total}대 기준{nbStats.activeLoans !== nbStats.lent ? ` · 대여기록 ${nbStats.activeLoans}건` : ""}</span>
        </div>
      )}

      {/* 다건 반납 바 */}
      {checked.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-pastel-mint/40 px-4 py-3 ring-1 ring-black/[0.04]">
          <span className="text-sm font-semibold text-foreground">선택 {checked.size}건 반납</span>
          <Input value={bulkBy} onChange={(e) => setBulkBy(e.target.value)} placeholder="반납 확인자" className="h-9 w-40" />
          <Button size="sm" disabled={busy === "bulk"} onClick={doBulkReturn}>
            {busy === "bulk" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}선택 반납
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setChecked(new Set())}>선택 해제</Button>
        </div>
      )}

      {error && !open && <p className="mb-3 text-sm text-pastel-coralInk">{error}</p>}

      <SoftCard padded={false}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <thead>
              <tr className="border-b border-black/[0.06] text-left text-xs text-muted-foreground">
                <th className="w-10 px-4 py-3">
                  {checkableIds.length > 0 && (
                    <input type="checkbox" checked={checked.size === checkableIds.length} onChange={toggleAll} className="h-4 w-4 cursor-pointer accent-primary" title="전체 선택" />
                  )}
                </th>
                <th className="px-5 py-3 font-medium">관리번호</th>
                <th className="px-5 py-3 font-medium">품명</th>
                <th className="px-5 py-3 font-medium">대여자</th>
                <th className="px-5 py-3 font-medium">학번/사번</th>
                <th className="px-5 py-3 font-medium">반납예정</th>
                <th className="px-5 py-3 font-medium">D-day</th>
                <th className="px-5 py-3 font-medium">상태</th>
                <th className="px-5 py-3 text-right font-medium">작업</th>
              </tr>
            </thead>
            <tbody>
              {mergedRows.length === 0 && (
                <tr><td colSpan={9} className="px-5 py-10 text-center text-muted-foreground">해당하는 대여 내역이 없습니다.</td></tr>
              )}
              {mergedRows.map((g) => {
                const l = g.head;
                const multi = g.items.length > 1;
                const rowBusy = busy === g.key;
                const returned = l.status === "반납완료";
                const dd = returned ? null : dday(l.dueAt);
                const rowTint = dd?.over ? "bg-pastel-coral/20" : dd?.near ? "bg-pastel-apricot/30" : "";
                const allChecked = g.ids.length > 0 && g.ids.every((id) => checked.has(id));
                return (
                  <tr key={g.key} onDoubleClick={() => { setEditing(false); setError(""); setDetail(g); }} title="더블클릭하면 세부정보" className={"cursor-pointer select-none border-b border-black/[0.04] hover:bg-accent/60 " + rowTint}>
                    <td className="px-4 py-3 align-top">
                      {!returned && g.ids.length > 0 && (
                        <input type="checkbox" checked={allChecked} onChange={() => toggleRowCheck(g.ids)} className="h-4 w-4 cursor-pointer accent-primary" title={multi ? "이 대여 건 전체 선택" : "선택"} />
                      )}
                    </td>
                    <td className="px-5 py-3 align-top font-mono text-[13px] text-foreground/80">
                      <div className="flex flex-wrap gap-1">
                        {g.mgmtNos.map((m, i) => (
                          <span key={m + i} className="rounded bg-black/[0.04] px-1.5 py-0.5 leading-5">{displayMgmtNo(m)}</span>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-3 align-top font-medium text-foreground">
                      {l.itemName}{multi && <span className="ml-1.5 text-xs font-semibold text-primary">×{g.items.length}</span>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 align-top text-foreground/80">{l.borrower}</td>
                    <td className="whitespace-nowrap px-5 py-3 align-top text-muted-foreground">{l.idNo || "—"}</td>
                    <td className="whitespace-nowrap px-5 py-3 align-top tabular-nums text-muted-foreground">{l.dueAt || "—"}</td>
                    <td className="px-5 py-3 align-top">
                      {returned ? <span className="text-xs text-muted-foreground">반납 {l.returnedAt}</span>
                        : <StatusBadge label={dd!.label} tone={dd!.tone} />}
                    </td>
                    <td className="px-5 py-3 align-top"><StatusBadge label={l.status} tone={statusTone(l.status)} /></td>
                    <td className="px-5 py-3 align-top">
                      {returnId === g.key ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <Input autoFocus value={returnBy} onChange={(e) => setReturnBy(e.target.value)} placeholder="반납 확인자" className="h-9 w-32" />
                          <Button size="sm" disabled={rowBusy} onClick={() => doReturnRow(g.key, g.ids)}>
                            {rowBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}확인
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => { setReturnId(""); setReturnBy(""); }}>취소</Button>
                        </div>
                      ) : confirmId === g.key ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <Button size="sm" variant="destructive" disabled={rowBusy} onClick={() => doDeleteRow(g.key, g.ids)}>{multi ? `${g.items.length}건 삭제` : "삭제"}</Button>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmId("")}>취소</Button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                          {!returned && (
                            <Button size="sm" variant="outline" disabled={!g.ids.length} onClick={() => { setReturnId(g.key); setReturnBy(""); setError(""); }} title="반납 처리">
                              <Undo2 className="h-4 w-4" /> 반납{multi ? ` ${g.items.length}` : ""}
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" disabled={!g.ids.length} onClick={() => setConfirmId(g.key)} title="삭제">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SoftCard>

      {scanMode !== "off" && (
        <CameraScanner
          title={scanMode === "lend" ? "대여 — QR 스캔" : "반납 — QR 스캔"}
          hint={scanMode === "lend"
            ? "자산 QR을 비추면 담을지 확인 창이 뜹니다. 카메라는 켜진 채로 계속 추가할 수 있습니다."
            : "대여 중인 자산 QR을 비추면 반납 대상으로 선택됩니다. 닫은 뒤 반납 확인자를 입력하세요."}
          onScan={scanMode === "lend" ? scanLend : scanReturn}
          confirmAdd={scanMode === "lend"}
          describeScan={scanMode === "lend" ? describeLend : undefined}
          onDone={scanMode === "lend" ? finishLendScan : undefined}
          doneCount={scanMode === "lend" ? selected.length : undefined}
          onClose={() => setScanMode("off")}
        />
      )}

      {scanReturnLoan && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true">
          <button type="button" aria-label="닫기" onClick={closeScanReturn} className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
          <div className="relative z-10 flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-card bg-card shadow-soft-lg animate-fade-in-up">
            <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4">
              <h3 className="flex items-center gap-2 text-base font-semibold text-foreground"><Undo2 className="h-4 w-4 text-primary" /> 반납 확인</h3>
              <button type="button" onClick={closeScanReturn} aria-label="닫기" className="grid h-8 w-8 place-items-center rounded-xl text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <p className="mb-3 text-sm text-foreground">아래 <b>대여자 본인</b>이 맞는지 확인한 뒤 반납을 진행하세요.</p>
              <dl className="mb-4 grid grid-cols-[72px_1fr] gap-x-3 gap-y-1.5 rounded-2xl bg-accent/60 px-4 py-3 text-sm">
                <dt className="text-muted-foreground">대여자</dt><dd className="font-semibold text-foreground">{scanReturnLoan.borrower || "—"}</dd>
                {scanReturnLoan.idNo && (<><dt className="text-muted-foreground">학번/사번</dt><dd className="text-foreground">{scanReturnLoan.idNo}</dd></>)}
                <dt className="text-muted-foreground">소속</dt><dd className="text-foreground">{scanReturnLoan.affiliation || "—"}</dd>
                {scanReturnLoan.phone && (<><dt className="text-muted-foreground">연락처</dt><dd className="text-foreground">{scanReturnLoan.phone}</dd></>)}
              </dl>

              <div className="mb-2 flex items-center justify-between">
                <span className="text-[13px] font-semibold text-foreground">반납할 물품 <span className="text-primary">{scanPick.size}</span>/{scanSiblings.length}건</span>
                {scanSiblings.length > 1 && (
                  <button type="button" className="text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setScanPick(scanPick.size === scanSiblings.length ? new Set(scanReturnLoan.id ? [scanReturnLoan.id] : []) : new Set(scanSiblings.map((l) => l.id as string)))}>
                    {scanPick.size === scanSiblings.length ? "스캔한 것만" : "전체 선택"}
                  </button>
                )}
              </div>
              {scanSiblings.length > 1 && <p className="mb-2 text-xs text-muted-foreground">같은 대여자가 대여 중인 물품입니다. 함께 반납할 것을 선택하세요.</p>}
              <ul className="space-y-1.5">
                {scanSiblings.map((l) => {
                  const d = dday(l.dueAt);
                  const on = l.id ? scanPick.has(l.id) : false;
                  return (
                    <li key={l.id}>
                      <label className={"flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 ring-1 " + (on ? "bg-pastel-mint/50 ring-primary/40" : "bg-card ring-black/[0.06]")}>
                        <input type="checkbox" checked={on} onChange={() => { const id = l.id as string; setScanPick((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); }} className="h-4 w-4 shrink-0 cursor-pointer accent-primary" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">{l.itemName}{l.mgmtNo === scanReturnLoan.mgmtNo && <span className="ml-1.5 text-[11px] text-primary">· 스캔함</span>}</span>
                          <span className="block truncate font-mono text-[11px] text-muted-foreground">{l.mgmtNo}</span>
                        </span>
                        <StatusBadge label={d.label} tone={d.tone} />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="border-t border-black/[0.06] px-5 py-4">
              <Field label="반납 확인자" required>
                <Input autoFocus value={returnBy} onChange={(e) => setReturnBy(e.target.value)} placeholder="반납을 처리하는 담당자 이름" />
              </Field>
              {error && <p className="mt-2 text-sm text-pastel-coralInk">{error}</p>}
              <div className="mt-3 flex items-center justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={closeScanReturn}>취소</Button>
                <Button size="sm" disabled={busy === "scan" || scanPick.size === 0} onClick={confirmScanReturn}>
                  {busy === "scan" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />} 본인 확인 · 반납 {scanPick.size}건
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {detail && (() => {
        const l = detail.head;
        const returned = l.status === "반납완료";
        const fmt = (v?: string) => (v ? kstDateOnly(v) : "");
        return (
          <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true">
            <button type="button" aria-label="닫기" onClick={() => setDetail(null)} className="absolute inset-0 bg-black/30 backdrop-blur-sm" />
            <div className="relative z-10 flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-card bg-card shadow-soft-lg animate-fade-in-up">
              <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4">
                <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <ArrowLeftRight className="h-4 w-4 text-primary" /> 대여 세부정보
                  <StatusBadge label={l.status} tone={statusTone(l.status)} />
                </h3>
                <button type="button" onClick={() => setDetail(null)} aria-label="닫기" className="grid h-8 w-8 place-items-center rounded-xl text-muted-foreground hover:bg-accent"><X className="h-4 w-4" /></button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                <p className="mb-1 text-sm font-semibold text-foreground">{l.itemName}{detail.items.length > 1 && <span className="ml-1.5 text-xs font-semibold text-primary">×{detail.items.length}</span>}</p>

                {editing ? (
                  <div className="mb-4 grid grid-cols-1 gap-2.5 rounded-2xl bg-accent/40 px-4 py-4 sm:grid-cols-2">
                    <Field label="대여자" required><Input value={editForm.borrower} onChange={(e) => setEditForm((f) => ({ ...f, borrower: e.target.value }))} /></Field>
                    <Field label="학번/사번"><Input value={editForm.idNo} onChange={(e) => setEditForm((f) => ({ ...f, idNo: e.target.value }))} /></Field>
                    <Field label="소속"><Input value={editForm.affiliation} onChange={(e) => setEditForm((f) => ({ ...f, affiliation: e.target.value }))} /></Field>
                    <Field label="연락처"><Input value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} /></Field>
                    <Field label="대여일"><Input type="date" value={editForm.loanedAt} onChange={(e) => setEditForm((f) => ({ ...f, loanedAt: e.target.value }))} /></Field>
                    <Field label="반납예정"><Input type="date" value={editForm.dueAt} onChange={(e) => setEditForm((f) => ({ ...f, dueAt: e.target.value }))} /></Field>
                    <Field label="대여 확인자">
                      <Input list="lendByOptionsEdit" value={editForm.lendBy} onChange={(e) => setEditForm((f) => ({ ...f, lendBy: e.target.value }))} />
                      <datalist id="lendByOptionsEdit">{LEND_BY_OPTIONS.map((n) => <option key={n} value={n} />)}</datalist>
                    </Field>
                    <div className="sm:col-span-2"><Field label="사유"><Input value={editForm.reason} onChange={(e) => setEditForm((f) => ({ ...f, reason: e.target.value }))} /></Field></div>
                    {detail.items.length > 1 && <p className="text-xs text-muted-foreground sm:col-span-2">이 대여 건의 물품 {detail.items.length}건 전체에 동일하게 반영됩니다.</p>}
                  </div>
                ) : (
                <dl className="mb-4 grid grid-cols-[84px_1fr] gap-x-3 gap-y-1.5 rounded-2xl bg-accent/60 px-4 py-3 text-sm">
                  <dt className="text-muted-foreground">대여자</dt><dd className="font-semibold text-foreground">{l.borrower || "—"}</dd>
                  <dt className="text-muted-foreground">학번/사번</dt><dd className="text-foreground">{l.idNo || "—"}</dd>
                  <dt className="text-muted-foreground">소속</dt><dd className="text-foreground">{l.affiliation || "—"}</dd>
                  {l.phone && (<><dt className="text-muted-foreground">연락처</dt><dd className="text-foreground">{l.phone}</dd></>)}
                  <dt className="text-muted-foreground">대여일</dt><dd className="tabular-nums text-foreground">{fmt(l.loanedAt) || "—"}</dd>
                  <dt className="text-muted-foreground">반납예정</dt><dd className="tabular-nums text-foreground">{fmt(l.dueAt) || "—"}</dd>
                  {l.lendBy && (<><dt className="text-muted-foreground">대여 확인자</dt><dd className="text-foreground">{l.lendBy}</dd></>)}
                  {returned && (<><dt className="text-muted-foreground">반납일</dt><dd className="tabular-nums text-foreground">{fmt(l.returnedAt) || "—"}</dd></>)}
                  {returned && l.returnBy && (<><dt className="text-muted-foreground">반납 확인자</dt><dd className="text-foreground">{l.returnBy}</dd></>)}
                  {l.reason && (<><dt className="text-muted-foreground">사유</dt><dd className="text-foreground">{l.reason}</dd></>)}
                </dl>
                )}

                <div className="mb-2 text-[13px] font-semibold text-foreground">물품 {detail.mgmtNos.length}건</div>
                <ul className="space-y-1.5">
                  {detail.items.map((it, i) => {
                    const tag = it.mgmtNo ? tagByMgmt.get(it.mgmtNo.trim()) : "";
                    return (
                      <li key={(it.mgmtNo || "") + i} className="flex flex-wrap items-center gap-2 rounded-xl bg-card px-3 py-2 ring-1 ring-black/[0.06]">
                        <span className="rounded bg-black/[0.04] px-1.5 py-0.5 font-mono text-[13px] text-foreground/80">{displayMgmtNo(it.mgmtNo)}</span>
                        {tag && <span className="text-xs text-muted-foreground">RFID {tag.toUpperCase()}</span>}
                      </li>
                    );
                  })}
                </ul>

                {l.signature && (
                  <div className="mt-4">
                    <div className="mb-1.5 text-[13px] font-semibold text-foreground">대여자 서명</div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={l.signature} alt="대여자 서명" className="max-h-28 rounded-xl bg-white ring-1 ring-black/[0.06]" />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-black/[0.06] px-5 py-4">
                {editing ? (
                  <>
                    {error && <p className="w-full text-sm text-pastel-coralInk">{error}</p>}
                    <div className="ml-auto flex items-center gap-2">
                      <Button size="sm" variant="ghost" disabled={editBusy} onClick={() => { setEditing(false); setError(""); }}>취소</Button>
                      <Button size="sm" disabled={editBusy} onClick={saveEdit}>
                        {editBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} 저장
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    {isAdmin && (
                      <Button size="sm" variant="outline" onClick={() => startEdit(l)}>
                        <Pencil className="h-4 w-4" /> 수정
                      </Button>
                    )}
                    <div className="ml-auto flex items-center gap-2">
                      {!returned && detail.mgmtNos[0] && (
                        <Button size="sm" variant="outline" onClick={() => { const code = detail.mgmtNos[0].trim(); setDetail(null); router.push(`/loans?code=${encodeURIComponent(code)}`); }}>
                          <Undo2 className="h-4 w-4" /> 반납 처리
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setDetail(null)}>닫기</Button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
