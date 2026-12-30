// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { guestMergeFields, guestMergeCommitSchema } from "@/lib/guest-merge";
import GuestDuplicatesPanel from "./guest-duplicates-panel";

const reply = (data: unknown) => Response.json({ data });
const pair = {
  pairKey: "A:B", guests: [{ id: "A", name: "Ada Dale" }, { id: "B", name: "A. Dale" }],
  evidence: "a***@example.test", reason: "Exact normalized email", protected: false, decision: null,
};
const second = {
  pairKey: "C:D", guests: [{ id: "C", name: "Dee Ames" }, { id: "D", name: "D. Ames" }],
  evidence: "Phone ending ***9000", reason: "Exact normalized phone", protected: false, decision: "dismissed",
};
const preview = {
  source: pair.guests[1], survivor: pair.guests[0], activeFlags: { source: 0, survivor: 1 },
  referenceCounts: { stays: { source: 2, survivor: 3 } }, canMerge: true, blockingReasons: [], fingerprint: "a".repeat(64),
  fields: Object.fromEntries(guestMergeFields.map(field => [field,
    { source: field === "phone" ? "555 000 1234" : null, survivor: field === "phone" ? "555 000 2234" : null }])),
};
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("keeps the list masked, compares one requested pair and hides the details on navigation", async () => {
  const fetcher = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/preview")) {
      expect(JSON.parse(String(init?.body))).toEqual({ sourceId: "B", survivorId: "A" });
      return reply(preview);
    }
    return reply([pair, second]);
  });
  vi.stubGlobal("fetch", fetcher);
  render(<GuestDuplicatesPanel/>);
  await screen.findByText(pair.evidence);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("555 000 1234")).toBeNull();
  click("Compare fields");
  await screen.findByText("1 difference");
  expect(screen.getByText("555 000 1234")).toBeTruthy();
  expect(screen.queryByText("Nationality")).toBeNull();
  click("All fields");
  expect(screen.getByText("Nationality")).toBeTruthy();
  click("Hide details");
  expect(screen.queryByText("555 000 1234")).toBeNull();
  click("Next pair");
  expect(screen.getByText(second.evidence)).toBeTruthy();
  click("Choose pair");
  const dialog = within(screen.getByRole("dialog"));
  click("Open");
  expect(dialog.queryByText(second.evidence)).toBeNull();
  fireEvent.click(dialog.getByText("Ada Dale"));
  expect(screen.getByText(pair.evidence)).toBeTruthy();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("never replaces a new selection with a late comparison and rejects mismatched records", async () => {
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>(done => { resolve = done; });
  const fetcher = vi.fn().mockResolvedValueOnce(reply([pair, second])).mockReturnValueOnce(pending)
    .mockResolvedValueOnce(reply(preview));
  vi.stubGlobal("fetch", fetcher);
  render(<GuestDuplicatesPanel/>);
  await screen.findByText(pair.evidence);
  click("Compare fields");
  click("Next pair");
  await act(async () => { resolve(reply(preview)); });
  expect(screen.queryByText("555 000 1234")).toBeNull();
  click("Compare fields");
  await screen.findByRole("alert");
  expect(screen.queryByText("555 000 1234")).toBeNull();
  expect(button("Try again")).toBeTruthy();
});

it("requires fresh confirmation after changes and keeps the idempotency key on a failed merge retry", async () => {
  const commits: ReturnType<typeof guestMergeCommitSchema.parse>[] = [];
  const fetcher = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/preview")) return reply(preview);
    if (path.endsWith("/merge")) {
      commits.push(guestMergeCommitSchema.parse(JSON.parse(String(init?.body))));
      if (commits.length === 1) return Response.json({ error: "Please try again." }, { status: 503 });
      return reply({ ok: true });
    }
    return reply(commits.length ? [] : [pair]);
  });
  vi.stubGlobal("fetch", fetcher);
  render(<GuestDuplicatesPanel/>);
  await screen.findByText(pair.evidence);
  click("Compare fields");
  await screen.findByText("1 difference");
  click("Preview merge");
  const mergeDialog = within(screen.getByRole("dialog"));
  const phoneChoices = within(mergeDialog.getByRole("group", { name: "Phone" })).getAllByRole("button");
  expect(phoneChoices[0].getAttribute("aria-label")).toContain("Record kept · Phone · 555 000 2234");
  expect(phoneChoices[1].getAttribute("aria-label")).toContain("Joining record · Phone · 555 000 1234");
  fireEvent.change(screen.getByLabelText("Merge reason and identity evidence"), { target: { value: "Confirmed in person" } });
  fireEvent.click(screen.getByRole("checkbox"));
  click("Review result");
  click("Back");
  click(/Joining record · Phone/);
  expect(button("Review result").disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  click("Review result");
  click("Merge records");
  await screen.findByRole("alert");
  expect(button("Review result").disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  click("Review result");
  click("Merge records");
  await waitFor(() => expect(screen.getByText(/A was merged into|B was merged into A/)).toBeTruthy());
  expect(commits).toHaveLength(2);
  expect(commits[0]).toEqual(commits[1]);
  expect(commits[1].fieldChoices.phone).toBe("source");
});

it("rejects the same ID, reverses source and survivor and displays only the server's blocked result", async () => {
  const fetcher = vi.fn(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/preview")) {
      expect(JSON.parse(String(init?.body))).toEqual({ sourceId: "B", survivorId: "A" });
      return reply({ ...preview, canMerge: false, blockingReasons: ["Login protected"] });
    }
    return reply([]);
  });
  vi.stubGlobal("fetch", fetcher);
  render(<GuestDuplicatesPanel/>);
  await screen.findByText(/No matching contact details/);
  click("Compare by ID");
  fireEvent.change(screen.getByLabelText("Source guest ID"), { target: { value: " A " } });
  fireEvent.change(screen.getByLabelText("Surviving guest ID"), { target: { value: "A" } });
  expect(button("Load merge preview").disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Surviving guest ID"), { target: { value: "B" } });
  click("Swap guest IDs");
  click("Load merge preview");
  await screen.findByText("Login protected");
  expect(screen.queryByRole("checkbox")).toBeNull();
  expect(screen.queryByText("Review result")).toBeNull();
});
