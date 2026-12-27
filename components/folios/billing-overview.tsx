"use client";

import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import css from "./billing-overview.module.css";

const currency = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const pesos = (n: number | null) => n == null || !Number.isFinite(n) ? "Unavailable" : currency.format(n);

type OverviewProps = {
  /** All amounts are PHP. Missing inputs never stand for an empty balance. */
  amount: number | null;
  credit?: number | null;
  paid?: number | null;
  settled: number;
  count: number;
  guest?: boolean;
  scope?: string;
  breakdown?: { label: string; amount: number | null }[];
  onDue?: () => void;
  onCredit?: () => void;
  onSettled?: () => void;
};

function Figure({ title, onClick, children, hint }: {
  title: string; onClick?: () => void; children: ReactNode; hint?: string;
}) {
  const body = <><span>{title}{onClick && <ArrowUpRight size={16} aria-hidden />}</span>
    <strong>{children}</strong>{hint && <small>{hint}</small>}</>;
  return onClick ? <button type="button" className={css.figure} onClick={onClick}>{body}</button>
    : <div className={css.figure}>{body}</div>;
}

export function BillingOverview({ amount, credit, paid, count, settled, guest, scope, breakdown, onDue, onCredit, onSettled }: OverviewProps) {
  return <div className={css.frame}>
    <section className={css.overview} aria-label="Financial overview">
      <Figure title={guest ? "Outstanding" : "To collect"} onClick={onDue} hint={scope}>{pesos(amount)}</Figure>
      {breakdown && <div className={css.bars} aria-label="By departure">
        {breakdown.map(row => <div key={row.label}>
          <span>{row.label}</span>
          <i aria-hidden>{amount != null && amount > 0 && row.amount !== null &&
            <i style={{ width: Math.min(100, 100 * row.amount / amount) + "%" }} />}</i>
          <b>{row.amount == null ? "—" : pesos(row.amount).replace(/\.00$/, "")}</b>
        </div>)}
      </div>}
      {paid !== undefined && <Figure title="Paid to date">{pesos(paid)}</Figure>}
      {credit !== undefined && <Figure title={guest ? "Credit" : "Guest credit"} onClick={onCredit}>{pesos(credit)}</Figure>}
      <Figure title="Settled" onClick={onSettled}>{settled} <em>/ {count}</em></Figure>
    </section>
  </div>;
}

/** The illustration is decorative. The adjacent stay heading carries the actual identity. */
export function BillingCoast() {
  return <svg aria-hidden="true" className={css.coast} viewBox="0 0 340 128" fill="none" preserveAspectRatio="xMaxYMax meet">
<circle cx="222" cy="63" r="35" fill="#ffd599"/>
<path d="M0 89L43 65L60 68L99 42L155 77L174 72L201 88L251 80L304 53L340 78V96H0Z" fill="#29536d"/>
<path d="M0 91L44 85L59 88L125 62L163 82L200 90L265 68L293 78L340 62V96H0Z" fill="#367780"/>
<path d="M0 91H340V128H21L56 122H2L19 118H72L37 114H0L33 107H93L65 103H15L54 98H0Z" fill="#195475"/>
<g stroke="#7fc5c3" strokeWidth="1.2" strokeLinecap="round"><path d="M5 92H326M45 101H105M160 97H202M120 118H190M98 125H147M267 103H328M304 115H336M90 72L103 63L138 76M47 68L58 71L98 43L120 57"/><path stroke="#fff2bb" d="M200 95H249M214 99H243M193 104H226M234 104H251M209 110H238M196 114H212M219 119H246M211 124H227"/><path d="M116 19q6-3 10 2q1-6 9-7M150 32q6-2 9 2q2-5 8-6M180 15q5-1 8 2q0-4 6-5"/></g>
<path d="M107 108h57l-9 6h-40z" fill="#edbb83"/><path d="M134 65v39h-23z" fill="#f9f7e2"/><path d="M138 71v33h21z" fill="#9cddcf"/>
<path d="M244 102l18-14 19-6 21 2 38-10v54h-48z" fill="#102d46"/><g fill="#f7e6c2"><path d="M270 87l4-37h9l5 37z"/><rect x="273" y="39" width="11" height="9"/></g><path fill="#e5845f" d="M269 39l10-8 9 8zM272 64h13l1 6h-15zM270 47h17v4h-17z"/><path d="M279 25v7M279 40v7M279 77v9" stroke="#122e49" strokeWidth="2"/>
<g stroke="#71b5a7" strokeWidth="1.25"><path d="M273 115l35-16 32-5M305 110l35-9M320 118l20-5M308 96q5-39 22-53M302 71q-1-20 28-28q-20 1-27 22M295 36q12-13 35 7q-21-9-32-6M330 43q-13-27-27-28q20-1 29 26M329 43q-3-28 11-38M329 43q2-9 11-14M330 43q6 15-1 29q0-19-1-25M330 43q7 3 11 13"/></g>
</svg>;
}
