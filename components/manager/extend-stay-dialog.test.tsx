// @vitest-environment jsdom
// Extend stay dialog: every figure comes from the server preview RPC, submit is
// gated on a valid preview, a refused normal extension (room conflict) offers the
// stay_extension Manager exception handoff, and departure transportation on the
// old checkout date is flagged — never rescheduled. All fetches are stubbed.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { STAY_EXTENSION_HOLD_MESSAGE } from "@/lib/error-messages";
import ExtendStayDialog from "./extend-stay-dialog";

// jsdom ships no matchMedia; Modal reads prefers-reduced-motion on every render.
if (!window.matchMedia) {
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false, media: query, onchange: null,
      addListener: () => {}, removeListener: () => {},
      addEventListener: () => {}, removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

const reservation = { id: "RSV-1045", guest_name: "Ana Cruz", check_out: "2026-09-12", room_number: "302", room_type: "Executive Suite" };

const previewBody = {
  data: { currentCheckOut: "2026-09-12", requestedCheckOut: "2026-09-15", nights: 3, rate: 11600, additionalAmount: 34800, projectedTotal: 58000, balance: 0, roomConflict: false, roomHeld: false, roomNumber: "302", roomType: "Executive Suite" },
};

const routes = {
  preview: (body: unknown = previewBody, ok = true) => ({
    match: (url: string) => url.includes("/extend-preview"),
    respond: () => ({ ok, body }),
  }),
  extend: (body: unknown, ok = true) => ({
    match: (url: string) => url.includes("/extend") && !url.includes("preview"),
    respond: (_url: string, init?: RequestInit) => ({ ok, body, init }),
  }),
  approvals: (body = { data: { id: "MA-9001" } }) => ({
    match: (url: string) => url.includes("/api/manager/approvals"),
    respond: (_url: string, init?: RequestInit) => ({ ok: true, body, init }),
  }),
};

type Route = { match: (url: string) => boolean; respond: (url: string, init?: RequestInit) => { ok: boolean; body: unknown; init?: RequestInit } };

const serve = (list: Route[]) => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const route = list.find((candidate) => candidate.match(url));
    if (!route) throw new Error(`no fetch stub for ${url}`);
    const { ok, body } = route.respond(url, init);
    return { ok, json: async () => body } as unknown as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const pickNights = async (value: number) => {
  fireEvent.change(screen.getByLabelText(/how many more nights/i), { target: { value: String(value) } });
};

const fillReason = () => {
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Guest asked to stay three more nights" } });
};

const review = async () => {
  const button = () => screen.getByRole("button", { name: "Review extension" }) as HTMLButtonElement;
  await waitFor(() => expect(button().disabled).toBe(false));
  fireEvent.click(button());
};

describe("ExtendStayDialog", () => {
  it("renders the current stay from the reservation and previews server-calculated figures", async () => {
    const fetchMock = serve([routes.preview()]);
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={() => {}} />);
    expect(screen.getByText("Sep 12, 2026")).toBeTruthy();
    expect(screen.getByText(/Ana Cruz/)).toBeTruthy();
    await pickNights(3);
    await waitFor(() => expect(screen.getByText(/Room 302 is free until/)).toBeTruthy());
    expect(screen.getByText("3 more nights")).toBeTruthy();
    expect(screen.getByText("₱11,600 each")).toBeTruthy(); // from the server
    expect(fetchMock.mock.calls[0][0]).toContain("/extend-preview?checkOut=2026-09-15");
    // Nights, rate, and totals are the server's numbers repeated back.
    expect(screen.getByText("₱34,800")).toBeTruthy();
    expect(screen.getByText("₱58,000")).toBeTruthy();
  });

  it("keeps submit disabled until the server preview and a reason exist", async () => {
    serve([routes.preview()]);
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={() => {}} />);
    const submit = () => screen.getByRole("button", { name: "Review extension" });
    await pickNights(3);
    expect((submit() as HTMLButtonElement).disabled).toBe(true); // no reason yet
    fillReason();
    await waitFor(() => expect((submit() as HTMLButtonElement).disabled).toBe(false));
  });

  it("submits the normal extension with an idempotency key", async () => {
    const fetchMock = serve([
      routes.preview(),
      routes.extend({ data: { additional_amount: 34800 } }),
    ]);
    const onDone = vi.fn();
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={onDone} />);
    await pickNights(3); fillReason();
    await review();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    await waitFor(() => expect((screen.getByRole("button", { name: /^Extend to/ }) as HTMLButtonElement).disabled ?? true).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: /^Extend to/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const extendCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/extend") && !String(url).includes("preview"));
    const payload = JSON.parse(String(extendCall?.[1]?.body));
    expect(payload).toMatchObject({ checkOut: "2026-09-15", reason: "Guest asked to stay three more nights" });
    expect(payload.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("reuses the original request after losing the response", async () => {
    let firstAttempt = true;
    const fetchMock = serve([
      routes.preview(),
      {
        ...routes.extend({}),
        respond: () => {
          if (firstAttempt) { firstAttempt = false; throw new TypeError("NetworkError"); }
          return { ok: true, body: { data: { additional_amount: 34800 } } };
        },
      },
    ]);
    const onDone = vi.fn();
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={onDone} />);
    await pickNights(3);
    fillReason();
    const submit = () => screen.getByRole("button", { name: "Extend to Sep 15, 2026" });
    await review();
    await waitFor(() => expect((submit() as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(submit());
    expect((await screen.findByRole("alert")).textContent).toMatch(/retry with the same details/i);
    fireEvent.click(submit());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const [first, retry] = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(first[1]?.body).toBe(retry[1]?.body);
  });

  it("shows a hold in the preview and refreshes the same checkout without submitting", async () => {
    let roomHeld = true;
    const fetchMock = serve([{
      ...routes.preview(),
      respond: () => ({ ok: true, body: { data: { ...previewBody.data, roomHeld } } }),
    }]);
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={() => {}} />);
    await pickNights(3);
    fillReason();
    expect((await screen.findByRole("alert")).textContent).toBe(STAY_EXTENSION_HOLD_MESSAGE);
    expect(screen.queryByRole("button", { name: "Extend to Sep 15, 2026" })).toBeNull();

    roomHeld = false;
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await screen.findByText(/Room 302 is free until/);
    expect(screen.queryByRole("alert")).toBeNull();
    await review();
    expect((screen.getByRole("button", { name: "Extend to Sep 15, 2026" }) as HTMLButtonElement).disabled).toBe(false);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/front-desk/reservations/RSV-1045/extend-preview?checkOut=2026-09-15",
      "/api/front-desk/reservations/RSV-1045/extend-preview?checkOut=2026-09-15",
    ]);
  });

  it("replaces stale availability with the hold conflict and preserves the extension details and key", async () => {
    let firstAttempt = true;
    const fetchMock = serve([
      routes.preview(),
      {
        ...routes.extend({}),
        respond: () => {
          if (firstAttempt) {
            firstAttempt = false;
            return { ok: false, body: { code: "ROOM_HELD_FOR_GUEST", error: STAY_EXTENSION_HOLD_MESSAGE, outcome: "rejected" } };
          }
          return { ok: true, body: { data: { additional_amount: 34800 } } };
        },
      },
    ]);
    const onDone = vi.fn();
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={onDone} />);
    await pickNights(3);
    fillReason();
    await screen.findByText(/Room 302 is free until/);
    await review();
    fireEvent.click(screen.getByRole("button", { name: "Extend to Sep 15, 2026" }));
    expect((await screen.findByRole("alert")).textContent).toBe(STAY_EXTENSION_HOLD_MESSAGE);
    expect(screen.queryByText(/Room 302 is free until/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Review exception" })).toBeNull();
    expect(screen.getByDisplayValue("3")).toBeTruthy();
    expect(screen.getByDisplayValue("Guest asked to stay three more nights")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await screen.findByText(/Room 302 is free until/);
    await review();
    fireEvent.click(screen.getByRole("button", { name: "Extend to Sep 15, 2026" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    const [first, retry] = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(retry[1]?.body).toBe(first[1]?.body);
  });

  it("offers the Manager exception handoff when the room is booked on the added nights", async () => {
    const fetchMock = serve([
      routes.preview({ ...previewBody, data: { ...previewBody.data, roomConflict: true } }),
      routes.extend({ code: "EXTENSION_REQUIRES_ROOM_CHANGE", error: "The assigned room conflicts with a future stay. Coordinate a room change or choose another date." }, false),
      routes.approvals(),
    ]);
    const onDone = vi.fn();
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={onDone} />);
    await pickNights(3); fillReason();
    expect(await screen.findByText("Room 302 is booked on these nights")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Extend to/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Review exception" }));
    expect(screen.getByText("₱34,800.00")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/manager/approvals"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByDisplayValue("Guest asked to stay three more nights")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review exception" }));
    fireEvent.click(screen.getByRole("button", { name: "Send to Manager" }));
    await screen.findByText("Sent to the Manager");
    expect(onDone).toHaveBeenCalledTimes(1);
    const approvalCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/api/manager/approvals"));
    const payload = JSON.parse(String(approvalCall?.[1]?.body));
    expect(payload).toMatchObject({ type: "stay_extension", reservationId: "RSV-1045", requestedAction: { requestedCheckOut: "2026-09-15" } });
  });

  it("offers the handoff when the server finds a conflict the preview missed", async () => {
    serve([routes.preview(), routes.extend({ code: "EXTENSION_REQUIRES_ROOM_CHANGE", error: "The assigned room conflicts with a future stay." }, false), routes.approvals()]);
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={() => {}} />);
    await pickNights(3); fillReason();
    await screen.findByText(/Room 302 is free until/);
    await review();
    fireEvent.click(screen.getByRole("button", { name: /^Extend to/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Review exception" }));
    fireEvent.click(screen.getByRole("button", { name: "Send to Manager" }));
    await screen.findByText("Sent to the Manager");
  });

  it("shows a preview error instead of derived figures when the server refuses", async () => {
    serve([routes.preview({ error: "The new checkout must be later than the current checkout." }, false)]);
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={() => {}} />);
    await pickNights(1);
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.queryByText(/Added to the bill/)).toBeNull();
  });

  it("flags departure transportation on the old checkout date without touching it", async () => {
    serve([routes.preview()]);
    const transportation = [{ id: "TR-1", service_type: "hotel_transfer", pickup_date: "2026-09-12", pickup_location: "Hotel", dropoff_location: "Airport" }];
    render(<ExtendStayDialog reservation={reservation} transportation={transportation} onClose={() => {}} onDone={() => {}} />);
    fireEvent.click(screen.getByText(/Ride on Sep 12, 2026 stays booked/));
    expect(screen.getByText(/won't move on its own/i)).toBeTruthy();
    expect(screen.getByText(/Hotel.*Airport/)).toBeTruthy();
  });

  it("quotes the selected day, keeps exact amounts and lets the desk edit before posting", async () => {
    const rates = [{ date: "2026-09-12", rate: 11600 }, { date: "2026-09-13", rate: 12200.75 }, { date: "2026-09-14", rate: 11200 }];
    const fetchMock = serve([routes.preview({ data: { ...previewBody.data, nightlyRates: rates, rate: null, additionalAmount: 35000.75, projectedTotal: 58200.75 } })]);
    render(<ExtendStayDialog reservation={reservation} onClose={() => {}} onDone={() => {}}/>);
    fireEvent.click(screen.getByRole("button", { name: /September 15, 2026/ }));
    expect(screen.getByDisplayValue("3")).toBeTruthy();
    fillReason();
    expect(await screen.findByText("₱35,000.75")).toBeTruthy();
    expect(screen.getByText("₱58,200.75")).toBeTruthy();
    fireEvent.click(screen.getByText("Rate details"));
    expect(screen.getByText("₱12,200.75")).toBeTruthy();
    await review();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByDisplayValue("Guest asked to stay three more nights")).toBeTruthy();
    expect(fetchMock.mock.calls.every(([, init]) => !init?.method)).toBe(true);
  });

  it("asks before abandoning a calendar selection to request late checkout", () => {
    const onLateCheckout = vi.fn();
    render(<ExtendStayDialog reservation={reservation} onLateCheckout={onLateCheckout} onClose={() => {}} onDone={() => {}}/>);
    fireEvent.click(screen.getByRole("button", { name: /September 15, 2026/ }));
    fireEvent.click(screen.getByRole("button", { name: "Late checkout" }));
    expect(onLateCheckout).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByDisplayValue("3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Late checkout" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard and switch" }));
    expect(onLateCheckout).toHaveBeenCalledOnce();
  });
});
