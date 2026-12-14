"use client";

import { useInitialLoad } from "@/hooks/use-initial-load";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, ListChecks, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui";
import { HavenDataToolbar, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { TablePagination, sortTableRows, useTablePagination } from "@/components/ui/table-pagination";

// Manager-maintained guest request catalog. What is active here is exactly
// what the portal Requests module offers guests — nothing else can be
// submitted (the /api/account/requests route validates against this table).
// The Booking column is the independent pre-arrival (checkout) signal: a row
// linked to an in-stock inventory item with pre-arrival enabled is offered in
// Guest Details. Toggling it never changes in-stay visibility.
type RequestType = { id: string; value: string; label: string; department: string; active: boolean; sort_order: number; inventory_item_id: string | null; pre_arrival_requestable: boolean };
type Draft = { label: string; department: string; active: boolean; inventory_item_id: string | null; pre_arrival_requestable: boolean };
type InventoryItem = { id: string; name: string; quantity: number | string };

const DEPARTMENTS = [["front_desk", "Front Desk"], ["housekeeping", "Housekeeping"], ["maintenance", "Maintenance"]] as const;
const departmentLabel = (value: string) => DEPARTMENTS.find(([key]) => key === value)?.[1] ?? value;
const emptyDraft = (): Draft => ({ label: "", department: "front_desk", active: true, inventory_item_id: null, pre_arrival_requestable: false });

export default function RequestTypesPanel() {
  const [items, setItems] = useState<RequestType[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<RequestType | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const feedback = useToasts();
  const [error, setError] = useState("");
  const [inventory, setInventory] = useState<InventoryItem[]>([]);

  const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => feedback.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) });
  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetchPublic("/api/catalog/request-types", { cache: "no-store", signal });
    const body = await readResponse(response);
    if (signal?.aborted) return;
    if (!response.ok) { setError(userMessage(body.error, "Unable to load the request types.")); setLoading(false); return; }
    setItems(body.data ?? []);
    setError("");
    setLoading(false);
  }, []);
  useInitialLoad(load);
  // Inventory names for the pre-arrival link picker (quantities shown for context only).
  useEffect(() => {
    void fetchPublic("/api/resources/inventory", { cache: "no-store" })
      .then((response) => readResponse(response))
      .then((body) => {
        if (Array.isArray(body?.data)) {
          setInventory(
            (body.data as Record<string, unknown>[])
              .filter((item) => typeof item.id === "string" && typeof item.name === "string")
              .map((item) => ({ id: String(item.id), name: String(item.name), quantity: Number(item.quantity) || 0 }))
          );
        }
      })
      .catch(() => {});
  }, []);

  const visible = useMemo(() => sortTableRows(items.filter((item) => JSON.stringify(item).toLowerCase().includes(search.toLowerCase())), (item) => item.label), [items, search]);
  const page = useTablePagination(visible);
  const close = () => { setEditing(null); setCreating(false); setDraft(null); };
  const inventoryName = (id: string | null) => inventory.find((item) => item.id === id)?.name ?? id ?? "—";

  const save = async () => {
    if (!draft || draft.label.trim().length < 2) { notify("Enter a request type label.", "warning"); return; }
    setSaving(true);
    const response = await fetchPublic(editing ? `/api/catalog/request-types/${editing.id}` : "/api/catalog/request-types", {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editing ? { label: draft.label.trim(), department: draft.department, active: draft.active, inventory_item_id: draft.inventory_item_id, pre_arrival_requestable: draft.pre_arrival_requestable } : { label: draft.label.trim(), department: draft.department }),
    });
    const body = await readResponse(response);
    setSaving(false);
    if (!response.ok) { notify(body.error ?? "Unable to save this request type.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(editing ? `${draft.label} updated.` : `${draft.label} added to the request list.`);
    close();
    await load();
  };

  const toggleActive = async (item: RequestType) => {
    const response = await fetchPublic(`/api/catalog/request-types/${item.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active: !item.active }) });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to change this request type.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(`${item.label} is now ${item.active ? "hidden from guests" : "offered to guests"}.`);
    await load();
  };

  const remove = async (item: RequestType) => {
    if (!window.confirm(`Delete "${item.label}"? Guests can no longer request it; past submissions keep their history.`)) return;
    const response = await fetchPublic(`/api/catalog/request-types/${item.id}`, { method: "DELETE" });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to delete this request type.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(`${item.label} deleted.`);
    await load();
  };

  return (
    <div className="workspace-body-inner">
      <PageHeader variant="band" eyebrow="Guest services" title="Request types" subtitle="The request types guests can choose in the Requests module. Active types appear in the guest form exactly as listed here — guests cannot submit anything outside this list, and each type routes to its department for handling." actions={<button className="btn btn-accent" onClick={() => { setCreating(true); setEditing(null); setDraft(emptyDraft()); }}><Plus size={16}/> Add request type</button>} />
      <HavenDataToolbar
        search={<HavenSearchInput value={search} onValueChange={setSearch} label="Search request types" placeholder="Search request types..." />}
        resultCount={visible.length}
        resultNoun="request types"
        hasActiveFilters={search.trim() !== ""}
        onClearFilters={() => setSearch("")}
        label="Search request types"
      />
      {loading ? (
        <div className="empty"><Loader2 className="spin"/><h3>Loading request types…</h3></div>
      ) : error ? (
        <div className="empty"><ListChecks/><h3>Request types unavailable</h3><p>{error}</p></div>
      ) : (
        <div className="data-panel">
          <div className="table-scroll">
            <table>
              <thead><tr>{["Request type", "Form key", "Routed to", "Status", "Booking", "Actions"].map((x, i) => <th key={i}>{x}</th>)}</tr></thead>
              <tbody>
                {page.rows.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.label}</strong></td>
                    <td><code>{item.value}</code></td>
                    <td>{departmentLabel(item.department)}</td>
                    <td><span className={`badge ${item.active ? "active" : "inactive"}`}>{item.active ? "Offered" : "Hidden"}</span></td>
                    <td>{item.pre_arrival_requestable && item.inventory_item_id ? <span className="badge active">Pre-arrival · {inventoryName(item.inventory_item_id)}</span> : <span className="badge inactive">Not at booking</span>}</td>
                    <td className="rt-actions">
                      <div className="reservation-actions">
                        <button className="table-action view-action" onClick={() => toggleActive(item)}>{item.active ? <><EyeOff size={14}/> Hide</> : <><Eye size={14}/> Offer</>}</button>
                        <button className="table-action view-action" onClick={() => { setEditing(item); setCreating(false); setDraft({ label: item.label, department: item.department, active: item.active, inventory_item_id: item.inventory_item_id ?? null, pre_arrival_requestable: item.pre_arrival_requestable ?? false }); }}><Pencil size={14}/> Edit</button>
                        <button className="table-action danger-action" onClick={() => remove(item)}><Trash2 size={14}/> Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TablePagination {...page} onPageChange={page.setPage} noun="request types" allTotal={items.length} />
          {visible.length === 0 && <div className="empty"><Search/><h3>No request types match</h3><p>Try a different search, or add a request type above.</p></div>}
        </div>
      )}
      <ToastStack controller={feedback} />

      {(editing || creating) && draft && (
        <Modal isOpen onClose={close} title={editing ? `Edit ${editing.label}` : "Add a request type"} description={editing ? "Guests see the updated label immediately; the form key never changes, so history stays intact." : "The new type appears in the guest Requests module once it is offered."} size="sm" headerVariant="branded" footer={<div className="form-actions"><button type="button" className="btn btn-soft" onClick={close}>Cancel</button><button type="button" className="btn btn-accent" disabled={saving} onClick={save}>{saving ? <Loader2 className="spin" size={16}/> : editing ? <Pencil size={16}/> : <Plus size={16}/>} {saving ? "Saving…" : editing ? "Save changes" : "Add request type"}</button></div>}>
          <div className="form-dialog">
            <div className="form-field">
              <div className="form-field-wrapper">
                <label htmlFor="rt-label" className="form-label">Label <span className="required">*</span></label>
                <input id="rt-label" className="form-input" type="text" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="e.g. Extra blankets"/>
              </div>
            </div>
            <div className="form-field">
              <div className="form-field-wrapper">
                <label htmlFor="rt-department" className="form-label">Routed to <span className="required">*</span></label>
                <select id="rt-department" className="form-input" value={draft.department} onChange={(e) => setDraft({ ...draft, department: e.target.value })}>
                  {DEPARTMENTS.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                </select>
              </div>
            </div>
            {editing && (
              <div className="form-field">
                <label className="checkbox-option">
                  <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })}/>
                  <span>Offered to guests</span>
                </label>
              </div>
            )}
            {editing && (
              <>
                <div className="form-field">
                  <div className="form-field-wrapper">
                    <label htmlFor="rt-inventory" className="form-label">Booking inventory item</label>
                    <select id="rt-inventory" className="form-input" value={draft.inventory_item_id ?? ""} onChange={(e) => setDraft({ ...draft, inventory_item_id: e.target.value || null, pre_arrival_requestable: e.target.value ? draft.pre_arrival_requestable : false })}>
                      <option value="">None — service request, not an inventory item</option>
                      {inventory.map((item) => <option key={item.id} value={item.id}>{item.name} (stock: {item.quantity})</option>)}
                    </select>
                  </div>
                </div>
                <div className="form-field">
                  <label className="checkbox-option">
                    <input type="checkbox" checked={draft.pre_arrival_requestable} disabled={!draft.inventory_item_id} onChange={(e) => setDraft({ ...draft, pre_arrival_requestable: e.target.checked })}/>
                    <span>Offer at booking when in stock</span>
                  </label>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
