// @vitest-environment jsdom
// Room exception flow: when the reserved room type has no eligible rooms,
// the alternative room type and physical room selects are populated exclusively from
// the server's eligible-inventory endpoint — never free text. All fetches are stubbed.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import FrontDeskArrivalDialog, { type ArrivalProgress } from "./front-desk-arrival-dialog";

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

const askForm = vi.fn(async () => null);

const detailBody = {
  data: {
    reservation: {
      id: "res-1", guest_name: "Ana Cruz", confirmation_number: "HV-1001", status: "confirmed",
      source: "front_desk", room_type: "Garden Twin", check_in: "2026-09-08", check_out: "2026-09-10",
      identity_status: "verified", deposit_required: 0, deposit: 0, payment_status: "paid", total: 5000,
    },
    invoice: { amount: 5000, paid: 5000, balance: 0 },
  },
};

const reservedRoom = (number: string) => ({ id: `RM-${number}`, number, floor: 1, type: "Garden Twin", roomTypeId: "gt-id" });

const alternatives = [
  { roomTypeId: "dk-id", roomTypeName: "Deluxe King", eligibleRoomCount: 3 },
  { roomTypeId: "os-id", roomTypeName: "Ocean Suite", eligibleRoomCount: 1 },
];

const deluxeRooms = [
  { id: "RM-201", number: "201", floor: 2, type: "Deluxe King", roomTypeId: "dk-id" },
  { id: "RM-205", number: "205", floor: 2, type: "Deluxe King", roomTypeId: "dk-id" },
  { id: "RM-208", number: "208", floor: 2, type: "Deluxe King", roomTypeId: "dk-id" },
];

type Responder = { ok: boolean; body: unknown };
type Route = { match: (url: string) => boolean; respond: (url: string, init?: RequestInit) => Responder };

// URL-routed fetch stub. Routes are matched in order; unmatched URLs fail loudly.
const serve = (routes: Route[]) => {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const route = routes.find((candidate) => candidate.match(url));
    if (!route) throw new Error(`no fetch stub for ${url}`);
    const { ok, body } = route.respond(url, init);
    return { ok, json: async () => body } as unknown as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const jsonResponse = (body: unknown, ok = true) => ({ ok, body });

// Base eligible-rooms response (no roomTypeId/exceptionType query): call-counted so a
// refresh can return different inventory.
const baseRoute = (respond: (call: number) => Responder): Route => {
  let calls = 0;
  return {
    match: (url) => url.includes("/eligible-rooms") && !url.includes("roomTypeId=") && !url.includes("exceptionType="),
    respond: () => respond(++calls),
  };
};

const roomTypeRoute = (responder: Responder): Route => ({
  match: (url) => url.includes("roomTypeId=dk-id"),
  respond: () => responder,
});

// Eligible-rooms fetch for an approved exception (?exceptionType=…) — the callout CTA's target.
const exceptionRoute = (responder: Responder): Route => ({
  match: (url) => url.includes("exceptionType="),
  respond: () => responder,
});

// Latest room_type_exception approval row, already approved and awaiting execution.
const approvedExceptionRow = {
  reservation_id: "res-1", request_type: "room_type_exception", status: "approved",
  execution_status: "awaiting_execution", requested_at: "2026-09-11T09:00:00Z",
  requested_action: { roomType: "Deluxe King" },
};

const standardRoutes = (base: Route, extra: Route[] = [], approvals: Responder = jsonResponse({ data: [] })): Route[] => [
  { match: (url) => url.includes("/api/staff/reservations/res-1"), respond: () => jsonResponse(detailBody) },
  { match: (url) => url.includes("/api/manager/approvals"), respond: (_url, init) => init?.method === "POST" ? jsonResponse({ data: { id: "appr-1" } }) : approvals },
  base,
  ...extra,
];

const renderDialog = (props: { resume?: ArrivalProgress | null; onProgress?: (p: ArrivalProgress) => void } = {}) => render(
  <FrontDeskArrivalDialog reservationId="res-1" guestName="Ana Cruz" askForm={askForm} onClose={() => {}} onCheckedIn={() => {}} {...props} />
);

// Inventory and guest checks now share the split view.
const openSplit = async () => {
  await screen.findByRole("heading", { name: "Garden Twin" });
  await screen.findByRole("group", { name: "Arrival checklist" });
};

describe("FrontDeskArrivalDialog — arrival checklist", () => {
  it("falls back to a labeled local photo and keeps room choices usable when images fail", async () => {
    serve([
      { match: url => url.endsWith("/res-1"), respond: () => jsonResponse({
        data: { ...detailBody.data, reservation: { ...detailBody.data.reservation, photo_urls: ["/managed/garden.webp"] } },
      }) },
      ...standardRoutes(baseRoute(() => jsonResponse({ data: [reservedRoom("101")] }))),
    ]);
    renderDialog();
    const photo = await screen.findByRole("button", { name: "View room type details" });
    fireEvent.error(photo.querySelector("img")!);
    expect(photo.querySelector("img")?.getAttribute("src")).toMatch(/^\/room-samples\//);
    expect(within(photo).getByText("Illustrative photo")).toBeTruthy();
    fireEvent.error(photo.querySelector("img")!);
    expect(screen.queryByRole("button", { name: "View room type details" })).toBeNull();
    expect(screen.getByRole("radio", { name: /Room 101/ })).toBeTruthy();
  });

  it("shows guest checks and rooms together and requires explicit on-site verification", async () => {
    let verified = false;
    const requests = serve([
      { match: url => url.endsWith("/identity"), respond: () => {
        verified = true;
        return jsonResponse({ data: {} });
      } },
      { match: url => url.includes("/readiness"), respond: () => jsonResponse({ data: { checkIn: verified ? [] : ["IDENTITY_REQUIRED"] } }) },
      { match: url => url.endsWith("/res-1"), respond: () => jsonResponse({
        data: { ...detailBody.data, reservation: { ...detailBody.data.reservation, identity_status: verified ? "verified" : "pending" } },
      }) },
      ...standardRoutes(baseRoute(() => jsonResponse({ data: [reservedRoom("101")] }))),
    ]);
    renderDialog();
    const room = await screen.findByRole("radio", { name: /Room 101/ });
    fireEvent.click(room);
    expect(screen.getByText("Registration")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Verify ID" }));
    const sheet = within(screen.getByRole("dialog", { name: "On-site ID check" }));
    expect((sheet.getByRole("button", { name: "Verify ID" }) as HTMLButtonElement).disabled).toBe(true);
    expect(verified).toBe(false);
    fireEvent.click(sheet.getByRole("checkbox"));
    fireEvent.click(sheet.getByRole("button", { name: "Verify ID" }));
    await screen.findByText("Verified in person");
    expect((screen.getByRole("radio", { name: /Room 101/ }) as HTMLInputElement).checked).toBe(true);
    expect(requests.mock.calls.filter(([url]) => String(url).endsWith("/identity"))).toHaveLength(1);
    expect(requests.mock.calls.some(([url]) => String(url).endsWith("/check-in"))).toBe(false);
  });

  it("starts at the missing room when the server has already cleared guest and payment checks", async () => {
    serve([
      { match: url => url.includes("/readiness"), respond: () => jsonResponse({ data: { checkIn: ["ROOM_REQUIRED"] } }) },
      ...standardRoutes(baseRoute(() => jsonResponse({ data: [reservedRoom("101")] }))),
    ]);
    renderDialog();
    expect(await screen.findByRole("heading", { name: "Garden Twin" })).toBeTruthy();
    const checklist = screen.getByRole("group", { name: "Arrival checklist" });
    expect(within(checklist).getByRole("button", { name: /Registration.*checks complete/i }).dataset.status).toBe("done");
    expect(within(checklist).getByRole("button", { name: /Guest folio.*Settled/i }).dataset.status).toBe("done");
  });

  it("opens the folio blocker and pre-fills the existing amount due for staff confirmation", async () => {
    serve([
      { match: url => url.includes("/readiness"), respond: () => jsonResponse({ data: { checkIn: ["BALANCE_DUE", "ROOM_REQUIRED"] } }) },
      { match: url => url === "/api/staff/reservations/res-1", respond: () => jsonResponse({
        data: { ...detailBody.data, invoice: { amount: 5000, paid: 3765.5, balance: "1234.50" } },
      }) },
      ...standardRoutes(baseRoute(() => jsonResponse({ data: [] }))),
    ]);
    renderDialog();
    const collect = await screen.findByRole("button", { name: /Collect.*1,234.50/ });
    fireEvent.click(collect);
    const amount = await screen.findByRole("spinbutton", { name: "Amount (PHP)" });
    expect((amount as HTMLInputElement).value).toBe("1234.50");
  });

  it("shows an unknown folio balance and offers to refresh it", async () => {
    serve([
      { match: url => url.includes("/readiness"), respond: () => jsonResponse({ data: { checkIn: ["FOLIO_REQUIRED"] } }) },
      { match: url => url === "/api/staff/reservations/res-1", respond: () => jsonResponse({
        data: { ...detailBody.data, invoice: { ...detailBody.data.invoice, balance: null } },
      }) },
      ...standardRoutes(baseRoute(() => jsonResponse({ data: [] }))),
    ]);
    renderDialog();
    expect(await screen.findByRole("button", { name: "Refresh folio" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Review & check in" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Collect/ })).toBeNull();
  });
});

// HavenSelect is a button + listbox (not a native select): open the trigger,
// then assert/click options inside the open menu. The trigger's accessible
// name is the stable field label; the menu itself is labeled "<field> options".
const triggerFor = (label: string | RegExp) => screen.getByRole("button", { name: label });
const openHaven = async (label: string | RegExp) => {
  // The split renders guest checks while the eligible inventory is still loading.
  fireEvent.click(await screen.findByRole("button", { name: label }));
  return screen.findByRole("listbox");
};
const chooseHaven = async (label: string | RegExp, option: string | RegExp) => {
  const menu = await openHaven(label);
  fireEvent.click(within(menu).getByRole("option", { name: option }));
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("FrontDeskArrivalDialog — room assignment", () => {
  it("shows the normal radio-card flow and no exception UI when the reserved type has rooms", async () => {
    serve(standardRoutes(baseRoute(() => jsonResponse({ data: [reservedRoom("101"), reservedRoom("104")], reservedRoomTypeId: "gt-id", alternativeRoomTypes: [] }))));
    renderDialog();
    await openSplit();
    const group = await screen.findByRole("radiogroup", { name: "Eligible rooms" });
    expect(within(group).getByText("Room 101")).toBeTruthy();
    expect(screen.queryByText("Alternative room assignment")).toBeNull();
    expect(screen.queryByText(/no eligible rooms of the reserved type/i)).toBeNull();
  });

  it("lists only alternative room types with eligible rooms — never the reserved type", async () => {
    serve(standardRoutes(baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives }))));
    renderDialog();
    await openSplit();
    expect(await screen.findByText(/No eligible rooms of the reserved type Garden Twin are available right now\./i)).toBeTruthy();
    const menu = await openHaven("Target room type");
    expect(within(menu).getByRole("option", { name: "Deluxe King — 3 rooms available" })).toBeTruthy();
    expect(within(menu).getByRole("option", { name: "Ocean Suite — 1 room available" })).toBeTruthy();
    expect(within(menu).queryByRole("option", { name: /Garden Twin/i })).toBeNull();
    expect(within(menu).queryByRole("option", { name: /Executive Suite/i })).toBeNull();
    // Present but disabled until type + room + reason are all chosen.
    expect((screen.getByRole("button", { name: /review request/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("loads only eligible physical rooms of the selected target type", async () => {
    const fetchMock = serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives })),
      [roomTypeRoute(jsonResponse({ data: deluxeRooms, selectedRoomType: { roomTypeId: "dk-id", roomTypeName: "Deluxe King", eligibleRoomCount: 3 } }))]
    ));
    renderDialog();
    await openSplit();
    await chooseHaven("Target room type", "Deluxe King — 3 rooms available");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("roomTypeId=dk-id"))).toBe(true);
    // Physical rooms load async from the server — the trigger renders once they arrive.
    await screen.findByRole("button", { name: "Physical room" });
    const physical = await openHaven("Physical room");
    for (const number of ["201", "205", "208"]) expect(within(physical).getByRole("option", { name: new RegExp(`Room ${number}`) })).toBeTruthy();
    expect(within(physical).queryByRole("option", { name: /Garden Twin/i })).toBeNull();
  });

  it("reviews the estimated charge, preserves the draft through Edit and sends only the server-fed IDs and reason", async () => {
    const fetchMock = serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives })),
      [roomTypeRoute(jsonResponse({ data: deluxeRooms, nightlyRates: [{ night: "2026-09-08", rate: 3000 }, { night: "2026-09-09", rate: 4000 }] }))]
    ));
    renderDialog();
    await openSplit();
    await chooseHaven("Target room type", "Deluxe King — 3 rooms available");
    await screen.findByRole("button", { name: "Physical room" });
    await chooseHaven("Physical room", /Room 205/);
    await chooseHaven("Reason for the change", "Reserved room type unavailable at arrival");
    fireEvent.change(screen.getByLabelText(/Why is the exception required\?/i), { target: { value: "All eligible Garden Twin rooms are currently unavailable." } });
    fireEvent.click(screen.getByRole("button", { name: "Review request" }));
    const review = within(await screen.findByRole("dialog", { name: "Review request" }));
    expect(review.getByText(/Hotel covers ₱2,000.00/)).toBeTruthy();
    expect(review.getByText(/₱3,000.00 – ₱4,000.00 per night/)).toBeTruthy();
    expect(review.getByText(/Deluxe King · Room 205/)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
    fireEvent.click(review.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Review request" }));
    fireEvent.click(screen.getByRole("button", { name: "Send to Manager" }));
    expect(await screen.findByText(/Room-type exception requested/i)).toBeTruthy();
    const post = fetchMock.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === "POST");
    expect(post?.[0]).toBe("/api/manager/approvals");
    const body = JSON.parse(String((post?.[1] as RequestInit).body));
    expect(body.type).toBe("room_type_exception");
    expect(body.reservationId).toBe("res-1");
    expect(body.requestedAction).toEqual({ reasonCode: "hotel_type_unavailable", roomType: "Deluxe King", requestedRoomTypeId: "dk-id", requestedRoomId: "RM-205", requestedRoomNumber: "205", originalRoomTypeId: "gt-id", originalRoomType: "Garden Twin" });
  });

  it.each([true, false])("uses eligible inventory for hotel exceptions when a planned room is ready=%s", async available => {
    const original = reservedRoom("101");
    serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: available ? [original] : [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives })),
      [
        { match: url => url.endsWith("/arrival-rooms"), respond: () => jsonResponse({ data: [{ ...original, readyNow: available }] }) },
        roomTypeRoute(jsonResponse({ data: deluxeRooms, typeRate: 3200 })),
      ]
    ));
    renderDialog();
    await openSplit();
    fireEvent.click(await screen.findByRole("button", { name: "Change room type" }));
    await chooseHaven("Target room type", "Deluxe King — 3 rooms available");
    await screen.findByRole("button", { name: "Physical room" });
    await chooseHaven("Physical room", /Room 205/);
    await chooseHaven("Reason for the change", "Reserved room type unavailable at arrival");
    fireEvent.change(screen.getByLabelText(/Why is the exception required/), { target: { value: "Guest is here." } });
    const review = screen.getByRole("button", { name: "Review request" }) as HTMLButtonElement;
    expect(review.disabled).toBe(available);
    await chooseHaven("Reason for the change", "Guest wants a larger room");
    fireEvent.click(review);
    expect(within(await screen.findByRole("dialog", { name: "Review request" })).getByText(/Guest pays ₱1,400.00/)).toBeTruthy();
  });

  it("shows an explicit empty state and no approval request when no alternative type has rooms", async () => {
    serve(standardRoutes(baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: [] }))));
    renderDialog();
    await openSplit();
    expect(await screen.findByText(/No alternative room types currently have eligible rooms\./i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /review request/i })).toBeNull();
    expect(screen.queryByLabelText("Target room type")).toBeNull();
    expect(screen.getByRole("button", { name: /refresh eligible rooms/i })).toBeTruthy();
  });

  it("refresh reloads both lists and returns the normal flow once the reserved type has rooms", async () => {
    serve(standardRoutes(baseRoute((call) => call === 1
      ? jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives })
      : jsonResponse({ data: [reservedRoom("101")], reservedRoomTypeId: "gt-id", alternativeRoomTypes: [] }))));
    renderDialog();
    await openSplit();
    expect(await screen.findByText("Alternative room assignment")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /refresh eligible rooms/i }));
    const group = await screen.findByRole("radiogroup", { name: "Eligible rooms" });
    expect(within(group).getByText("Room 101")).toBeTruthy();
    expect(screen.queryByText("Alternative room assignment")).toBeNull();
  });

  it("recovers from an inventory change (409) while loading an alternative type's rooms", async () => {
    serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives })),
      [roomTypeRoute(jsonResponse({ error: "Room inventory changed. No eligible rooms remain for that room type." }, false))]
    ));
    renderDialog();
    await openSplit();
    await chooseHaven("Target room type", "Deluxe King — 3 rooms available");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Room inventory changed/i);
    await waitFor(() => expect(triggerFor("Target room type").textContent).toMatch(/Select an available room type/));
  });
});

describe("FrontDeskArrivalDialog — approved exception callout", () => {
  it("presents an approved exception as a prominent status callout with a primary load button", async () => {
    serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives })),
      [],
      jsonResponse({ data: [approvedExceptionRow] })
    ));
    renderDialog();
    await openSplit();
    // Status lives in a role="status" block, the room type is its own element,
    // and the next action is a real accent button — not an inline text link.
    const title = await screen.findByText("Room-type exception approved");
    expect(title.closest('[role="status"]')).toBeTruthy();
    expect(screen.getByText("Deluxe King", { selector: ".arrival-approval-detail b" })).toBeTruthy();
    const cta = screen.getByRole("button", { name: "Load Deluxe King rooms" });
    expect(cta.className).toContain("btn-accent");
  });

  it("loads only the approved type's rooms from the callout CTA and shows the active summary", async () => {
    const fetchMock = serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives })),
      [exceptionRoute(jsonResponse({ data: deluxeRooms, reservedRoomTypeId: "gt-id", alternativeRoomTypes: [], exceptionApproved: true, typeRate: 3200 }))],
      jsonResponse({ data: [approvedExceptionRow] })
    ));
    renderDialog();
    await openSplit();
    fireEvent.click(await screen.findByRole("button", { name: "Load Deluxe King rooms" }));
    // The staff member still chooses the physical room — the CTA only loads the list.
    const group = await screen.findByRole("radiogroup", { name: "Eligible rooms" });
    expect(within(group).getByText("Room 201")).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => decodeURIComponent(String(url)).includes("exceptionType=Deluxe King"))).toBe(true);
    expect(await screen.findByText(/Approved exception active/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /use reserved-type rooms instead/i })).toBeTruthy();
  });

  it("drops exception inventory if the approval expires before room selection", async () => {
    serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: [reservedRoom("104")] })),
      [exceptionRoute(jsonResponse({ data: deluxeRooms, exceptionApproved: false }))],
      jsonResponse({ data: [approvedExceptionRow] })
    ));
    renderDialog();
    await screen.findByRole("radio", { name: /Room 104/ });
    const load = await screen.findByRole("button", { name: "Load Deluxe King rooms" }) as HTMLButtonElement;
    await waitFor(() => expect(load.disabled).toBe(false));
    fireEvent.click(load);
    expect((await screen.findByRole("alert")).textContent).toMatch(/no longer valid/);
    expect(screen.queryByRole("radio", { name: /Room 201/ })).toBeNull();
    expect(await screen.findByRole("radio", { name: /Room 104/ })).toBeTruthy();
  });

  it("keeps the request form for different types only — the approved type is never a duplicate option", async () => {
    serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives })),
      [],
      jsonResponse({ data: [approvedExceptionRow] })
    ));
    renderDialog();
    await openSplit();
    expect(await screen.findByText(/Need a different room type than the approved Deluxe King\?/i)).toBeTruthy();
    const typeMenu = await openHaven("Target room type");
    expect(within(typeMenu).queryByRole("option", { name: /Deluxe King/i })).toBeNull();
    expect(within(typeMenu).getByRole("option", { name: "Ocean Suite — 1 room available" })).toBeTruthy();
  });

  it("hides the request form entirely when the approved type is the only alternative with rooms", async () => {
    serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: [alternatives[0]] })),
      [],
      jsonResponse({ data: [approvedExceptionRow] })
    ));
    renderDialog();
    await openSplit();
    expect(await screen.findByRole("button", { name: "Load Deluxe King rooms" })).toBeTruthy();
    expect(screen.queryByLabelText("Target room type")).toBeNull();
    expect(screen.queryByRole("button", { name: /review request/i })).toBeNull();
    expect(screen.queryByText(/No alternative room types currently have eligible rooms/i)).toBeNull();
  });
});

describe("FrontDeskArrivalDialog — resume across close/reopen", () => {
  it("resumes at the Room step with the saved room selected", async () => {
    serve(standardRoutes(baseRoute(() => jsonResponse({ data: [reservedRoom("101"), reservedRoom("104")], reservedRoomTypeId: "gt-id", alternativeRoomTypes: [] }))));
    renderDialog({ resume: { step: 2, selected: "101", exceptionMode: null } });
    expect(await screen.findByRole("heading", { name: "Garden Twin" })).toBeTruthy();
    expect(screen.getByText("On-site ID")).toBeTruthy();
    const group = await screen.findByRole("radiogroup", { name: "Eligible rooms" });
    const radio = within(group).getByRole("radio", { name: /Room 101/ }) as HTMLInputElement;
    expect(radio.checked).toBe(true);
  });

  it("resumes at the Review step and reports progress", async () => {
    serve(standardRoutes(baseRoute(() => jsonResponse({ data: [reservedRoom("101")], reservedRoomTypeId: "gt-id", alternativeRoomTypes: [] }))));
    const onProgress = vi.fn();
    renderDialog({ resume: { step: 3, selected: "101", exceptionMode: null }, onProgress });
    expect(await screen.findByText("Review and check in")).toBeTruthy();
    expect(await screen.findByText("Room 101", { selector: "dd" })).toBeTruthy();
    await waitFor(() => expect(onProgress).toHaveBeenCalledWith({ step: 3, selected: "101", exceptionMode: null }));
  });

  it("clamps to the Room step when the saved room is no longer eligible", async () => {
    serve(standardRoutes(baseRoute(() => jsonResponse({ data: [reservedRoom("101")], reservedRoomTypeId: "gt-id", alternativeRoomTypes: [] }))));
    renderDialog({ resume: { step: 3, selected: "999", exceptionMode: null } });
    expect(await screen.findByRole("heading", { name: "Garden Twin" })).toBeTruthy();
    expect(screen.queryByText("Review and check in")).toBeNull();
  });

  it("resumes an active exception mode with its room selected", async () => {
    serve(standardRoutes(
      baseRoute(() => jsonResponse({ data: [], reservedRoomTypeId: "gt-id", alternativeRoomTypes: alternatives })),
      [exceptionRoute(jsonResponse({ data: deluxeRooms, reservedRoomTypeId: "gt-id", alternativeRoomTypes: [], exceptionApproved: true }))],
    ));
    renderDialog({ resume: { step: 2, selected: "201", exceptionMode: "Deluxe King" } });
    expect(await screen.findByText(/Approved exception active/i)).toBeTruthy();
    const group = await screen.findByRole("radiogroup", { name: "Eligible rooms" });
    const radio = within(group).getByRole("radio", { name: /Room 201/ }) as HTMLInputElement;
    expect(radio.checked).toBe(true);
  });
});

describe("Front Desk check-in decisions", () => {
  const inventory = baseRoute(() => jsonResponse({ data: [reservedRoom("101"), reservedRoom("104")] }));
  const readiness = (codes: (url: string) => string[]): Route => ({
    match: url => url.includes("/readiness"),
    respond: url => jsonResponse({ data: { checkIn: codes(url) } }),
  });

  it("keeps the cleaning state on a preassigned room and lets staff switch to a ready room", async () => {
    serve([
      readiness(url => url.includes("roomId=104") ? [] : ["ROOM_NOT_READY"]),
      { match: url => url.endsWith("/arrival-rooms"), respond: () => jsonResponse({
        data: [{ ...reservedRoom("101"), readyNow: false, housekeeping: "dirty" }, { ...reservedRoom("104"), readyNow: true }],
      }) },
      { match: url => url.endsWith("/res-1"), respond: () => jsonResponse({
        data: { ...detailBody.data, reservation: { ...detailBody.data.reservation, room_number: "101" } },
      }) },
      ...standardRoutes(inventory),
    ]);
    renderDialog();
    const room = await screen.findByRole("radio", { name: /Room 101.*Assigned room.*Needs cleaning/ });
    expect(screen.getByRole("button", { name: /Awaiting room care/ }).getAttribute("aria-expanded")).toBe("true");
    expect((room as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByRole("radio")[0].getAttribute("value")).toBe("104");
    expect(await screen.findByText(/Complete room preparation.*Choose another room/)).toBeTruthy();
    const review = screen.getByRole("button", { name: "Review & check in" }) as HTMLButtonElement;
    expect(review.disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /Room 104/ }));
    await waitFor(() => expect(review.disabled).toBe(false));
    fireEvent.click(review);
    expect(await screen.findByText("Ready for check-in")).toBeTruthy();
    expect(screen.getByText("Room 104", { selector: "dd" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit room" }));
    expect(await screen.findByRole("heading", { name: "Garden Twin" })).toBeTruthy();
  });

  it("preserves unsaved guest edits between steps and requires explicit discard before closing", async () => {
    let loaded = false;
    serve([
      readiness(() => ["OCCUPANT_REGISTER_REQUIRED"]),
      { match: url => url.endsWith("/res-1"), respond: () => {
        if (loaded) return jsonResponse({}, false);
        loaded = true;
        return jsonResponse({ data: { ...detailBody.data, invoice: null } });
      } },
      { match: url => url.endsWith("/guests"), respond: () => jsonResponse({ data: {
        members: [{ occupantId: "one", role: "primary", name: "Ana Cruz", occupantType: "adult", attendanceStatus: "expected" }],
        declaredCount: 1, capacity: 2, version: 1, status: "confirmed",
      } }) },
      ...standardRoutes(inventory),
    ]);
    const close = vi.fn();
    render(<FrontDeskArrivalDialog reservationId="res-1" guestName="Ana Cruz" askForm={askForm} onClose={close} onCheckedIn={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Registration/ }));
    fireEvent.click(await screen.findByText("Edit staying guests"));
    fireEvent.change(screen.getByLabelText("Occupant name"), { target: { value: "Revised name" } });
    fireEvent.click(screen.getByRole("button", { name: /^Guest folio/ }));
    expect(screen.getByRole("button", { name: /^Guest folio/ }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByText("Refresh folio"));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByText("Review guest edits"));
    expect(screen.getByDisplayValue("Revised name")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Return to edits"));
    expect(screen.getByDisplayValue("Revised name")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    fireEvent.click(screen.getByText("Discard and close"));
    expect(close).toHaveBeenCalledOnce();
  });

  it("keeps a saved receipt after a refresh failure without offering the old amount again", async () => {
    let saved = false;
    serve([
      readiness(() => saved ? [] : ["BALANCE_DUE"]),
      { match: url => url.endsWith("/payment"), respond: () => {
        saved = true;
        return jsonResponse({ data: { receipt: { documentNumber: "RCP-EXAMPLE", snapshot: { balance: 0 } } } });
      } },
      { match: url => url.endsWith("/res-1"), respond: () => saved ? jsonResponse({}, false) : jsonResponse({
        data: { ...detailBody.data, invoice: { amount: 5000, paid: 4900, balance: 100 } },
      }) },
      ...standardRoutes(inventory),
    ]);
    renderDialog();
    fireEvent.click(await screen.findByRole("button", { name: /Collect.*100.00/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Review payment" }));
    fireEvent.click(await screen.findByText("Record ₱100.00 via Cash"));
    expect(await screen.findByText(/Payment recorded.*refresh the balance/i)).toBeTruthy();
    expect(screen.getByText("RCP-EXAMPLE")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("button", { name: "Refresh folio" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Collect/ })).toBeNull();
  });

  it("shows a review blocker and submits only after a clear assessment and explicit confirmation", async () => {
    let allowed = false;
    const requests = serve([
      readiness(url => !url.includes("roomId") ? ["ROOM_REQUIRED"] : allowed ? [] : ["EARLY_APPROVAL_REQUIRED"]),
      { match: url => url.endsWith("/check-in"), respond: () => jsonResponse({ data: {} }) },
      ...standardRoutes(inventory),
    ]);
    renderDialog();
    fireEvent.click(await screen.findByRole("radio", { name: /Room 104/ }));
    const review = screen.getByRole("button", { name: "Review & check in" }) as HTMLButtonElement;
    await waitFor(() => expect(review.disabled).toBe(false));
    fireEvent.click(review);
    expect(await screen.findByText(/Wait for the arrival time/)).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "Confirm check-in" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    allowed = true;
    fireEvent.click(screen.getByRole("button", { name: "Refresh readiness" }));
    await screen.findByText("Ready for check-in");
    const submitted = () => requests.mock.calls.filter(([url]) => String(url).endsWith("/check-in"));
    expect(submitted()).toHaveLength(0);
    fireEvent.click(confirm);
    await waitFor(() => expect(submitted()).toHaveLength(1));
    expect(JSON.parse(String(submitted()[0][1]?.body))).toEqual({ reservationId: "res-1", room: "104" });
  });
});
