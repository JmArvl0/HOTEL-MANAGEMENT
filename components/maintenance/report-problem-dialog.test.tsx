// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ReportProblemDialog } from "./report-problem-dialog";

let posts: Record<string, unknown>[], answer: () => Response;
const onSaved = vi.fn();
beforeEach(() => {
  posts = []; onSaved.mockReset(); answer = () => Response.json({ data: { id: "MO-9" } }, { status: 201 });
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => { posts.push(JSON.parse(String(init?.body))); return answer(); }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const show = (role: "front_desk" | "maintenance" = "front_desk") => render(<ReportProblemDialog role={role} onClose={vi.fn()} onSaved={onSaved} />);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });
const send = () => fireEvent.click(screen.getByRole("button", { name: "Send to Maintenance" }));

it("sends a named place without a room, and never says a room is blocked", async () => {
  show();
  fireEvent.click(screen.getByLabelText("Another place"));
  type("Name of the place", "Lobby"); type("What is wrong?", "Water on the floor");
  fireEvent.click(screen.getByLabelText("Urgent"));
  expect(screen.getByRole("status").textContent).toBe("Maintenance sees this as serious. It does not block any room.");
  send();
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith("Lobby"));
  expect(posts[0]).toMatchObject({ targetType: "facility", roomId: null, targetLabel: "Lobby", priority: "urgent", description: "Water on the floor" });
});

it("can start on another place", () => {
  render(<ReportProblemDialog role="housekeeping" start="place" onClose={vi.fn()} onSaved={onSaved} />);
  expect(screen.getByLabelText("Name of the place", { exact: false })).toBeTruthy();
});

it("sends a room and says when it is blocked", async () => {
  show("maintenance");
  type("Room number", "Room 305"); type("What is wrong?", "No light");
  expect(screen.getByRole("status").textContent).toBe("The room is not blocked.");
  fireEvent.click(screen.getByLabelText("High"));
  expect(screen.getByRole("status").textContent).toMatch(/^The room is blocked right away/);
  expect(screen.getByLabelText("Critical")).toBeTruthy();
  send();
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith("Room 305"));
  expect(posts[0]).toMatchObject({ targetType: "room", roomId: "305", priority: "high" });
});

it("asks for the place, and refuses a room number as a place", () => {
  show();
  fireEvent.click(screen.getByLabelText("Another place")); send();
  expect(screen.getByText("Enter the name of the place.")).toBeTruthy();
  expect(document.activeElement?.id).toBe("rp-where");
  type("Name of the place", "Room 305");
  expect(screen.getByText(/^This is a room\./)).toBeTruthy();
  send();
  expect(posts).toEqual([]);
});

it("keeps the report and its key when the answer is unclear", async () => {
  answer = () => Response.json({ error: "down" }, { status: 503 });
  show(); type("Room number", "305"); type("What is wrong?", "No light"); send();
  await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(1));
  answer = () => Response.json({ data: { id: "MO-9" } }, { status: 201 }); send();
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(posts[0].idempotencyKey).toBe(posts[1].idempotencyKey);
});
