import { expect, it } from "vitest";
import { ASK_HISTORY_CHARS, ASK_RECORDS, recentTurns, type AskTurn } from "./ask";
import { AI_TOOLS } from "./tools";

const turn = (role: AskTurn["role"], length: number): AskTurn => ({ role, text: "x".repeat(length) });

it("keeps the newest turns that fit and never starts with an orphan answer", () => {
  const pair = [turn("user", 600), turn("assistant", 2400)];
  expect(recentTurns([...pair, ...pair])).toHaveLength(4);
  const kept = recentTurns([turn("user", 10), turn("assistant", 2400), ...pair, ...pair]);
  expect(kept).toHaveLength(4);
  expect(kept[0].role).toBe("user");
  expect(kept.reduce((sum, { text }) => sum + text.length, 0)).toBeLessThanOrEqual(ASK_HISTORY_CHARS);
  expect(recentTurns([turn("user", 600), turn("assistant", 2400), turn("user", 600), turn("assistant", 2300)])).toHaveLength(4);
  expect(recentTurns([])).toEqual([]);
});

it("names every lookup the assistant can run", () => {
  expect(Object.keys(ASK_RECORDS).sort()).toEqual(Object.keys(AI_TOOLS).sort());
});
