"use client";

import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useMemo, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Activity, BedDouble, Building2, Calculator, ChevronRight, CircleDollarSign, ClipboardCheck, ClipboardList, ConciergeBell, Eye, Info, Lightbulb, RefreshCw, Search, Settings, Users, Wrench, X, type LucideIcon } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ModuleSummaryCards, type ModuleSummaryCard } from "@/components/manager/module-summary-cards";
import { HavenSelect } from "@/components/ui/haven-select";
import { HavenDataToolbar, HavenEmptyState, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSkeleton } from "@/components/ui/haven-skeleton";
import { TablePagination, sortTableRows, useTablePagination } from "@/components/ui/table-pagination";
import { STAFF_DUTY_BASIS_NOTE, type StaffDutyMember, type StaffDutySnapshot, type StaffDutyStatus } from "@/lib/staff-duty";
import WorkforcePanel from "@/components/manager/workforce-panel";

/**
 * STAFF & DUTY — read-only operational workforce supervision for the Manager.
 * Every duty status on this page is derived server-side from live operational
 * records (in-progress housekeeping tasks, maintenance work orders, open cash
 * shifts). Login activity is never a duty signal, and no employee
 * administration happens here — accounts, roles and lifecycle stay with
 * Owner/Admin governance.
 */

const label = (value: unknown) => String(value ?? "—").replaceAll("_", " ");

const DUTY_META: Record<StaffDutyStatus, { badge: string; text: string }> = {
  working: { badge: "badge confirmed", text: "Working now" },
  assigned: { badge: "badge pending", text: "Assigned work" },
  no_active_work: { badge: "badge", text: "No active work" }
};

const dutyBadge = (status: StaffDutyStatus) => DUTY_META[status].badge;
const dutyText = (status: StaffDutyStatus) => DUTY_META[status].text;

const KIND_LABEL: Record<NonNullable<StaffDutyMember["assignmentKind"]>, string> = {
  housekeeping: "Housekeeping",
  maintenance: "Maintenance",
  cash: "Cash handling"
};

const DEPT_ICONS: Record<string, LucideIcon> = {
  Accounting: Calculator,
  Maintenance: Wrench,
  "Front Desk": ConciergeBell,
  Operations: Settings,
  Housekeeping: BedDouble
};

const WorkIcon = ({ source }: { source: StaffDutyMember["activeWork"][number]["source"] }) =>
  source === "housekeeping" ? <ClipboardCheck size={14} aria-hidden /> : source === "maintenance" ? <Wrench size={14} aria-hidden /> : <CircleDollarSign size={14} aria-hidden />;

const openWork = (workload: StaffDutyMember["workload"]) =>
  [workload.inProgress ? `${workload.inProgress} in progress` : null, workload.assigned ? `${workload.assigned} assigned` : null].filter(Boolean).join(" · ") || "No open work";

export default function StaffDutyPanel() {
  const [data, setData] = useState<StaffDutySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("all");
  const [duty, setDuty] = useState("all");
  const [viewing, setViewing] = useState<StaffDutyMember | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/manager/staff-duty", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok) throw new Error(body?.error ?? "Unable to load staff duty.");
      setData(body.data);
      setError("");
    } catch (caught) {
      if (!signal?.aborted) setError(userMessage(caught, "Unable to load staff duty."));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useInitialLoad(load);

  const filtered = useMemo(() => {
    if (!data) return [];
    const needle = search.trim().toLowerCase();
    return sortTableRows(data.staff.filter((member) => {
      if (department !== "all" && member.department !== department) return false;
      if (duty !== "all" && member.dutyStatus !== duty) return false;
      if (needle) {
        const haystack = `${member.name} ${member.department} ${label(member.role)} ${member.currentAssignment ?? ""}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    }), (member) => member.name);
  }, [data, search, department, duty]);
  const page = useTablePagination(filtered);

  const hasActiveFilters = Boolean(search.trim()) || department !== "all" || duty !== "all";
  const clearFilters = () => { setSearch(""); setDepartment("all"); setDuty("all"); };

  const kpis: ModuleSummaryCard[] = [
    { label: "Working now", value: data?.summary.working ?? 0, hint: "In-progress work or an open cash shift", icon: Activity, tone: "done", queue: "working", disabled: (data?.summary.working ?? 0) === 0 },
    { label: "Assigned work", value: data?.summary.assigned ?? 0, hint: "Open work, not yet started", icon: ClipboardList, tone: "attention", queue: "assigned", disabled: (data?.summary.assigned ?? 0) === 0 },
    { label: "No active work", value: data?.summary.noActiveWork ?? 0, hint: "No live operational records right now", icon: Users, queue: "no_active_work", disabled: (data?.summary.noActiveWork ?? 0) === 0 },
    { label: "Departments", value: data?.summary.departments ?? 0, hint: "Operational departments in this view", icon: Building2, tone: "today" }
  ];

  const renderRow = (member: StaffDutyMember) => (
    <tr key={member.id}>
      <td><div className="cell-stack"><b>{member.name}</b><small>{label(member.role)}</small></div></td>
      <td>{member.department}</td>
      <td><span className={dutyBadge(member.dutyStatus)}>{dutyText(member.dutyStatus)}</span></td>
      <td><div className="cell-stack"><b className={member.currentAssignment ? "" : "sd-muted"}>{member.currentAssignment ?? "No active assignment"}</b>{member.assignmentKind && <small>{KIND_LABEL[member.assignmentKind]}</small>}</div></td>
      <td><div className="cell-stack"><b>{openWork(member.workload)}</b>{member.workload.completedToday > 0 && <small>{member.workload.completedToday} completed today</small>}</div></td>
      <td className="sd-actions"><button type="button" className="table-action action-neutral" onClick={() => setViewing(member)}><Eye size={13} /> View</button></td>
    </tr>
  );

  const renderCard = (member: StaffDutyMember) => (
    <article className="sd-card" key={member.id}>
      <header>
        <div className="cell-stack"><b>{member.name}</b><small>{member.department} · {label(member.role)}</small></div>
        <span className={dutyBadge(member.dutyStatus)}>{dutyText(member.dutyStatus)}</span>
      </header>
      <p className={member.currentAssignment ? "sd-card-assignment" : "sd-card-assignment sd-muted"}>{member.currentAssignment ?? "No active assignment"}</p>
      <div className="sd-card-meta"><span>{openWork(member.workload)}</span>{member.workload.completedToday > 0 && <span>{member.workload.completedToday} completed today</span>}</div>
      <div className="sd-card-actions"><button type="button" className="table-action action-neutral" onClick={() => setViewing(member)}><Eye size={13} /> View</button></div>
    </article>
  );

  return (
    <>
      <div className="sd-hero">
        <div className="sd-hero-copy">
          <h1>Staff &amp; Duty</h1>
          <p>Workforce availability, department activity, and each team member’s current operational workload.</p>
        </div>
        <div className="sd-hero-ring" aria-hidden="true" />
      </div>

      <WorkforcePanel />

      {error ? (
        // A failed request must never read as "no staff" — the error state says so explicitly.
        <div className="data-panel"><HavenEmptyState icon={<Users size={22} aria-hidden="true" />} title="Staff duty unavailable" body={error} action={<button type="button" className="btn btn-soft btn-sm" onClick={() => { setError(""); setLoading(true); void load(); }}><RefreshCw size={13} />Try again</button>} /></div>
      ) : loading || !data ? (
        <div className="data-panel"><div className="haven-skeleton-list" role="status" aria-label="Loading staff duty"><HavenSkeleton /><HavenSkeleton /><HavenSkeleton /><HavenSkeleton /><HavenSkeleton /></div></div>
      ) : (
        <>
          <ModuleSummaryCards
            cards={kpis}
            ariaLabel="Duty summary"
            activeQueue={duty === "all" ? undefined : duty}
            onSelect={(queue) => setDuty(duty === queue ? "all" : (queue as StaffDutyStatus))}
          />

          <div className="sd-workspace">
            <div className="sd-main">
              <div className="sd-info-strip" role="note"><Info size={15} aria-hidden="true" /><p>{data.basisNote}</p></div>

              <HavenDataToolbar
                label="Search and filter staff duty"
                filtersLayout="compact"
                search={<HavenSearchInput value={search} onValueChange={setSearch} label="Search staff" placeholder="Search staff, department, assignment…" />}
                advancedFilters={<>
                  <div className="haven-filter"><HavenSelect value={department} onChange={setDepartment} ariaLabel="Filter by department" options={[{ value: "all", label: "All departments" }, ...data.departments.map((dept) => ({ value: dept.name, label: dept.name }))]} /></div>
                  <div className="haven-filter"><HavenSelect value={duty} onChange={setDuty} ariaLabel="Filter by duty status" options={[{ value: "all", label: "All duty statuses" }, { value: "working", label: "Working now" }, { value: "assigned", label: "Assigned work" }, { value: "no_active_work", label: "No active work" }]} /></div>
                </>}
                resultCount={filtered.length}
                resultNoun="staff"
                hasActiveFilters={hasActiveFilters}
                onClearFilters={clearFilters}
              />

              <div className="data-panel">
                {data.staff.length === 0 ? (
                  <HavenEmptyState icon={<Users size={22} aria-hidden="true" />} title="No staff on record" body="No active operational staff accounts exist yet. Owner/Admin create staff accounts in governance." />
                ) : filtered.length === 0 ? (
                  <HavenEmptyState icon={<Search size={22} aria-hidden="true" />} title="No matching staff" body="No staff match the current search and filters." action={<button type="button" className="btn btn-soft btn-sm" onClick={clearFilters}><X size={13} />Clear filters</button>} />
                ) : (
                  <>
                    <div className="table-scroll sd-table-wrap">
                      <table className="sd-table" aria-label="Staff on duty">
                        <thead><tr><th>Staff</th><th>Department</th><th>Duty</th><th>Current assignment</th><th>Today</th><th><span className="sr-only">Action</span></th></tr></thead>
                        <tbody>{page.rows.map(renderRow)}</tbody>
                      </table>
                    </div>
                    <div className="sd-cards">{page.rows.map(renderCard)}</div>
                    <TablePagination {...page} onPageChange={page.setPage} noun="staff" allTotal={data.staff.length} note="Alphabetical by staff name · duty is derived from live operational records." />
                  </>
                )}
              </div>
            </div>

            <aside className="sd-coverage" aria-label="Department coverage">
              <div className="sd-coverage-head">
                <span className="sd-coverage-icon" aria-hidden="true"><Building2 size={16} /></span>
                <div><h2>Department Coverage</h2><p>Live duty status across hotel departments</p></div>
              </div>
              <div className="sd-coverage-list">
                {data.departments.map((dept) => {
                  const onDuty = dept.working + dept.assigned;
                  const pct = dept.total ? Math.round((onDuty / dept.total) * 100) : 0;
                  const activity = Object.entries(dept.activity).filter(([, count]) => count > 0);
                  const DeptIcon = DEPT_ICONS[dept.name] ?? Building2;
                  return (
                    <button type="button" key={dept.name} className={`sd-cov-item${department === dept.name ? " active" : ""}`} aria-pressed={department === dept.name} onClick={() => setDepartment(department === dept.name ? "all" : dept.name)} title={`Filter to ${dept.name}`}>
                      <span className="sd-cov-icon" aria-hidden="true"><DeptIcon size={16} /></span>
                      <span className="sd-cov-body">
                        <span className="sd-cov-top"><span className="sd-cov-name">{dept.name}</span><ChevronRight size={14} aria-hidden="true" /></span>
                        <span className="sd-cov-count"><i>{onDuty}</i> of {dept.total} with active work</span>
                        <span className="sd-cov-act">{activity.length ? activity.map(([kind, count]) => `${count} ${kind.toLowerCase()}`).join(" · ") : "No active work"}</span>
                        <span className="sd-cov-meter-row"><span className="sd-cov-meter" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span><span className="sd-cov-pct">{pct}%</span></span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="sd-advise">
                <span className="sd-advise-icon" aria-hidden="true"><Lightbulb size={16} /></span>
                <div><b>Need additional staff?</b><p>View workload and department coverage to plan staffing needs.</p></div>
              </div>
            </aside>
          </div>
        </>
      )}

      {viewing && (
        <Modal isOpen onClose={() => setViewing(null)} title={viewing.name} description={`${viewing.department} · ${label(viewing.role)}`} size="md" headerVariant="branded" footer={<button type="button" className="btn btn-soft" onClick={() => setViewing(null)}>Close</button>}>
          <div className="sd-detail">
            <div className="sd-detail-hero">
              <span className={dutyBadge(viewing.dutyStatus)}>{dutyText(viewing.dutyStatus)}</span>
              <small>Current assignment</small>
              <p>{viewing.currentAssignment ?? "No active assignment"}</p>
            </div>
            <div className="sd-detail-stats">
              <div><small>In progress</small><b>{viewing.workload.inProgress}</b></div>
              <div><small>Assigned</small><b>{viewing.workload.assigned}</b></div>
              <div><small>Completed today</small><b>{viewing.workload.completedToday}</b></div>
            </div>
            <section>
              <h4>Active operational work</h4>
              {viewing.activeWork.length ? (
                <ul>
                  {viewing.activeWork.map((work) => (
                    <li key={work.id}>
                      <WorkIcon source={work.source} />
                      <span>{work.label}</span>
                      <StatusBadge status={work.status === "in_progress" || work.status === "open" ? "pending" : "confirmed"} label={label(work.status)} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No open housekeeping tasks, work orders, or cash shifts.</p>
              )}
            </section>
            <p className="sd-detail-note">{STAFF_DUTY_BASIS_NOTE}</p>
          </div>
        </Modal>
      )}
    </>
  );
}
