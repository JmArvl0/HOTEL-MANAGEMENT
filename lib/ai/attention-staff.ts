import { comeBackLater, failedInspections, lowSupplies, myGuestRequests, priorityReasons, withRequestProgress } from "@/lib/housekeeping-home";
import type { FrontDeskToday } from "@/lib/front-desk-today";
import type { HomeOrder, MaintenanceHome } from "@/lib/maintenance-home";
import type { RecordItem } from "@/lib/types";
import type { HavenAction } from "./actions";
import { clock, count, peso, plural, type AttentionItem, type Read } from "./attention";

/**
 * The daily list for Front Desk, Housekeeping, Maintenance and the System Administrator. Same promise as
 * the Owner's and Manager's list: fixed rules over records, and nothing unread is treated as clear.
 * Guest names and written notes go in `lines` only. `fact`, `context` and `next` can reach the AI, `lines` never do.
 */
type Built = { items: AttentionItem[]; missed: string[] };
type Draft = Omit<AttentionItem, "at" | "mark"> & { mark: string | number };

const SHOWN = 5;
const SOON_MINUTES = 60;
const LATE_MINUTES = 30;
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const marks = (rows: { id: string }[]) => rows.map(row => row.id).sort().join();

function list() {
  const items: AttentionItem[] = [], missed: string[] = [];
  return {
    items, missed,
    add: (at: string, draft: Draft) => { items.push({ ...draft, mark: String(draft.mark), at }); },
    /** The data when it was read. Otherwise the source is named as not checked. */
    from<T>(name: string, { data, at }: Read<T>): { data: T; at: string } | null {
      if (data !== null && at) return { data, at };
      missed.push(name); return null;
    },
  };
}

interface DeskRequest { id: string; room: string | null; text: string }
export interface DeskRequests { toReview: number; reviewLate: number; own: number; ownLate: number; batches: DeskRequest[]; ownList: (DeskRequest & { started: boolean })[] }
const requestRoom = ({ room }: DeskRequest) => room ? `room ${room}` : "a guest without a room";
/** Several guests can be without a room, so on screen their buttons say what each one asked for. */
const requestLabel = ({ room, text }: DeskRequest, label: string, short: string) => room ? { label } : { label, shown: `${short}: ${text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text}` };
/** The button names the room. What the guest wrote is only in the lines above it. */
const requestLine = (request: DeskRequest): [string, string] => [request.room ? `Room ${request.room}` : "No room yet", request.text];
export interface DeskSources { today: Read<FrontDeskToday>; requests: Read<DeskRequests>; rides: Read<number>; cash: Read<{ openedOn: string | null; mine: boolean }> }

export function frontDeskItems({ today, requests, rides, cash }: DeskSources): Built {
  const out = list(), desk = out.from("Arrivals and departures", today);
  if (desk) {
    const { arrivals, departures, transfers, replaceRooms = [], followUp, now } = desk.data, at = desk.at, source = "Today's bookings", place = "reservations" as const;
    const soon = (time: string | null) => time !== null && minutes(time) <= minutes(now) + SOON_MINUTES;
    if (replaceRooms.length) out.add(at, {
      id: "replace", mark: marks(replaceRooms), tone: "bad", verb: "Assign", place, source: "Bookings and room blocks",
      fact: plural(replaceRooms.length, "booking needs another room", "bookings need another room"), context: "Maintenance blocked the assigned room",
      lines: replaceRooms.slice(0, SHOWN).map(row => [row.guestName, `Room ${row.roomNumber}, arrives ${row.checkIn === desk.data.today ? "today" : row.checkIn}`]),
      next: "Give each booking a different room before the guest arrives.",
    });
    const overdue = departures.filter(row => row.overdue);
    if (overdue.length) out.add(at, {
      id: "checkout", mark: marks(overdue), tone: "bad", verb: "Check out", place, source,
      fact: plural(overdue.length, "guest is past checkout", "guests are past checkout"), context: `${overdue.length === 1 && overdue[0].roomNumber ? `Room ${overdue[0].roomNumber}, due` : "Due"} to leave before today`,
      lines: overdue.slice(0, SHOWN).map(row => [row.guestName, row.roomNumber ? `Room ${row.roomNumber}` : "No room number"]),
      next: "Ask if they are staying longer. Extend the stay, or settle the bill and check them out.",
    });
    const alerts = arrivals.filter(row => row.flags.some(flag => flag.type === "do_not_rent" || flag.type === "security_alert"));
    if (alerts.length) out.add(at, {
      id: "alert", mark: marks(alerts), tone: "bad", verb: "Check", place, source: "Guest alerts",
      fact: plural(alerts.length, "arrival has a guest alert", "arrivals have a guest alert"), context: "Read it before check-in",
      lines: alerts.slice(0, SHOWN).map(row => [row.guestName, row.flags.some(flag => flag.type === "do_not_rent") ? "Do not rent" : "Security alert"]),
      next: "Do not check them in until the Manager decides.",
    });
    const replaced = new Set(replaceRooms.map(row => row.id));
    const noRoom = arrivals.filter(row => (!row.hasRoom || !row.roomReady) && !replaced.has(row.id));
    const first = noRoom.map(row => row.expectedArrival).filter((time): time is string => time !== null).sort()[0];
    if (noRoom.length) out.add(at, {
      id: "arrivals", mark: marks(noRoom), tone: noRoom.some(row => soon(row.expectedArrival)) ? "bad" : "warn", verb: "Assign", place, source: "Today's arrivals and rooms",
      fact: plural(noRoom.length, "arrival has no ready room", "arrivals have no ready room"), context: first ? `First guest at ${clock(first)}` : "No arrival times given",
      lines: noRoom.slice(0, SHOWN).map(row => [row.guestName, `${row.hasRoom ? `Room ${row.roomNumber ?? ""} is not ready` : `No room yet, ${row.roomType}`}${row.expectedArrival ? `, ${clock(row.expectedArrival)}` : ""}`]),
      next: "Assign a clean room, or ask Housekeeping when the room will be ready.",
    });
    const ready = (followUp?.approvals ?? []).filter(row => row.actionable);
    if (ready.length) out.add(at, {
      id: "approvals", mark: ready.length, tone: "warn", verb: "Do", place: "approvals", source: "Approval requests",
      fact: plural(ready.length, "approved request to finish", "approved requests to finish"), context: "The decision is made",
      lines: ready.slice(0, SHOWN).map((row, index) => [`Request ${index + 1}`, row.step]), next: "Open the request and complete the last step.",
    });
    const rideTimes = (transfers ?? []).filter(trip => { const wait = minutes(trip.time) - minutes(now); return wait >= 0 && wait <= SOON_MINUTES; });
    if (transfers === null) out.missed.push("Rides");
    else if (rideTimes.length) out.add(at, {
      id: "rides", mark: marks(rideTimes), tone: rideTimes.some(trip => !trip.driver) ? "bad" : "warn", verb: "Check", place: "transportation", source: "Rides for today",
      fact: plural(rideTimes.length, "ride in the next hour", "rides in the next hour"), context: `First at ${clock(rideTimes[0].time)}`,
      lines: rideTimes.slice(0, SHOWN).map(trip => [`${clock(trip.time)}, ${trip.guestName}`, trip.driver ? `Driver: ${trip.driver}` : "No driver yet"]),
      next: "Confirm the driver and tell the guest where to wait.",
    });
    const owing = departures.filter(row => !row.overdue && row.balance !== null && row.balance > 0);
    if (owing.length) out.add(at, {
      id: "balances", mark: owing.map(row => `${row.id}:${row.balance}`).join(), tone: "warn", verb: "Collect", place, source: "Today's departures and folios",
      fact: plural(owing.length, "guest leaving today still owes", "guests leaving today still owe"), context: `${peso(owing.reduce((sum, row) => sum + Math.round((row.balance ?? 0) * 100), 0) / 100)} in total`,
      lines: owing.slice(0, SHOWN).map(row => [`${row.guestName}${row.roomNumber ? `, room ${row.roomNumber}` : ""}`, peso(row.balance ?? 0)]), next: "Take the payment before checkout.",
    });
    const late = arrivals.filter(row => row.minutesLate >= LATE_MINUTES);
    if (late.length) out.add(at, {
      id: "late", mark: marks(late), tone: "watch", verb: "Check", place, source: "Today's arrivals",
      fact: plural(late.length, "guest is later than expected", "guests are later than expected"), context: "Not checked in yet",
      lines: late.slice(0, SHOWN).map(row => [row.guestName, `Expected ${clock(row.expectedArrival!)}`]), next: "Contact the guest and save the new arrival time.",
    });
    if (followUp?.handovers) out.add(at, handover(followUp.handovers));
    if (followUp?.handovers === null) out.missed.push("Handover notes");
    if (followUp?.approvals === null) out.missed.push("Approvals");
  }
  const work = out.from("Guest requests", requests);
  if (work) {
    const { toReview, reviewLate, own, ownLate, batches, ownList } = work.data;
    if (toReview) out.add(work.at, {
      id: "requests", mark: toReview, tone: reviewLate ? "bad" : "warn", verb: "Review", place: "guest_requests", source: "Guest requests",
      fact: plural(toReview, "guest request to review", "guest requests to review"), context: reviewLate ? `${count(reviewLate)} past due` : "No one can start until you do",
      lines: batches.length ? batches.slice(0, SHOWN).map(requestLine) : [["Waiting for review", count(toReview)], ["Past due", count(reviewLate)]], next: "Approve or decline the one that has waited longest.",
      actions: batches.slice(0, SHOWN).flatMap((batch): HavenAction[] => [
        { kind: "request-approve", id: batch.id, ...requestLabel(batch, `Approve the request for ${requestRoom(batch)}`, "Approve"), effect: `Approves everything in it: ${batch.text}. The team can start and the guest is told.` },
        { kind: "request-decline", id: batch.id, ...requestLabel(batch, `Decline the request for ${requestRoom(batch)}`, "Decline"), effect: "The guest gets your reason, so write it for them." },
      ]),
    });
    if (own) out.add(work.at, {
      id: "own-requests", mark: own, tone: ownLate ? "bad" : "warn", verb: "Do", place: "guest_requests", source: "Guest requests",
      fact: plural(own, "guest request for Front Desk", "guest requests for Front Desk"), context: ownLate ? `${count(ownLate)} past due` : "Approved and not finished",
      lines: ownList.length ? ownList.slice(0, SHOWN).map(requestLine) : [["To finish", count(own)], ["Past due", count(ownLate)]], next: "Finish the request, then mark it done.",
      actions: ownList.slice(0, SHOWN).map((request): HavenAction => request.started
        ? { kind: "request-done", id: request.id, ...requestLabel(request, `Mark the request for ${requestRoom(request)} as done`, "Mark as done"), effect: "The guest request closes." }
        : { kind: "request-start", id: request.id, ...requestLabel(request, `Start the request for ${requestRoom(request)}`, "Start"), effect: "Your team sees that you are on it." }),
    });
  }
  const trips = out.from("Rides to confirm", rides);
  if (trips?.data) out.add(trips.at, {
    id: "new-rides", mark: trips.data, tone: "warn", verb: "Review", place: "transportation", source: "Ride requests",
    fact: plural(trips.data, "new ride request", "new ride requests"), context: "Not reviewed yet", lines: [["New requests", count(trips.data)]], next: "Check the time and the pickup place, then send it on.",
  });
  const drawer = out.from("Cash shift", cash);
  if (drawer?.data.openedOn && desk && drawer.data.openedOn < desk.data.today) out.add(drawer.at, {
    id: "drawer", mark: drawer.data.openedOn, tone: "bad", verb: drawer.data.mine ? "Close" : "Check", place: "cash_shifts", source: "Cash shifts",
    fact: "Cash shift still open from an earlier day", context: drawer.data.mine ? "You opened it" : "Someone else opened it", lines: [["Opened", drawer.data.openedOn]],
    next: drawer.data.mine ? "Count the cash, close the shift, then open a new one." : "Ask the person who opened it, or the Manager, to count and close it.",
  });
  else if (drawer && !drawer.data.openedOn && desk?.data.departures.some(row => (row.balance ?? 0) > 0)) out.add(drawer.at, {
    id: "drawer", mark: "none", tone: "warn", verb: "Open", place: "cash_shifts", source: "Cash shifts",
    fact: "No cash shift is open", context: "Guests still have to pay today", lines: [["Open shift", "None"]], next: "Open a cash shift before you take a cash payment.",
  });
  return { items: sortByOrder(out.items, DESK_ORDER), missed: out.missed };
}
const DESK_ORDER = ["replace", "checkout", "alert", "arrivals", "rides", "requests", "own-requests", "approvals", "balances", "drawer", "new-rides", "late", "handover"];
/** Urgent items first. Items of the same urgency keep the order of the role's work. */
const TONES = { bad: 0, warn: 1, watch: 2 };
const sortByOrder = (items: AttentionItem[], order: string[]) => items.sort((a, b) => TONES[a.tone] - TONES[b.tone] || order.indexOf(a.id) - order.indexOf(b.id));

const handover = (open: number): Draft => ({
  id: "handover", mark: open, tone: "warn", verb: "Read", place: "team_operations", source: "Operational Handover",
  fact: plural(open, "handover note for you", "handover notes for you"), context: "Left by an earlier shift", lines: [["Open notes", count(open)]], next: "Read the note, do what it asks, then mark it done.",
});
function handoverItem(out: ReturnType<typeof list>, handovers: Read<number>) {
  const notes = out.from("Handover notes", handovers);
  if (notes?.data) out.add(notes.at, handover(notes.data));
}

export interface CareSources { tasks: Read<RecordItem[]>; requests: Read<RecordItem[]>; supplies: Read<RecordItem[]>; handovers: Read<number> }
const OPEN_CARE = ["pending", "assigned", "deferred", "in_progress"];
const room = (task: RecordItem) => task.room_number ? `Room ${task.room_number}` : "Hotel area";
const named = (place: string) => place.charAt(0).toLowerCase() + place.slice(1);

/** The next step of a task. Finishing a room shows its checklist, and confirming says that every item is done. */
function careAction(task: RecordItem): HavenAction[] {
  const at = named(room(task)), started = task.status === "in_progress", request = String(task.guest_request_id ?? "");
  if (task.task_type === "guest_request") return !request ? [] : [started
    ? { kind: "request-done", id: request, label: `Mark the request for ${at} as done`, effect: "The guest request closes." }
    : { kind: "request-start", id: request, label: `Start the request for ${at}`, effect: "Your team sees that you are on it." }];
  if (!task.assigned_user_id) return [{ kind: "task-take", id: task.id, label: `Take ${at}`, effect: "It goes on your list, so nobody else takes it." }];
  if (started) return [{ kind: "task-finish", id: task.id, label: `Finish cleaning ${at}`, effect: "Confirm only if all of these are done. Report any damage first." }];
  return [{ kind: "task-start", id: task.id, label: `Start cleaning ${at}`, effect: "The room shows as being cleaned by you." }];
}
function repairAction(order: HomeOrder): HavenAction[] {
  const at = named(where(order));
  if (order.unassigned) return [{ kind: "repair-claim", id: order.id, label: `Claim the repair in ${at}`, effect: "It goes on your list, so nobody else takes it." }];
  return order.status === "in_progress" ? [] : [{ kind: "repair-start", id: order.id, label: `Start the repair in ${at}`, effect: "Your team sees that you are working on it." }];
}

/** What this housekeeper can work on now, each task in one group only. */
export function careGroups(rows: RecordItem[], requests: RecordItem[], userId: string, today: string) {
  const tasks = withRequestProgress(rows, requests), used = new Set<string>();
  const take = (found: RecordItem[]) => { const fresh = found.filter(task => !used.has(task.id)); fresh.forEach(task => used.add(task.id)); return fresh; };
  const open = tasks.filter(task => OPEN_CARE.includes(String(task.status)) && task.task_type !== "inspection" && task.maintenance_blocked !== true);
  // As on the Housekeeping home: a request counts only when it is approved and assigned to this person.
  const ids = new Set(myGuestRequests(rows, requests, userId).map(({ request }) => request.id));
  const doable = (task: RecordItem) => task.task_type !== "guest_request" || ids.has(String(task.guest_request_id ?? ""));
  const mine = open.filter(task => task.assigned_user_id === userId && doable(task)), free = open.filter(task => !task.assigned_user_id && task.task_type !== "guest_request");
  const later = take(comeBackLater(mine));
  const guest = take(mine.filter(task => ids.has(String(task.guest_request_id ?? ""))));
  const returned = failedInspections(open, userId), reasons = new Map(returned.map(({ task, reason }) => [task.id, reason]));
  const sentBack = take(returned.map(({ task }) => task));
  const arriving = (task: RecordItem) => task.next_arrival === today;
  return { later, guest, sentBack, reasons, mineArriving: take(mine.filter(arriving)), freeArriving: take(free.filter(arriving)), mine: take(mine), free: take(free) };
}

export function housekeepingItems({ tasks, requests, supplies, handovers }: CareSources, userId: string, today: string, now: Date): Built {
  const out = list(), care = out.from("Cleaning tasks", tasks), asked = out.from("Guest requests", requests), place = "housekeeping_tasks" as const, source = "Housekeeping tasks";
  if (care) {
    const groups = careGroups(care.data, asked?.data ?? [], userId, today), at = care.at;
    const why = (task: RecordItem): [string, string] => [room(task), groups.reasons.get(task.id) || priorityReasons(task, now)[0].text];
    const add = (id: string, rows: RecordItem[], tone: AttentionItem["tone"], verb: AttentionItem["verb"], one: string, many: string, context: string, next: string, target: AttentionItem["place"] = place) => {
      if (rows.length) out.add(at, { id, mark: marks(rows), tone, verb, place: target, source, fact: plural(rows.length, one, many), context, lines: rows.slice(0, SHOWN).map(why), next, actions: id === "later" ? [] : rows.slice(0, SHOWN).flatMap(careAction) });
    };
    const times = groups.mineArriving.map(task => String(task.next_arrival_time ?? "")).filter(time => /^\d{2}:\d{2}/.test(time)).sort();
    add("my-arrivals", groups.mineArriving, "bad", "Clean", "of your rooms has a guest today", "of your rooms have guests today", times[0] ? `First guest at ${clock(times[0])}` : "Clean these first", "Clean the room with the earliest guest first.");
    add("sent-back", groups.sentBack, "bad", "Clean", "room was sent back", "rooms were sent back", "It needs another cleaning", "Read the reason, fix it, then finish the checklist again.");
    add("my-requests", groups.guest, "warn", "Do", "guest request for you", "guest requests for you", "A guest is waiting", "Bring what the guest asked for, then mark it done.", "guest_requests");
    add("free-arrivals", groups.freeArriving, "warn", "Take", "arrival room has no housekeeper", "arrival rooms have no housekeeper", "Guests arrive today", "Take a room you can finish before the guest arrives.");
    add("my-rooms", groups.mine, "warn", "Do", "task on your list", "tasks on your list", "No guest arriving today", "Continue the room you started, then follow the list order.");
    add("free-rooms", groups.free, "watch", "Take", "task has no housekeeper", "tasks have no housekeeper", "No guest arriving today", "Take one when your own rooms are done.");
    add("later", groups.later, "watch", "Later", "room asked not to be disturbed", "rooms asked not to be disturbed", "Come back later", "Do not knock. Check again later in your shift.");
  }
  const stock = out.from("Supplies", supplies);
  if (stock) lowStock(out, lowSupplies(stock.data), stock.at);
  handoverItem(out, handovers);
  return { items: sortByOrder(out.items, CARE_ORDER), missed: out.missed };
}
const CARE_ORDER = ["my-arrivals", "sent-back", "my-requests", "free-arrivals", "my-rooms", "handover", "supplies", "free-rooms", "later"];

function lowStock(out: ReturnType<typeof list>, low: RecordItem[], at: string) {
  if (!low.length) return;
  const empty = low.filter(item => Number(item.quantity) <= 0).length;
  out.add(at, {
    id: "supplies", mark: low.map(item => `${item.id}:${item.quantity}`).join(), tone: empty ? "warn" : "watch", verb: "Check", place: "inventory", source: "Hotel Supplies",
    fact: low.length === 1 ? `Low stock: ${String(low[0].name)}` : `${count(low.length)} supplies are running low`, context: empty ? `${count(empty)} out of stock` : "At or below the reorder point",
    lines: low.slice(0, SHOWN).map(item => [String(item.name), `${count(Number(item.quantity))} ${String(item.unit ?? "left")}`]), next: "Tell the Manager so it can be ordered.",
  });
}

export interface RepairSources { home: Read<MaintenanceHome>; toClose: Read<{ id: string; room_number: string | null; target_label: string | null }[]>; supplies: Read<RecordItem[]>; handovers: Read<number> }
const URGENT = ["critical", "urgent", "high"];
const where = (order: Pick<HomeOrder, "room">) => order.room ? /^\d/.test(order.room) ? `Room ${order.room}` : order.room : "Hotel facility";

/** Open repairs this technician has or can take, each in one group only. The order comes from Haven Repairs. */
export function repairGroups(orders: HomeOrder[]) {
  const used = new Set<string>();
  const take = (test: (order: HomeOrder) => boolean) => { const fresh = orders.filter(order => !used.has(order.id) && (order.mine || order.unassigned) && test(order)); fresh.forEach(order => used.add(order.id)); return fresh; };
  const waiting = take(order => order.status === "waiting_parts" || order.status === "deferred");
  return { waiting, arrivals: take(order => order.arrivalToday), urgent: take(order => order.unassigned && URGENT.includes(order.priority)), mine: take(order => order.mine), free: take(order => order.unassigned) };
}

export function maintenanceItems({ home, toClose, supplies, handovers }: RepairSources): Built {
  const out = list(), work = out.from("Repairs", home), place = "maintenance_orders" as const, source = "Maintenance orders";
  if (work) {
    const groups = repairGroups(work.data.orders), at = work.at;
    const line = (order: HomeOrder): [string, string] => [where(order), `${order.issue}${order.unassigned ? ", not claimed" : ""}`];
    const add = (id: string, rows: HomeOrder[], tone: AttentionItem["tone"], verb: AttentionItem["verb"], one: string, many: string, context: string, next: string) => {
      if (rows.length) out.add(at, { id, mark: marks(rows), tone, verb, place, source, fact: plural(rows.length, one, many), context, lines: rows.slice(0, SHOWN).map(line), next, actions: rows.slice(0, SHOWN).flatMap(repairAction) });
    };
    const firstGuest = groups.arrivals.map(order => order.arrivalTime).filter((time): time is string => time !== null).sort()[0];
    add("repair-arrivals", groups.arrivals, "bad", "Repair", "repair affects a guest today", "repairs affect guests today", firstGuest ? `First guest at ${clock(firstGuest)}` : "Guests arrive in these rooms today", "Do these first. Tell Front Desk early if a room will not be ready.");
    add("repair-urgent", groups.urgent, "bad", "Claim", "urgent repair is not claimed", "urgent repairs are not claimed", "High priority or above", "Claim it, then check if the room is safe to use.");
    const started = groups.mine.filter(order => order.status === "in_progress").length;
    add("repair-mine", groups.mine, "warn", "Do", "repair on your list", "repairs on your list", started ? `${count(started)} started` : "Not started yet", "Finish what you started before you claim another.");
    add("repair-waiting", groups.waiting, "watch", "Check", "repair is on hold", "repairs are on hold", "Waiting for parts or postponed", "Check if the parts arrived, then start it again.");
    add("repair-free", groups.free, "watch", "Claim", "repair is not claimed", "repairs are not claimed", "Normal or low priority", "Claim one when your own repairs are done.");
    const service = work.data.preventive?.overdue ?? [];
    if (service.length) out.add(at, {
      id: "service", mark: marks(service), tone: "warn", verb: "Do", place, source: "Equipment register",
      fact: plural(service.length, "equipment check is overdue", "equipment checks are overdue"), context: `Oldest: ${count(Math.abs(service[0].days))} ${service[0].days === -1 ? "day" : "days"} late`,
      lines: service.slice(0, SHOWN).map(row => [row.name, `Due ${row.dueDate}`]), next: "Service the oldest one first.",
    });
    const repeats = work.data.repeats.filter(row => row.open);
    if (repeats.length) out.add(at, {
      id: "repeats", mark: repeats.map(row => `${row.room}:${row.category}:${row.orders}`).join(), tone: "watch", verb: "Check", place, source: "Repairs in the last 90 days",
      fact: plural(repeats.length, "room has a repeating problem", "rooms have a repeating problem"), context: "Same problem in 90 days", lines: repeats.slice(0, SHOWN).map(row => [`Room ${row.room}`, `${row.category}, ${count(row.orders)} times`]),
      next: "Look for the cause, not only the quick fix.",
    });
  }
  const fixed = out.from("Repairs to close", toClose);
  if (fixed?.data.length) out.add(fixed.at, {
    id: "repair-close", mark: marks(fixed.data), tone: "warn", verb: "Close", place, source,
    fact: plural(fixed.data.length, "fixed repair to close", "fixed repairs to close"), context: "Done but still open",
    lines: fixed.data.slice(0, SHOWN).map(row => [row.room_number ? `Room ${row.room_number}` : row.target_label ?? "Hotel facility", "Fixed, not closed"]), next: "Close it so the room can be used again.",
    actions: fixed.data.slice(0, SHOWN).map(row => ({ kind: "repair-close", id: row.id, label: `Close the repair in ${row.room_number ? `room ${row.room_number}` : row.target_label ?? "the hotel facility"}`, effect: "The repair is finished and leaves your list." })),
  });
  const stock = out.from("Supplies", supplies);
  if (stock) lowStock(out, lowSupplies(stock.data, "maintenance"), stock.at);
  handoverItem(out, handovers);
  return { items: sortByOrder(out.items, REPAIR_ORDER), missed: out.missed };
}
const REPAIR_ORDER = ["repair-arrivals", "repair-urgent", "repair-mine", "repair-close", "service", "handover", "supplies", "repair-waiting", "repair-free", "repeats"];

export interface Connections { connections: { partner: string; messages: Record<string, number> }[]; messagesThatNeedReview: number }
export interface AdminSources { connections: Read<Connections>; accounts: Read<{ recoveryRequiredUsers: number; suspendedUsers: number }>; failedSignIns: Read<number>; forecast: Read<{ failed: boolean }> }

export function adminItems({ connections, accounts, failedSignIns, forecast }: AdminSources): Built {
  const out = list(), links = out.from("Connections", connections), people = out.from("Accounts", accounts), failures = out.from("Failed sign-ins", failedSignIns), daily = out.from("Daily forecast", forecast);
  const parked = links?.data.messagesThatNeedReview;
  if (links && parked) out.add(links.at, {
    id: "messages", mark: parked, tone: "bad", verb: "Review", place: "integration_status", source: "Integration Status",
    fact: plural(parked, "system message needs review", "system messages need review"), context: "Sending has stopped", lines: [["Stopped messages", count(parked)]], next: "Read the reason, fix it, then send the message again.",
  });
  if (people?.data.recoveryRequiredUsers) out.add(people.at, {
    id: "recovery", mark: people.data.recoveryRequiredUsers, tone: "bad", verb: "Review", place: "users", source: "Users & Staff",
    fact: plural(people.data.recoveryRequiredUsers, "account needs recovery", "accounts need recovery"), context: "They cannot sign in", lines: [["Need recovery", count(people.data.recoveryRequiredUsers)], ["Suspended", count(people.data.suspendedUsers)]], next: "Confirm who it is before you restore access.",
  });
  if (daily?.data.failed) out.add(daily.at, {
    id: "forecast", mark: "failed", tone: "warn", verb: "Check", place: "system", source: "System Health",
    fact: "The last forecast update failed", context: "Forecasts may be old", lines: [["Last update", "Failed"]], next: "Open System Health to see the last good update.",
  });
  if (failures?.data) out.add(failures.at, {
    id: "sign-ins", mark: failures.data, tone: "watch", verb: "Watch", place: "security", source: "Security events",
    fact: plural(failures.data, "failed sign-in", "failed sign-ins"), context: "In the last 24 hours", lines: [["Failed sign-ins", count(failures.data)]], next: "Look for many failures on one account.",
  });
  return { items: sortByOrder(out.items, ["messages", "recovery", "forecast", "sign-ins"]), missed: out.missed };
}
