// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ReservationCorrection from "./reservation-correction";
import type { Folio } from "@/lib/folios";

const sample: Folio = {
  id: "i-2", reservationId: "r-2", room: "602", guest: "Maya Reyes", when: "today",
  stay: { status: "checked_in", checkIn: "2026-12-17", checkOut: "2026-12-21" },
  booking: 9000, closed: false, overstay: false, missed: false, released: 0, nights: [],
  charges: [{ id: "a", name: "Tea", amount: 100, removed: 0 }, { id: "b", name: "Meal", amount: 750, removed: 200 }],
  total: 9650, paid: 9000, due: 650, credit: 0,
  fixes: [{ id: "f", kind: "reversal", amount: -200, chargeId: "b", at: "2026-12-20T11:10:00Z", reason: "Missing dessert" }],
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup(owner: boolean, assigned: boolean, limit: number | null, chargeId = "b") {
  const onSaved = vi.fn();
  const posted: { route: string; request: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (route: string, options: RequestInit) => {
    if (options.method === "POST") {
      posted.push({ route, request: JSON.parse(String(options.body)) });
      return Response.json({ data: { folioBalance: 100, folioCredit: 0 } });
    }
    expect(route).toBe("/api/staff/reservations/r-2?view=correction");
    return Response.json({ data: { folio: sample, canAdjust: assigned, limit } });
  }));
  render(<ReservationCorrection reservationId="r-2" chargeId={chargeId} owner={owner} onSaved={onSaved} onClose={vi.fn()} />);
  return { posted, onSaved };
}

it("reverses only the selected charge remainder after review and refreshes the linked stay", async () => {
  const { posted, onSaved } = setup(true, true, null);
  expect(await screen.findByDisplayValue("550")).toBeTruthy();
  expect(screen.getByText("₱100.00")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Wrong room" } });
  fireEvent.click(screen.getByRole("button", { name: "Review correction" }));
  expect(posted).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
  expect(posted[0]).toMatchObject({ route: "/api/accounting/charges/b/reverse", request: { amount: 550, reason: "Wrong room" } });
});

it("reads the assigned Manager's real limit even when it differs from the default", async () => {
  setup(false, true, 240);
  expect((await screen.findByRole("alert")).textContent).toContain("₱240 limit");
});
it.each([[false, 5000], [true, null]] as const)("retains view-only access without a verified assignment and limit (%s, %s)", async (assigned, limit) => {
  setup(false, assigned, limit);
  await screen.findByText("Folio total");
  expect(screen.queryByLabelText("Amount")).toBeNull();
  expect(screen.queryByRole("button", { name: "Correct this folio" })).toBeNull();
});
it("never silently substitutes another charge if the selected line is missing", async () => {
  setup(true, true, null, "deleted");
  await screen.findByText("The selected charge is no longer reversible.");
  expect(screen.queryByLabelText("Amount")).toBeNull();
});
