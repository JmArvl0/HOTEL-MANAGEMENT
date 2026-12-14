// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useInitialLoad } from "./use-initial-load";

it("keeps the same request until its loader changes and cancels it on cleanup", () => {
  const signals: AbortSignal[] = [];
  const load = async (signal: AbortSignal) => { signals.push(signal); };
  const { rerender, unmount } = renderHook((loader) => useInitialLoad(loader), { initialProps: load });

  rerender(load);
  expect(signals).toHaveLength(1);
  expect(signals[0].aborted).toBe(false);
  rerender(async (signal) => load(signal));
  expect(signals).toHaveLength(2);
  expect(signals[0].aborted).toBe(true);
  expect(signals[1].aborted).toBe(false);
  unmount();
  expect(signals[1].aborted).toBe(true);
});
