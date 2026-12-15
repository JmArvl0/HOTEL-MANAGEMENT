// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSSE, useVirtualizedList } from "./Performance";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("reopens the event stream when credential mode changes and closes on unmount", () => {
  const streams: { url: string; credentials: boolean; close: ReturnType<typeof vi.fn> }[] = [];
  vi.stubGlobal("EventSource", class {
    close = vi.fn();
    constructor(url: string, options: EventSourceInit) {
      streams.push({ url, credentials: !!options.withCredentials, close: this.close });
    }
  });
  const { rerender, unmount } = renderHook(
    (withCredentials) => useSSE({ url: "/events", withCredentials }),
    { initialProps: false },
  );
  rerender(true);
  expect(streams.map(({ url, credentials }) => [url, credentials])).toEqual([["/events", false], ["/events", true]]);
  expect(streams[0].close).toHaveBeenCalledOnce();
  unmount();
  expect(streams[1].close).toHaveBeenCalledOnce();
});

it("updates the visible items as the list scrolls", () => {
  function List() {
    const { containerRef, onScroll, visibleItems } = useVirtualizedList({
      items: ["A", "B", "C", "D"], itemHeight: 20, containerHeight: 20, overscan: 0,
    });
    return <div role="list" ref={containerRef} onScroll={onScroll}>
      {visibleItems.map(({ item }) => <div role="listitem" key={item}>{item}</div>)}
    </div>;
  }

  render(<List />);
  expect(screen.getByText("A")).toBeTruthy();
  fireEvent.scroll(screen.getByRole("list"), { target: { scrollTop: 40 } });
  expect(screen.queryByText("A")).toBeNull();
  expect(screen.getByText("C")).toBeTruthy();
});
