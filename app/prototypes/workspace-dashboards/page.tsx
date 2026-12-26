import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../../staff-theme.css";
import "../../operations-workspace.css";
import "../../hms-workflows.css";
import "../../sidebar-navigation.css";
import WorkspaceDashboardsPrototype from "@/components/prototypes/workspace-dashboards-prototype";

export const metadata: Metadata = { title: "Workspace Dashboards Prototype | Haven" };

export default function WorkspaceDashboardsPrototypePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <WorkspaceDashboardsPrototype />;
}
