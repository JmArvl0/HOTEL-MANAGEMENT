import { expect, it } from "vitest";
import { countOpenRequests } from "./operating-workload";
import { queueCounts, requestQueue, type StaffRequest } from "./request-workspace";

const now = Date.parse("2026-12-23T06:00:00Z");
const item = (id: string, batch_id: string | null, change: Partial<StaffRequest> = {}): StaffRequest => ({
  id, batch_id, reservation_id: "s1", request: "Extra towels", request_type: "extra_towels", approval_status: "pending", approval_note: null,
  approved_at: null, department: "housekeeping", status: "open", priority: "normal", created_at: "2026-12-23T05:30:00Z", ...change,
});

it("counts the same requests, and the same late ones, as the Guest Requests page", () => {
  const late = { created_at: "2026-12-23T04:30:00Z" };
  const items = [item("1", "a", late), item("2", "a"), item("3", "a"), item("4", "b"), item("5", null),
    item("6", "c", { ...late, approval_status: "approved", status: "in_progress" }), item("7", "d", { ...late, due_at: "2026-12-23T09:00:00Z" })];
  const count = countOpenRequests(items, 60, now);
  expect(count).toEqual({ requests: 5, items: 7, overdue: 2 });
  const page = requestQueue(items, "manager", new Map(), now), queues = queueCounts(page);
  expect(queues.review + queues.service).toBe(count.requests);
  expect(page.filter(row => row.overdue)).toHaveLength(count.overdue);
});
