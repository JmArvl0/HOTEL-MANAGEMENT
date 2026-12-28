// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import LostFoundPanel from "./lost-found-panel";
import type { FoundEvent, FoundItem } from "@/lib/operations";

const makeItem = (id: string, overrides: Partial<FoundItem> = {}): FoundItem => ({
  id,
  description: `Item ${id}`,
  found_location: "Lobby",
  found_at: "2026-11-17T02:00:00.000Z",
  storage_location: "Housekeeping locker",
  status: "secured",
  version: 1,
  custodian_id: "u1",
  custodian_name: "Ana Cruz",
  claimant_note: null,
  ...overrides,
});

const makeEvent = (id: string, itemId: string, action: string, createdAt: string, note = "Recorded."): FoundEvent => ({
  id, item_id: itemId, action, note, actor_id: "u1", actor_name: "Ana Cruz", created_at: createdAt,
});

function queueItems() {
  return [
    makeItem("umbrella", { description: "Black umbrella", found_at: "2026-11-17T04:00:00.000Z" }),
    makeItem("phone", {
      description: "Black phone", status: "claim_pending",
      claimant_note: "Verified at the desk.", found_at: "2026-11-17T03:00:00.000Z",
    }),
    ...Array.from({ length: 11 }, (_, index) => makeItem(`towel-${index + 1}`, {
      description: `Towel ${index + 1}`,
      found_at: new Date(Date.UTC(2026, 10, 16, 0, index)).toISOString(),
    })),
  ];
}

function mockFetch(items: () => FoundItem[], events: () => FoundEvent[] = () => []) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST") return Response.json({ data: null });
    return Response.json({ data: { items: items(), events: events() } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const galleryButtons = () => screen.getAllByRole("button", { name: /LF-/ });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("LostFoundPanel", () => {
  it("puts the newest item on the Desk and filters both layouts without another request", async () => {
    const fetchMock = mockFetch(queueItems);
    render(<LostFoundPanel role="manager" />);
    await screen.findByRole("heading", { name: "Black umbrella" });
    expect(screen.getByRole("button", { name: "Desk" }).getAttribute("aria-pressed")).toBe("true");
    const others = within(screen.getByRole("region", { name: "Other items" }));
    expect(others.getAllByRole("button")).toHaveLength(6);
    expect(others.queryByText("Black umbrella")).toBeNull();
    expect(others.getAllByRole("button")[1].textContent).toContain("Black phone");

    fireEvent.change(screen.getByRole("searchbox", { name: "Search items" }), { target: { value: "umbrella" } });
    await screen.findByText(/1 match$/);
    expect(screen.queryByRole("region", { name: "Other items" })).toBeNull();
    click("Gallery");
    expect(galleryButtons()).toHaveLength(1);
    expect(galleryButtons()[0].textContent).toContain("Black umbrella");

    click("Clear filters");
    click("Desk");
    click(/Open claims\s*1/);
    expect(screen.getByRole("heading", { name: "Black phone" })).toBeTruthy();
    click("Gallery");
    expect(galleryButtons()).toHaveLength(1);
    expect(galleryButtons()[0].textContent).toContain("Black phone");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("bounds Gallery rendering, carries the selection between views, and resets paging on filter changes", async () => {
    mockFetch(queueItems);
    render(<LostFoundPanel role="manager" />);
    await screen.findByRole("heading", { name: "Black umbrella" });
    click("Gallery");
    expect(galleryButtons()).toHaveLength(12);
    click("Next page of items");
    expect(screen.getByText("Page 2 of 2")).toBeTruthy();
    click("Desk");
    expect(screen.getByRole("heading", { name: "Towel 1" })).toBeTruthy();
    click("Gallery");
    expect(screen.getByText("Page 2 of 2")).toBeTruthy();
    click("Filters");
    fireEvent.change(screen.getByRole("combobox", { name: "Status" }), { target: { value: "in_custody" } });
    click("Apply filters");
    expect(screen.queryByText("Page 2 of 2")).toBeNull();
    expect(galleryButtons()).toHaveLength(12);
    expect(screen.queryByText("Black phone")).toBeNull();
  });

  it("shows manager release decisions only for a pending claim", async () => {
    mockFetch(() => [makeItem("phone", { description: "Black phone", status: "claim_pending", claimant_note: "Verified at the desk." })]);
    render(<LostFoundPanel role="manager" />);

    const detail = await screen.findByRole("region", { name: "Item detail" });
    await within(detail).findByRole("button", { name: "Authorize release" });
    expect(within(detail).getByRole("button", { name: "Decline claim" })).toBeTruthy();
    expect(within(detail).getByRole("button", { name: "Take custody" })).toBeTruthy();
    expect(within(detail).getByText("Verified at the desk.")).toBeTruthy();
    expect(within(detail).queryByRole("button", { name: "Release item" })).toBeNull();
  });

  it("lets front desk record a claim and release only when authorized", async () => {
    mockFetch(() => [makeItem("phone", { description: "Black phone", status: "secured" })]);
    const { unmount } = render(<LostFoundPanel role="front_desk" />);
    const securedDetail = await screen.findByRole("region", { name: "Item detail" });
    expect(await within(securedDetail).findByRole("button", { name: "Record claim" })).toBeTruthy();
    expect(within(securedDetail).queryByRole("button", { name: "Release item" })).toBeNull();
    unmount();

    cleanup();
    mockFetch(() => [makeItem("phone", { description: "Black phone", status: "release_authorized" })]);
    render(<LostFoundPanel role="front_desk" />);
    const readyDetail = await screen.findByRole("region", { name: "Item detail" });
    expect(await within(readyDetail).findByRole("button", { name: "Release item" })).toBeTruthy();
    expect(within(readyDetail).queryByRole("button", { name: "Authorize release" })).toBeNull();
  });

  it("lets housekeeping secure a found item without seeing claim notes", async () => {
    mockFetch(() => [makeItem("umbrella", {
      description: "Black umbrella", status: "found", storage_location: null, claimant_note: "Should stay hidden.",
    })]);
    render(<LostFoundPanel role="housekeeping" />);

    const detail = await screen.findByRole("region", { name: "Item detail" });
    expect(await within(detail).findByRole("button", { name: "Secure item" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Report found item" })).toBeTruthy();
    expect(within(detail).queryByText("Should stay hidden.")).toBeNull();
    expect(within(detail).queryByRole("button", { name: "Record claim" })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search items" }), { target: { value: "Should stay hidden" } });
    await screen.findByRole("heading", { name: "No matching items" });
  });

  it("only submits a release after explicit identity confirmation", async () => {
    const fetchMock = mockFetch(() => [makeItem("phone", { status: "release_authorized", version: 4 })]);
    render(<LostFoundPanel role="front_desk" />);

    fireEvent.click(await screen.findByRole("button", { name: "Release item" }));
    const dialog = within(screen.getByRole("dialog", { name: "Release item" }));
    fireEvent.change(dialog.getByRole("textbox", { name: /Handover note/ }), { target: { value: "Claimant verified at the desk." } });
    const submit = dialog.getByRole("button", { name: "Confirm release" });
    fireEvent.submit((submit as HTMLButtonElement).form!);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    expect(dialog.getByText("Confirm before continuing.")).toBeTruthy();

    fireEvent.click(dialog.getByRole("checkbox", { name: /I verified the claimant/ }));
    fireEvent.click(submit);
    await waitFor(() => {
      const write = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
      expect(JSON.parse(String(write?.[1]?.body))).toEqual({
        action: "release", id: "phone", version: 4, note: "Claimant verified at the desk.", identityVerified: true,
      });
    });
  });

  it("keeps selection across reload and falls back to the first visible item", async () => {
    let items = [
      makeItem("first", { description: "First item", found_at: "2026-11-17T04:00:00.000Z" }),
      makeItem("second", { description: "Second item", found_at: "2026-11-17T03:00:00.000Z" }),
    ];
    mockFetch(() => items);
    render(<LostFoundPanel role="manager" />);

    fireEvent.click(await screen.findByRole("button", { name: /Second item/ }));
    const detail = screen.getByRole("region", { name: "Item detail" });
    expect(within(detail).getByRole("heading", { name: "Second item" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Refresh items" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Refresh items" }).hasAttribute("disabled")).toBe(false));
    expect(within(detail).getByRole("heading", { name: "Second item" })).toBeTruthy();

    items = [items[0]];
    fireEvent.click(screen.getByRole("button", { name: "Refresh items" }));
    await waitFor(() => expect(within(detail).getByRole("heading", { name: "First item" })).toBeTruthy());
  });

  it("renders the custody timeline in Manila time", async () => {
    mockFetch(
      () => [makeItem("umbrella", { description: "Black umbrella" })],
      () => [makeEvent("e1", "umbrella", "secure", "2026-11-17T02:00:00.000Z", "Locker B2.")],
    );
    render(<LostFoundPanel role="manager" />);

    fireEvent.click(await screen.findByRole("button", { name: "Custody history" }));
    const timeline = await screen.findByRole("list", { name: "Chain of custody" });
    expect(within(timeline).getByText("Item secured")).toBeTruthy();
    expect(within(timeline).getByText("Locker B2.")).toBeTruthy();
    expect(within(timeline).getByText(/Nov 17, 2026/)).toBeTruthy();
  });
});

it("keeps Previous, Next, and the searchable queue in sync", async () => {
  mockFetch(queueItems);
  render(<LostFoundPanel role="front_desk" />);
  await screen.findByRole("heading", { name: "Black umbrella" });
  click("Next item");
  expect(screen.getByRole("heading", { name: "Black phone" })).toBeTruthy();
  click(/Queue 2 of 13/);
  const queue = within(screen.getByRole("dialog", { name: "Item queue" }));
  expect(queue.getByRole("button", { name: /Black phone/ }).getAttribute("aria-current")).toBe("true");
  click("Next page of items");
  expect(queue.getByText("Page 2 of 2")).toBeTruthy();
  fireEvent.change(queue.getByRole("searchbox"), { target: { value: "Towel 1" } });
  fireEvent.click(queue.getByText("Towel 1"));
  expect(screen.getByRole("heading", { name: "Towel 1" })).toBeTruthy();
  click("Previous item");
  expect(screen.getByRole("heading", { name: "Towel 2" })).toBeTruthy();
});

it("keeps the first item selected across refresh when a newer report appears", async () => {
  let items = [makeItem("one")];
  mockFetch(() => items);
  render(<LostFoundPanel role="manager" />);
  await screen.findByRole("heading", { name: "Item one" });
  items = [makeItem("new", { found_at: "2026-11-18T03:00:00.000Z" }), ...items];
  click("Refresh items");
  await screen.findByText("Item new");
  expect(screen.getByRole("heading", { name: "Item one" })).toBeTruthy();
});

it("opens Gallery detail, filters Housekeeping history, and never exposes claimant information", async () => {
  mockFetch(() => [makeItem("wallet", { status: "claim_pending", claimant_note: "Private claim" })],
    () => [makeEvent("1", "wallet", "secure", "2026-11-17T02:00:00Z", "Cabinet A"),
      makeEvent("2", "wallet", "claim", "2026-11-17T02:30:00Z", "Private claim")]);
  render(<LostFoundPanel role="housekeeping" />);
  await screen.findByRole("heading", { name: "Item wallet" });
  click("Gallery");
  click(/LF-WALLET/);
  const detail = within(screen.getByRole("dialog", { name: "Item details" }));
  expect(detail.getByRole("button", { name: "Take custody" })).toBeTruthy();
  expect(detail.queryByRole("button", { name: "Authorize release" })).toBeNull();
  click("Custody history");
  expect(screen.getByText("Cabinet A")).toBeTruthy();
  expect(screen.queryByText("Private claim")).toBeNull();
  click("Close");
  expect(detail.getByRole("heading", { name: "Item wallet" })).toBeTruthy();
});

it("creates a report with an editable category and Manila time, retaining the draft and ID on retry", async () => {
  const fetchMock = mockFetch(() => []);
  render(<LostFoundPanel role="housekeeping" />);
  await screen.findByText("No items reported");
  click("Report found item");
  const form = within(screen.getByRole("dialog", { name: "Report found item" }));
  const description = form.getByLabelText("Item description");
  fireEvent.change(description, { target: { value: "Tan leather" } });
  fireEvent.change(form.getByRole("combobox", { name: "Item illustration" }), { target: { value: "Wallet" } });
  expect((description as HTMLTextAreaElement).value).toBe("Wallet · Tan leather");
  fireEvent.change(form.getByLabelText("Found at"), { target: { value: "Lobby" } });
  const when = form.getByLabelText("Found time (Manila)");
  fireEvent.change(when, { target: { value: "2099-11-17T10:00" } });
  click("Save item");
  expect(form.getByText("Choose a time in the past.")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.change(when, { target: { value: "2026-11-17T10:00" } });
  fetchMock.mockRejectedValueOnce(new Error("network unavailable"));
  click("Save item");
  await form.findByRole("alert");
  expect((description as HTMLTextAreaElement).value).toBe("Wallet · Tan leather");
  click("Save item");
  await screen.findByText(/Item saved/);
  const writes = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(String(init?.body)));
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual(writes[1]);
  expect(writes[0]).toMatchObject({ action: "record", location: "Lobby", description: "Wallet · Tan leather", foundAt: "2026-11-17T02:00:00.000Z" });
});

it("prevents duplicate disposition attempts on a stale version and requires policy confirmation", async () => {
  const fetchMock = mockFetch(() => [makeItem("case")]);
  render(<LostFoundPanel role="manager" />);
  fireEvent.click(await screen.findByRole("button", { name: "Record disposition" }));
  const form = within(screen.getByRole("dialog", { name: "Record disposition" }));
  fireEvent.change(form.getByLabelText("Disposition reason"), { target: { value: "Retention policy reviewed." } });
  click("Confirm disposition");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(form.getByRole("checkbox"));
  fetchMock.mockResolvedValueOnce(Response.json({ error: "Report changed." }, { status: 409 }));
  click("Confirm disposition");
  await form.findByRole("alert");
  expect(form.queryByRole("button", { name: "Confirm disposition" })).toBeNull();
  expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
    action: "dispose", id: "case", version: 1, note: "Retention policy reviewed.", identityVerified: true,
  });
  fireEvent.click(form.getByRole("button", { name: "Refresh items" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each(["owner", "maintenance"] as const)("does not request data for %s", role => {
  const fetchMock = mockFetch(queueItems);
  render(<LostFoundPanel role={role} />);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.queryByText("Lost & Found")).toBeNull();
});
