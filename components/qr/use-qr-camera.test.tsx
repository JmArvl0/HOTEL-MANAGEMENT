// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateQrToken, qrDataUrl, roomQrDataUrl } from "@/lib/qr/tokens";
import { useQrCamera } from "./use-qr-camera";

vi.mock("@/lib/supabase", () => ({ supabase: null }));

const width = 480, height = 360;
const originalDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  if (originalDevices) Object.defineProperty(navigator, "mediaDevices", originalDevices);
  else Reflect.deleteProperty(navigator, "mediaDevices");
});

function Reader({ onCode }: { onCode: (code: string) => void }) {
  const { videoRef, status, error, retry } = useQrCamera({ active: true, onCode });
  return <>
    <video ref={videoRef} muted playsInline />
    <output>{error || status}</output>
    <button onClick={retry}>Retry</button>
  </>;
}

// jsdom has no camera or canvas. Feed the real hook and jsQR real PNG pixels
// rendered by the production encoder, scaled down within a larger video frame.
async function frame(dataUrl: string) {
  const png = Buffer.from(dataUrl.split(",")[1], "base64");
  const raw = await sharp(png).resize(232, 232).rotate(7, { background: "white" })
    .extend({ top: 22, bottom: 22, left: 14, right: 14, background: "white" })
    .png().toBuffer();
  const pixels = await sharp({ create: { width, height, channels: 4, background: "#78818a" } })
    .composite([{ input: raw }]).raw().toBuffer();
  return new Uint8ClampedArray(pixels);
}

function camera(pixels = new Uint8ClampedArray(width * height * 4).fill(255)) {
  const track = Object.assign(new EventTarget(), { stop: vi.fn() });
  const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
  const getUserMedia = vi.fn(async () => stream);
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockReturnValue(4);
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(height);
  const drawImage = vi.fn();
  const getImageData = vi.fn(() => ({ data: pixels }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    return { canvas: this, drawImage, getImageData } as unknown as CanvasRenderingContext2D;
  });
  return { drawImage, getImageData, getUserMedia, stream, track };
}

describe("shared QR camera", () => {
  it.each([
    ["Express Pass", qrDataUrl],
    ["linked room placard", roomQrDataUrl],
  ] as const)("reads %s after a blank frame, releasing the camera before delivering once", async (_, encode) => {
    vi.stubEnv("NEXTAUTH_URL", "https://haven.example.invalid");
    const token = generateQrToken();
    const { track, getImageData, drawImage, getUserMedia } = camera(await frame(await encode(token)));
    getImageData.mockReturnValueOnce({ data: new Uint8ClampedArray(width * height * 4).fill(255) });
    const onCode = vi.fn();
    const { container, unmount } = render(<StrictMode><Reader onCode={onCode} /></StrictMode>);
    await waitFor(() => expect(onCode).toHaveBeenCalledWith(token), { timeout: 3000 });
    const video = container.querySelector("video");
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0, width, height, 0, 0, width, height);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(track.stop).toHaveBeenCalledBefore(onCode);
    expect(video?.srcObject).toBeNull();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 160)); });
    expect(onCode).toHaveBeenCalledTimes(1);
    expect(getImageData).toHaveBeenCalledTimes(2);
    unmount();
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["NotReadableError", /camera is busy/i],
    ["NotAllowedError", /camera access is blocked/i],
  ] as const)("offers a clean retry after %s and stops the live stream when closed", async (name, message) => {
    const { getUserMedia, track } = camera();
    getUserMedia.mockRejectedValueOnce(new DOMException("Camera failed", name));
    const onCode = vi.fn();
    const { unmount } = render(<Reader onCode={onCode} />);
    await screen.findByText(message);
    fireEvent.click(screen.getByText("Retry"));
    await screen.findByText("scanning");
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    unmount();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(onCode).not.toHaveBeenCalled();
  });

  it("reads a saved pass locally without requesting a camera and releases the image URL", async () => {
    const token = generateQrToken();
    const dataUrl = await qrDataUrl(token);
    const { getUserMedia } = camera(await frame(dataUrl));
    const revoke = vi.fn();
    vi.stubGlobal("URL", class extends URL {
      static createObjectURL = () => "blob:local-test";
      static revokeObjectURL = revoke;
    });
    vi.stubGlobal("Image", class {
      naturalWidth = width;
      naturalHeight = height;
      decode = async () => {};
    });
    const onCode = vi.fn();
    const { result } = renderHook(() => useQrCamera({ active: false, onCode }));
    const image = new File([Uint8Array.from(Buffer.from(dataUrl.split(",")[1], "base64"))], "pass.png", { type: "image/png" });
    await act(async () => result.current.readFile(image));
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(onCode).toHaveBeenCalledWith(token);
    expect(revoke).toHaveBeenCalledWith("blob:local-test");
  });

  it("stops a stream granted after the scanner has already closed", async () => {
    const { getUserMedia, stream, track, drawImage } = camera();
    let grant!: (feed: typeof stream) => void;
    getUserMedia.mockReturnValueOnce(new Promise(resolve => { grant = resolve; }));
    const { unmount } = render(<Reader onCode={vi.fn()} />);
    await screen.findByText("starting");
    unmount();
    await act(async () => grant(stream));
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(drawImage).not.toHaveBeenCalled();
  });
});
