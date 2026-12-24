// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useVisibleRefresh } from "./use-visible-refresh";

let hidden = false;
const show = (visible: boolean) => { hidden = !visible; document.dispatchEvent(new Event("visibilitychange")); };
beforeEach(() => { hidden = false; vi.useFakeTimers(); vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

it("pauses in a hidden tab and refreshes once on return", () => {
  const refresh = vi.fn();
  const { unmount } = renderHook(() => useVisibleRefresh(refresh));
  vi.advanceTimersByTime(60_000);
  expect(refresh).toHaveBeenCalledTimes(2);
  show(false);
  vi.advanceTimersByTime(300_000);
  expect(refresh).toHaveBeenCalledTimes(2);
  show(true);
  expect(refresh).toHaveBeenCalledTimes(3);
  unmount();
  show(true);
  vi.advanceTimersByTime(60_000);
  expect(refresh).toHaveBeenCalledTimes(3);
});

it("does nothing while disabled", () => {
  const refresh = vi.fn();
  renderHook(() => useVisibleRefresh(refresh, 30_000, false));
  vi.advanceTimersByTime(60_000);
  show(true);
  expect(refresh).not.toHaveBeenCalled();
});
