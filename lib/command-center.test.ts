import { describe, expect, it } from "vitest";
import { forecastInventory } from "./analytics/inventory";
import { shiftDate } from "./analytics/types";
import { inventoryPreview } from "./command-center";

describe("Command center inventory", () => {
  it("counts every projected shortage independently of the preview limit and unknown estimates", () => {
    const today = "2026-09-08";
    const items = Array.from({ length: 7 }, (_, i) => ({
      id: String(i), name: "Item " + i, category: "linen", quantity: i === 5 ? 100 : 1, unit: "pcs", reorder_point: 2,
    }));
    const movements = items.slice(0, 6).flatMap(item => Array.from({ length: 7 }, (_, i) => ({
      id: item.id + "-" + i, item_id: item.id, quantity: 3, direction: "consumption", created_at: shiftDate(today, -1 - i) + "T09:00:00Z",
    })));
    const preview = inventoryPreview(forecastInventory({ today, items, movements }));
    expect(preview.forecast).toHaveLength(3);
    expect(preview.shortageCount).toBe(5);
    expect(preview.unknownCount).toBe(1);
  });
});
