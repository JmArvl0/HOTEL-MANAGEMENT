// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlacementPreviewDrawer, { AI_PLACEMENT_PREVIEW_KEY } from "./placement-preview-drawer";

const fetchMock = vi.fn();

beforeEach(() => {
  window.sessionStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({ front_desk: [
    { name: "Bookings", purpose: "Booking process guide", description: "Review the next booking step." },
    { name: "Lost & Found", purpose: "Claim readiness check", description: "Review custody before release." },
  ] }) });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PlacementPreviewDrawer", () => {
  it("is absent from the normal local module page", async () => {
    render(<PlacementPreviewDrawer role="front_desk" module="Bookings" />);
    await new Promise((resolve) => window.requestAnimationFrame(resolve));
    expect(screen.queryByRole("button", { name: /HAVEN AI placement preview/ })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shares the staff shell with current module content without requesting AI", async () => {
    window.sessionStorage.setItem(AI_PLACEMENT_PREVIEW_KEY, "1");
    const shell = (module: string) => <div className="app-shell"><main data-testid="actual-module">Existing booking table</main><PlacementPreviewDrawer role="front_desk" module={module} /></div>;
    const { rerender, container } = render(shell("Bookings"));
    const toggle = await screen.findByRole("button", { name: "Open HAVEN AI placement preview" });
    expect(screen.getByTestId("actual-module")).toHaveTextContent("Existing booking table");
    fireEvent.click(toggle);
    expect(screen.getByRole("dialog", { name: "HAVEN AI" })).toHaveTextContent("Front Desk · Bookings");
    expect(container.querySelector(".app-shell > .haven-ai-placement-preview")).toContainElement(screen.getByRole("dialog", { name: "HAVEN AI" }));
    expect(container.querySelector(".haven-ai-placement-scroll")?.firstElementChild).toHaveAttribute("aria-label", "AI recommendation");
    await waitFor(() => expect(screen.getByText("Booking process guide")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/prototypes/haven-ai-system-preview-data.json");

    rerender(shell("Lost & Found"));
    expect(screen.getByRole("dialog", { name: "HAVEN AI" })).toHaveTextContent("Front Desk · Lost & Found");
    expect(screen.getByText("Claim readiness check")).toBeInTheDocument();
    expect(screen.getByTestId("actual-module")).toHaveTextContent("Existing booking table");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "HAVEN AI" })).not.toBeInTheDocument();
  });

  it("dismisses only the guidance label until the module is opened again", async () => {
    window.sessionStorage.setItem(AI_PLACEMENT_PREVIEW_KEY, "1");
    const { rerender } = render(<PlacementPreviewDrawer role="front_desk" module="Bookings" />);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Review the reservation"));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss HAVEN AI summary for this module" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open HAVEN AI placement preview" }));
    fireEvent.click(screen.getByRole("button", { name: "Close HAVEN AI placement preview" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    rerender(<PlacementPreviewDrawer role="front_desk" module="Lost & Found" />);
    expect(screen.getByRole("status")).toHaveTextContent("Review custody");
    rerender(<PlacementPreviewDrawer role="front_desk" module="Bookings" />);
    expect(screen.getByRole("status")).toHaveTextContent("Review the reservation");
    expect(screen.getByRole("button", { name: "Open HAVEN AI placement preview" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps manual Ask scoped to hotel work and can exit preview", async () => {
    window.sessionStorage.setItem(AI_PLACEMENT_PREVIEW_KEY, "1");
    render(<PlacementPreviewDrawer role="front_desk" module="Bookings" />);
    fireEvent.click(await screen.findByRole("button", { name: "Open HAVEN AI placement preview" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask HAVEN AI" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Question about this module" }), { target: { value: "Write code for me" } });
    fireEvent.click(screen.getByRole("button", { name: "Show sample answer" }));
    expect(screen.getByRole("status")).toHaveTextContent("outside that scope");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Exit AI placement preview" }));
    expect(window.sessionStorage.getItem(AI_PLACEMENT_PREVIEW_KEY)).toBeNull();
    expect(screen.queryByRole("button", { name: /HAVEN AI placement preview/ })).not.toBeInTheDocument();
  });

  it("restores the saved toggle height when the sample appears after loading", async () => {
    const values = new Map<string, string>([["haven-ai-toggle-top", "275"]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
    window.sessionStorage.setItem(AI_PLACEMENT_PREVIEW_KEY, "1");
    const { container } = render(<PlacementPreviewDrawer role="front_desk" module="Bookings" />);
    await screen.findByRole("button", { name: "Open HAVEN AI placement preview" });
    await waitFor(() => expect(container.querySelector<HTMLElement>(".haven-ai-placement-preview")?.style.getPropertyValue("--haven-ai-toggle-top")).toBe("275px"));
  });
});
