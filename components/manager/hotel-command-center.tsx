"use client";

import { useEffect, useState } from "react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { CommandCenterData } from "@/lib/command-center";
import type { FrontDeskToday } from "@/lib/front-desk-today";
import type { BusinessPerformance } from "@/lib/analytics/performance";
import type { ManagerOutlook } from "@/lib/manager-outlook";
import ManagerCommandCenter from "./manager-command-center";
import OwnerCommandCenter from "@/components/owner/owner-command-center";

export type CommandDestination = "rooms" | "arrivals" | "departures" | "housekeeping" | "maintenance" | "requests" | "transport" | "finance" | "stock" | "approvals" | "forecast" | "reports" | "rules";

type Props = {
  role: "manager" | "owner";
  onNavigate: (destination: CommandDestination, id?: string) => void;
  onScan?: () => void;
  onHandover?: () => void;
  refreshKey?: number;
};

export type Snapshot<T> = { data: T | null; error: boolean; busy: boolean; at: number | null };

// One refresh request, independent results. Keep the last usable data on a failed read.
function useSnapshot<T>(url: string, request: string, poll = false): Snapshot<T> {
  const [state, setState] = useState<{ data: T | null; error: boolean; at: number | null; completed: string }>({
    data: null, error: false, at: null, completed: "",
  });
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const response = await fetchPublic(url, { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (!response.ok || !body.data) throw new Error("Snapshot unavailable");
        if (!controller.signal.aborted) setState({ data: body.data, error: false, at: Date.now(), completed: request });
      } catch {
        if (!controller.signal.aborted) setState(old => ({ ...old, error: true, completed: request }));
      } finally {
        if (poll && !controller.signal.aborted) timer = window.setTimeout(load, 120_000);
      }
    }
    void load();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [url, request, poll]);
  return { ...state, busy: state.completed !== request };
}

function ManagerBrief({ request, command, onRefresh, onNavigate, onScan, onHandover }: Props & {
  request: string; command: Snapshot<CommandCenterData>; onRefresh: () => void;
}) {
  const agenda = useSnapshot<FrontDeskToday>("/api/front-desk/today", request, true);
  const outlook = useSnapshot<ManagerOutlook>("/api/manager/outlook", request);
  return <ManagerCommandCenter data={command.data} error={command.error} busy={command.busy || agenda.busy || outlook.busy}
    agenda={agenda} outlook={outlook} onRefresh={onRefresh} onNavigate={onNavigate} onScan={onScan} onHandover={onHandover} />;
}

function OwnerExecutive({ request, command, onNavigate, onRefresh }: {
  request: string; command: Snapshot<CommandCenterData>; onNavigate: Props["onNavigate"]; onRefresh: () => void;
}) {
  const performance = useSnapshot<BusinessPerformance>("/api/owner/performance", request);
  return <OwnerCommandCenter data={command.data} error={command.error} busy={command.busy || performance.busy}
    performance={performance} onRefresh={onRefresh} onNavigate={onNavigate} />;
}

export default function HotelCommandCenter(props: Props) {
  const [version, setVersion] = useState(0);
  const request = (props.refreshKey ?? 0) + "/" + version;
  const command = useSnapshot<CommandCenterData>("/api/staff/command-center", request);
  const refresh = () => setVersion(value => value + 1);
  if (props.role === "manager") return <ManagerBrief {...props} request={request} command={command} onRefresh={refresh} />;
  return <OwnerExecutive request={request} command={command} onNavigate={props.onNavigate} onRefresh={refresh} />;
}
