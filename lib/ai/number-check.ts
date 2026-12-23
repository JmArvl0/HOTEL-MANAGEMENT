/**
 * Checks an AI explanation against the records it was given. A number passes only when
 * the source holds it, or holds one that rounds to it. Numbers written as words are not checked.
 */

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
const decimals = (value: string) => value.split(".")[1]?.length ?? 0;
const parse = (value: string) => Number(value.replaceAll(",", ""));

export function unsupportedNumbers(text: string, source: string): string[] {
  const known = [...new Set((source.match(NUMBER) ?? []).map(parse))];
  const found = [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)(?:\s?(k|m|million|thousand)\b)?/gi)];
  return [...new Set(found.filter(([, digits, unit]) => {
    const scale = !unit ? 1 : unit.toLowerCase().startsWith("m") ? 1_000_000 : 1_000;
    const clean = digits.replace(/,+$/, "");
    const value = parse(clean), places = 10 ** decimals(clean);
    return !known.some(number => Math.round(number / scale * places) / places === value);
  }).map(([match]) => match.trim().replace(/,+$/, "")))];
}
