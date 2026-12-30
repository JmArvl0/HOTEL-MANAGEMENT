"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { qrTokenFromInput } from "@/lib/qr/input";

type Status = "idle" | "starting" | "scanning" | "reading" | "error";
type Decoder = typeof import("jsqr").default;

function scanFrame(decode: Decoder, ctx: CanvasRenderingContext2D, source: HTMLVideoElement | HTMLImageElement,
  width: number, height: number, crop: boolean, limit: number) {
  const w = crop ? Math.min(width, height) * 0.68 : width;
  const h = crop ? w : height;
  const ratio = Math.min(1, limit / Math.max(w, h));
  const x = Math.round(w * ratio), y = Math.round(h * ratio);
  if (!x || !y) return null;
  if (ctx.canvas.width !== x || ctx.canvas.height !== y) {
    ctx.canvas.width = x;
    ctx.canvas.height = y;
  }
  ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h, 0, 0, x, y);
  return decode(ctx.getImageData(0, 0, x, y).data, x, y, { inversionAttempts: "dontInvert" })?.data;
}

function cameraMessage(reason: unknown) {
  const name = reason && typeof reason === "object" && "name" in reason ? reason.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Camera access is blocked. Allow camera access and try again.";
  if (name === "NotReadableError" || name === "AbortError") return "Camera is busy. Close other camera apps and try again.";
  return "Camera unavailable on this device.";
}

function context() {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Image reader unavailable");
  return ctx;
}

/** Shared by the staff scanner and guest room scanner. A read stops
 * the stream before calling the consumer. Retrying always starts a new read. */
export function useQrCamera({ active, onCode }: { active: boolean; onCode: (token: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const deliver = useRef(onCode);
  const stop = useRef<(() => void) | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { deliver.current = onCode; }, [onCode]);

  const retry = useCallback(() => {
    stop.current?.();
    setError(null);
    setStatus("idle");
    setAttempt(n => n + 1);
  }, []);

  useEffect(() => {
    let disposed = false;
    let stream: MediaStream | undefined;
    let timer = 0;
    const video = videoRef.current;
    const release = () => {
      disposed = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      if (video && video.srcObject === stream) video.srcObject = null;
      document.removeEventListener("visibilitychange", visibility);
      if (stop.current === release) stop.current = null;
    };
    function fail(message: string) {
      if (disposed) return;
      release();
      setError(message);
      setStatus("error");
    }
    function visibility() {
      if (document.hidden) fail("Camera paused. Try again when you’re ready.");
    }
    async function start() {
      // Allow a StrictMode cleanup or dialog dismissal before requesting access.
      await Promise.resolve();
      if (disposed) return;
      setStatus("idle");
      setError(null);
      if (!active || !video) return;
      if (!navigator.mediaDevices?.getUserMedia) return fail("Camera unavailable on this device.");
      setStatus("starting");
      document.addEventListener("visibilitychange", visibility);
      try {
        const feed = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false
        });
        if (disposed) {
          feed.getTracks().forEach(track => track.stop());
          return;
        }
        stream = feed;
        feed.getVideoTracks()[0]?.addEventListener("ended", () => fail("Camera disconnected. Try again."), { once: true });
        video.muted = true;
        video.playsInline = true;
        video.srcObject = feed;
        const [{ default: decode }] = await Promise.all([import("jsqr"), video.play()]);
        if (disposed) return;
        const ctx = context();
        setStatus("scanning");
        let frame = 0;
        const scan = () => {
          if (disposed) return;
          try {
            if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
              // Include the whole view, periodically sampling the centre at
              // higher resolution for small printed codes and distant passes.
              const raw = scanFrame(decode, ctx, video, video.videoWidth, video.videoHeight, ++frame % 3 === 0, 760);
              if (raw?.trim()) {
                release();
                setStatus("idle");
                deliver.current(qrTokenFromInput(raw));
                return;
              }
            }
            timer = window.setTimeout(scan, 120);
          } catch { fail("Couldn’t read the camera. Try a QR image instead."); }
        };
        scan();
      } catch (reason) { fail(cameraMessage(reason)); }
    }
    stop.current = release;
    void start();
    return () => { stop.current?.(); };
  }, [active, attempt]);

  const readFile = useCallback(async (file: File) => {
    stop.current?.();
    if (file.size > 15 * 1024 * 1024 || !/^image\/(png|jpeg|webp|heic|heif|avif)$/i.test(file.type)) {
      setError("Choose a QR photo or screenshot under 15 MB.");
      setStatus("error");
      return;
    }
    setError(null);
    setStatus("reading");
    const url = URL.createObjectURL(file);
    let disposed = false;
    const release = () => {
      disposed = true;
      URL.revokeObjectURL(url);
      if (stop.current === release) stop.current = null;
    };
    stop.current = release;
    try {
      const image = new Image();
      image.src = url;
      const [{ default: decode }] = await Promise.all([import("jsqr"), image.decode()]);
      if (disposed) return;
      const ctx = context();
      const raw = scanFrame(decode, ctx, image, image.naturalWidth, image.naturalHeight, false, 1600)
        || scanFrame(decode, ctx, image, image.naturalWidth, image.naturalHeight, true, 1000);
      if (!raw?.trim()) throw new Error("Unreadable code");
      setStatus("idle");
      deliver.current(qrTokenFromInput(raw));
    } catch {
      if (disposed) return;
      setError("No QR found. Choose a clear photo of the entire code.");
      setStatus("error");
    } finally { if (!disposed) release(); }
  }, []);

  return { videoRef, status, error, retry, readFile };
}
