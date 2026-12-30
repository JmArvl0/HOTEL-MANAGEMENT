"use client";

import Image from "next/image";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { ArrowDown, ArrowRight, ArrowUp, BedDouble, ChevronRight, CornerDownLeft, Pin, PinOff, RotateCcw, Search, SearchX, X } from "lucide-react";
import { ConfirmDialog, Modal } from "./Modal";
import { SlidingRail } from "./sliding-rail";
import {
  availablePins, commandGroups, filters, groupOf, isSignOut, PIN_LIMIT, pinnable, readPins, writePins,
  type CommandItem, type Filter,
} from "./command-palette-items";
import "./command-palette.css";

export type { CommandItem } from "./command-palette-items";
export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  items: CommandItem[];
  /** Account and role. No local storage for anonymous or incomplete sessions. */
  pinScope?: string;
}

const quickQuery = "(max-width: 700px)";

/** Keep Ctrl/Cmd+K from replacing a dialog, including the pin editor and confirmations. */
export function commandShortcut(event: globalThis.KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey ||
    !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return false;
  event.preventDefault();
  return !event.repeat && !document.querySelector('[aria-modal="true"]:not(.command-window), dialog[open]');
}
const quickMode = () => window.matchMedia?.(quickQuery)?.matches ?? false;
function watchWidth(change: () => void) {
  const query = window.matchMedia?.(quickQuery);
  query?.addEventListener?.("change", change);
  return () => query?.removeEventListener?.("change", change);
}

function PinEditor({ items, pins, onSave, close }: {
  items: CommandItem[]; pins: string[]; onSave: (ids: string[]) => void; close: () => void;
}) {
  const [draft, setDraft] = useState(pins);
  const choices = items.filter(pinnable);
  const allowed = draft.filter(id => choices.some(item => item.id === id));
  return <Modal isOpen title="Edit pins" size="sm" className="command-editor" onClose={close}
    footer={<><button type="button" className="btn btn-soft" onClick={close}>Cancel</button>
      <button type="button" className="btn btn-accent" disabled={!allowed.length} onClick={() => onSave(allowed)}>Save pins</button></>}>
    <p role="status" className="command-pin-count">
      {allowed.length >= PIN_LIMIT ? "Unpin a shortcut to add another." : allowed.length ? allowed.length + " of " + PIN_LIMIT + " pinned" : "Choose a shortcut."}
    </p>
    {choices.map(item => {
      const pressed = allowed.includes(item.id);
      const Icon = item.icon ?? ArrowRight;
      const Action = pressed ? PinOff : Pin;
      return <button type="button" className="command-pin" key={item.id} aria-pressed={pressed}
        onClick={() => setDraft(pressed ? allowed.filter(id => id !== item.id) : [...allowed, item.id])}
        disabled={!pressed && allowed.length >= PIN_LIMIT}>
        <Icon size={18} aria-hidden /><span>{item.label}</span><Action size={17} aria-hidden />
      </button>;
    })}
  </Modal>;
}

function Preview({ item, open }: { item: CommandItem; open: () => void }) {
  const Icon = item.icon ?? ArrowRight;
  const group = groupOf(item);
  const label = isSignOut(item) ? "Sign out" : group === "Pages" ? "Open page" : group === "Bookings" ? "View booking" : "Continue";
  return <aside aria-label="Preview" className="cmd-preview">
    <div className="cmd-detail" key={item.id} aria-live="polite">
      {item.details?.image
        ? <Image className="cmd-photo" src={item.details.image} width={430} height={160} unoptimized alt="" />
        : <span className="cmd-symbol"><Icon aria-hidden size={28} /></span>}
      <h3>{item.label}</h3>
      {item.details?.status && <strong>{item.details.status}</strong>}
      {item.hint && group !== "Bookings" && <p>{item.hint}</p>}
      {!!item.details?.rows?.length && <dl>{item.details.rows.map(([key,value]) =>
        <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>}
    </div>
    <button type="button" className="cmd-open" onClick={open}>{label}<ArrowRight size={17} aria-hidden /></button>
  </aside>;
}

function Results({ items, pinScope, onClose }: Omit<CommandPaletteProps, "isOpen">) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const mobile = useSyncExternalStore(watchWidth, quickMode, () => false);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Filter>("All");
  const [selectedId, select] = useState<string | null>(null);
  const [saved, setSaved] = useState(() => readPins(pinScope));
  const [temporary, setTemporary] = useState(false);
  const [editing, setEditing] = useState(false);
  const [signingOut, signOut] = useState(false);
  const hasBookings = items.some(item => item.category === "Reservations");
  const filter = !hasBookings && scope === "Bookings" ? "All" : scope;
  const pins = useMemo(() => availablePins(items, saved, pinScope), [items, saved, pinScope]);
  const groups = useMemo(() => commandGroups(items, query, filter, pins), [items, query, filter, pins]);
  const rows = groups.flatMap(([, entries]) => entries);
  const index = Math.max(0, rows.findIndex(item => item.id === selectedId));
  const current = rows[index];
  const signOutCommand = items.find(isSignOut);

  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el) el.scrollIntoView?.({ block: "nearest" });
    else if (list.current) list.current.scrollTop = 0;
  }, [current?.id, query, filter, mobile]);

  function focusSearch() {
    input.current?.focus({ preventScroll: true });
  }
  function change(value: string) {
    select(null);
    setQuery(value);
  }
  function reset() {
    change("");
    setScope("All");
    focusSearch();
  }
  function run(item: CommandItem) {
    onClose();
    item.onSelect();
  }
  function open(item: CommandItem) {
    if (isSignOut(item)) signOut(true);
    else run(item);
  }
  function navigate(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (current && !event.repeat) open(current);
      return;
    }
    if (!rows.length) return;
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (step) select(rows[(index + step + rows.length) % rows.length].id);
    else if ((event.target !== input.current || !query) && ["Home", "End"].includes(event.key)) {
      select(rows[event.key === "Home" ? 0 : rows.length - 1].id);
    } else return;
    event.preventDefault();
  }

  const searchHint = hasBookings ? (mobile ? "Guest, room or action…" : "Guest, room, booking or action…") : "Search pages and actions…";
  const waitForQuery = filter === "Bookings" && !query.trim();
  return <>
    <Modal isOpen onClose={onClose} title="Command palette" className="command-window" size="lg"
      initialFocusRef={input} showCloseButton={false} confirmDiscard={false}>
      <div className="cmd-search">
        <Search size={22} aria-hidden />
        <input ref={input} role="combobox" aria-label="Search workspace" autoComplete="off" spellCheck={false}
          aria-autocomplete="list" aria-expanded="true" aria-controls={id} aria-activedescendant={current ? id + "-" + index : undefined}
          placeholder={searchHint} value={query} onChange={event => change(event.target.value)} onKeyDown={navigate} />
        {query && <button type="button" className="cmd-clear" onClick={() => { change(""); focusSearch(); }}>Clear</button>}
        <button type="button" className="cmd-x" aria-label="Close command palette" onClick={onClose}><X size={19} aria-hidden /></button>
      </div>
      <div className="cmd-bar">
        <SlidingRail active={filter} role="group" aria-label="Filter results" className="cmd-tabs">
          {filters.filter(key => key !== "Bookings" || hasBookings).map(key =>
            <button type="button" key={key} aria-pressed={filter === key} onClick={event => {
              setScope(key);
              select(null);
              if (event.detail || key === "Bookings") focusSearch();
            }}>{key}</button>)}
        </SlidingRail>
        {pinScope && pins.length > 0 && <button type="button" className="cmd-edit" onClick={() => setEditing(true)}>
          <Pin size={16} aria-hidden />Edit pins
        </button>}
      </div>
      {temporary && <p className="cmd-warning" role="status">Pins are unavailable on this device. Changes apply until you close search.</p>}
      <div className="cmd-results">
        <div className="cmd-scroll" tabIndex={current ? 0 : -1} ref={list} onKeyDown={navigate}
          role="region" aria-label="Browse results">
          <div id={id} role="listbox" aria-label="Results">
            {groups.map(([name, entries]) =>
              <div role="group" className="cmd-group" key={name} aria-label={name}>
                <h3 aria-hidden>{name}</h3>
                {entries.map(item => {
                  const active = item === current;
                  const Icon = item.icon ?? ArrowRight;
                  return <div role="option" aria-selected={active} key={item.id} id={id + "-" + rows.indexOf(item)}
                    className="cmd-row" onClick={() => {
                      if (mobile) open(item);
                      else { select(item.id); focusSearch(); }
                    }}>
                    <span className="cmd-ico"><Icon size={18} aria-hidden /></span>
                    <span className="cmd-text"><b>{item.label}</b>{item.hint && <small>{item.hint}</small>}
                      {mobile && item.details?.status && <strong>{item.details.status}</strong>}
                      {mobile && active && item.details?.rows?.filter(([, value]) => !item.hint?.includes(value))
                        .map(([key,value]) => <small key={key}>{key} · {value}</small>)}
                    </span>
                    <ChevronRight size={16} aria-hidden />
                  </div>;
                })}
              </div>)}
          </div>
          {!current && <div className="cmd-empty" role="status">{waitForQuery ? <>
            <BedDouble size={28} aria-hidden /><strong>Find a booking</strong><p>Search by guest, room or booking number.</p>
          </> : <>
            <SearchX size={28} aria-hidden /><strong>No matches</strong>
            <button type="button" className="cmd-clear" onClick={reset}><RotateCcw size={16} aria-hidden />Reset search</button>
          </>}</div>}
        </div>
        {!mobile && current && <Preview item={current} open={() => open(current)} />}
      </div>
      {!mobile && <div className="cmd-keys" aria-hidden>
        <kbd><ArrowUp size={14} /></kbd><kbd><ArrowDown size={14} /></kbd>Navigate
        <kbd><CornerDownLeft size={14} /></kbd>Open<kbd>Esc</kbd>Close
      </div>}
    </Modal>
    {editing && pinScope && <PinEditor items={items} pins={pins} close={() => setEditing(false)} onSave={ids => {
      setSaved(ids);
      setTemporary(!writePins(pinScope, ids));
      setEditing(false);
      change("");
      setScope("All");
    }} />}
    {signingOut && signOutCommand && <ConfirmDialog isOpen title="Sign out?" message="This ends your Haven session on this device."
      confirmText="Sign out" onClose={() => signOut(false)} onConfirm={() => run(signOutCommand)} />}
  </>;
}

export function CommandPalette({ isOpen, items, onClose, pinScope }: CommandPaletteProps) {
  return isOpen && typeof document !== "undefined"
    ? <Results key={pinScope} items={items} onClose={onClose} pinScope={pinScope} />
    : null;
}
