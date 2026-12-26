// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { useVisibleInterval } from "./use-visible-interval";

let hidden = false;

function Poller({ task, enabled = true }: { task: () => void; enabled?: boolean }) {
  useVisibleInterval(task, 30000, enabled);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete (document as unknown as Record<string, unknown>).hidden;
});

describe("useVisibleInterval", () => {
  it("runs on each interval while the page is visible", () => {
    const task = vi.fn();
    render(<Poller task={task} />);
    act(() => { vi.advanceTimersByTime(30000); });
    expect(task).toHaveBeenCalledTimes(1);
    act(() => { vi.advanceTimersByTime(30000); });
    expect(task).toHaveBeenCalledTimes(2);
  });

  it("skips ticks while hidden and refreshes once when the tab is visible again", () => {
    const task = vi.fn();
    render(<Poller task={task} />);
    hidden = true;
    act(() => { vi.advanceTimersByTime(90000); });
    expect(task).not.toHaveBeenCalled();
    hidden = false;
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("does not refresh on becoming visible while still hidden", () => {
    const task = vi.fn();
    render(<Poller task={task} />);
    hidden = true;
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(task).not.toHaveBeenCalled();
  });

  it("calls the latest task after a re-render", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Poller task={first} />);
    rerender(<Poller task={second} />);
    act(() => { vi.advanceTimersByTime(30000); });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("does nothing while disabled and stops when unmounted", () => {
    const task = vi.fn();
    const { unmount } = render(<Poller task={task} enabled={false} />);
    act(() => { vi.advanceTimersByTime(60000); });
    expect(task).not.toHaveBeenCalled();
    unmount();
    const other = vi.fn();
    const second = render(<Poller task={other} />);
    second.unmount();
    act(() => { vi.advanceTimersByTime(60000); });
    expect(other).not.toHaveBeenCalled();
  });
});
