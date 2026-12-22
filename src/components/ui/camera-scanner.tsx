"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import jsQR from "jsqr";
import { X, Camera, SwitchCamera, Plus, Check } from "lucide-react";

type ScanResult = { ok: boolean; message: string };

interface BarcodeDetectorLike {
  detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]>;
}

/**
 * 카메라로 QR 을 연속 스캔하는 오버레이.
 * - 안드로이드/크롬: 네이티브 BarcodeDetector(고속). 그 외: jsQR 폴백.
 * - 카메라가 안 될 때(권한 거부·인앱 브라우저 등)도 '직접 입력'으로 추가 가능.
 */
export function CameraScanner({
  onScan, onClose, title = "QR 스캔", hint, confirmAdd = false, describeScan, onDone, doneCount,
}: {
  onScan: (value: string) => ScanResult;
  onClose: () => void;
  title?: string;
  hint?: string;
  /** 코드가 잡히면 바로 담지 않고 확인창(담기/취소)을 띄운다. */
  confirmAdd?: boolean;
  /** 확인창에 보여줄 미리보기(담기 전 조회, 상태 변경 없음). confirmAdd 일 때 필요. */
  describeScan?: (code: string) => { ok: boolean; label: string; message?: string };
  /** '완료' 버튼 — 스캔을 마치고 다음 단계(대여정보 입력)로. 주면 완료 버튼을 보여준다. */
  onDone?: () => void;
  /** 완료 버튼에 표시할 담은 개수. */
  doneCount?: number;
}) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const lastRef = React.useRef<{ code: string; t: number }>({ code: "", t: 0 });
  const [facing, setFacing] = React.useState<"environment" | "user">("environment");
  const [error, setError] = React.useState("");
  const [ready, setReady] = React.useState(false);
  const [retry, setRetry] = React.useState(0);
  const [manual, setManual] = React.useState("");
  const [toast, setToast] = React.useState<ScanResult | null>(null);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // 본문 컨테이너의 transform(등장 애니메이션) 때문에 fixed 가 갇히지 않도록 body 로 포털.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => { setMounted(true); }, []);

  // onScan(스캔 콜백)은 부모가 리렌더할 때마다 새 함수로 바뀐다. 이를 effect 의존성에 두면
  // 부모 리렌더(딥링크 자동 담기·토스트 등)마다 카메라 스트림이 껐다 켜져 미리보기가 검게 뜬다.
  // ref 로 최신 콜백만 참조해 handle 을 고정 → 카메라 effect 는 facing/retry 로만 재시작한다.
  const onScanRef = React.useRef(onScan);
  const confirmRef = React.useRef(confirmAdd);
  const describeRef = React.useRef(describeScan);
  React.useEffect(() => {
    onScanRef.current = onScan; confirmRef.current = confirmAdd; describeRef.current = describeScan;
  }, [onScan, confirmAdd, describeScan]);

  // 확인 후 담기용 — 잡힌 코드를 담을지 묻는 대기 상태. ref 로도 들고 있어 스캔 루프가 즉시 참조한다.
  const pendingRef = React.useRef<{ code: string; label: string } | null>(null);
  const [pending, setPendingState] = React.useState<{ code: string; label: string } | null>(null);
  const setPending = React.useCallback((p: { code: string; label: string } | null) => {
    pendingRef.current = p; setPendingState(p);
  }, []);

  const showToast = React.useCallback((r: ScanResult) => {
    setToast(r);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  }, []);

  const handle = React.useCallback((code: string) => {
    const now = Date.now();
    if (code === lastRef.current.code && now - lastRef.current.t < 1500) return;

    // 확인 후 담기 모드(대여): 잡히면 바로 담지 않고 확인창을 띄운다. 연속 추가를 위해 카메라는 계속 켜 둔다.
    if (confirmRef.current && describeRef.current) {
      if (pendingRef.current) return;            // 이미 확인 대기 중 — 다른 코드 무시
      lastRef.current = { code, t: now };
      const d = describeRef.current(code);
      if (!d.ok) { showToast({ ok: false, message: d.message || "담을 수 없습니다." }); return; }
      setPending({ code, label: d.label });
      return;
    }

    // 즉시 처리 모드(반납 등)
    lastRef.current = { code, t: now };
    showToast(onScanRef.current(code));
  }, [setPending, showToast]);

  const confirmPending = React.useCallback(() => {
    const p = pendingRef.current;
    if (!p) return;
    lastRef.current = { code: p.code, t: Date.now() };   // 방금 담은 코드 잠깐 중복 방지
    setPending(null);
    showToast(onScanRef.current(p.code));
  }, [setPending, showToast]);

  const cancelPending = React.useCallback(() => {
    const p = pendingRef.current;
    if (p) lastRef.current = { code: p.code, t: Date.now() };  // 방금 취소한 코드 잠깐 무시
    setPending(null);
  }, [setPending]);

  React.useEffect(() => {
    // 포털 마운트(mounted) 전에는 <video> 가 아직 DOM 에 없다. 이때 스트림을 열면 video 에
    // 붙일 곳이 없어 검게 뜨고, mounted 가 true 로 바뀌어도 이 effect 는 다시 안 돌아 영상이 안 뜬다.
    // (그동안 '카메라 전환'을 누르면 facing 이 바뀌며 effect 가 재실행돼 그제야 영상이 떴다.)
    if (!mounted) return;
    let cancelled = false;
    const video = videoRef.current;
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
    const detector: BarcodeDetectorLike | null = BD ? new BD({ formats: ["qr_code"] }) : null;

    async function start() {
      setError(""); setReady(false);
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("이 브라우저에서는 카메라를 쓸 수 없습니다. Chrome·삼성인터넷·Safari 등 기본 브라우저로 열거나, 아래에 번호를 직접 입력하세요.");
        return;
      }
      // 화질: QR 인식을 위해 고해상도를 요청하고, 실패하면 단계적으로 완화한다
      // (일부 기기/브라우저는 facingMode 객체 제약에서 검은 화면이 되므로 마지막은 video:true).
      const hi = { width: { ideal: 1920 }, height: { ideal: 1080 } };
      const attempts: MediaStreamConstraints[] = [
        { video: { facingMode: { ideal: facing }, ...hi }, audio: false },
        { video: { facingMode: facing, ...hi }, audio: false },
        { video: { facingMode: { ideal: facing } }, audio: false },
        { video: true, audio: false },
      ];
      let stream: MediaStream | null = null;
      for (const c of attempts) {
        try { stream = await navigator.mediaDevices.getUserMedia(c); break; } catch { /* 다음 제약으로 재시도 */ }
      }
      if (!stream) {
        setError("카메라를 열 수 없습니다. 카메라 권한을 허용했는지 확인하세요. 카카오톡·네이버 등 앱 안의 브라우저면 기본 브라우저(Chrome·삼성인터넷)로 열어주세요. 안 되면 아래에 번호를 직접 입력하세요.");
        return;
      }
      if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = stream;
      // 후면 카메라 초점이 안 맞아 흐릴 때가 있어, 지원하면 연속 초점(continuous)을 켠다.
      try {
        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { focusMode?: string[] }) | undefined;
        if (track && caps?.focusMode?.includes("continuous")) {
          await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as unknown as MediaTrackConstraintSet] });
        }
      } catch { /* 초점 제어 미지원 무시 */ }
      if (video) {
        video.srcObject = stream;
        try { await video.play(); } catch { /* onLoadedMetadata 에서 재시도 */ }
      }
      setReady(true);
      loop();
    }

    async function loop() {
      if (cancelled || !video || video.readyState < 2) { rafRef.current = requestAnimationFrame(loop); return; }
      try {
        if (detector) {
          const codes = await detector.detect(video);
          if (codes[0]?.rawValue) handle(codes[0].rawValue);
        } else {
          const canvas = canvasRef.current;
          if (canvas) {
            const w = video.videoWidth, h = video.videoHeight;
            if (w && h) {
              canvas.width = w; canvas.height = h;
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, w, h);
                const img = ctx.getImageData(0, 0, w, h);
                const res = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
                if (res?.data) handle(res.data);
              }
            }
          }
        }
      } catch { /* 프레임 오류 무시 */ }
      rafRef.current = requestAnimationFrame(loop);
    }

    start();
    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [facing, handle, retry, mounted]);

  function submitManual(e: React.FormEvent) {
    e.preventDefault();
    const v = manual.trim();
    if (!v) return;
    // 직접 입력은 사용자가 명시적으로 넣은 값이므로 확인창 없이 바로 처리한다.
    showToast(onScanRef.current(v));
    setManual("");
  }

  if (!mounted) return null;
  return createPortal((
    <div className="fixed inset-0 z-[60] flex flex-col bg-black" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <div className="flex items-center gap-2 text-sm font-semibold"><Camera className="h-5 w-5" /> {title}</div>
        <div className="flex items-center gap-2">
          {!error && (
            <button onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))} className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 hover:bg-white/25" title="카메라 전환">
              <SwitchCamera className="h-5 w-5" />
            </button>
          )}
          <button onClick={onClose} className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 hover:bg-white/25" title="닫기">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden">
        {error ? (
          <div className="flex h-full items-center justify-center">
            <div className="max-w-xs px-6 text-center">
              <p className="text-sm leading-relaxed text-white/90">{error}</p>
              <button onClick={() => setRetry((n) => n + 1)} className="mt-4 rounded-xl bg-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/30">카메라 다시 시도</button>
            </div>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay playsInline muted
              onLoadedMetadata={() => { videoRef.current?.play().then(() => setReady(true)).catch(() => {}); }}
              onCanPlay={() => { videoRef.current?.play().then(() => setReady(true)).catch(() => {}); }}
              className="absolute inset-0 h-full w-full object-cover"
            />
            <canvas ref={canvasRef} className="hidden" />
            {!ready && (
              <div className="absolute inset-0 flex items-center justify-center px-6">
                <p className="text-center text-sm text-white/80">카메라 여는 중… 권한 요청이 뜨면 <b>허용</b>을 눌러주세요.</p>
              </div>
            )}
            {ready && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="pointer-events-none h-56 w-56 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
            )}
          </>
        )}
        {toast && !pending && (
          <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4">
            <div className={"rounded-full px-4 py-2 text-sm font-semibold " + (toast.ok ? "bg-pastel-mint text-pastel-mintInk" : "bg-pastel-coral text-pastel-coralInk")}>
              {toast.message}
            </div>
          </div>
        )}
        {/* 담기 확인 — 코드가 잡히면 바로 담지 않고 선택하게 한다. 카메라는 켜진 채로 유지. */}
        {pending && !error && (
          <div className="absolute inset-x-0 bottom-4 flex justify-center px-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-soft-lg">
              <p className="text-center text-xs text-muted-foreground">이 물품을 담을까요?</p>
              <p className="mt-1 break-keep text-center text-base font-bold text-foreground">{pending.label}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={cancelPending} className="flex-1 rounded-xl bg-black/[0.06] px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-black/[0.1]">취소</button>
                <button type="button" onClick={confirmPending} className="flex-1 rounded-xl bg-pastel-mint px-4 py-2.5 text-sm font-bold text-pastel-mintInk hover:brightness-95">담기</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 직접 입력 — 카메라가 안 되거나 QR이 없을 때 번호/관리번호로 추가 */}
      <div className="px-4 pb-4 pt-2">
        {onDone && (
          <button
            type="button" onClick={onDone}
            className="mx-auto mb-2 flex w-full max-w-sm items-center justify-center gap-1.5 rounded-xl bg-pastel-mint px-4 py-3 text-sm font-bold text-pastel-mintInk hover:brightness-95"
          >
            <Check className="h-4 w-4" /> 완료 — 대여정보 입력{typeof doneCount === "number" && doneCount > 0 ? ` (${doneCount}건)` : ""}
          </button>
        )}
        <form onSubmit={submitManual} className="mx-auto flex max-w-sm gap-2">
          <input
            value={manual} onChange={(e) => setManual(e.target.value)}
            placeholder="직접 입력: 노트북 연번 또는 관리번호"
            className="flex-1 rounded-xl bg-white/15 px-3 py-2.5 text-sm text-white placeholder:text-white/45 outline-none ring-1 ring-white/20 focus:ring-white/40"
            inputMode="text" autoComplete="off"
          />
          <button type="submit" className="flex items-center gap-1 rounded-xl bg-white/20 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/30"><Plus className="h-4 w-4" /> 추가</button>
        </form>
        <p className="mx-auto mt-2 max-w-sm text-center text-xs text-white/60">{hint || "QR을 사각 틀 안에 비추거나, 번호를 직접 입력해 추가하세요. 연속으로 여러 개 가능."}</p>
      </div>
    </div>
  ), document.body);
}
