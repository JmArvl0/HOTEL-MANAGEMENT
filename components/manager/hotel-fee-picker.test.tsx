// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import HotelFeePicker, { HotelFeeCatalog } from "./hotel-fee-picker";

const fees = [
  { code: "BED", name: "Extra bed", active: true, unit_amount: 95.35, version: 4 },
  { code: "KEY", name: "Room key", active: false, unit_amount: 50, version: 3 },
];
const quote = { code: "BED", amount: 95.35, quantity: 1, version: 4 };
const reply = (data: unknown) => Response.json({ data });
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const choose = async () => fireEvent.click(await screen.findByRole("button", { name: /Extra bed/ }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("keeps inactive entries in the catalog without offering a posting action", async () => {
  const request = vi.fn(async () => reply(fees));
  vi.stubGlobal("fetch", request);
  render(<HotelFeeCatalog/>);
  await choose();
  click("Inactive");
  expect(screen.queryByText("Extra bed")).toBeNull();
  click(/Room key/);
  const detail = within(screen.getByRole("dialog"));
  expect(detail.getByText("Unavailable for new charges.")).toBeTruthy();
  expect(detail.queryByRole("button", { name: /Edit|Post|Review/ })).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it("sends the selected catalog row to the owner's Rules editor", async () => {
  vi.stubGlobal("fetch", async () => reply(fees));
  const edit = vi.fn();
  render(<HotelFeeCatalog onEdit={edit}/>);
  await choose();
  click("Edit in Haven Money");
  expect(edit).toHaveBeenCalledWith(fees[0]);
  click(/Room key/);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Edit in Haven Money" }));
  expect(edit).toHaveBeenLastCalledWith(fees[1]);
});

it("keeps inactive fees out of posting and requires a valid quantity and a fresh quote for each stay", async () => {
  const fetcher = vi.fn(async (url: string) => reply(url.endsWith("/quote") ? quote : fees));
  vi.stubGlobal("fetch", fetcher);
  const view = render(<HotelFeePicker reservationId="stay-1"/>);
  await choose();
  expect(screen.queryByText("Room key")).toBeNull();
  for (const value of ["", "0", "2.5", "101"]) {
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value } });
    expect(button("Review fee").disabled).toBe(true);
  }
  fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "1" } });
  click("Review fee");
  await screen.findByText("Post quoted fee");
  click("Increase quantity");
  expect(screen.queryByText("Post quoted fee")).toBeNull();
  click("Decrease quantity");
  click("Review fee");
  await screen.findByText("Post quoted fee");
  view.rerender(<HotelFeePicker reservationId="stay-2"/>);
  await screen.findByText("Choose a fee to preview the charge.");
  expect(screen.queryByText("Post quoted fee")).toBeNull();
  expect(fetcher.mock.calls.some(([url]) => url.endsWith("/charge"))).toBe(false);
});

it.each([{code:"KEY"}, {amount:100}, {version:5}, {quantity:2}])("blocks mismatched quotes %j", async mismatch => {
  vi.stubGlobal("fetch", async (url: string) => reply(url.endsWith("/quote") ? {...quote, ...mismatch} : fees));
  render(<HotelFeePicker reservationId="first"/>);
  await choose();
  click("Review fee");
  expect((await screen.findByRole("alert")).textContent).toMatch(/Refresh the catalog/);
  expect(button("Review fee").disabled).toBe(true);
  expect(screen.queryByText("Post quoted fee")).toBeNull();
});

it("applies credit to the estimate, reuses the charge key after an uncertain result and confirms the posted receipt only once", async () => {
  const posts: Record<string, unknown>[] = [];
  const onPosted = vi.fn(), onOpenFolio = vi.fn();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/quote")) return reply({ ...quote, quantity: 2, amount: 190.7 });
    if (url === "/api/front-desk/reservations/id%2F1/charge") {
      posts.push(JSON.parse(String(init.body)));
      return reply(posts.length === 1 ? {} : {chargeId: "abc", amount: 190.7});
    }
    return reply(fees);
  });
  render(<HotelFeePicker reservationId="id/1" guestName="Mai Diaz" roomNumber="303"
    balance={0} credit={100.12} onPosted={onPosted} onOpenFolio={onOpenFolio}/>);
  await choose();
  expect(screen.getByText("Estimated credit after posting").parentElement?.textContent).toContain("4.77");
  click("Increase quantity");
  expect(screen.getByText("Estimated balance after posting").parentElement?.textContent).toContain("90.58");
  click("Review fee");
  await screen.findByText("Post quoted fee");
  expect(posts).toHaveLength(0);
  click("Post quoted fee");
  await screen.findByRole("alert");
  expect(onPosted).not.toHaveBeenCalled();
  click("Post quoted fee");
  await screen.findByText("Fee posted to the folio.");
  expect(screen.getByText("Extra bed × 2").parentElement?.textContent).toContain("190.70");
  expect(screen.getByText("Room 303 · Mai Diaz")).toBeTruthy();
  expect(onPosted).toHaveBeenCalledOnce();
  expect(posts[0]).toEqual({feeCode: "BED", catalogVersion: 4, quantity: 2, idempotencyKey: expect.any(String)});
  expect(posts[1]).toEqual(posts[0]);
  click("Open folio");
  expect(onOpenFolio).toHaveBeenCalledOnce();
});
