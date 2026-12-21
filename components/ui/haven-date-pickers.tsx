"use client";

import { useCallback, useEffect, useState } from "react";
import { HOTEL_TIME_ZONE } from "@/lib/format";
import { CalendarPopover } from "./calendar-popover";
import { CompactCalendar, offsetDate } from "./compact-calendar";

const hotelDay = new Intl.DateTimeFormat("sv-SE", { timeZone: HOTEL_TIME_ZONE });
type Target = { input: HTMLInputElement; keyboard: boolean };
function editable(input: EventTarget | null): input is HTMLInputElement {
  return input instanceof HTMLInputElement && ["date", "datetime-local", "month"].includes(input.getAttribute("type") || "")
    && !input.readOnly && !input.matches(":disabled") && input.isConnected;
}

// Let the browser check min, max and step without changing or validating the live form.
function acceptsValue(input: HTMLInputElement, value: string) {
  const candidate = input.cloneNode(false) as HTMLInputElement;
  candidate.value = value;
  return !!candidate.value && candidate.validity.valid;
}

// Preserve native form controls, their refs, validation, locale and keyboard editing.
// Delegate once so a newly opened modal or a conditional field works without a document scan.
export function HavenDatePickers() {
  const [target, setTarget] = useState<Target | null>(null);
  const close = useCallback(() => setTarget(null), []);
  useEffect(() => {
    function open(event: MouseEvent | KeyboardEvent) {
      const input = event.target;
      if (event.defaultPrevented || !editable(input)) return;
      const keyboard = event instanceof KeyboardEvent;
      if (keyboard && (event.repeat || !(event.key === " " || event.key === "F4" || (event.altKey && event.key === "ArrowDown")))) return;
      event.preventDefault();
      // A range editor already has the shared month beside its editable dates.
      if (input.closest(".hc-popover")) return;
      setTarget(current => current?.input === input ? null : { input, keyboard });
    }
    document.documentElement.classList.add("haven-dates");
    document.addEventListener("click", open, true);
    document.addEventListener("keydown", open, true);
    return () => {
      document.documentElement.classList.remove("haven-dates");
      document.removeEventListener("click", open, true);
      document.removeEventListener("keydown", open, true);
    };
  }, []);
  return target && <FieldCalendar {...target} close={close} />;
}

function FieldCalendar({ input, keyboard, close }: Target & { close: () => void }) {
  const [today] = useState(() => input.dataset.today || hotelDay.format(new Date()));
  const monthOnly = input.getAttribute("type") === "month";
  const timed = input.getAttribute("type") === "datetime-local";
  const length = monthOnly ? 7 : 10;
  const min = input.min.slice(0, length) || undefined;
  const max = input.max.slice(0, length) || undefined;
  // Browsers without a native month control can expose partially typed text.
  const [day, setDay] = useState(() => {
    const value = input.value.slice(0, length);
    const pattern = monthOnly ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/;
    return pattern.test(value) ? value : "";
  });
  const [time, setTime] = useState(input.value.slice(11));
  const [month, setMonth] = useState(() => {
    const initial = day || today.slice(0, length);
    return (min && initial < min ? min : max && initial > max ? max : initial).slice(0, 7);
  });
  const inRange = (value: string) => (!min || value >= min) && (!max || value <= max);
  const valid = (value: string) => inRange(value.slice(0, length)) && acceptsValue(input, value);
  useEffect(() => {
    const cancel = () => close();
    const expanded = input.getAttribute("aria-expanded");
    input.setAttribute("aria-expanded", "true");
    input.addEventListener("input", cancel);
    const form = input.form;
    form?.addEventListener("reset", cancel);
    const observer = new MutationObserver(cancel);
    observer.observe(input, { attributes: true, attributeFilter: ["min", "max", "type", "step", "disabled", "readonly"] });
    return () => {
      if (expanded === null) input.removeAttribute("aria-expanded");
      else input.setAttribute("aria-expanded", expanded);
      observer.disconnect();
      input.removeEventListener("input", cancel);
      form?.removeEventListener("reset", cancel);
    };
  }, [input, close]);

  function commit(value: string) {
    if (!editable(input) || (value && !valid(value))) return;
    close();
    input.focus({ preventScroll: true });
    if (value === input.value && !input.validity.badInput) return;
    // Use the platform setter so React sees one real value change on controlled inputs.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function choose(value: string) {
    if (timed) { setDay(value); setMonth(value.slice(0, 7)); }
    else commit(value);
  }
  const yesterday = !monthOnly && max === offsetDate(today, -1);
  const shortcut = yesterday ? max : today.slice(0, length);
  const dateTime = day + "T" + time;
  const label = monthOnly ? "Choose month" : timed ? "Choose date and time" : "Choose date";
  return <CalendarPopover anchor={input} label={label} keyboard={keyboard} onDismiss={close}>
    <CompactCalendar start={day} month={month} onMonth={setMonth} min={min} max={max}
      today={today} monthOnly={monthOnly} onPick={choose} allowed={!timed && input.step ? valid : undefined} />
    {timed && <div className="hc-time">
      <label>Time<input type="time" value={time} step={input.step || undefined} onChange={event => setTime(event.target.value)}
        min={day === min ? input.min.slice(11) : undefined} max={day === max ? input.max.slice(11) : undefined}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); commit(dateTime); } }} /></label>
      {day && time && !valid(dateTime) && <small role="alert">Choose an allowed date and time.</small>}
    </div>}
    <div className="hc-foot">
      <button type="button" onClick={() => commit("")}>Clear</button>
      <button type="button" disabled={timed ? !inRange(shortcut) : !valid(shortcut)}
        onClick={() => choose(shortcut)}>{monthOnly ? "This month" : yesterday ? "Yesterday" : "Today"}</button>
      {timed && <button type="button" className="hc-apply" disabled={!day || !time || !valid(dateTime)}
        onClick={() => commit(dateTime)}>Apply</button>}
    </div>
  </CalendarPopover>;
}
