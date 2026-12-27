"use client";

import { peso } from "@/components/folios/folio-dialog";
import { CoverageRule, StayTimeRules } from "@/components/owner-money/day-rules";
import type { Opened } from "@/components/owner-money/haven-money";
import type { OwnerMoney } from "@/lib/owner-money";

export function MoneyRules({ money: { limit, fees }, live, onOpen }: { money: OwnerMoney; live: boolean; onOpen: (next: Opened) => void }) {
  return <><div className="hm-rules"><CoverageRule live={live} />
      <section className="hc-brief" aria-label="Correction limit">
        <div><p className="hc-caption">Manager correction limit</p><h2>{peso(limit.amount)}</h2><p>Per correction · Only you can exceed this limit.</p></div>
        {live && <button className="si-button" onClick={() => onOpen({ kind: "limit" })}>Change limit</button>}
      </section>
    </div>
    <section className="si-box hs-list hr-list" aria-label="Hotel fees"><header><div><h2>Hotel fees</h2><p className="gv-muted">Price changes apply to new charges only.</p></div>{live && <button className="si-button" onClick={() => onOpen({ kind: "fee" })}>Add fee</button>}</header>
      {fees.length ? <ul>{fees.map(fee => <li key={fee.code} className="hr-row"><div className="gv-name hm-what"><strong>{fee.name}</strong><small>{fee.code}</small></div><span className="hr-why">{fee.active ? "In use" : "Turned off"}</span><span className="hr-status hf-money"><b>{peso(fee.unit_amount)}</b></span>
        {live && <button className="si-button" aria-label={`Edit ${fee.name}`} onClick={() => onOpen({ kind: "fee", row: fee })}>Edit</button>}</li>)}</ul> : <div className="si-empty"><h3>No hotel fees yet</h3><p>Add one so Front Desk can charge it.</p></div>}</section>
    <StayTimeRules live={live} /></>;
}
