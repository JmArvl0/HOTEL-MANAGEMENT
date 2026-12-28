import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assess, autoRaise, holds } from "./repair-priority";
import { describe as shortcut, inventory, equipmentKey } from "./repair-catalog";

describe("Maintenance triage", () => {
  it.each([
    ["Aircon not cooling", "high"],
    ["Hindi lumalamig ang aircon", "high"],
    ["AC noisy", "normal"],
    ["VIP wants the aircon remote", "normal"],
    ["Minibar fridge not cooling", "normal"],
    ["AC noisy but the outlet is sparking", "critical"],
    ["No smoke, but sparks at the outlet", "critical"],
    ["Walang usok pero may spark sa saksakan", "critical"],
    ["Walang usok o baha", "normal"],
    ["No smoke, sparks or flooding", "normal"],
    ["No one is trapped, elevator out of service", "high"],
    ["Guest stuck in elevator", "critical"],
    ["Elevator stopped with guests inside", "critical"],
    ["May nakulong sa elevator", "critical"],
    ["Nasusunog ang kama", "critical"],
    ["Fire in the kitchen", "critical"],
    ["Fire!", "critical"],
    ["May tagas ng gas", "critical"],
    ["Walang tagas ng gas", "normal"],
    ["Na-stuck sa elevator", "critical"],
    ["Smoke coming from the AC", "critical"],
    ["Fire sprinkler leaking", "urgent"],
    ["Smoke detector chirping", "high"],
    ["Smoke alarm is going off", "critical"],
    ["Smoke detector damaged", "urgent"],
    ["Non-smoking room, TV no signal", "normal"],
    ["No smoking sign is loose", "normal"],
    ["Guest requested a smoke-free room", "normal"],
    ["No water on the floor, just a scuff", "low"],
    ["No hot water", "high"],
    ["Bathroom flooded, no sparks", "urgent"],
    ["May baha sa lobby", "urgent"],
    ["Pumutok ang tubo sa banyo", "urgent"],
    ["Water near the socket", "critical"],
    ["Water pipe burst", "urgent"],
    ["Walang kuryente", "high"],
    ["Power outage in lobby", "urgent"],
    ["Can't lock the room", "urgent"],
    ["Guest cannot get out", "critical"],
    ["Guest locked out", "urgent"],
    ["Hindi makapasok ang guest", "urgent"],
    ["Balcony door broken latch", "urgent"],
    ["Broken glass in shower", "urgent"],
    ["Barado ang inidoro", "high"],
    ["Minor dent in desk", "low"],
    ["Cosmetic scratch but exposed live wires", "critical"],
    ["Room 501 VIP, urgent!!!", "normal"],
    ["Guest is not breathing", "critical"],
    ["No fire alarm sounding, remote missing", "normal"],
  ])("%s → %s", (issue, expected) => {
    const result = assess({ issue });
    expect(result.priority).toBe(expected);
    expect(result.reason).toBeTruthy();
    expect(holds(result.priority)).toBe(["high","urgent","critical"].includes(expected));
  });

  it("retains immediate risk when a generic picker or unrelated item was chosen", () => {
    expect(assess({ issue: "AC not cooling", key: "tools" }).priority).toBe("high");
    expect(assess({ issue: "Aircon not cooling, smoke detector disabled", key: "air" }).priority).toBe("urgent");
    expect(assess({ issue: "Unusual sound", flags: ["water", "electrical"] }).priority).toBe("critical");
    expect(assess({ issue: "Something odd" }).review).toBe(true);
    expect(assess({ issue: "Something odd", flags: ["access"] }).priority).toBe("urgent");
  });

  it("respects role ceilings on safety flags, with a review warning", () => {
    for (const role of ["front_desk","guest","housekeeping"]) {
      expect(assess({role, issue:"VIP", flags:["trapped"]})).toMatchObject({priority:"urgent", restricted:true, review:true});
      expect(assess({role, issue:"Scratch"}).priority).toBe("normal");
    }
    expect(autoRaise("normal", "Cannot enter")).toBe("urgent");
    expect(autoRaise("normal", "Repair needed for arrival")).toBe("high");
    expect(autoRaise("high", "Second call")).toBe("urgent");
  });

  it("covers every shortcut with a unique illustration, including a safe fallback for custom work", () => {
    const svg = readFileSync("public/maintenance/equipment.svg", "utf8");
    expect(inventory).toHaveLength(50);
    expect(new Set(inventory.map(item=>item.id)).size).toBe(50);
    for (const item of inventory) {
      expect(svg).toContain('id="' + item.id + '"');
      expect(item.issues).toHaveLength(3);
      for (const symptom of item.issues) {
        const issue = shortcut(item, symptom);
        expect(equipmentKey(issue, null, item.id)).toBe(item.id);
        for (const role of ["front_desk","housekeeping","maintenance"]) {
          const result = assess({issue, role, key:item.id});
          expect(result.review && !result.restricted, issue).toBe(false);
          expect(result.reason).toBeTruthy();
        }
      }
    }
    expect(equipmentKey("Cracked figurine")).toBe("tools");
    expect(svg).toContain('id="tools"');
  });
});
