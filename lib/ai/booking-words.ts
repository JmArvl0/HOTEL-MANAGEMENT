import { isCalendarDate, normalizePhone } from "@/lib/input-validation";

/**
 * Reads a booking from what Front Desk typed or said, in English or Tagalog, such as
 * "Book Juan Dela Cruz in room 203, Dec 28 to 30". Fixed rules on this device: the guest's name never goes to the AI.
 * It only fills a card. The person checks it, and the booking route decides.
 */
export interface BookingDraft { name: string; email: string; phone: string; room: string; checkIn: string; checkOut: string; guests: number; byPhone: boolean }

const VERB = /\b(?:(?:i|ipa|pa|paki|mag)-?book|book|(?:i|ipa|pa|paki|mag)-?reserve|reserve)\b/i;
const NOUN = /\b(?:make|create|add|new|start|gawa\w*|gumawa)\b(?:\s+\S+){0,3}?\s+(?:booking|reservation)\b/i;
const QUESTION = /^(?:how|what|which|when|why|who|where|is|are|was|did|does|do|paano|pano|ano|anong|alin|ilan|kailan|magkano|bakit|sino|saan)\b/i;
const NOT_THIS = /\b(?:cancel|don'?t|do not|never|huwag|wag|ride|rides|van|car|taxi|transfer|airport|shuttle|sasakyan|breakfast)\b|\b(?:guests?|they|we|people|nila)\s+(?:can\s+)?(?:book|reserve)\b/i;

export const wantsBooking = (text: string) => { const words = text.trim(); return (VERB.test(words) || NOUN.test(words)) && !QUESTION.test(words) && !NOT_THIS.test(words); };

const NUMBERS: Record<string, number> = { one: 1, isa: 1, isang: 1, a: 1, two: 2, dalawa: 2, dalawang: 2, three: 3, tatlo: 3, tatlong: 3, four: 4, apat: 4, five: 5, lima: 5, limang: 5, six: 6, anim: 6, seven: 7, pito: 7, pitong: 7 };
const COUNT = `\\d{1,3}|${Object.keys(NUMBERS).join("|")}`;
const numberOf = (word: string) => NUMBERS[word.toLowerCase()] ?? Number(word);
const MONTHS = [["jan", "enero"], ["feb", "pebrero"], ["mar", "marso"], ["apr", "abril"], ["may", "mayo"], ["jun", "hunyo"], ["jul", "hulyo"], ["aug", "agosto"], ["sep", "setyembre"], ["oct", "oktubre"], ["nov", "nobyembre"], ["dec", "disyembre"]];
const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|enero|pebrero|marso|abril|mayo|hunyo|hulyo|agosto|setyembre|oktubre|nobyembre|disyembre";
const monthOf = (word: string) => MONTHS.findIndex(names => names.some(name => word.toLowerCase().startsWith(name))) + 1;
const DAYS = [["sunday", "linggo"], ["monday", "lunes"], ["tuesday", "martes"], ["wednesday", "miyerkules"], ["thursday", "huwebes"], ["friday", "biyernes"], ["saturday", "sabado"]];
const DAY = DAYS.flat().join("|");
const TO = "\\s*(?:-|–|to|until|till|hanggang|through)\\s*";
const pad = (value: number) => String(value).padStart(2, "0");
const plusDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Words around a name that are not part of it. */
const FILLER = new Set("please pls paki can could you i want to wanna need would like gusto ko kong mo nga po na ng ang siya sya at and with for para kay si sina a an the guest guests named name pangalan is in into sa on from room new walk-in walkin walk check check-in checkin stay staying night nights booking reservation haven hi hello hey ok okay under kwarto kuwarto number by phone call caller tumawag si- mr mr. ms ms. mrs mrs.".split(" "));
function trimName(part: string): string {
  const words = part.replace(/[^\p{L}\p{M}\d'’. -]/gu, " ").trim().split(/\s+/).filter(Boolean);
  // A capital letter keeps a surname such as Ng or Po, except in the first word of a sentence.
  const filler = (word: string, index: number) => FILLER.has(word.toLowerCase()) && (index === 0 || word === word.toLowerCase());
  while (words.length && filler(words[0], 0)) words.shift();
  while (words.length && filler(words[words.length - 1], 1)) words.pop();
  return words.length <= 6 ? words.join(" ").replace(/[ .-]+$/, "") : "";
}

export function readBooking(text: string, today: string): BookingDraft | null {
  if (!wantsBooking(text)) return null;
  let rest = text.trim();
  /** Takes a match out of the text, so its words cannot become part of the name. */
  const take = (pattern: RegExp) => { const found = rest.match(pattern); if (found?.index !== undefined) rest = `${rest.slice(0, found.index)} | ${rest.slice(found.index + found[0].length)}`; return found; };

  const email = take(/[^\s,|<>]+@[^\s,|<>]+\.[a-z]{2,}/i)?.[0] ?? "";
  const dial = take(/(?:\+|00)?\d[\d ().-]{8,}\d/), phone = dial ? normalizePhone(dial[0]) ?? "" : "";
  if (dial && !phone) rest = text.trim().replace(email, " | ");
  const byPhone = Boolean(take(/\b(?:by phone|phone call|tumawag|on the phone|caller)\b/i));
  const nights = take(new RegExp(`\\b(?:for\\s+)?(${COUNT})\\s*(?:na\\s+)?(?:nights?|gabi)\\b`, "i")), overnight = take(/\bovernight\b/i);
  const party = take(new RegExp(`\\b(?:may\\s+|for\\s+)?(${COUNT})\\s*(?:na\\s+)?(?:guests?|pax|persons?|people|adults?|tao|katao|bisita)\\b`, "i"));
  const room = take(/\b(?:room|rm\.?|kwarto|kuwarto)\s*(?:number|no\.?|num|#)?\s*#?\s*(\d{1,4}[a-z]?)\b/i);

  const dates: string[] = [];
  const add = (year: number | null, month: number, day: number) => {
    const after = dates.at(-1) ?? today;
    let date = `${year ?? after.slice(0, 4)}-${pad(month)}-${pad(day)}`;
    if (!year && date < after) date = `${Number(after.slice(0, 4)) + 1}${date.slice(4)}`;
    if (isCalendarDate(date)) dates.push(date);
  };
  const year = (value?: string) => value ? Number(value) : null;
  let found: RegExpMatchArray | null;
  const reading: [RegExp, (match: RegExpMatchArray) => void][] = [
    [/\b(\d{4})-(\d{2})-(\d{2})\b/, match => add(Number(match[1]), Number(match[2]), Number(match[3]))],
    // Dec 28 to 30, Dec 28 to Jan 2, December 28, 2026
    [new RegExp(`\\b(${MONTH})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*(20\\d{2})\\b)?(?:${TO}(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:${MONTH}|:|[ap]m)))?`, "i"), match => { add(year(match[3]), monthOf(match[1]), Number(match[2])); if (match[4]) add(null, monthOf(match[1]), Number(match[4])); }],
    // 28 to 30 December
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:${TO}(\\d{1,2})(?:st|nd|rd|th)?)?\\s+(?:ng\\s+)?(${MONTH})\\b(?:,?\\s*(20\\d{2})\\b)?`, "i"), match => { add(year(match[4]), monthOf(match[3]), Number(match[1])); if (match[2]) add(year(match[4]), monthOf(match[3]), Number(match[2])); }],
    [/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}))?\b/, match => add(year(match[3]), Number(match[1]), Number(match[2]))],
    [/\b(?:today|tonight|ngayon|ngayong (?:araw|gabi)|mamaya|mamayang gabi)\b/i, () => { dates.push(today); }],
    [/\b(?:tomorrow|bukas)\b/i, () => { dates.push(plusDays(today, 1)); }],
    [new RegExp(`\\b(?:this |next |ngayong |sa )?(${DAY})\\b`, "i"), match => { const from = dates.at(-1), start = from ? plusDays(from, 1) : today, day = DAYS.findIndex(names => names.includes(match[1].toLowerCase())); dates.push(plusDays(start, (day - new Date(`${start}T00:00:00Z`).getUTCDay() + 7) % 7)); }],
  ];
  // Always the earliest date left in the sentence, because the first one is the check-in.
  for (let turn = 0; turn < 4; turn++) {
    const next = reading.flatMap(([pattern, read]) => { const match = rest.match(pattern); return match?.index === undefined ? [] : [{ pattern, read, at: match.index }]; }).sort((a, b) => a.at - b.at)[0];
    if (!next || !(found = take(next.pattern))) break;
    next.read(found);
  }

  const checkIn = dates[0] ?? today, stay = nights ? numberOf(nights[1]) : overnight ? 1 : 0;
  const second = dates.slice(1).find(date => date > checkIn);
  const checkOut = second ?? plusDays(checkIn, stay || 1);
  const words = rest.replace(NOUN, " | ").replace(VERB, " | ");
  const bare = room ? null : words.match(/\b(?:in|sa)\s+#?(\d{2,4}[a-z]?)\b/i);
  // Keep digits inside a word like E2e. A number starting a new token can be a room or count.
  const name = words.replace(/\b(?:until|till|hanggang|through|to|from)\b/gi, " | ")
    .split(/[|,;:!?\n]|(?<![\p{L}\p{M}\d])\d+/u).map(trimName).find(part => part.length > 1) ?? "";
  return { name, email, phone, room: room?.[1] ?? bare?.[1] ?? "", checkIn, checkOut, guests: party ? Math.min(20, Math.max(1, numberOf(party[1]))) : 1, byPhone };
}
