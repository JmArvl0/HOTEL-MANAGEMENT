// Haven Services: rules shared by the Request Types screen and its publish route.
export const serviceDepartments = { housekeeping: "Housekeeping", front_desk: "Front Desk", maintenance: "Maintenance" } as const;
export type ServiceDepartment = keyof typeof serviceDepartments;

/** The part of a service a manager edits. The list order is the guest order. */
export interface ServiceDraft {
  id: string;
  label: string;
  department: ServiceDepartment;
  active: boolean;
  inventory_item_id: string | null;
  pre_arrival_requestable: boolean;
}
export interface StoredService extends ServiceDraft { value: string; sort_order: number }
export interface StockItem { id: string; name: string; quantity: number }
export interface GuestServicesSnapshot {
  /** Requests filed in the last 30 days. Null when they could not be counted. */
  services: (StoredService & { asked: number | null })[];
  /** Null when this role cannot see stock or it could not be read. Never means zero. */
  stock: StockItem[] | null;
  alwaysAtBooking: string[];
  version: string;
  canConfigureBooking: boolean;
}

const newPrefix = "new:";
export const newServiceId = () => newPrefix + crypto.randomUUID();
export const isNewService = (id: string) => id.startsWith(newPrefix);

export function labelProblem(list: Pick<ServiceDraft, "id" | "label">[]) {
  const seen = new Set<string>();
  for (const { id, label } of list) {
    const name = label.trim();
    if (name.length < 2 || name.length > 60) return { id, message: "Enter a name with 2 to 60 characters." };
    if (seen.has(name.toLowerCase())) return { id, message: "Another service already has this name." };
    seen.add(name.toLowerCase());
  }
}

export interface ServiceChange { what: string; title: string; from: string; to: string }

/** Every difference between the published list and the draft, in words a manager can check. */
export function serviceChanges(saved: ServiceDraft[], draft: ServiceDraft[], stockName: (id: string) => string): ServiceChange[] {
  const list: ServiceChange[] = [];
  const offered = (row: ServiceDraft) => !row.active ? "Hidden" : row.pre_arrival_requestable && row.inventory_item_id ? "Stay and booking" : "Stay only";
  const stock = (row: ServiceDraft) => row.inventory_item_id ? stockName(row.inventory_item_id) : "No stock item";
  const add = (what: string, title: string, from: string, to: string) => { list.push({ what, title, from, to }); };
  for (const row of draft) {
    const before = saved.find(item => item.id === row.id);
    const name = row.label.trim() || "New service";
    if (!before) { add(`${name} added`, name, "Not in the list", `${offered(row)}, ${serviceDepartments[row.department]}`); continue; }
    if (before.label !== row.label.trim()) add(`${before.label} renamed`, "Name guests see", before.label, name);
    if (before.department !== row.department) add(`${name} changes department`, `${name}: who handles it`, serviceDepartments[before.department], serviceDepartments[row.department]);
    if (offered(before) !== offered(row)) add(`${name} ${row.active ? "availability changed" : "hidden"}`, `${name}: offered`, offered(before), offered(row));
    if (before.inventory_item_id !== row.inventory_item_id) add(`${name} stock item changed`, `${name}: stock item`, stock(before), stock(row));
  }
  for (const row of saved) if (!draft.some(item => item.id === row.id)) add(`${row.label} deleted`, row.label, offered(row), "Deleted");
  // Compare only services guests see in both lists, so hiding one is not also reported as a move.
  const shared = (from: ServiceDraft[], other: ServiceDraft[]) => from.filter(row => row.active && other.some(item => item.active && item.id === row.id));
  const before = shared(saved, draft), after = shared(draft, saved);
  const at = before.findIndex((row, index) => row.id !== after[index].id);
  if (at >= 0) {
    const names = (rows: ServiceDraft[]) => rows.slice(at, at + 3).map(row => draft.find(item => item.id === row.id)!.label.trim()).join(", ");
    add("Order changed", "Guest order", names(before), names(after));
  }
  return list;
}

export interface PublishInput { services: ServiceDraft[]; deleted: string[] }
type Plan = { rows: StoredService[]; deleted: string[] } | { error: string; status: 400 | 403 | 409 };

/** Turn a checked draft into rows. Pure, so permissions and safety rules can be tested without a database. */
export function planPublish(existing: StoredService[], { services, deleted }: PublishInput, canConfigureBooking: boolean): Plan {
  const known = new Map(existing.map(row => [row.id, row]));
  const kept = services.filter(row => !isNewService(row.id)).map(row => row.id);
  const named = new Set([...kept, ...deleted]);
  // A service that is neither kept nor deleted on purpose must never disappear.
  if (named.size !== kept.length + deleted.length || named.size !== known.size || [...named].some(id => !known.has(id)))
    return { error: "This list changed since you opened it. Load the latest list and try again.", status: 409 };
  const problem = labelProblem(services);
  if (problem) return { error: problem.message, status: 400 };
  if (!services.some(row => row.active)) return { error: "Keep at least one service offered to guests.", status: 400 };
  const items = services.flatMap(row => row.inventory_item_id ?? []);
  if (new Set(items).size !== items.length) return { error: "A stock item can be linked to one service only.", status: 400 };
  if (!canConfigureBooking && services.some(row => {
    const before = known.get(row.id);
    return row.inventory_item_id !== (before?.inventory_item_id ?? null) || row.pre_arrival_requestable !== (before?.pre_arrival_requestable ?? false);
  })) return { error: "Only a Manager can change what guests can request at booking.", status: 403 };

  const values = new Set(existing.map(row => row.value));
  const keyFor = (label: string) => {
    // The form key never changes after this, so history stays readable. Booking requests accept 40 characters.
    const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36) || "service";
    let value = base;
    for (let n = 2; values.has(value); n++) value = `${base}_${n}`;
    values.add(value);
    return value;
  };
  const ordered = [...services.filter(row => row.active), ...services.filter(row => !row.active)];
  const rows = ordered.map((row, index): StoredService => {
    const before = known.get(row.id);
    return { id: before?.id ?? crypto.randomUUID(), value: before?.value ?? keyFor(row.label.trim()), label: row.label.trim(), department: row.department,
      active: row.active, sort_order: index + 1, inventory_item_id: row.inventory_item_id, pre_arrival_requestable: row.pre_arrival_requestable };
  });
  // Deleted services are hidden with the rest first, so a failed delete can never leave one on offer.
  const leaving = deleted.map((id, index): StoredService => {
    const row = known.get(id)!;
    return { ...row, active: false, sort_order: rows.length + index + 1, inventory_item_id: items.includes(row.inventory_item_id ?? "") ? null : row.inventory_item_id };
  });
  // Services that let go of a stock item go first, so another one can take it in the same write.
  const takes = (row: StoredService) => Number(!!row.inventory_item_id && row.inventory_item_id !== known.get(row.id)?.inventory_item_id);
  return { rows: [...leaving, ...rows].sort((a, b) => takes(a) - takes(b)), deleted };
}
