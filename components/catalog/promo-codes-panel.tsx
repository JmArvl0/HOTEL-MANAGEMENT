"use client";

import { useCallback, useMemo, useState } from "react";
import { BadgePercent, Check, Loader2, Plus, Search, X } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { PromoCodeForm } from "@/components/catalog/promo-code-form";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenDataToolbar, HavenEmptyState, HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";
import { canProposePromoCode, canReviewPromoCode } from "@/lib/permissions";
import { promoSentence, promoState, type PromoCode } from "@/lib/promo-codes";
import type { Role } from "@/lib/types";
import "./promo-codes-panel.css";

type Loaded = { data: PromoCode[]; roomTypes: { id: string; name: string }[]; today: string };
const FILTERS = [["all", "All"], ["pending", "Waiting"], ["active", "Active"], ["closed", "Ended"]] as const;
const DECIDED = { pending: "Reason", active: "Approved", rejected: "Rejected", retired: "Stopped" };
const reasonCheck = (value: string) => value.trim().length < 3 ? "Enter a reason (at least 3 characters)." : null;

/** Promo codes follow the rate plan rules: Manager creates, Owner or Admin approves, any of them can stop one. */
export default function PromoCodesPanel({ role }: { role: Role }) {
  const dialogs = useActionDialogs();
  const toasts = useToasts();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState("");
  const canCreate = canProposePromoCode(role), canReview = canReviewPromoCode(role);

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetchPublic("/api/catalog/promo-codes", { cache: "no-store", signal });
    const body = await readResponse(response);
    if (signal?.aborted) return;
    if (!response.ok) { setError(userMessage(body.error, "Unable to load promo codes.")); return; }
    setLoaded(body as Loaded);
    setError("");
  }, []);
  useInitialLoad(load);

  const rows = useMemo(() => (loaded?.data ?? []).map(promo => {
    const state = promoState(promo, loaded!.today);
    const group = promo.status === "pending" ? "pending" : state.tone === "active" ? "active" : "closed";
    return { promo, state, group, text: promoSentence(promo, loaded!.roomTypes) };
    // Codes that need a decision come first. Array.sort keeps the newest-first order within each group.
  }).sort((a, b) => Number(b.group === "pending") - Number(a.group === "pending")), [loaded]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter(row => (filter === "all" || row.group === filter) && (!term || `${row.promo.code} ${row.text} ${row.promo.reason}`.toLowerCase().includes(term)));
  }, [rows, search, filter]);
  const page = useTablePagination(visible);

  async function decide(promo: PromoCode, action: "approve" | "reject" | "stop") {
    const copy = {
      approve: { title: `Approve ${promo.code}`, message: "Guests can use this code on its booking dates once you approve it.", done: "approved" },
      reject: { title: `Reject ${promo.code}`, message: "The code will never work. The Manager sees your reason.", done: "rejected" },
      stop: { title: `Stop ${promo.code}`, message: "Guests can't use this code any more. Bookings that already have it keep their price.", done: "stopped" },
    }[action];
    const reason = await dialogs.askPrompt({ title: copy.title, message: copy.message, label: "Reason", inputType: "text", required: true, validation: reasonCheck });
    if (!reason?.trim()) return;
    setBusyId(promo.id);
    try {
      const response = await fetchPublic(`/api/catalog/promo-codes/${promo.id}/${action === "stop" ? "retire" : "review"}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "stop" ? { reason: reason.trim() } : { decision: action, reason: reason.trim() }),
      });
      const body = await readResponse(response);
      if (response.ok) toasts.push({ title: `${promo.code} ${copy.done}.`, tone: "success" });
      else toasts.push({ title: userMessage(body.error, "Unable to review the promo code."), tone: "error", duration: 0 });
      await load();
    } finally { setBusyId(""); }
  }

  return <div className="workspace-body-inner promo-codes">
    <PageHeader variant="band" eyebrow="Pricing" title="Promo codes"
      subtitle={canReview ? "Approve the discounts guests can use online, and see what each code has given." : "Create discounts guests can use online. The Owner approves each code before it works."}
      actions={canCreate && loaded ? <button type="button" className="btn btn-accent" onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" /><span>New promo code</span></button> : undefined} />
    <HavenDataToolbar label="Search and filter promo codes"
      search={<HavenSearchInput value={search} onValueChange={value => { setSearch(value); page.setPage(1); }} label="Search promo codes" placeholder="Search promo codes..." />}
      quickFilters={<HavenFilterBadges label="Promo code status" value={filter} onChange={value => { setFilter(value); page.setPage(1); }}
        options={FILTERS.map(([value, label]) => ({ value, label, count: !loaded ? undefined : value === "all" ? rows.length : rows.filter(row => row.group === value).length }))} />}
      resultCount={loaded ? visible.length : undefined} resultNoun="promo codes" hasActiveFilters={search.trim() !== "" || filter !== "all"}
      onClearFilters={() => { setSearch(""); setFilter("all"); }} />
    {error && !loaded ? <HavenEmptyState icon={<BadgePercent />} title="Promo codes unavailable" body={error}
      action={<button type="button" className="btn btn-soft" onClick={() => void load()}>Try again</button>} />
    : !loaded ? <div className="empty" role="status"><Loader2 className="spin" aria-hidden="true" /><h3>Loading promo codes…</h3></div>
    : !visible.length ? <HavenEmptyState icon={rows.length ? <Search /> : <BadgePercent />} title={rows.length ? "No promo codes match" : "No promo codes yet"}
      body={rows.length ? "Try another search or filter." : canCreate ? "Create the first code. The Owner approves it before it works." : "Codes appear here when the Manager creates one."} />
    : <div className="data-panel">
      <ul className="promo-list">
        {page.rows.map(({ promo, state, text }) => <li key={promo.id} className="promo-row" aria-busy={busyId === promo.id || undefined}>
          <div className="promo-row-main">
            <h3>{promo.code} <StatusBadge status={state.tone} label={state.label} size="sm" /></h3>
            <p>{text}</p>
            <p className="muted">{promo.decision_reason ? `${DECIDED[promo.status]}: ${promo.decision_reason}` : `Reason: ${promo.reason}`}</p>
          </div>
          <dl className="promo-row-usage">
            <div><dt>Uses</dt><dd>{promo.max_uses ? `${promo.uses} of ${promo.max_uses}` : promo.uses}</dd></div>
            <div><dt>Discount given</dt><dd>{formatPeso(promo.discount_given)}</dd></div>
          </dl>
          <div className="promo-row-actions">
            {promo.status === "pending" && canReview && <>
              <button type="button" className="table-action view-action" disabled={Boolean(busyId)} onClick={() => void decide(promo, "approve")}><Check size={14} aria-hidden="true" /> Approve{" "}<span className="sr-only">{promo.code}</span></button>
              <button type="button" className="table-action danger-action" disabled={Boolean(busyId)} onClick={() => void decide(promo, "reject")}><X size={14} aria-hidden="true" /> Reject{" "}<span className="sr-only">{promo.code}</span></button>
            </>}
            {(promo.status === "active" || promo.status === "pending" && canCreate) && <button type="button" className="table-action danger-action" disabled={Boolean(busyId)} onClick={() => void decide(promo, "stop")}>Stop{" "}<span className="sr-only">{promo.code}</span></button>}
          </div>
        </li>)}
      </ul>
      <TablePagination {...page} onPageChange={page.setPage} noun="promo codes" allTotal={rows.length} />
    </div>}
    {creating && loaded && <PromoCodeForm roomTypes={loaded.roomTypes} today={loaded.today} onClose={() => setCreating(false)}
      onCreated={code => { setCreating(false); toasts.push({ title: `${code} sent for approval.`, tone: "success" }); void load(); }} />}
    {dialogs.view}
    <ToastStack controller={toasts} />
  </div>;
}
