"use client";

import { CheckCircle2, CirclePause, Pencil, Plus, ReceiptText, ShieldCheck } from "lucide-react";
import { FeeArt } from "@/components/manager/fee-art";
import { peso } from "@/components/folios/folio-dialog";
import { CoverageRule, StayTimeRules } from "./day-rules";
import type { Opened } from "./haven-money";
import type { OwnerMoney } from "@/lib/owner-money";

export function MoneyRules({ money: { limit, fees }, live, onOpen }: { money: OwnerMoney; live: boolean; onOpen: (next: Opened) => void }) {
  return <div className="hm-rules">
    <div className="hm-policy">
      <CoverageRule live={live} />
      <section className="si-box hm-rule" aria-label="Correction limit">
        <header className="hm-between"><h2><ShieldCheck size={19} aria-hidden />Manager correction limit</h2>
          {live && <button type="button" className="si-button" aria-haspopup="dialog" onClick={() => onOpen({ kind: "limit" })}>Change limit</button>}
        </header>
        <div className="hm-cap"><strong className="hm-figure">{peso(limit.amount)}</strong>
          <span>Per correction. Only you can exceed this limit.</span>
        </div>
      </section>
      <section className="si-box hm-rule" aria-label="Hotel fees">
        <header className="hm-between"><h2><ReceiptText size={19} aria-hidden />Hotel fees</h2>
          {live && <button type="button" className="si-button" aria-haspopup="dialog" onClick={() => onOpen({ kind: "fee" })}><Plus size={16} aria-hidden />Add fee</button>}
        </header>
        {fees.length ? <><p className="hm-line">Price changes apply to new charges only.</p>
          <ul>{fees.map(fee => <li key={fee.code} className="hm-fee">
            <div className="hm-fee-name"><FeeArt code={fee.code} name={fee.name} className="hm-fee-art" />
              <span><strong>{fee.name}</strong><small>{fee.code}</small></span></div>
            <span className="hm-state" data-tone={fee.active ? "ok" : undefined}>{fee.active
              ? <><CheckCircle2 size={15} aria-hidden /> Active</> : <><CirclePause size={15} aria-hidden /> Inactive</>}</span>
            <b>{peso(fee.unit_amount)}</b>
            {live && <button type="button" className="si-button" aria-label={`Edit ${fee.name}`} aria-haspopup="dialog"
              onClick={() => onOpen({ kind: "fee", row: fee })}><Pencil size={15} aria-hidden/>Edit</button>}
          </li>)}</ul></> : <div className="si-empty"><h3>No hotel fees yet</h3></div>}
      </section>
    </div>
    <StayTimeRules live={live} />
  </div>;
}
