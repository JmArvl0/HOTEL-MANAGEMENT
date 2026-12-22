// @vitest-environment jsdom
import { cleanup, renderHook, act } from "@testing-library/react";
import { afterEach, it, vi, expect } from "vitest";
import { usePulse } from "./use-pulse";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("pauses in hidden tabs and retains the last snapshot after a failed refresh", async () => {
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  const data = { db: {checkedAt:"2026-12-21T10:30:00Z"}, activity:{}, migrations:{} };
  const read = vi.fn().mockResolvedValueOnce(Response.json({data})).mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", read);
  const {result,unmount} = renderHook(() => usePulse(true));
  await act(() => vi.advanceTimersByTimeAsync(61000));
  expect(read).not.toHaveBeenCalled();
  visibility.mockReturnValue(false);
  await act(async () => { expect(await result.current.check()).toBe(true); });
  expect(result.current.snapshot).toEqual(data);
  await act(async () => { expect(await result.current.check(true)).toBe(false); });
  expect(result.current.failed).toBe(true);
  expect(result.current.snapshot).toEqual(data);
  unmount();
  await vi.advanceTimersByTimeAsync(60000);
  expect(read).toHaveBeenCalledTimes(2);
});
