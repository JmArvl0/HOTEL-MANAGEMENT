// @vitest-environment jsdom
// Haven Services: nothing reaches guests before review, and an unread value never looks like zero.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import RequestTypesPanel from "./request-types-panel";
import type { GuestServicesSnapshot } from "@/lib/guest-services";

vi.mock("@/lib/notification-sound", () => ({ playNotificationTone: vi.fn() }));
if (!window.matchMedia) Object.assign(window, { matchMedia: (query: string) => ({ matches: false, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) });

const service = (id: string, label: string, asked: number | null, extra = {}) => ({ id, value: label.toLowerCase().replace(/ /g, "_"), label, department: "housekeeping" as const,
  active: true, sort_order: Number(id.slice(1)), inventory_item_id: null, pre_arrival_requestable: false, asked, ...extra });
let version = 0;
const snapshot = (extra: Partial<GuestServicesSnapshot> = {}): GuestServicesSnapshot => ({ version: `v${++version}`, canConfigureBooking: true, alwaysAtBooking: ["Early check-in"],
  stock: [{ id: "TOWEL", name: "Bath towel", quantity: 40 }, { id: "CRIB", name: "Crib", quantity: 0 }],
  services: [service("s1", "Extra towels", 4, { inventory_item_id: "TOWEL", pre_arrival_requestable: true }), service("s2", "Baby crib", 1, { inventory_item_id: "CRIB", pre_arrival_requestable: true }),
    service("s3", "Late check out", 9, { department: "front_desk" }), service("s4", "Shoe shine", 0, { active: false })], ...extra });
function serve(data: GuestServicesSnapshot | null, put: () => Response = () => Response.json({ data: { undeleted: 0 } })) {
  const fetcher = vi.fn(async (_url: string, init?: RequestInit) => init?.method === "PUT" ? put() : data ? Response.json({ data }) : Response.json({ error: "x" }, { status: 503 }));
  vi.stubGlobal("fetch", fetcher); return fetcher;
}
const show = async () => { render(<RequestTypesPanel />); await screen.findByText("Guest order"); };
const names = () => [...document.querySelectorAll(".hs-row strong")].map(item => item.textContent);
const open = (name: string) => { fireEvent.click(within(screen.getByRole("region", { name: "Guest order" })).getByRole("button", { name: new RegExp(name) })); return within(screen.getByRole("dialog")); };
const sent = (fetcher: ReturnType<typeof serve>) => JSON.parse(String(fetcher.mock.calls.find(call => call[1]?.method === "PUT")?.[1]?.body));

beforeEach(() => { version += 100; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Haven Services", { timeout: 20_000 }, () => {
  it("lists the guest order, demand and what is out of stock", async () => {
    serve(snapshot()); await show();
    expect(names()).toEqual(["Extra towels", "Baby crib", "Late check out", "Shoe shine"]);
    expect(within(screen.getByRole("region", { name: "Offered now" })).getByText("At booking").nextSibling?.textContent).toBe("2");
    expect(within(screen.getByRole("region", { name: "Review first" })).getByRole("button", { name: /Baby crib is out of stock/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Hidden/ }));
    expect(names()).toEqual(["Shoe shine"]);
  });

  it("sends nothing until the changes are reviewed, then publishes the whole list", async () => {
    const fetcher = serve(snapshot()); await show();
    fireEvent.click(screen.getByRole("button", { name: "Put most asked first" }));
    expect(names().slice(0, 3)).toEqual(["Late check out", "Extra towels", "Baby crib"]);
    const dialog = open("Extra towels");
    fireEvent.change(dialog.getByLabelText("Name guests see"), { target: { value: "Bath towels" } });
    fireEvent.click(dialog.getByRole("button", { name: "Done" }));
    expect(screen.getByText("2 changes not published")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review and publish" }));
    const review = within(await screen.findByRole("dialog", { name: "Review 2 changes" }));
    expect(review.getByText("Name guests see")).toBeTruthy();
    expect(fetcher.mock.calls.filter(call => call[1]?.method === "PUT")).toHaveLength(0);
    fireEvent.click(review.getByRole("button", { name: "Publish to guests" }));
    await screen.findByText("Published. Guests see the new list.");
    expect(sent(fetcher)).toMatchObject({ deleted: [], services: [{ id: "s3" }, { id: "s1", label: "Bath towels" }, { id: "s2" }, { id: "s4", active: false }] });
  });

  it("keeps the last service offered, and drops a new one that was never named", async () => {
    serve(snapshot({ services: [service("s1", "Extra towels", 0)] })); await show();
    const dialog = open("Extra towels");
    expect((dialog.getByRole("switch", { name: /During a stay/ }) as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(dialog.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Add service" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Done" }));
    expect(names()).toEqual(["Extra towels"]);
    expect(screen.queryByRole("region", { name: "Unpublished changes" })).toBeNull();
  });

  it("moves by button, deletes only hidden services, and undoes a discard", async () => {
    const fetcher = serve(snapshot()); await show();
    let dialog = open("Baby crib");
    expect(dialog.queryByRole("button", { name: "Delete" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Move up" }));
    fireEvent.click(dialog.getByRole("button", { name: "Done" }));
    dialog = open("Shoe shine");
    fireEvent.click(dialog.getByRole("button", { name: "Delete" }));
    expect(names()).toEqual(["Baby crib", "Extra towels", "Late check out"]);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(names()).toEqual(["Extra towels", "Baby crib", "Late check out", "Shoe shine"]);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Review and publish" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Publish to guests" }));
    await screen.findByText("Published. Guests see the new list.");
    expect(sent(fetcher).deleted).toEqual(["s4"]);
  });

  it("withdraws Undo after a later edit, so it cannot erase newer work", async () => {
    serve(snapshot()); await show();
    fireEvent.click(screen.getByRole("button", { name: "Put most asked first" }));
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
    fireEvent.change(open("Extra towels").getByLabelText("Name guests see"), { target: { value: "Bath towels" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Undo" })).toBeNull());
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
  });

  it("keeps the draft when someone else published first, and offers the latest list", async () => {
    serve(snapshot(), () => Response.json({ error: "Someone else changed this list. Load the latest list and try again.", outcome: "rejected" }, { status: 409 })); await show();
    fireEvent.click(screen.getByRole("button", { name: "Put most asked first" }));
    fireEvent.click(screen.getByRole("button", { name: "Review and publish" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Publish to guests" }));
    expect(await screen.findByText(/Someone else changed this list/)).toBeTruthy();
    expect(names()[0]).toBe("Late check out");
    fireEvent.click(screen.getByRole("button", { name: "Load the latest list" }));
    await waitFor(() => expect(names()[0]).toBe("Extra towels"));
  });

  it("restores unpublished changes on return, and says so when the list moved on", async () => {
    const data = snapshot(); serve(data); await show();
    fireEvent.click(screen.getByRole("button", { name: "Put most asked first" }));
    cleanup(); await show();
    expect(names()[0]).toBe("Late check out");
    cleanup(); serve(snapshot()); await show();
    expect(names()[0]).toBe("Extra towels");
    expect(screen.getByText("Your unpublished changes were cleared")).toBeTruthy();
  });

  it("does not claim zero for stock, demand or a failed load", async () => {
    serve(snapshot({ stock: null, services: [service("s1", "Extra towels", null, { inventory_item_id: "TOWEL", pre_arrival_requestable: true })] })); await show();
    expect(screen.getAllByText("Not checked")).toHaveLength(1);
    expect(screen.getByText("Not counted")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Review first" })).toBeNull();
    expect(screen.queryByRole("button", { name: /most asked first/i })).toBeNull();
    cleanup(); serve(null); render(<RequestTypesPanel />);
    expect((await screen.findByRole("alert")).textContent).toContain("Services could not be loaded");
  });

  it("shows booking settings as read-only to other roles, and both guest lists", async () => {
    serve(snapshot({ canConfigureBooking: false, stock: null })); await show();
    const dialog = open("Extra towels");
    expect(dialog.getByText("Only a Manager can change the stock item and booking settings.")).toBeTruthy();
    expect(dialog.queryByRole("switch", { name: /At booking/ })).toBeNull();
    cleanup(); serve(snapshot()); await show();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Services" }), { key: "ArrowRight" });
    expect(within(screen.getByRole("region", { name: "At booking" })).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Extra towels", "Early check-in"]);
    expect(within(screen.getByRole("region", { name: "During a stay" })).getAllByRole("listitem")).toHaveLength(3);
  });
});
