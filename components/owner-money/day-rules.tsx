"use client";

import { useState } from "react";
import { useHotelResource } from "@/components/manager/hotel-operations-client";
import { CoverageDialog } from "@/components/owner-money/money-dialogs";
import { StayTimeDialog } from "@/components/owner/stay-time-settings";
import { formatPeso } from "@/lib/format";
import { activeCoverage, type OperatingDayCoverage } from "@/lib/hotel-operations";
import { STAY_TIME_KINDS, stayTimeLabel, stayTimeLength, type StayTimeCleaning, type StayTimeKind, type StayTimeSettings } from "@/lib/stay-time";

const Failed = ({ text, retry }: { text: string; retry: () => void }) => <div className="si-empty" role="alert"><p>{text}</p><button className="si-button" onClick={retry}>Try again</button></div>;

export function CoverageRule({ live }: { live: boolean }) {
  const { data, error, refresh, setData } = useHotelResource<OperatingDayCoverage>("/api/owner/operating-day-coverage");
  const [opened, setOpened] = useState(false);
  const { main, backup, active, assigned } = data ? activeCoverage(data) : {};
  return <section className="si-box hs-list hr-list" aria-label="Day-close Managers">
    <header><div><h2>Day-close Managers</h2><p className="gv-muted">They close the day, review drawers and correct bills up to your limit.</p></div>{live && data && !error && <button className="si-button" onClick={() => setOpened(true)}>{assigned ? "Change" : "Assign"}</button>}</header>
    {error ? <Failed text="The day-close Managers could not be loaded." retry={() => void refresh()} /> : !data ? <p className="gv-muted hm-line" role="status">Loading Managers…</p>
      : <><ul>{([["Main", main, data.primaryId], ["Backup", backup, data.backupId]] as const).map(([label, person, id]) => <li key={label} className="hr-row"><div className="gv-name hm-what"><strong>{person?.name ?? (id ? "Needs a new Manager" : "No one yet")}</strong><small>{label}</small></div>
        <span className="hr-why">{person ? "Can close the day" : id ? "The account was turned off or moved to another role" : "Not assigned"}</span></li>)}</ul>
        {active === 0 && <p className="gv-muted hm-line">Until you assign two, only you can close the day.</p>}</>}
    {opened && data && <CoverageDialog coverage={data} onClose={() => setOpened(false)} onSaved={setData} />}
  </section>;
}

function ruleText({ rules, fees }: StayTimeSettings, kind: StayTimeKind) {
  const rule = rules[kind], fee = fees.find(item => item.code === rule.feeCode);
  const price = !rule.feeMode ? "Fee not set" : rule.feeMode === "none" ? "No fee" : rule.feeMode === "percent" ? `${rule.feePercent}% of the night's rate, then ${rule.feeLaterPercent}%`
    : `${fee ? formatPeso(Number(fee.unitAmount)) : "A fee that is turned off"}${rule.feeMode === "per_hour" ? " per hour" : ""}`;
  return [price, rule.freeMinutes && `first ${stayTimeLength(rule.freeMinutes)} free`, rule.frontDeskMinutes ? `Front Desk approves up to ${stayTimeLength(rule.frontDeskMinutes)}` : "a Manager approves each request"].filter(Boolean).join(", ");
}
const cleaningText = (type: StayTimeCleaning, general: number | null) => type.minutes === null ? general === null ? "Not set" : `${stayTimeLength(general)}, same as every room` : `${stayTimeLength(type.minutes)}, ${type.confirmedAt ? "confirmed by Housekeeping" : "not confirmed yet"}`;

export function StayTimeRules({ live }: { live: boolean }) {
  const { data, error, refresh, setData } = useHotelResource<StayTimeSettings>("/api/owner/stay-time");
  const [opened, setOpened] = useState<StayTimeKind | { room: string }>();
  const general = data?.rules.late_checkout.turnoverMinutes ?? null;
  const row = (key: string, name: string, about: string, open: () => void) => <li key={key} className="hr-row"><div className="gv-name hm-what"><strong>{name}</strong></div><span className="hr-why">{about}</span>{live && !error && <button className="si-button" aria-label={`Change ${name}`} onClick={open}>Change</button>}</li>;
  return <section className="si-box hs-list hr-list" aria-label="Early and late stays">
    <header><div><h2>Early and late stays</h2><p className="gv-muted">Fees, who can approve, and the cleaning time each room type needs.</p></div></header>
    {error && <Failed text="These rules could not be loaded." retry={() => void refresh()} />}
    {!data ? !error && <p className="gv-muted hm-line" role="status">Loading rules…</p> : <ul>
      {STAY_TIME_KINDS.map(kind => row(kind, stayTimeLabel(kind), ruleText(data, kind), () => setOpened(kind)))}
      {data.roomTypes.map(type => row(type.id, `${type.name} cleaning`, cleaningText(type, general), () => setOpened({ room: type.id })))}
    </ul>}
    {opened && data && <StayTimeDialog settings={data} target={opened} onSaved={setData} onClose={() => setOpened(undefined)} />}
  </section>;
}
