// @vitest-environment jsdom
// Behavior tests for the transient toast stack: auto-dismiss timing, the
// hover/focus pause that keeps a toast being read from vanishing, manual
// dismiss removing only the popup (never the underlying work state), action
// navigation, the max-3 stack, and the polite live region. Uses fake timers
// (wrapped in act — the dismiss callbacks set state outside fireEvent).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ToastStack, useToasts } from "./toast-stack";

type PushOptions = Parameters<ReturnType<typeof useToasts>["push"]>[0];

function Harness(props: { options: PushOptions[] }) {
  const controller = useToasts();
  return <>
    <button onClick={() => props.options.forEach(controller.push)}>push</button>
    <ToastStack controller={controller} />
  </>;
}

async function advance(ms: number) { await act(async () => { vi.advanceTimersByTime(ms); }); }

describe("toast stack", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); cleanup(); });

  it("auto-dismisses an informational toast after 6 seconds", async () => {
    render(<Harness options={[{ id: "t1", title: "New guest request" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    expect(screen.getByText("New guest request")).toBeTruthy();
    await advance(5999);
    expect(screen.getByText("New guest request")).toBeTruthy();
    await advance(1);
    expect(screen.queryByText("New guest request")).toBeNull();
  });

  it("keeps a warning toast longer (8 seconds)", async () => {
    render(<Harness options={[{ id: "t1", title: "Approval waiting", tone: "warning" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    await advance(6100);
    expect(screen.getByText("Approval waiting")).toBeTruthy();
    await advance(1900);
    expect(screen.queryByText("Approval waiting")).toBeNull();
  });

  it("pauses the auto-dismiss timer on hover and resumes on leave", async () => {
    render(<Harness options={[{ id: "t1", title: "Read me slowly" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    const card = screen.getByRole("status");
    await advance(3000);
    fireEvent.mouseEnter(card);
    await advance(10000); // paused: the toast survives far past 6s
    expect(screen.getByText("Read me slowly")).toBeTruthy();
    fireEvent.mouseLeave(card);
    await advance(2999); // resumed with its remaining ~3s
    expect(screen.getByText("Read me slowly")).toBeTruthy();
    await advance(1);
    expect(screen.queryByText("Read me slowly")).toBeNull();
  });

  it("pauses the timer on focus too (keyboard users)", async () => {
    render(<Harness options={[{ id: "t1", title: "Focused toast" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    const card = screen.getByRole("status");
    fireEvent.focus(card.querySelector(".toast-dismiss")!);
    await advance(20000);
    expect(screen.getByText("Focused toast")).toBeTruthy();
  });

  it("dismiss button removes only that toast", () => {
    render(<Harness options={[{ id: "t1", title: "First" }, { id: "t2", title: "Second" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss: First" }));
    expect(screen.queryByText("First")).toBeNull();
    expect(screen.getByText("Second")).toBeTruthy();
  });

  it("runs the action and then dismisses the toast", () => {
    const onAction = vi.fn();
    render(<Harness options={[{ id: "t1", title: "New approval", actionLabel: "View request", onAction }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    fireEvent.click(screen.getByRole("button", { name: "View request" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("New approval")).toBeNull();
  });

  it("shows at most 3 toasts and queues the overflow", async () => {
    render(<Harness options={[1, 2, 3, 4, 5].map((n) => ({ id: `t${n}`, title: `Toast ${n}` }))} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    for (let n = 1; n <= 3; n++) expect(screen.getByText(`Toast ${n}`)).toBeTruthy();
    expect(screen.queryByText("Toast 4")).toBeNull();
    // Dismissing one promotes the oldest queued toast (synchronous setState
    // inside fireEvent's act — no waitFor needed, which fake timers break).
    fireEvent.click(screen.getByRole("button", { name: "Dismiss: Toast 1" }));
    expect(screen.getByText("Toast 4")).toBeTruthy();
    expect(screen.queryByText("Toast 5")).toBeNull();
  });

  it("does not push a duplicate toast id", () => {
    render(<Harness options={[{ id: "alert-1", title: "Same event" }]} />);
    const push = screen.getByRole("button", { name: "push" });
    fireEvent.click(push);
    fireEvent.click(push);
    expect(screen.getAllByText("Same event")).toHaveLength(1);
  });

  it("announces politely without stealing focus", () => {
    render(<Harness options={[{ id: "t1", title: "Quiet notice" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    const region = screen.getByLabelText("Notifications");
    expect(region.getAttribute("aria-live")).toBeNull();
    expect(screen.getByRole("status")).toBeTruthy(); // one live owner, rather than nested live regions
  });

  it("keeps a duration-0 toast until manually dismissed", async () => {
    render(<Harness options={[{ id: "t1", title: "Needs attention", duration: 0 }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    await advance(60000);
    expect(screen.getByText("Needs attention")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss: Needs attention" }));
    expect(screen.queryByText("Needs attention")).toBeNull();
  });

  it("promotes queued feedback when a visible toast expires automatically", async () => {
    render(<Harness options={[1, 2, 3, 4].map(n => ({ id: `auto-${n}`, title: `Queued ${n}`, duration: n === 1 ? 1000 : 10000 }))} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    expect(screen.queryByText("Queued 4")).toBeNull();
    await advance(1000);
    expect(screen.queryByText("Queued 1")).toBeNull();
    expect(screen.getByText("Queued 4")).toBeTruthy();
  });

  it("deduplicates a queued event before it is promoted", () => {
    render(<Harness options={[1, 2, 3, 4].map(n => ({ id: `repeat-${n}`, title: `Repeated ${n}` }))} />);
    const push = screen.getByRole("button", { name: "push" });
    fireEvent.click(push); fireEvent.click(push);
    for (const n of [1, 2, 3]) fireEvent.click(screen.getByRole("button", { name: `Dismiss: Repeated ${n}` }));
    expect(screen.getAllByText("Repeated 4")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss: Repeated 4" }));
    expect(screen.queryByText("Repeated 4")).toBeNull();
  });

  it("keeps an error toast 8 seconds like a warning", async () => {
    render(<Harness options={[{ id: "e1", title: "Payment verification failed", tone: "error" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    await advance(7999);
    expect(screen.getByText("Payment verification failed")).toBeTruthy();
    await advance(1);
    expect(screen.queryByText("Payment verification failed")).toBeNull();
  });

  it("exposes error as an alert and routine tones as status", () => {
    render(<Harness options={[{ id: "e1", title: "Payment failed", tone: "error" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    expect(screen.getByRole("alert").textContent).toMatch("Payment failed");
    cleanup();
    render(<Harness options={[{ id: "i1", title: "Quiet notice" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "push" }));
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("centered notification viewport contracts", () => {
  const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

  it("positions the stack centered below the header, under modals", () => {
    const css = read("app/staff-theme.css");
    expect(css).toContain(".toast-stack{position:fixed;top:calc(58px");
    expect(css).toContain("translateX(-50%)");
    expect(css).toContain("z-index:1200"); // above an open booking (1000), which reopens after a request
    expect(css).toContain("width:min(560px");
    expect(css).toContain(".toast-stack .toast-card.error");
    expect(css).toContain("prefers-reduced-motion");
  });

  it("tints every tone card so info stops blending into panels, both themes", () => {
    const css = read("app/staff-theme.css");
    for (const tone of ["info", "success", "warning", "error"]) {
      expect(css).toContain(`.toast-stack .toast-card.${tone}{border-color:`);
      expect(css).toContain(`.theme-light .toast-stack .toast-card.${tone}{border-color:`);
    }
  });

  it("renders the viewport inside the workspace below the header in all shells", () => {
    for (const path of ["components/manager/manager-dashboard-client.tsx", "components/admin/admin-dashboard-client.tsx", "components/owner/owner-dashboard-client.tsx"]) {
      const src = read(path);
      const header = src.indexOf("app-header");
      const stack = src.indexOf("<ToastStack");
      const body = src.indexOf("workspace-body");
      expect(header).toBeGreaterThan(-1);
      expect(stack).toBeGreaterThan(header);
      expect(stack).toBeLessThan(body);
    }
  });

  it("leaves no ad-hoc corner toast in the governance shells", () => {
    for (const path of ["components/admin/admin-dashboard-client.tsx", "components/owner/owner-dashboard-client.tsx"]) {
      expect(read(path)).not.toContain('className="toast"');
    }
  });
});
