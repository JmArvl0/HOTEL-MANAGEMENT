// @vitest-environment jsdom
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, act, waitFor, within } from "@testing-library/react";
import WalkInDialog from "./walk-in-dialog";

// jsdom has no matchMedia; Modal reads it on every render for reduced motion.
beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({ matches: false, media: query, onchange: null,
         addListener: () => {}, removeListener: () => {},
         addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as MediaQueryList;
  }
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function renderDialog(onClose = vi.fn()) {
  render(<WalkInDialog hotelToday="2026-09-07" onClose={onClose} onCreated={vi.fn()} />);
  return onClose;
}

describe("WalkInDialog on the shared Modal", () => {
  it("renders a dialog with an accessible name from the title", async () => {
    renderDialog();
    await act(async () => {});
    expect(screen.getByRole("dialog", { name: "Walk-in reservation" })).toBeTruthy();
  });

  it("offers explicit profile selection or entry for a new guest", async () => {
    renderDialog();
    await act(async () => {});
    expect(screen.getByRole("heading", { name: "Guest" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Stay & room" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    expect((screen.getByRole("button", { name: "Review reservation" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Enter a new guest" }));

    fireEvent.change(screen.getByLabelText(/Guest full name/), { target: { value: "Maria Santos" } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "maria@example.com" } });
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "+63 917 123 4567" } });
    expect(screen.getByLabelText("Check-in")).toBeTruthy();
  });

  it("warns about a stay rule but lets staff continue", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("calendar=1") ? Response.json({ data: { hotelToday: "2026-09-07" } })
      : Response.json({ data: [{ id: "r1", name: "Deluxe Twin", beds: "Twin", maxGuests: 2, nights: 1, availableUnits: 1, subtotal: 4000, stayBlock: { reason: "STAY_MIN_NIGHTS", minimum: 2 } }] })));
    render(<WalkInDialog hotelToday="2026-09-07" initialSource="Phone" initialGuest={{ id: "g1", name: "Maria Santos", email: "maria@example.com", phone: "+639171234567" }} onClose={vi.fn()} onCreated={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Check-in"), { target: { value: "2026-09-08" } });
    fireEvent.click(await screen.findByRole("radio", { name: /Deluxe Twin.*Needs at least 2 nights/ }));
    expect(screen.getByText("This stay is outside a stay rule.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review reservation" }));
    expect((screen.getByRole("button", { name: "Create reservation" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("loads availability for a saved guest and recovers a committed phone booking without re-posting", async () => {
    const onCreated = vi.fn();
    const fetchCalls = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("calendar=1")) return Response.json({ data: { hotelToday: "2026-09-07" } });
      if (url.includes("availability")) return Response.json({ data: [{ id: "r1", name: "Deluxe Twin", beds: "Twin", maxGuests: 2, nights: 1, availableUnits: 1, subtotal: 4000 }] });
      if (init?.method === "POST") throw new Error("The network dropped after commit");
      return Response.json({ data: { reservation_id: "rsv1", confirmation_number: "HVN-1001", total: 4000 } });
    });
    vi.stubGlobal("fetch", fetchCalls);
    render(<WalkInDialog hotelToday="2026-09-07" initialSource="Phone" initialGuest={{ id: "g1", name: "Maria Santos", email: "maria@example.com", phone: "+639171234567" }} onClose={vi.fn()} onCreated={onCreated} />);
    expect(screen.queryByLabelText("Guest full name")).toBeNull();
    fireEvent.change(screen.getByLabelText("Check-in"), { target: { value: "2026-09-08" } });
    fireEvent.click(await screen.findByRole("radio", { name: /Deluxe Twin/ }));
    fireEvent.click(screen.getByRole("button", { name: "Review reservation" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit guest" }));
    expect(screen.getByRole("heading", { name: "Guest" })).toBeTruthy();
    expect((screen.getByRole("radio", { name: /Deluxe Twin/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Review reservation" }));
    fireEvent.click(screen.getByRole("button", { name: "Create reservation" }));
    fireEvent.click(await screen.findByRole("button", { name: "Check booking status" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: "rsv1", source: "Phone" })));
    const writes = fetchCalls.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(writes).toHaveLength(1);
    const payload = JSON.parse(String(writes[0][1]?.body));
    expect(payload).toMatchObject({ guestId: "g1", source: "Phone", quotedTotal: 4000 });
    expect(fetchCalls.mock.calls.some(([url]) => url.endsWith(payload.idempotencyKey))).toBe(true);
  });

  it("closes on Escape through the shared modal's key handler", async () => {
    const onClose = renderDialog();
    await act(async () => {});
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("Booking sheet", () => {
  const booked = { reservation_id: "RS-1", confirmation_number: "HVN-1", guest_name: "Sample guest", total: 11500 };
  const saved = { id: "G-1", name: "Sample guest", email: "guest@example.invalid", phone: "+639170000000" };
  function setup(respond: (init?: RequestInit) => Response | Promise<Response>, phone: string | null = saved.phone) {
    const onCreated = vi.fn();
    const onClose = vi.fn();
    let quotes = 0;
    const request = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("calendar=1")) return Response.json({ data: { hotelToday: "2026-12-20" } });
      if (url.includes("availability")) {
        quotes++;
        return Response.json({ data: [{ id: "R-1", name: "Garden Twin", beds: "Twin beds",
          availableUnits: 2, maxGuests: 3, nights: 2, nightlyRate: 5500, photos: ["/garden.webp", "/twin.webp"],
          rateVaries: true, subtotal: quotes === 1 ? 11500 : 12000 }] });
      }
      return respond(init);
    });
    vi.stubGlobal("fetch", request);
    render(<WalkInDialog hotelToday="2026-12-20" initialGuest={{ ...saved, phone }} onCreated={onCreated} onClose={onClose} />);
    return { request, onCreated, onClose };
  }

  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  async function review() {
    fireEvent.change(screen.getByLabelText("Checkout"), { target: { value: "2026-12-22" } });
    fireEvent.click(await screen.findByRole("radio", { name: /Garden Twin/ }));
    click("Review reservation");
  }

  it("clears a stay-only phone when the selected guest changes and keeps the selected room", async () => {
    setup(() => Response.json({ data: booked }));
    fireEvent.click(await screen.findByRole("radio", { name: /Garden Twin/ }));
    fireEvent.change(screen.getByLabelText("Phone for this stay"), { target: { value: "09171234567" } });
    click("Change guest");
    click("Enter a new guest");
    expect((screen.getByLabelText("Phone for this stay") as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("radio", { name: /Garden Twin/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("limits stay dates against the hotel day and marks dates outside booking policy", () => {
    setup(() => Response.json({ data: booked }));
    click("Phone");
    const arrival = screen.getByLabelText("Check-in") as HTMLInputElement;
    const departure = screen.getByLabelText("Checkout") as HTMLInputElement;
    expect(arrival.min).toBe("2026-12-20");
    expect(arrival.max).toBe("2028-12-19");
    fireEvent.change(arrival, { target: { value: "2028-12-20" } });
    expect(screen.getByRole("alert").textContent).toMatch(/730 days/);
    fireEvent.change(arrival, { target: { value: "2027-12-20" } });
    expect(departure.max).toBe("2028-12-19");
    fireEvent.change(departure, { target: { value: "2028-12-20" } });
    expect(screen.getByRole("alert").textContent).toMatch(/365 nights/);
  });

  it("retains the reviewed quote when only guest details are edited", async () => {
    const { request } = setup(() => Response.json({ data: booked }));
    await review();
    vi.useFakeTimers();
    try {
      click("Edit guest");
      click("Change guest");
      click("Enter a new guest");
      await act(async () => { await vi.advanceTimersByTimeAsync(300); });
      expect(request.mock.calls.filter(([url]) => url.includes("availability?checkIn"))).toHaveLength(1);
      expect(screen.getAllByText(/11,500/)).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("browses room details by keyboard without changing the room choice", async () => {
    setup(() => Response.json({ data: booked }));
    const preview = await screen.findByRole("button", { name: "Garden Twin details" });
    preview.focus();
    fireEvent.click(preview);
    const details = within(screen.getByRole("dialog", { name: "Garden Twin" }));
    const next = details.getByRole("button", { name: "Next photo" });
    fireEvent.keyDown(next, { key: "ArrowRight" });
    expect(details.getByRole("img", { name: /Garden Twin.*2 of 2/ })).toBeTruthy();
    fireEvent.keyDown(next, { key: "ArrowLeft" });
    expect(details.getByRole("img", { name: /Garden Twin.*1 of 2/ })).toBeTruthy();
    click("Back to rooms");
    expect(document.activeElement).toBe(preview);
    expect((screen.getByRole("radio", { name: /Garden Twin/ }) as HTMLInputElement).checked).toBe(false);
  });

  it("shows the specific invalid field and keeps the draft when the country picker closes", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("calendar=1") ? Response.json({ data: { hotelToday: "2026-09-07" } })
      : Response.json({ data: [{ id: "r1", name: "Twin", beds: "Twin", maxGuests: 2, nights: 1, availableUnits: 1, subtotal: 4000 }] })));
    renderDialog();
    click("Enter a new guest");
    fireEvent.click(await screen.findByRole("radio", { name: /Twin/ }));
    fireEvent.change(screen.getByLabelText("Guest full name"), { target: { value: "Sample guest" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "guest@example.invalid" } });
    const phone = screen.getByLabelText("Phone");
    fireEvent.change(phone, { target: { value: "123" } });
    click("Review reservation");
    expect(phone.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Check the number and country code.")).toBeTruthy();
    expect(screen.queryByText(/Enter a valid email/)).toBeNull();
    const contact = phone.closest<HTMLElement>(".mobile-number-field")!;
    fireEvent.click(within(contact).getByRole("button", { name: /Country calling code/ }));
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Escape" });
    expect(screen.queryByRole("searchbox")).toBeNull();
    fireEvent.change(phone, { target: { value: "09170000000" } });
    expect(phone.hasAttribute("aria-invalid")).toBe(false);
    click("Review reservation");
    click("Back");
    expect((screen.getByLabelText("Phone") as HTMLInputElement).value).toBe("9170000000");
  });

  it("keeps a canonical stay-only phone, date, party and quote through review, then creates once", async () => {
    const { request, onCreated } = setup(() => Response.json({ data: booked }), null);
    fireEvent.change(screen.getByLabelText("Phone for this stay"), { target: { value: "09170000000" } });
    await review();
    expect(screen.getByText(/Dec 20.*22, 2026/)).toBeTruthy();
    expect(screen.getByText(/2 nights · 1 guest/)).toBeTruthy();
    expect(screen.getAllByText(/11,500/)).toHaveLength(1);
    click("Edit stay");
    click("Add a guest");
    expect((screen.getByRole("button", { name: "Review reservation" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(await screen.findByRole("radio", { name: /Garden Twin/ }));
    expect(screen.getByText(/From .*5,500/)).toBeTruthy();
    click("Review reservation");
    expect(screen.getByText(/2 nights · 2 guests/)).toBeTruthy();
    click("Create & continue to check-in");
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    const writes = request.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0][1]?.body))).toMatchObject({ guestId: "G-1", phone: "", stayPhone: "+639170000000",
      source: "Walk-In", guests: 2, quotedTotal: 12000 });
  });

  it.each(["BOOKING_QUOTE_CHANGED", "ROOM_TYPE_UNAVAILABLE"])("requires a new room selection after %s", async code => {
    const { onCreated } = setup(() => Response.json({ code, error: "Review the new quote." }, { status: 409 }));
    await review();
    click("Create & continue to check-in");
    const alert = await screen.findByRole("alert");
    expect((await screen.findByRole("radio", { name: /Garden Twin/ }) as HTMLInputElement).checked).toBe(false);
    if (code === "BOOKING_QUOTE_CHANGED") {
      expect(alert.textContent).toMatch(/Garden Twin.*11,500.*12,000.*select a room type again/i);
      fireEvent.change(screen.getByLabelText("Checkout"), { target: { value: "2026-12-23" } });
      expect(screen.queryByText(/11,500/)).toBeNull();
    } else {
      expect(alert.textContent).not.toMatch(/rate changed/i);
      expect(screen.getByText(/12,000/)).toBeTruthy();
    }
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("keeps status checks read-only and reuses the original key on an explicit retry", async () => {
    const writes: string[] = [];
    const { onCreated } = setup(init => {
      if (init?.method !== "POST") return Response.json({ data: null });
      writes.push(JSON.parse(String(init.body)).idempotencyKey);
      return writes.length === 1 ? Response.json({ outcome: "unknown" }, { status: 503 }) : Response.json({ data: booked });
    });
    await review();
    click("Create & continue to check-in");
    fireEvent.click(await screen.findByRole("button", { name: "Check booking status" }));
    await screen.findByText(/No saved booking was found/);
    expect(writes).toHaveLength(1);
    expect(onCreated).not.toHaveBeenCalled();
    click("Create & continue to check-in");
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(writes).toEqual([writes[0], writes[0]]);
  });
});
