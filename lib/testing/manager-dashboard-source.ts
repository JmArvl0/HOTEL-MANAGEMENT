import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The staff dashboard is split across these files (Task 39). Source-contract
 *  tests read them together so a rule holds wherever the code now lives. */
export const MANAGER_DASHBOARD_FILES = [
  "manager-dashboard-client.tsx",
  "manager-dashboard-shared.tsx",
  "manager-overview.tsx",
  "manager-resource-view.tsx",
  "reservation-detail-modal.tsx",
  "manager-approvals.tsx",
  "accounting-view.tsx",
  "guest-profile-modal.tsx",
].map(file => `components/manager/${file}`);

export const managerDashboardSource = () =>
  MANAGER_DASHBOARD_FILES.map(file => readFileSync(join(process.cwd(), file), "utf8")).join("\n");
