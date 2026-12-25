import { unsupportedNumbers } from "./number-check";

/**
 * Context-aware normalization for Ask HAVEN assistant answers.
 *
 * Gemini sometimes emits backslash-escaped Markdown (`\###`, `\*\*`, `\-`,
 * `1\.`) and whitespace entities (`&#x20;`). This normalizes ONLY patterns
 * that are clearly Markdown syntax — never a global backslash strip, so
 * legitimate backslashes (paths, `a\b`, unpaired markers) survive untouched.
 *
 * Applied to ASSISTANT answers only. User questions stay verbatim.
 */

/** HAVEN keeps every amount in Philippine pesos. */
const DOLLARS = /(?:US\s?)?\$\s?(?=\d)/g;
const SPACE_ENTITIES = /&#x20;|&#32;|&nbsp;/gi;

function normalizeLineStart(line: string): string {
  // Escaped ATX heading at line start: `\### Title` -> `### Title`.
  let out = line.replace(/^(\s*)\\(#{1,3}(?:\s|$))/, "$1$2");
  // Heading marks written twice: `### ### Title` -> `### Title`.
  out = out.replace(/^(\s*#{1,6}\s+)(?:#{1,6}\s+)+/, "$1");
  // Escaped unordered marker at line start: `\- item` -> `- item`.
  out = out.replace(/^(\s*)\\([-*+](?:\s|$))/, "$1$2");
  // Escaped ordered marker at line start: `1\. item` -> `1. item`.
  out = out.replace(/^(\s*)(\d+)\\(\.\s)/, "$1$2$3");
  // Escaped horizontal rule: `\---` -> `---`.
  out = out.replace(/^(\s*)\\(-{3,})(\s*)$/, "$1$2$3");
  // Escaped blockquote marker (rendered as plain text downstream): `\> x` -> `> x`.
  out = out.replace(/^(\s*)\\(>(?:\s|$))/, "$1$2");
  return out;
}

function normalizeInline(line: string): string {
  // Paired escaped emphasis on the same line: `\*\*FACT:\*\*` -> `**FACT:**`.
  let out = line.replace(/\\\*\\\*(.+?)\\\*\\\*/g, "**$1**");
  // Paired escaped single emphasis: `\*note\*` -> `*note*`.
  out = out.replace(/\\\*(?!\*)(.+?)\\\*(?!\*)/g, "*$1*");
  // Digit + escaped period (ordered-marker-like mid-line): `Step 1\.` -> `Step 1.`.
  out = out.replace(/(\d)\\(\.)/g, "$1$2");
  return out;
}

export function normalizeAiAnswer(text: string): string {
  return text
    .replace(SPACE_ENTITIES, " ")
    .replace(DOLLARS, "₱")
    .split("\n")
    .map((line) => normalizeInline(normalizeLineStart(line)))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const TIME = /(?<![\d:])(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([ap])\.?m\b|(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)/gi;
/** Minutes after midnight for "3 PM", "3:00 PM" and "15:00". */
const timesIn = (text: string) => [...text.matchAll(TIME)].map(([shown, hour, minute, half, hour24, minute24]) =>
  ({ shown: shown.trim(), at: half ? (Number(hour) % 12 + (half.toLowerCase() === "p" ? 12 : 0)) * 60 + Number(minute ?? 0) : Number(hour24) * 60 + Number(minute24) }));
/** Records keep some times in UTC, and the answer gives them in hotel time. */
const HOTEL_OFFSET = 8 * 60;

/** The clock times an answer gives that are not in what the AI was given. */
export function unknownTimes(answer: string, given: string): string[] {
  const known = new Set(timesIn(given).map(time => time.at));
  for (const [, hour, minute] of given.matchAll(/T(\d{2}):(\d{2})/g)) { const at = Number(hour) * 60 + Number(minute); known.add(at).add((at + HOTEL_OFFSET) % 1440); }
  return [...new Set(timesIn(answer).filter(time => !known.has(time.at)).map(time => time.shown))];
}

/** The rooms an answer names ("Room 203", "rooms 203 and 205") that are not in what the AI was given. */
export function unknownRooms(answer: string, given: string): string[] {
  const named = [...answer.matchAll(/\brooms?\W{1,4}(\d{3,4}(?:\W{0,3}(?:,|and|or|&)\W{0,4}\d{3,4})*)\b/gi)].flatMap(([, numbers]) => numbers.match(/\d{3,4}/g) ?? []);
  return [...new Set(named)].filter(room => !new RegExp(`(?<!\\d)${room}(?!\\d)`).test(given));
}

/** Percentages and peso amounts in an answer that are not in what the AI was given, also after rounding. A share such as 0.42 may be written as 42%. */
export function unknownFigures(answer: string, given: string): string[] {
  const figures = answer.match(/₱\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|million|thousand)\b)?|\d[\d,]*(?:\.\d+)?\s?(?:%|percent\b)/gi) ?? [];
  const shares = (given.match(/0\.\d+/g) ?? []).map(share => Number(share) * 100).join(" ");
  return [...new Set(figures)].filter(figure => unsupportedNumbers(figure, `${given} ${shares}`).length > 0);
}
