"use client";

import { useEffect, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { CommandCenterData } from "@/lib/command-center";
import ManagerCommandCenter from "./manager-command-center";
import OwnerCommandCenter from "@/components/owner/owner-command-center";

export type CommandDestination = "rooms" | "arrivals" | "departures" | "housekeeping" | "maintenance" | "requests" | "transport" | "finance" | "stock" | "approvals" | "forecast" | "reports";

export default function HotelCommandCenter({ role, onNavigate, onScan }: {
  role: "manager" | "owner";
  onNavigate: (destination: CommandDestination, id?: string) => void;
  onScan?: () => void;
}) {
  const [data, setData] = useState<CommandCenterData | null>(null);
  const [error, setError] = useState(false);
  const [request, setRequest] = useState(0);
  const [completed, setCompleted] = useState(-1);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic("/api/staff/command-center", { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (controller.signal.aborted) return;
        if (!response.ok || !body?.data) { setError(true); return; }
        setData(body.data);
        setError(false);
      } catch { if (!controller.signal.aborted) setError(true); }
      finally { if (!controller.signal.aborted) setCompleted(request); }
    }
    void load();
    return () => controller.abort();
  }, [request]);
  const busy = request !== completed;
  const refresh = () => setRequest(value => value + 1);

  if (role === "manager") return <ManagerCommandCenter data={data} error={error} busy={busy} onRefresh={refresh} onNavigate={onNavigate} onScan={onScan} />;
  return <OwnerCommandCenter data={data} error={error} busy={busy} onRefresh={refresh} onNavigate={onNavigate} />;
}
