'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Overlay';

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (o: { formats: string[] }) => Detector;

const BLOCKED = 'Camera is blocked for this site, so the code can’t be read here. To allow it: tap the lock or ⓘ next to the address, set Camera to Allow, then tap Try again. Or scan with your phone’s camera app, or close this and use the manual way.';
const NO_CAMERA = 'Couldn’t open the camera on this device (no camera found, or another app is using it). Close other camera apps and tap Try again, or close this and use the manual way.';

/**
 * Camera QR scanner in a sheet. Explains why the camera is needed before asking for it (§10.6); when the camera
 * is blocked or missing it says how to allow it, offers Try again, and points to the manual way on the page.
 * Uses BarcodeDetector where the browser has it, else jsQR on video frames. onCode returns an error
 * message to show (and keeps scanning), or null when the code was accepted (the caller closes the sheet).
 */
export function QrScanner({ open, onClose, title, why, onCode }: {
  open: boolean; onClose: () => void; title: string; why: string; onCode: (text: string) => string | null;
}) {
  const [started, setStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false); // the camera itself couldn't open (blocked or missing)
  const [round, setRound] = useState(0); // Try again re-asks for the camera
  const video = useRef<HTMLVideoElement>(null);
  const onCodeRef = useRef(onCode);
  useEffect(() => { onCodeRef.current = onCode; });

  useEffect(() => {
    if (!open || !started) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    let last = '';
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      } catch (e) {
        setError((e as DOMException)?.name === 'NotAllowedError' ? BLOCKED : NO_CAMERA);
        setFailed(true);
        return;
      }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
      const v = video.current!;
      v.srcObject = stream;
      await v.play().catch(() => {});
      const Ctor = (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
      const detector = Ctor ? new Ctor({ formats: ['qr_code'] }) : null;
      const jsqr = detector ? null : (await import('jsqr')).default;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const tick = async () => {
        if (stopped) return;
        let text: string | null = null;
        if (v.readyState >= 2 && v.videoWidth) {
          if (detector) {
            text = (await detector.detect(v).catch(() => []))[0]?.rawValue ?? null;
          } else if (ctx && jsqr) {
            canvas.width = v.videoWidth; canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0);
            text = jsqr(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? null;
          }
        }
        if (text && text !== last) {
          last = text;
          const msg = onCodeRef.current(text);
          setError(msg);
          if (!msg) return;
        }
        raf = requestAnimationFrame(() => void tick());
      };
      raf = requestAnimationFrame(() => void tick());
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open, started, round]);

  const close = () => { setStarted(false); setError(null); setFailed(false); onClose(); };
  const again = () => { setError(null); setFailed(false); setRound((n) => n + 1); };
  return (
    <Sheet open={open} onClose={close} title={title}>
      {!started ? (
        <div className="space-y-4">
          <p className="text-mut">{why} The camera is only used to read the code — nothing is recorded or saved.</p>
          <Button block onClick={() => setStarted(true)}>Open camera</Button>
          <p className="m-0 text-sm text-mut">Your browser will ask for camera permission. If you&apos;d rather not, close this and use the manual way.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-2xl bg-black">
            <video ref={video} aria-label="Camera" playsInline muted className="aspect-square w-full object-cover" />
            <div aria-hidden className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-[#D4FF3A]" />
          </div>
          <p role="status" aria-live="polite" className={error ? 'font-semibold text-ora' : 'text-mut'}>{error ?? 'Point the camera at the QR code.'}</p>
          {failed && (
            <div className="flex gap-2">
              <Button block onClick={again}>Try again</Button>
              <Button block variant="line" onClick={close}>Close</Button>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
}
