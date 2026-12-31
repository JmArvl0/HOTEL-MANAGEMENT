// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { GuestProfileModal, type GuestProfile } from "./guest-profile";
import GuestManagementWorkspace from "./guest-management-workspace";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });


function directory() {
  const rows = [
    { guest: { id: "g1", name: "Ana Reyes", email: "ana@example.test", phone: "+63 917 000 0000", loyalty_tier: "Gold" }, inHouse: true, currentRoom: "201", arrivingToday: false, nextArrival: null, nextRoom: null, lastCheckout: null, flags: [] },
    { guest: { id: "g2", name: "Mark Cruz", email: "mark@example.test", phone: "0918-000-0000", loyalty_tier: "Silver" }, inHouse: false, currentRoom: null, arrivingToday: true, nextArrival: "2026-12-03", nextRoom: "308", lastCheckout: null, flags: [] },
  ];
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const data = url.endsWith("/api/staff/guests") ? { today: "2026-12-03", rows, flagsAvailable: true } : {
      ...profile, guest: rows.find(row => url.endsWith(row.guest.id))?.guest,
    };
    return Response.json({ data });
  });
  vi.stubGlobal("fetch", fetchMock);
  const props = { role: "front_desk" as const, setSearch: vi.fn(), onViewReservation: vi.fn() };
  const { rerender } = render(<GuestManagementWorkspace {...props} search="" />);
  return { fetchMock, search: (value: string) => rerender(<GuestManagementWorkspace {...props} search={value} />) };
}

const profile: GuestProfile = {
  guest: { id: "g1", name: "Ana Reyes", loyalty_tier: "Platinum", phone: "legacy extension", address: "Old address" },
  stays: [
    { id: "s1", confirmation_number: "HAV-123", status: "checked_in", room_number: "201" },
    { id: "s2", status: "confirmed", check_in: "2027-01-03" },
    { id: "s3", status: "checked_out", check_in: "2026-11-01" },
  ],
  stayCounts: { current: 1, upcoming: 1, completed: 1, cancelled: 0, noShow: 0 },
  requests: [{ id: "r1", created_at: "2026-12-01T08:00:00Z", request: "Extra towels", status: "completed" }],
  transportation: [{ id: "t1", created_at: "2026-12-04T08:00:00Z", status: "pending", service_type: "Shuttle" }],
  assignments: [{ id: "a1", assigned_at: "2026-12-01T10:00:00Z", released_at: "2026-12-03T08:00:00Z", status: "released" }],
  approvals: [{ id: "a2", requested_at: "2026-12-02T08:00:00Z", status: "approved", reason: "Management only" }],
  requestOptions: [], financial: { billed: 3000, paid: 1000, outstanding: 2000 }, financialVisible: false,
};

function showProfile(role: "front_desk" | "manager" | "owner" = "front_desk") {
  const props = { role, refresh: vi.fn(), onViewReservation: vi.fn(), close: vi.fn() };
  render(<div className="app-shell"><GuestProfileModal {...props} profile={profile} /></div>);
  return props;
}

function clickButton(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

it("loads a profile on selection and opens existing reservations only", async () => {
  const { fetchMock } = directory();
  const list = await screen.findByRole("region", { name: "Guest directory" });
  await within(list).findByText("Ana Reyes");
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(within(list).getByText("Mark Cruz"));
  expect(await screen.findByRole("heading", { name: "Mark Cruz" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Edit guest profile" })).toBeTruthy();
  expect(within(screen.getByRole("complementary")).getByText("Silver").getAttribute("data-tier")).toBe("silver");
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/staff/guests/g2"), expect.anything());
  expect(screen.queryByRole("button", { name: "Book again" })).toBeNull();
});

it("matches PH prefixes in both directions and keeps the selected record and draft stable", async () => {
  const { search, fetchMock } = directory();
  const list = await screen.findByRole("region", { name: "Guest directory" });
  await within(list).findByText("Ana Reyes");
  search("0917 000 0000");
  expect(within(list).queryByText("Mark Cruz")).toBeNull();
  fireEvent.click(within(list).getByText("Ana Reyes"));
  fireEvent.click(await screen.findByRole("button", { name: "Edit guest profile" }));
  fireEvent.change(screen.getByLabelText("Address"), { target: { value: "Draft" } });
  search("+639180000000");
  expect(within(list).getByText("Mark Cruz")).toBeTruthy();
  expect(within(list).queryByText("Ana Reyes")).toBeNull();
  expect(screen.getByText(/outside this page/)).toBeTruthy();
  expect(screen.getByDisplayValue("Draft")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("keeps focus and Escape in the active editor and gives a choice before discarding", () => {
  const { close } = showProfile();
  clickButton("Edit guest profile");
  const edit = screen.getByRole("dialog", { name: "Edit guest profile" });
  fireEvent.change(screen.getByLabelText("Address"), { target: { value: "Keep me" } });
  within(edit).getByRole("button", { name: "Save changes" }).focus();
  fireEvent.keyDown(document, { key: "Tab" });
  expect(document.activeElement).toBe(within(edit).getByRole("button", { name: "Close dialog" }));
  fireEvent.keyDown(document, { key: "Escape" });
  clickButton("Keep editing");
  expect(screen.getByDisplayValue("Keep me")).toBeTruthy();
  clickButton("Cancel");
  clickButton("Discard edits");
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  expect(close).not.toHaveBeenCalled();
});

it("rejects invalid numbers live and sends canonical phone data with the original snapshot", async () => {
  const save = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", save);
  const { refresh } = showProfile();
  clickButton("Edit guest profile");
  const input = screen.getByLabelText("Phone (optional)");
  fireEvent.change(input, { target: { value: "123" } });
  expect(input.getAttribute("aria-invalid")).toBe("true");
  clickButton("Save changes");
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "09170000000" } });
  clickButton("Save changes");
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(JSON.parse(String(save.mock.calls[0][1].body))).toMatchObject({
    phone: "+639170000000", expected: { phone: "legacy extension", address: "Old address" },
  });
  expect(screen.getByText("Guest profile saved.")).toBeTruthy();
});

it("preserves unchanged legacy numbers, and never silently overwrites stale edits", async () => {
  const save = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({
    code: "GUEST_PROFILE_CHANGED", error: "This profile changed. Reload it before saving.",
  }, { status: 409 }));
  vi.stubGlobal("fetch", save);
  const { refresh } = showProfile();
  clickButton("Edit guest profile");
  fireEvent.change(screen.getByLabelText("Address"), { target: { value: "New address" } });
  clickButton("Save changes");
  fireEvent.click(await screen.findByRole("button", { name: "Reload profile" }));
  expect(JSON.parse(String(save.mock.calls[0][1].body)).phone).toBe("legacy extension");
  expect(refresh).not.toHaveBeenCalled();
  clickButton("Keep editing");
  expect(screen.getByDisplayValue("New address")).toBeTruthy();
  clickButton("Reload profile");
  clickButton("Discard & reload");
  expect(refresh).toHaveBeenCalledOnce();
  expect(screen.queryByText("Guest profile saved.")).toBeNull();
});

it.each(["front_desk", "manager"] as const)("shows dated activity and respects %s access", role => {
  const { onViewReservation } = showProfile(role);
  expect(screen.getByText("Platinum").getAttribute("data-tier")).toBe("platinum");
  clickButton("Open booking HAV-123");
  expect(onViewReservation).toHaveBeenCalledWith("s1");
  expect(screen.queryByText("Financial summary")).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "Stays" }));
  for (const heading of ["Current stays (1)", "Upcoming stays (1)", "Past stays (1)"]) expect(screen.getByText(heading)).toBeTruthy();
  expect(screen.queryByText("Request")).toBeNull();
  clickButton(/Service history/);
  const feed = screen.getByRole("list", { name: "Recent activity" });
  const entries = within(feed).getAllByRole("listitem").map(item => item.querySelector("strong")?.textContent);
  expect(entries).toEqual(role === "manager" ? ["Transport", "Room change", "Approval", "Request"] : ["Transport", "Room change", "Request"]);
});

it.each(["front_desk", "manager", "owner"] as const)("limits restricted flags and management actions for %s", async role => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ data: { guestId: "g1", mayManage: role !== "front_desk", items: [{
    id: "flag1", flagType: "security_alert", instructions: "Contact duty manager", restrictedNote: "Private incident note",
    version: 1, expiresAt: null, createdAt: "2026-12-28T12:30:00Z",
  }] } })));
  showProfile(role);
  fireEvent.click(screen.getByRole("tab", { name: "Guest flags" }));
  expect(await screen.findByText("Contact duty manager")).toBeTruthy();
  const canManage = role !== "front_desk";
  expect(Boolean(screen.queryByText(/Private incident note/))).toBe(canManage);
  expect(Boolean(screen.queryByRole("button", { name: "Add flag" }))).toBe(canManage);
  clickButton("Flag details");
  expect(Boolean(within(screen.getByRole("dialog", { name: "Flag details" })).queryByText("Private incident note"))).toBe(canManage);
  expect(Boolean(screen.queryByRole("button", { name: "Revoke flag" }))).toBe(canManage);
});

it("keeps financial information behind the server visibility flag and the role check", () => {
  const props = { profile: { ...profile, financialVisible: true }, close: vi.fn(), refresh: vi.fn(), onViewReservation: vi.fn() };
  const { rerender } = render(<GuestProfileModal {...props} role="front_desk" />);
  expect(screen.getByText("Outstanding balance")).toBeTruthy();
  rerender(<GuestProfileModal {...props} role="housekeeping" />);
  expect(screen.queryByText("Financial summary")).toBeNull();
  expect(screen.queryByRole("button", { name: "Edit guest profile" })).toBeNull();
});

it("filters by arrival and room, then shows service requests without another profile fetch", async () => {
  const { search, fetchMock } = directory();
  const list = await screen.findByRole("region", { name: "Guest directory" });
  await within(list).findByText("Ana Reyes");
  const cards = within(screen.getByRole("group", { name: "Guest quick filters" }));
  fireEvent.click(cards.getByRole("button", { name: /Arriving today/ }));
  expect(within(list).queryByText("Ana Reyes")).toBeNull();
  fireEvent.click(cards.getByRole("button", { name: /All guests/ }));
  search("201");
  expect(within(list).queryByText("Mark Cruz")).toBeNull();
  fireEvent.click(within(list).getByText("Ana Reyes"));
  fireEvent.click(await screen.findByRole("tab", { name: "Requests" }));
  expect(screen.getByText(/Extra towels/i)).toBeTruthy();
  expect(screen.queryByText("Management only")).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it.each(["front_desk","manager","owner"] as const)("links assigned rooms and shows requests for the featured stay for %s", role => {
  const onViewRoom = vi.fn();
  const selected = { ...profile, stays: [{...profile.stays[0], room_id: "room-201", room_type:"King"}],
    requests: [{...profile.requests[0],reservation_id:"s1"}, {id:"other",reservation_id:"s2",request:"Other stay"}] };
  render(<GuestProfileModal role={role} profile={selected} onViewRoom={onViewRoom} close={vi.fn()} refresh={vi.fn()} onViewReservation={vi.fn()} />);
  clickButton(/Room 201/);
  expect(onViewRoom).toHaveBeenCalledWith({id:"room-201",number:"201",type:"King"});
  expect(screen.getByText("Extra towels")).toBeTruthy();
  expect(screen.queryByText("Other stay")).toBeNull();
  clickButton("Requests (1)");
  expect(screen.getByRole("tab",{name:"Requests",selected:true})).toBe(document.activeElement);
  fireEvent.keyDown(document.activeElement!, {key:"Home"});
  expect(screen.getByRole("tab",{name:"Overview",selected:true})).toBe(document.activeElement);
});

it("keeps an unassigned room as text and respects the financial gate", () => {
  const selected = { ...profile, stays: [{id:"s", status:"checked_in"}] };
  render(<GuestProfileModal role="front_desk" profile={selected} onViewRoom={vi.fn()} close={vi.fn()} refresh={vi.fn()} onViewReservation={vi.fn()} />);
  expect(screen.getByText("Room unassigned")).toBeTruthy();
  expect(screen.queryByRole("button", {name:/Room unassigned/})).toBeNull();
  expect(screen.queryByText("Outstanding balance")).toBeNull();
});
