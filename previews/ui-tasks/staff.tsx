import "./app-styles";
import "@/app/operations-workspace.css";
import "@/app/staff-theme.css";
import "@/app/hms-workflows.css";
import "@/app/sidebar-navigation.css";
import "@/components/customer/notification-history.css";
import "@/components/auth/session-expiry.css";
import "@/components/ui/command-palette.css";
import "@/components/ui/haven-account-modal.css";
import "@/components/ui/profile-popover.css";
import "@/app/housekeeping-theme.css";
import ManagerDashboardClient from "@/components/manager/manager-dashboard-client";
import { mount } from "./shell";


/** The real staff dashboard, opened as a sample Manager. */
const user = { id: "preview-manager", name: "Sample Manager", email: "manager@example.com", role: "manager" as const };
export const mountManager = (page: string, section: "overview" | "insights") =>
  mount(page, <ManagerDashboardClient user={user} sessionExpiresAt={new Date(Date.now() + 8 * 3_600_000).toISOString()} initialSection={section} />);
