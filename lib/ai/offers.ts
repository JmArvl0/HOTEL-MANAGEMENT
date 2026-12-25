import { Type, type FunctionDeclaration } from "@google/genai";
import { NAV_ITEMS, staffSections } from "@/config/role-navigation";
import { listForRole } from "@/lib/staff-data";
import { supabase } from "@/lib/supabase";
import type { AiActor } from "./tools";
import { ACTION_ROLES, REPORT_MAX, type HavenAction, type Offer, type ProblemReport } from "./actions";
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
    return task ? { via: "task", id: task.id, room, problem, priority: null } : `There is no open cleaning task for room ${room}. They can tell Front Desk, who can report it.`;
  }
  if (!supabase) throw new Error("Rooms need the hotel database.");
  const { data, error } = await supabase.from("rooms").select("id").eq("number", room).maybeSingle();
  if (error) throw error;
  return data ? { via: "room", id: String(data.id), room, problem, priority: null } : `There is no room ${room}. Ask for the right room number.`;
}

export function createOffers(actor: AiActor) {
  const offer: Offer = { actions: [], report: null, pages: [] };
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
  };
  const declarations = canReport(actor.role) ? [LIST, PICK, REPORT] : [LIST, PICK];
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
