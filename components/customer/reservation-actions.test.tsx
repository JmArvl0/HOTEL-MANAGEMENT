// @vitest-environment jsdom
// Request-a-Change is one complete modal (dates + HavenSelect room type +
// required reason textarea); a reservation with an unresolved request shows a
// non-action pending state instead of an active button.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReservationActions } from "./reservation-actions";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

// jsdom has no matchMedia; Modal reads it on every render for reduced motion.
if (!window.matchMedia) {
  window.matchMedia = (() => ({
    matches: false,
    media: "",
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => cleanup());

const base = {
  id: "RSV-TEST01",
  status: "confirmed",
  checkIn: "2026-11-10",
  checkOut: "2026-11-12",
  roomType: "Garden Twin",
  openRequest: null,
};

function mockFetch(impl: (url: string, init?: RequestInit) => unknown) {
  const fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) =>
    Promise.resolve({ ok: true, json: () => Promise.resolve(impl(url, init)) })
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

beforeEach(() => {
  vi.stubGlobal("crypto", { randomUUID: () => "11111111-1111-1111-1111-111111111111" });
});

describe("ReservationActions cancellation", () => {
  it("keeps unconfirmed cancellation guidance beside the actions and preserves the reason", async () => {
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") throw new TypeError("Connection lost");
      return Response.json({ data: { eligibility: "none", depositPaid: 0, netPaid: 0, feeAmount: 0, retainedCharges: 0, eligibleAmount: 0 } });
    });
    vi.stubGlobal("fetch", fetch);
    render(<ReservationActions {...base} />);

    fireEvent.click(screen.getByRole("button", { name: "Cancel reservation" }));
    await screen.findByRole("region", { name: "Cancellation and refund" });
    fireEvent.change(screen.getByLabelText("Why are you cancelling?"), { target: { value: "Travel plans changed." } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel reservation" }));

    const review = await screen.findByRole("dialog", { name: "Cancel your stay?" });
    const alert = within(review).getByRole("alert");
    expect(alert.textContent).toContain("We couldn't confirm the cancellation. Check the reservation status before trying again.");
    const continueButton = within(review).getByRole("button", { name: "Cancel reservation" });
    expect(alert.closest(".modal-footer")).toBe(continueButton.closest(".modal-footer"));
    expect(within(review).getByDisplayValue("Travel plans changed.")).toBeTruthy();
    expect(screen.queryByText("Reservation cancelled", { exact: true })).toBeNull();
  });
});

describe("Cancelling rooms booked together", () => {
  const room = (position: number, status = "confirmed") => ({ id: `R${position}`, roomType: "Garden Twin", roomNumber: `30${position}`, position, status });
  const settled = { eligibility: "full", depositPaid: 100, netPaid: 100, feeAmount: 0, retainedCharges: 0, eligibleAmount: 100 };

  it("previews and cancels only the chosen rooms", async () => {
    const fetch = mockFetch((_url, init) => ({ data: init?.method === "POST" ? { eligible_refund: 200 } : settled }));
    render(<ReservationActions {...base} id="R1" group={{ id: "g", rooms: [room(1), room(2), room(3), room(4, "cancelled")] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel one or more rooms" }));
    const dialog = await screen.findByRole("dialog", { name: "Which rooms do you want to cancel?" });
    expect(within(dialog).getAllByRole("checkbox").map(box => (box as HTMLInputElement).checked)).toEqual([true, false, false]);
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /302/ }));
    await within(dialog).findByRole("region", { name: "Cancellation and refund" });
    expect(within(dialog).getByText("1 room stays booked.")).toBeTruthy();
    expect(fetch).toHaveBeenLastCalledWith("/api/account/booking-groups/g/cancel?room=R1&room=R2", expect.anything());
    fireEvent.change(screen.getByLabelText("Why are you cancelling?"), { target: { value: "Fewer guests" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cancel 2 rooms" })); });
    const sent = fetch.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect([sent[0], JSON.parse(sent[1].body)]).toEqual(["/api/account/booking-groups/g/cancel", { reason: "Fewer guests", rooms: ["R1", "R2"] }]);
  });

  it("cancels unpaid rooms only as one booking", async () => {
    mockFetch(() => ({ data: settled }));
    render(<ReservationActions {...base} status="pending" group={{ id: "g", rooms: [room(1, "pending"), room(2, "pending")] }} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel all 2 rooms" }));
    expect(await screen.findByRole("dialog", { name: "Cancel your rooms?" })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("ReservationActions change modal", () => {
  it("asks before the reason is lost, from every way out and on both steps", async () => {
    mockFetch((url) => url.includes("room-options") ? { data: [{ name: "Garden Twin", availableUnits: 2 }] }
      : { data: { total: 9000, currentTotal: 6000, difference: 3000, requiresReview: true } });
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    fireEvent.change(await screen.findByLabelText(/New check-out/), { target: { value: "2026-11-13" } });
    fireEvent.change(screen.getByLabelText(/Reason for change/), { target: { value: "Later flight" } });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByDisplayValue("Later flight")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Review change" })); });
    await screen.findByText("Later flight");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByText("Discard your changes?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes at once when nothing was changed", async () => {
    mockFetch(() => ({ data: [] }));
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens one modal containing dates, room type, and reason", async () => {
    mockFetch((url) =>
      url.includes("room-options")
        ? { data: [{ name: "Garden Twin", availableUnits: 2 }, { name: "Deluxe King", availableUnits: 1 }] }
        : {}
    );
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    expect(await screen.findByText("Choose new dates or another room type. You'll see the new price before anything changes.")).toBeTruthy();
    expect(screen.getByLabelText(/New check-in/)).toBeTruthy();
    expect(screen.getByLabelText(/New check-out/)).toBeTruthy();
    expect(screen.getByRole("group", { name: "Room type" })).toBeTruthy();
    expect(screen.getByLabelText(/Reason for change/)).toBeTruthy();
    // No second modal: exactly one dialog title on screen.
    expect(screen.getAllByText("Change your reservation").length).toBe(1);
  });

  it("uses native date pickers with no dropdown chevron on the date fields", async () => {
    mockFetch(() => ({ data: [] }));
    const { container } = render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    const checkin = await screen.findByLabelText(/New check-in/);
    expect(checkin.getAttribute("type")).toBe("date");
    expect(screen.getByLabelText(/New check-out/).getAttribute("type")).toBe("date");
    // No select/chevron affordance wraps the date inputs.
    expect(container.querySelector(".change-date-input + svg")).toBeNull();
  });

  it("offers room types as choices, not a free-text input", async () => {
    mockFetch((url) =>
      url.includes("room-options")
        ? { data: [{ name: "Garden Twin", availableUnits: 2 }, { name: "Deluxe King", availableUnits: 1 }] }
        : {}
    );
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    // Options load asynchronously; the choices stay disabled until then.
    await screen.findByText("Only room types with availability for your dates are listed.");
    expect((screen.getByRole("radio", { name: /Garden Twin.*Your room type now/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("radio", { name: /Deluxe King.*1 available/ })).toBeTruthy();
  });

  it("shows the new price beside the form while the guest chooses, without sending anything", async () => {
    const fetch = mockFetch((url) => url.includes("room-options") ? { data: [{ name: "Garden Twin", availableUnits: 2 }] }
      : { data: { currentTotal: 9800, total: 14700, difference: 4900, requiresReview: false } });
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    expect(screen.getByText("Change a date or room type to see the new price.")).toBeTruthy();
    fireEvent.change(await screen.findByLabelText(/New check-out/), { target: { value: "2026-11-13" } });
    expect(await screen.findByText("₱14,700")).toBeTruthy();
    expect(screen.getByText("₱4,900 more")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/New check-out/), { target: { value: "2026-11-14" } });
    expect(screen.queryByText("₱14,700")).toBeNull();
    expect(fetch.mock.calls.every(([, init]) => init?.method !== "POST")).toBe(true);
  });

  it("says why the current room type can't take the new dates", async () => {
    mockFetch((url) => url.includes("room-options") ? { notice: "Needs at least 3 nights for these dates.", data: [{ name: "Deluxe King", availableUnits: 1 }] } : {});
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    expect((await screen.findByText(/Needs at least 3 nights/)).textContent).toContain("Garden Twin: Needs at least 3 nights for these dates.");
  });

  it("shows the current stay summary at the top of the modal", async () => {
    mockFetch(() => ({ data: [] }));
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    const summary = await screen.findByText(/Current stay:/);
    expect(summary.textContent).toMatch(/Garden Twin/);
  });

  it("states explicitly when no alternative room types exist for the dates", async () => {
    mockFetch((url) => (url.includes("room-options") ? { data: [] } : {}));
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    expect(await screen.findByText("No alternative room types are available for these dates. You can still change your dates and keep your current room type.")).toBeTruthy();
  });

  it("keeps the current room type selectable so date-only changes stay possible", async () => {
    mockFetch((url) => (url.includes("room-options") ? { data: [{ name: "Ocean Suite", availableUnits: 3 }] } : {}));
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    await screen.findByText("Only room types with availability for your dates are listed.");
    expect(screen.getByRole("radio", { name: /Garden Twin.*Your room type now/ })).toBeTruthy();
  });

  it("requires a reason in the same modal — textarea, no chevron, no second step", async () => {
    mockFetch(() => ({ data: [] }));
    const { container } = render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    const reason = await screen.findByLabelText(/Reason for change/);
    expect(reason.tagName).toBe("TEXTAREA");
    expect(reason.getAttribute("aria-required")).toBe("true");
    expect(container.querySelector("#change-reason + svg")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review change" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    // Still one modal — the reason prompt never leaves this dialog.
    expect(screen.getAllByText("Change your reservation").length).toBe(1);
  });

  const instant = { currentTotal: 9800, total: 14700, difference: 4900, requiresReview: false };
  async function reviewExtraNight() {
    render(<ReservationActions {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Change reservation/ }));
    fireEvent.change(await screen.findByLabelText(/New check-out/), { target: { value: "2026-11-13" } });
    fireEvent.change(screen.getByLabelText(/Reason for change/), { target: { value: "Need an extra night" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Review change" })); });
  }

  it("shows the old and new price first, then sends once with what the guest saw", async () => {
    const posts: string[] = [];
    const response = Promise.withResolvers<Response>();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") { posts.push(String(init.body)); return response.promise; }
      return Response.json(url.includes("room-options") ? { data: [{ name: "Garden Twin", availableUnits: 2 }] } : { data: instant });
    }));
    await reviewExtraNight();
    const dialog = await screen.findByRole("dialog", { name: "Check your change" });
    for (const text of ["₱9,800", "₱14,700", "₱4,900 more", "This change happens as soon as you confirm"]) expect(within(dialog).getByText(text)).toBeTruthy();
    expect(posts).toEqual([]);
    const confirm = within(dialog).getByRole("button", { name: "Confirm change" });
    await act(async () => { fireEvent.click(confirm); fireEvent.click(confirm); });
    await act(async () => { response.resolve(Response.json({ data: { status: "executed", id: "c1", calculatedTotal: 14700 } })); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0])).toEqual({ checkIn: "2026-11-10", checkOut: "2026-11-13", roomType: "Garden Twin", reason: "Need an extra night",
      idempotencyKey: "11111111-1111-1111-1111-111111111111", expectedTotal: 14700, expectedReview: false });
  });

  it("says when the hotel must review, and keeps the choices when going back", async () => {
    mockFetch((url) => url.includes("room-options") ? { data: [] } : { data: { ...instant, requiresReview: true } });
    await reviewExtraNight();
    expect(await screen.findByRole("button", { name: "Send request" })).toBeTruthy();
    expect(screen.getByText(/stays the same until the hotel approves/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByLabelText(/New check-out/) as HTMLInputElement).value).toBe("2026-11-13");
    expect(screen.getByDisplayValue("Need an extra night")).toBeTruthy();
  });

  it("shows the new price again when it moved before the guest confirmed", async () => {
    let quote = instant;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        quote = { ...instant, total: 15000, difference: 5200 };
        return Response.json({ error: "The price or approval for this change was just updated. Check the new details before you confirm.", code: "CHANGE_PREVIEW_MOVED" }, { status: 409 });
      }
      return Response.json(url.includes("room-options") ? { data: [] } : { data: quote });
    }));
    await reviewExtraNight();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Confirm change" })); });
    expect(await screen.findByText("₱15,000")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("was just updated");
    expect(screen.getByRole("button", { name: "Confirm change" })).toBeTruthy();
  });

  it("leaves the open request notice to the reservation page and keeps cancellation available", () => {
    render(
      <ReservationActions
        {...base}
        openRequest={{
          requestedCheckIn: "2026-11-12",
          requestedCheckOut: "2026-11-14",
          requestedRoomType: "Deluxe King",
          reason: "Need an extra night",
        }}
      />
    );
    expect(screen.getByRole("button", { name: /Cancel reservation/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Change reservation$/ })).toBeNull();
    expect(screen.queryByText(/Change request under review/)).toBeNull();
  });
});
