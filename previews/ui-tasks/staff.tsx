import "./staff-styles";
import ManagerDashboardClient from "@/components/manager/manager-dashboard-client";
import { mount } from "./shell";

/** The real staff dashboard, opened as a sample Manager. */
const user = { id: "preview-manager", name: "Sample Manager", email: "manager@example.com", role: "manager" as const };
export const mountManager = (section: "overview" | "insights") =>
  mount(<ManagerDashboardClient user={user} sessionExpiresAt={new Date(Date.now() + 8 * 3_600_000).toISOString()} initialSection={section} />);
