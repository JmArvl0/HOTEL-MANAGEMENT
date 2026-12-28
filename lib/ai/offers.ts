import { Type, type FunctionDeclaration } from "@google/genai";
import { NAV_ITEMS, staffSections } from "@/config/role-navigation";
import { listForRole } from "@/lib/staff-data";
import { supabase } from "@/lib/supabase";
import { shiftDate } from "@/lib/analytics/types";
import { hotelToday } from "@/lib/booking";
import { AI_TOOLS, executeAiTool, type AiActor } from "./tools";
import { GRAPHS, occupancyWeek, type GraphName } from "./graph";
import { draftStayStep } from "./stay-step";
import { ACTION_ROLES, REPORT_MAX, REQUEST_TEAMS, STAY_STEPS, type HavenAction, type Offer, type ProblemReport } from "./actions";
import { ASK_RECORDS } from "./ask";
import { hasAttention, type Place } from "./attention";
import { loadAttention } from "./attention-data";

/**
 * The buttons under an answer. The AI picks from a list HAVEN made for this person from the current records,
 * or drafts a problem report. It changes nothing: the person confirms, and the page's own route does the work.
 */
const text = (description: string) => ({ type: Type.STRING, description });
const LIST: FunctionDeclaration = {
  name: "getPossibleActions", parameters: { type: Type.OBJECT, properties: {} },
  description: "The steps this person can confirm here now, each with a ref. Call it whenever they want something started, taken, claimed, finished, closed, approved or declined.",
};
const PICK: FunctionDeclaration = {
  name: "offerActions", description: "Shows up to 3 buttons under your answer. Use refs from getPossibleActions, or page refs from your instructions, that match what the person asked for.",
  parameters: { type: Type.OBJECT, properties: { refs: { type: Type.ARRAY, items: { type: Type.STRING } } }, required: ["refs"] },
};
const REPORT: FunctionDeclaration = {
  name: "offerProblemReport", description: "Shows a repair report the person can check, change and send. Use it when they say something in a room is broken or unsafe. Never use it for a person who is sick, hurt or in danger. Ask for the room number first if they did not give one.",
  parameters: { type: Type.OBJECT, properties: { room: text("The room number the person gave"), problem: text("What is wrong, always in English. Translate Tagalog or Taglish into one simple English sentence, such as \"The air conditioning is broken.\" Use only what the person said. No guest names.") }, required: ["room", "problem"] },
};
/** The AI must turn "until Sunday" into a date, and it counts weekdays badly, so it gets the next days by name. */
const nextDays = (today: string) => Array.from({ length: 8 }, (_, ahead) => shiftDate(today, ahead)).map(date => `${new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(new Date(`${date}T00:00:00Z`))} ${date}`).join(", ");
const stayTool = (today: string): FunctionDeclaration => ({
  name: "offerStayStep",
  description: `Shows a card for the guest staying in a room, filled in and ready to confirm. Use it when they want to extend a stay, move a guest to another room, add something a guest asked for (towels, pillows, a wake-up call), check a guest in or out, or take a payment. Ask for the room number first if they did not give one. It finds the guest and checks the room itself, so call it at once without reading other records. Something broken is a problem report, not this. If they want to move a guest because something is broken, call both. Today and the next days: ${nextDays(today)}.`,
  parameters: { type: Type.OBJECT, properties: {
    step: { type: Type.STRING, enum: [...STAY_STEPS], description: "extend: more nights. change-room: move to another room. request: something the guest needs. check-in, check-out and payment open their own screen." },
    room: text("The room number the guest is in, as the person gave it"),
    until: text("extend only: the new check-out date as YYYY-MM-DD, if they gave a day"),
    nights: { type: Type.NUMBER, description: "extend only: how many more nights, if they gave a number of nights" },
    newRoom: text("change-room only: the new room number, if they gave one"),
    reason: text("extend or change-room only: why, in English, only if they said why"),
    request: text("request only: what the guest needs, as one short English sentence. Use only what the person said. No guest names."),
    team: { type: Type.STRING, enum: [...REQUEST_TEAMS], description: "request only: who handles it" },
  }, required: ["step", "room"] },
});
const graphTool = (names: GraphName[]): FunctionDeclaration => ({
  name: "showGraph", description: `Draws a small graph under your answer and gives you its figures. Use it when they ask to see or show one of these, or ask for a graph, chart or trend: ${names.map(name => `${name} (${GRAPHS[name].about})`).join(", ")}. Not for a question with a one-word or one-number answer.`,
  parameters: { type: Type.OBJECT, properties: { graph: { type: Type.STRING, enum: names, description: "Which graph" } }, required: ["graph"] },
});
const OFFER_MAX = 3;
const OPEN_TASKS = ["pending", "assigned", "in_progress", "deferred"];
const canReport = (role: AiActor["role"]) => role === "front_desk" || role === "housekeeping" || role === "maintenance";

function pagesFor(role: AiActor["role"]): { place: Place; name: string }[] {
  if (!hasAttention(role)) return [];
  if (role === "owner" || role === "admin") {
    const seen = new Map<Place, string>();
    for (const record of Object.values(ASK_RECORDS)) { const place = record[role]; if (place && !seen.has(place)) seen.set(place, record.name); }
    return [...seen].map(([place, name]) => ({ place, name }));
  }
  const allowed = staffSections(role);
  return NAV_ITEMS.filter(item => !item.hidden && allowed.includes(item.section)).map(item => ({ place: item.section, name: item.label }));
}

async function draftReport({ userId, role }: AiActor, args: Record<string, unknown>): Promise<ProblemReport | string> {
  const room = String(args.room ?? "").replace(/^\s*room\s*/i, "").trim().slice(0, 20), problem = String(args.problem ?? "").trim().slice(0, REPORT_MAX);
  if (!room || problem.length < 3) return "Ask for the room number and what is wrong.";
  if (role === "housekeeping") {
    const here = (await listForRole("housekeeping_tasks", role)).filter(task => String(task.room_number ?? "") === room && OPEN_TASKS.includes(String(task.status)));
    const task = here.find(row => row.assigned_user_id === userId) ?? here[0];
    return task ? { via: "task", id: task.id, room, problem, priority: null, reporter: role } : `There is no open cleaning task for room ${room}. They can tell Front Desk, who can report it.`;
  }
  if (!supabase) throw new Error("Rooms need the hotel database.");
  const { data, error } = await supabase.from("rooms").select("id").eq("number", room).maybeSingle();
  if (error) throw error;
  return data ? { via: "room", id: String(data.id), room, problem, priority: null, reporter: role } : `There is no room ${room}. Ask for the right room number.`;
}

/** `onRead` is told which record a graph was drawn from, so the answer names its source like any other. */
export function createOffers(actor: AiActor, onRead: (record: string) => void = () => {}) {
  const offer: Offer = { actions: [], report: null, pages: [], stay: null, graph: null };
  const graphs = (Object.keys(GRAPHS) as GraphName[]).filter(name => AI_TOOLS[GRAPHS[name].record].allow(actor.role));
  const pages = pagesFor(actor.role);
  let actions: HavenAction[] | null = null;
  const handlers: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {
    async getPossibleActions() {
      if (!supabase || !hasAttention(actor.role)) throw new Error("Actions need the hotel database.");
      const role = actor.role, { items, missed } = await loadAttention({ client: supabase, actorId: actor.userId, role });
      actions = items.flatMap(item => item.actions ?? []).filter(action => ACTION_ROLES[action.kind].includes(role));
      return { actions: actions.map((action, index) => ({ ref: `do:${index}`, what: action.label })), couldNotBeRead: missed };
    },
    async offerActions({ refs }) {
      const wanted = [...new Set(Array.isArray(refs) ? refs.map(String) : [])];
      offer.actions = wanted.flatMap(ref => ref.startsWith("do:") ? actions?.[Number(ref.slice(3))] ?? [] : []).slice(0, OFFER_MAX);
      offer.pages = pages.filter(({ place }) => wanted.includes(`open:${place}`)).map(({ place }) => place).slice(0, OFFER_MAX - offer.actions.length);
      return { buttonsShown: offer.actions.length + offer.pages.length, note: "Nothing has changed yet. The person must press and confirm." };
    },
    async offerProblemReport(args) {
      const report = await draftReport(actor, args);
      if (typeof report === "string") return { shown: false, note: report };
      offer.report = report;
      return { shown: true, note: "Nothing is sent yet. The person must check and send it." };
    },
    async offerStayStep(args) {
      const stay = await draftStayStep(args);
      if (typeof stay === "string") return { shown: false, note: stay };
      offer.stay = stay;
      return { shown: true, room: stay.room, checkOutNow: stay.checkOut, newCheckOut: stay.newCheckOut, newRoom: stay.newRoom || undefined, note: "Nothing is saved yet. The card checks the room and the price. Say in one short sentence to check the card and press its button." };
    },
    async showGraph({ graph: name }) {
      if (!graphs.includes(name as GraphName)) return { shown: false, note: "This graph is not available to this person." };
      const { record, draw } = GRAPHS[name as GraphName];
      const forecast = await executeAiTool(record, actor);
      const data = name === "occupancy" ? occupancyWeek(forecast) : forecast;
      offer.graph = draw(data);
      onRead(record);
      return { shown: Boolean(offer.graph), figures: data, note: offer.graph ? "The graph is under your answer. Say in one or two short sentences what stands out in it. Do not list its figures or mention a button." : "There are no figures to draw yet. Say so." };
    },
  };
  const declarations = [LIST, PICK, ...(canReport(actor.role) ? [REPORT] : []), ...(actor.role === "front_desk" ? [stayTool(hotelToday())] : []), ...(graphs.length ? [graphTool(graphs)] : [])];
  return {
    offer, declarations,
    /** Fixed for the role, so the AI can offer a page without another call. */
    /** One line about the page on screen, or nothing when the page is not one of this person's. */
    onPage: (place: string | undefined) => { const page = pages.find(entry => entry.place === place); return page ? `The person has the ${page.name} page open. When they say "this" or "here", they mean that page.` : ""; },
    pageList: `Pages this person can open: ${pages.map(({ place, name }) => `${name} (ref open:${place})`).join(", ")}.`,
    has: (name: string) => declarations.some(tool => tool.name === name),
    run: (name: string, args: Record<string, unknown> = {}) => handlers[name](args),
  };
}
