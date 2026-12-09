import { allStaffPlacements, contextIdForPlacement, placementModuleId } from "./placement-policy";
import { authorizedPlacementContext } from "./placement-context.server";

const SOURCES: Record<string, string[]> = {
  front_desk: ["reservations", "rooms", "maintenance_orders", "guest_requests", "transportation_requests", "hotel_operational_policies"],
  housekeeping: ["housekeeping_tasks", "rooms", "hotel_operational_policies"],
  maintenance: ["maintenance_orders", "rooms"],
  accounting: ["payments", "invoices", "refund_requests", "payment_reconciliations"],
  inventory: ["inventory", "inventory_movements"],
  guest_requests: ["guest_requests"],
  lost_found: ["lost_found_items"],
};

export function placementTargets() {
  return allStaffPlacements().flatMap(({ role, module }) => {
    const outcome = authorizedPlacementContext(role, module.name);
    const contextId = contextIdForPlacement(role, module.name);
    if (outcome.kind !== "supported" || !contextId) return [];
    let sourceTables = SOURCES[contextId];
    if (contextId === "front_desk") {
      if (module.name === "Bookings") sourceTables = ["reservations", "rooms", "maintenance_orders"];
      else if (module.name === "Room Management") sourceTables = ["reservations", "rooms", "maintenance_orders"];
      else if (module.name === "Transportation") sourceTables = ["transportation_requests"];
    }
    return [{ role, module_name: module.name, module_id: placementModuleId(role, module.name), source_tables: sourceTables }];
  });
}
