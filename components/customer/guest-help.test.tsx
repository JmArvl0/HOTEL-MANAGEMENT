// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_OPERATIONAL_POLICY } from "@/lib/hotel-policy";
import { DEFAULT_WEBSITE_CONTENT } from "@/lib/website-content";
import { GuestHelp } from "./guest-help";
import { helpQuestions } from "./help-questions";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const questions = helpQuestions(DEFAULT_OPERATIONAL_POLICY, DEFAULT_WEBSITE_CONTENT, null);
const desk = { phone: "+63 123 4567", email: "desk@example.test", hours: "Open daily", demo: false };
const input = () => screen.getByRole("searchbox", { name: "Search help" });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const find = (term: string) => fireEvent.change(input(), { target: { value: term } });

it("keeps the short list scannable, finds hidden topics, restores the query and recovers from no matches", () => {
  render(<GuestHelp topics={questions} contact={desk} />);
  expect(screen.queryByText("Where is breakfast served?")).toBeNull();
  click("All questions");
  expect(screen.getByText("Where is breakfast served?")).toBeTruthy();
  click("Fewer questions");
  find("bréakfast");
  fireEvent.submit(screen.getByRole("search"));
  const answer = within(screen.getByRole("dialog", { name: "Where is breakfast served?" }));
  expect(answer.getByText(DEFAULT_WEBSITE_CONTENT.dining.name)).toBeTruthy();
  expect(answer.getByRole("link", { name: "Breakfast details" }).getAttribute("href")).toBe("/account/stay-guide?detail=breakfast");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(input().getAttribute("value")).toBe("bréakfast");
  find("impossible-topic-xyz");
  expect(screen.getByText("No matching questions")).toBeTruthy();
  click("Clear search");
  expect(document.activeElement).toBe(input());
  expect(screen.getByText("Common questions")).toBeTruthy();
});

it("ranks refund rules ahead of incidental mentions and uses published cutoffs instead of calculating a guest refund", () => {
  const policy = { ...DEFAULT_OPERATIONAL_POLICY, cancellationFullRefundDays: 12, cancellationPartialRefundDays: 3, cancellationPartialRefundBasisPoints: 6250 };
  render(<GuestHelp topics={helpQuestions(policy, null, null)} contact={desk} />);
  click("Refunds");
  fireEvent.submit(screen.getByRole("search"));
  const answer = within(screen.getByRole("dialog", { name: /deposit is refundable/ }));
  expect(answer.getByText("3–11 days before arrival")).toBeTruthy();
  expect(answer.getByText("62.5%")).toBeTruthy();
  expect(answer.getByText(/saved booking terms/)).toBeTruthy();
  expect(answer.getByRole("link", { name: "My Reservations" }).getAttribute("href")).toBe("/my-reservations");
});

it("opens real phone and email actions, returning from contact details to the original answer with Escape", () => {
  render(<GuestHelp topics={questions} contact={{ ...desk, demo: true }} />);
  expect(screen.getByLabelText("Front Desk assistance").id).toBe("front-desk");
  expect(screen.getByText(/Demo contact/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Call" }).getAttribute("href")).toBe("tel:+631234567");
  find("towels");
  click(/room assistance/);
  click("Contact Front Desk");
  const contact = within(screen.getByRole("dialog", { name: "Front Desk" }));
  expect(contact.getByRole("link", { name: desk.email }).getAttribute("href")).toBe("mailto:desk@example.test");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.getByRole("dialog", { name: /room assistance/ })).toBeTruthy();
  expect(screen.queryByRole("dialog", { name: "Front Desk" })).toBeNull();
});

it("omits unavailable contact, dining and location facts, keeping retry and other destinations usable", () => {
  render(<GuestHelp topics={helpQuestions(DEFAULT_OPERATIONAL_POLICY, null, null)} contact={null} />);
  expect(screen.queryByRole("link", { name: "Call" })).toBeNull();
  click("Try again");
  expect(refresh).toHaveBeenCalledOnce();
  expect(screen.getByRole("link", { name: "Privacy" }).getAttribute("href")).toBe("/privacy");
  find("airport");
  click(/get to the hotel/);
  const answer = within(screen.getByRole("dialog"));
  expect(answer.getByText(/Directions are unavailable/)).toBeTruthy();
  expect(answer.queryByRole("link", { name: "Get directions" })).toBeNull();
  expect(answer.getByRole("link", { name: "Transportation" }).getAttribute("href")).toBe("/account/transportation");
});

it("respects updated time, arrival ID, pet and smoking policies and the enabled public location", () => {
  const policy = { ...DEFAULT_OPERATIONAL_POLICY, checkInTime: "13:30", validIdRequired: false, smokingAllowed: true, petsAllowed: true };
  const list = helpQuestions(policy, null, { address: "Hotel lobby", entrance_notes: "Use the east wing", is_demo: true });
  expect(list.find(item => item.id === "times")?.facts?.[0][1]).toMatch(/1:30/);
  expect(list.find(item => item.id === "times")?.answer).toContain("not required");
  expect(list.find(item => item.id === "rules")?.facts).toEqual([["Pets", "Allowed under hotel guidelines"], ["Smoking", "Ask about designated areas"]]);
  expect(list.find(item => item.id === "travel")?.actions[0][1]).toBe("/account/stay-guide?detail=directions");
  expect(list.find(item => item.id === "travel")?.answer).toContain("Demo location");
});
