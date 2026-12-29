import { receiptNote, receiptRows, type ReceiptDocument } from "@/lib/receipt";
import { HavenLogo } from "@/components/ui/haven-logo";
import { Check } from "lucide-react";

/**
 * The receipt layout, rendered from the canonical model.
 *
 * Shared deliberately: the preview modal and the printable /account/receipts
 * route both mount this, so there is exactly one receipt layout in the codebase
 * rather than one per entry point.
 *
 * `receiptRows()` supplies the rows, which means the modal, the PNG and the PDF
 * cannot disagree — including about which rows exist.
 */
export function ReceiptDocumentView({ document }: { document: ReceiptDocument }) {
  return (
    <section className="customer-receipt receipt-sheet">
      <div className="receipt-hotel">
        <HavenLogo size={40} />
        <div><strong>HAVEN</strong><span>Hotel &amp; Residences</span></div>
        <svg viewBox="0 0 156 92" fill="none" aria-hidden="true">
          <path d="M158 88Q103 77 65 15M128 78Q94 70 44 68M143 84Q137 45 112 16" stroke="currentColor"/>
          <path d="M69 22Q49 20 41 -1Q65 -3 69 22M79 36Q62 35 39 21Q69 17 79 36M91 50Q71 53 49 37Q77 33 91 50M102 60Q96 38 79 12Q104 26 102 60M119 72Q119 50 102 29Q124 38 119 72M45 68Q29 59 0 69Q20 77 45 68M76 70Q51 64 30 50Q56 48 76 70M82 71Q64 85 34 85Q57 71 82 71M108 74Q83 76 72 94Q102 92 108 74M116 21Q119 5 99 -5Q99 13 116 21M130 44Q141 30 129 5Q118 31 130 44M140 68Q161 57 159 28Q141 38 140 68" fill="currentColor" />
        </svg>
      </div>
      <div className="receipt-heading"><h1>Payment receipt</h1><span><Check size={16} aria-hidden="true"/>Paid</span></div>
      <dl>
        {receiptRows(document).map((row) => (
          <div key={row.label} className={row.emphasis ? "detail-balance" : undefined} data-paid={row.label === "Amount paid" || undefined}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <p>{receiptNote(document)}</p>
    </section>
  );
}
