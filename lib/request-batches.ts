import { requestLabel } from "./request-options";
// lib/request-batches.ts
// One submission = one batch of guest-request items. Portal submissions share
// the client idempotency key as batch_id (customer_submit_guest_requests);
// checkout auto-filed rows share md5(reservation_id||'|checkout')
// (file_booking_guest_requests). Group only by that identifier — never by
// guest, reservation, timestamp, or category: two submissions made at the same
// instant must stay two cards. Client-safe; shared by the portal history page
// and the staff review panel.

export type RequestBatchItem = {
  id: string;
  reservation_id: string;
  request: string;
  request_type: string | null;
  batch_id: string | null;
  approval_status: string;
  approval_note: string | null;
  approved_at: string | null;
  department: string;
  status: string;
  created_at: string;
};

export type RequestBatch<T extends RequestBatchItem = RequestBatchItem> = {
  key: string;
  items: T[];
  approval: "pending" | "approved" | "rejected" | "withdrawn";
};

export function groupRequestBatches<T extends RequestBatchItem>(requests: T[]): RequestBatch<T>[] {
  const groups = new Map<string, T[]>();
  for (const request of requests) {
    const key = String(request.batch_id ?? request.id);
    const existing = groups.get(key);
    if (existing) existing.push(request);
    else groups.set(key, [request]);
  }
  return Array.from(groups.values())
    .map((items): RequestBatch<T> => {
      // Natural (filed) order inside a submission, newest submission first.
      const sorted = [...items].sort((a, b) => a.created_at.localeCompare(b.created_at));
      return {
        key: String(sorted[0].batch_id ?? sorted[0].id),
        items: sorted,
        approval: sorted.every((item) => item.approval_status === "withdrawn") ? "withdrawn" : sorted.filter(item => item.approval_status !== "withdrawn").every((item) => item.approval_status === "pending")
          ? "pending"
          : sorted.some((item) => item.approval_status === "rejected")
            ? "rejected"
            : "approved",
      };
    })
    .sort((a, b) => b.items[0].created_at.localeCompare(a.items[0].created_at));
}

/** Batch-level workload counts — the same numbers the review queue cards
 * show, so dashboard metrics and module queues can share one derivation. */
export function countRequestBatches(requests: RequestBatchItem[]): {
  all: number; pending: number; approved: number; rejected: number; open: number;
} {
  const batches = groupRequestBatches(requests);
  const open = (batch: RequestBatch) =>
    batch.approval === "approved" && batch.items.some((item) => ["open", "in_progress"].includes(item.status));
  return {
    all: batches.length,
    pending: batches.filter((batch) => batch.approval === "pending").length,
    approved: batches.filter((batch) => batch.approval === "approved").length,
    rejected: batches.filter((batch) => batch.approval === "rejected").length,
    open: batches.filter(open).length,
  };
}

// Deterministic per-submission display number: submission date + first 6 hex
// of the batch id. No schema — the same batch always renders the same code.
export function requestCode(batch: RequestBatch): string {
  const date = new Date(batch.items[0].created_at);
  const stamp = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  return `HVN-${stamp}-${batch.key.replaceAll("-", "").slice(0, 6).toUpperCase()}`;
}

// The portal repeats a shared description on each line. Only its generated
// first line carries counts. Never infer quantities from a free-text note.
export function filedLine<T extends RequestBatchItem>(item: T, hasQuantities: boolean) {
  const raw = item.request.trim();
  const separator = item.request_type ? raw.indexOf(": ") : -1;
  const title = separator > 0 ? raw.slice(0, separator) : raw || requestLabel(item.request_type ?? "");
  const description = separator > 0 ? raw.slice(separator + 2) : "";
  const [first, ...rest] = description.split("\n");
  const pairs = first.trim().split(", ").map(part => part.match(/^(Extra towels|Extra pillows) × ([1-9]\d*)$/i));
  const counted = hasQuantities && pairs.every(Boolean);
  const quantity = counted
    ? pairs.find(pair => pair?.[1].toLowerCase() === requestLabel(item.request_type ?? "").toLowerCase())?.[2] : undefined;
  return { item, title, quantity, note: (counted ? rest.join("\n") : description).trim() };
}
