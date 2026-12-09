"use client";

import * as React from "react";
import jsQR from "jsqr";
import { X, Camera, SwitchCamera } from "lucide-react";

type ScanResult = { ok: boolean; message: string };

interface BarcodeDetectorLike {
  detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]>;
}

/**
 * 카메라로 QR 을 연속 스캔하는 오버레이.
 * - 안드로이드/크롬: 네이티브 BarcodeDetector(고속). 그 외: jsQR 폴백.
 * - onScan 은 인식값을 받아 {ok,message} 를 돌려주고, 그 메시지를 잠깐 표시한다.
 * - 같은 코드 연속 인식은 1.5초간 무시(중복 방지).
 */
export function CameraScanner({
  onScan, onClose, title = "QR 스캔", hint,
}: { onScan: (value: string) => ScanResult; onClose: () => void; title?: string; hint?: string }) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const rafRef = React.useRef<number | null>(null);
  const lastRef = React.useRef<{ code: string; t: number }>({ code: "", t: 0 });
  const [facing, setFacing] = React.useState<"environment" | "user">("environment");
  const [error, setError] = React.useState("");
  const [toast, setToast] = React.useState<ScanResult | null>(null);
  const toastTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const handle = React.useCallback((code: string) => {
    const now = Date.now();
    if (code === lastRef.current.code && now - lastRef.current.t < 1500) return;
    lastRef.current = { code, t: now };
    const r = onScan(code);
    setToast(r);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  }, [onScan]);

  React.useEffect(() => {
    let cancelled = false;
    const video = videoRef.current;
    const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
    const detector: BarcodeDetectorLike | null = BD ? new BD({ formats: ["qr_code"] }) : null;

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (video) { video.srcObject = stream; await video.play().catch(() => {}); }
        loop();
      } catch {
        setError("카메라를 열 수 없습니다. 브라우저 카메라 권한을 허용했는지 확인하세요(HTTPS 필요).");
      }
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
  }, [facing, handle]);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/90" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <div className="flex items-center gap-2 text-sm font-semibold"><Camera className="h-5 w-5" /> {title}</div>
        <div className="flex items-center gap-2">
          <button onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))} className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 hover:bg-white/25" title="카메라 전환">
            <SwitchCamera className="h-5 w-5" />
          </button>
          <button onClick={onClose} className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 hover:bg-white/25" title="닫기">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        {error ? (
          <p className="max-w-xs px-6 text-center text-sm text-white/90">{error}</p>
        ) : (
          <>
            <video ref={videoRef} playsInline muted className="max-h-full max-w-full object-contain" />
            <canvas ref={canvasRef} className="hidden" />
            {/* 조준 프레임 */}
            <div className="pointer-events-none absolute h-56 w-56 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </>
        )}
        {toast && (
          <div className={"absolute bottom-24 rounded-full px-4 py-2 text-sm font-semibold " + (toast.ok ? "bg-pastel-mint text-pastel-mintInk" : "bg-pastel-coral text-pastel-coralInk")}>
            {toast.message}
          </div>
        )}
      </div>

      <div className="px-4 py-4 text-center text-xs text-white/70">
        {hint || "QR을 사각 틀 안에 비추세요. 연속으로 여러 개 스캔할 수 있습니다."}
      </div>
    </div>
  );
}
