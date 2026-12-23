import type { Ref } from "react";
import { Boxes, Check, ChevronLeft, ChevronRight, CircleCheck, CircleHelp, TriangleAlert } from "lucide-react";
import type { InventoryRisk } from "@/lib/analytics/inventory";
import { ForecastQuality, QuantityBar } from "./forecast-workspace";
import styles from "./forecast-workspace.module.css";

const riskNames = {
  "predicted-shortage": "Shortage forecast",
  "current-low-stock": "At reorder point or below",
  "predicted-below-reorder": "May reach reorder point",
  none: "Above reorder point",
};

function stockLabel(item: InventoryRisk) {
  return item.riskBasis === "none" && item.predictedConsumption == null
    ? "More history needed" : riskNames[item.riskBasis];
}

export function StockReview({ items, selected, onSelect, onOpen, headingRef }: {
  headingRef: Ref<HTMLHeadingElement>;
  items: InventoryRisk[];
  selected: InventoryRisk;
  onSelect: (item: InventoryRisk) => void;
  onOpen?: () => void;
}) {
  const index = items.indexOf(selected);
  const start = Math.floor(index / 5) * 5;
  const end = Math.min(start + 5, items.length);
  const { currentStock, predictedConsumption, unit, projectedShortage } = selected;
  const shortage = projectedShortage != null && projectedShortage > 0;
  const Status = shortage ? TriangleAlert : predictedConsumption == null ? CircleHelp : CircleCheck;
  const figures = [
    { label: "In stock", value: currentStock },
    { label: "Expected use", value: predictedConsumption, estimate: true, shortage: projectedShortage },
    { label: "Reorder point", value: selected.reorderPoint },
    { label: "Suggested order", value: selected.recommendedReorder, estimate: true },
  ];
  const maximum = Math.max(...figures.map(figure => figure.value ?? 0));

  return <div className={styles.stock}>
    <section className={styles.card} aria-label="Supply queue">
      <div className={styles.queueHead}>
        <h3>Supplies</h3>
        <small>{start + 1}–{end} of {items.length}</small>
        {items.length > 5 && <><button className={styles.textButton} type="button" aria-label="Previous supplies" disabled={!start}
          onClick={() => onSelect(items[start - 5])}><ChevronLeft size={16} /></button>
        <button className={styles.textButton} type="button" aria-label="Next supplies" disabled={end === items.length}
          onClick={() => onSelect(items[end])}><ChevronRight size={16} /></button></>}
      </div>
      <div className={styles.queue}>
        {items.slice(start, end).map(item => <button key={item.itemId} type="button"
          aria-pressed={item.itemId === selected.itemId} onClick={() => onSelect(item)}>
          <strong>{item.name}{item.itemId === selected.itemId && <Check size={17} aria-hidden="true" />}</strong>
          <small>{stockLabel(item)}</small>
        </button>)}
      </div>
      <div className={styles.focusItem}>
        <button type="button" className={styles.textButton} aria-label="Previous supply" disabled={index <= 0}
          onClick={() => onSelect(items[index - 1])}><ChevronLeft size={17}/></button>
        <select aria-label="Inventory item" value={selected.itemId}
          onChange={event => onSelect(items[event.currentTarget.selectedIndex])}>
          {items.map(item => <option key={item.itemId} value={item.itemId}>{item.name} ({item.unit})</option>)}
        </select>
        <button type="button" className={styles.textButton} aria-label="Next supply" disabled={index === items.length - 1}
          onClick={() => onSelect(items[index + 1])}><ChevronRight size={17}/></button>
      </div>
    </section>
    <section className={styles.card} aria-label="Stock review">
      <div aria-live="polite" aria-atomic="true">
        <h3 ref={headingRef} tabIndex={-1}>{selected.name}</h3>
        <p className={styles.description}>{stockLabel(selected)}</p>
        <div className={styles.balance} data-short={shortage}>
          <strong><Status aria-hidden="true" size={22} />{shortage ? `${projectedShortage} ${unit} short` :
            predictedConsumption == null ? "Usage estimate unavailable" : "No shortage projected"}</strong>
          <span>Next three full hotel days</span>
        </div>
        <dl className={styles.comparison} aria-label="Stock and expected use over the next three full hotel days">
          {figures.map(figure => <div key={figure.label}>
            <dt>{figure.label}</dt>
            <dd>{figure.value == null ? "Unavailable" : `${figure.value} ${unit}`}</dd>
            {figure.value != null && maximum > 0 && <dd aria-hidden="true">
              <QuantityBar value={figure.value} maximum={maximum} estimate={figure.estimate} shortage={figure.shortage} />
            </dd>}
          </div>)}
        </dl>
      </div>
      <p className={styles.description}>{predictedConsumption == null ? "More usage history needed." :
        selected.basis === "guests" ? "Based on booked guest-nights." : "Based on average daily use."}</p>
      <div className={styles.chartFoot}>
        <ForecastQuality value={selected.dataQuality} basis={`${selected.movementDays} of ${selected.eligibleDays ?? "—"} eligible days have recorded use. Missing usage remains blank.`} />
        {onOpen && <button type="button" className={styles.primaryAction} onClick={onOpen}>
          <Boxes size={18} aria-hidden="true" /> Review stock in Inventory
        </button>}
      </div>
    </section>
  </div>;
}
