"use client";

import { useState } from "react";
import {
  Activity, BarChart3, BedDouble, Boxes, CalendarDays, ChartNoAxesCombined,
  ChevronRight, CircleHelp, Moon, ShieldCheck, Sun, TrendingUp, Wrench,
} from "lucide-react";
import styles from "./predictive-analytics-prototype.module.css";

const views = [
  { key: "occupancy", label: "Occupancy", title: "Occupancy forecast", description: "Booked rooms and expected occupancy for the coming hotel nights.", icon: BedDouble, metric: "30%", metricLabel: "Expected tomorrow", note: "3 of 10 rooms expected occupied" },
  { key: "rates", label: "Demand & rates", title: "Demand & rate forecast", description: "Review the suggested nightly rate against current demand.", icon: TrendingUp, metric: "₱4,250", metricLabel: "Suggested rate", note: "Owner review follows a Manager proposal" },
  { key: "housekeeping", label: "Housekeeping", title: "Housekeeping workload", description: "Expected room care and inspection work by date.", icon: BedDouble, metric: "14", metricLabel: "Tasks tomorrow", note: "6 checkout cleans · 4 inspections" },
  { key: "inventory", label: "Inventory", title: "Inventory consumption", description: "Projected usage and supplies that may need attention.", icon: Boxes, metric: "2", metricLabel: "Items to review", note: "Based on recorded stock movements" },
  { key: "maintenance", label: "Maintenance", title: "Recurring maintenance risk", description: "Repeated room and equipment issues from recorded work orders.", icon: Wrench, metric: "1", metricLabel: "Elevated pattern", note: "Review the underlying incidents" },
  { key: "seasonal", label: "Seasonal", title: "Seasonal outlook", description: "Compare future hotel dates with recorded dates from a reference year.", icon: CalendarDays, metric: "68%", metricLabel: "Illustrative outlook", note: "Reference year · 2025" },
  { key: "evaluation", label: "Accuracy", title: "Forecast accuracy", description: "See how saved estimates compare with completed hotel nights.", icon: ChartNoAxesCombined, metric: "7", metricLabel: "Matched nights", note: "Recorded stays provide the comparison" },
] as const;

type ViewKey = (typeof views)[number]["key"];

const nights = [
  { date: "Dec 27", weekday: "Sun", booked: 0, expected: 30, occupied: 3, available: 10 },
  { date: "Dec 28", weekday: "Mon", booked: 10, expected: 30, occupied: 3, available: 9 },
  { date: "Dec 29", weekday: "Tue", booked: 10, expected: 40, occupied: 4, available: 9 },
  { date: "Dec 30", weekday: "Wed", booked: 20, expected: 50, occupied: 5, available: 8 },
  { date: "Dec 31", weekday: "Thu", booked: 30, expected: 60, occupied: 6, available: 7 },
  { date: "Jan 1", weekday: "Fri", booked: 20, expected: 40, occupied: 4, available: 8 },
  { date: "Jan 2", weekday: "Sat", booked: 10, expected: 30, occupied: 3, available: 9 },
];

export default function PredictiveAnalyticsPrototype() {
  const [dark, setDark] = useState(false);
  const [viewKey, setViewKey] = useState<ViewKey>("occupancy");
  const [nightIndex, setNightIndex] = useState(0);
  const view = views.find(item => item.key === viewKey) ?? views[0];
  const night = nights[nightIndex];
  const ViewIcon = view.icon;

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = views.findIndex(item => item.key === viewKey);
    const next = event.key === "ArrowRight" ? (index + 1) % views.length
      : event.key === "ArrowLeft" ? (index - 1 + views.length) % views.length
        : event.key === "Home" ? 0 : event.key === "End" ? views.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    setViewKey(views[next].key);
    document.getElementById(`pap-tab-${views[next].key}`)?.focus();
  };

  return <div className={`${styles.prototype}${dark ? ` ${styles.dark}` : ""}`}>
    <aside className={styles.sidebar} aria-label="Owner navigation preview">
      <div className={styles.brand}><span className={styles.brandMark}><BedDouble size={22} aria-hidden="true" /></span><span><strong>HAVEN</strong><small>OWNER GOVERNANCE</small></span></div>
      <p className={styles.navCaption}>Executive</p>
      <nav className={styles.sideNav} aria-label="Executive pages">
        <span><BarChart3 size={18} aria-hidden="true" /> Dashboard</span>
        <span className={styles.sideActive} aria-current="page"><Activity size={18} aria-hidden="true" /> Predictive Analytics <ChevronRight size={15} aria-hidden="true" /></span>
        <span><BedDouble size={18} aria-hidden="true" /> Executive Operations</span>
        <span><TrendingUp size={18} aria-hidden="true" /> Financial Overview</span>
      </nav>
      <div className={styles.sideFoot}><ShieldCheck size={17} aria-hidden="true" /><span>Owner view<br /><small>Sample data preview</small></span></div>
    </aside>

    <main className={styles.main}>
      <div className={styles.topbar}>
        <div className={styles.crumb}>Executive <ChevronRight size={14} aria-hidden="true" /> <strong>Predictive Analytics</strong></div>
        <div className={styles.topActions}><span className={styles.sampleBadge}>Prototype · Sample data</span><button type="button" className={styles.themeButton} onClick={() => setDark(!dark)} aria-label={`Switch to ${dark ? "light" : "dark"} preview`}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button></div>
      </div>

      <div className={styles.content}>
        <header className={`page-header band insights-title ${styles.hero}`}>
          <div className={styles.heroCopy}>
            <span className={styles.eyebrow}>Executive analytics</span>
            <h1>Predictive Analytics</h1>
            <p>Demand, workload, and risk forecasts for the owner.</p>
          </div>
          <div className={styles.heroRight}>
            <section className={styles.statusCard} aria-label="Forecast status">
              <div className={styles.statusHeadline}><span className={styles.statusDot} /><strong>Current outlook</strong></div>
              <dl>
                <div><dt>Calculated</dt><dd>Dec 26 · 1:28 PM</dd></div>
                <div><dt>Last saved</dt><dd>Dec 26 · 3:00 AM</dd></div>
              </dl>
            </section>
            <span className={styles.periodChip}><CalendarDays size={16} aria-hidden="true" /> Dec 27 – Jan 2</span>
          </div>
        </header>

        <div className={styles.tabs} role="tablist" aria-label="Forecast views" onKeyDown={onTabKeyDown}>
          {views.map(item => { const Icon = item.icon; return <button key={item.key} id={`pap-tab-${item.key}`} role="tab" type="button" aria-selected={viewKey === item.key} aria-controls="pap-panel" tabIndex={viewKey === item.key ? 0 : -1} onClick={() => setViewKey(item.key)}><Icon size={16} aria-hidden="true" />{item.label}</button>; })}
        </div>

        <section className={styles.panel} id="pap-panel" role="tabpanel" aria-labelledby={`pap-tab-${viewKey}`} tabIndex={0}>
          <div className={styles.sectionHead}><div className={styles.sectionTitle}><span className={styles.sectionIcon}><ViewIcon size={21} aria-hidden="true" /></span><div><p className={styles.sectionEyebrow}>Forecast view / {String(views.findIndex(item => item.key === viewKey) + 1).padStart(2, "0")}</p><h2>{view.title}</h2><p>{view.description}</p></div></div><span className={styles.periodNote}><CalendarDays size={15} aria-hidden="true" /> Next 7 nights</span></div>

          {viewKey === "occupancy" ? <>
            <dl className={styles.metrics}>
              <div><dt>Already booked today</dt><dd>0%</dd><small>0 of 10 rooms</small></div>
              <div><dt>Expected tomorrow</dt><dd>30%</dd><small>3 of 10 rooms · Dec 27</small></div>
              <div><dt>Highest expected</dt><dd>60%</dd><small>Dec 31 · 6 rooms</small></div>
            </dl>

            <div className={styles.forecastGrid}>
              <section className={styles.outlook} aria-labelledby="pap-outlook-title">
                <div className={styles.cardHead}><div><h3 id="pap-outlook-title">Seven-night outlook</h3><p>Each bar uses the full 0–100% room capacity scale.</p></div><div className={styles.legend}><span><i /> Expected</span><span><i /> Booked</span></div></div>
                <div className={styles.scale} aria-hidden="true"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
                <div className={styles.nights}>{nights.map((item, index) => <button key={item.date} type="button" className={index === nightIndex ? styles.selectedNight : ""} onClick={() => setNightIndex(index)} aria-pressed={index === nightIndex} aria-label={`${item.weekday} ${item.date}: ${item.booked}% booked, ${item.expected}% expected occupancy`}><span className={styles.nightDate}><strong>{item.date}</strong><small>{item.weekday}</small></span><span className={styles.track} aria-hidden="true"><i className={styles.expectedBar} style={{ width: `${item.expected}%` }} /><i className={styles.bookedBar} style={{ width: `${item.booked}%` }} /></span><strong className={styles.nightValue}>{item.expected}%</strong></button>)}</div>
              </section>
              <aside className={styles.nightDetail} aria-label="Selected hotel night">
                <p className={styles.detailOverline}>Selected night · {night.weekday} {night.date}</p>
                <strong className={styles.detailValue}>{night.expected}%</strong>
                <p className={styles.detailCaption}>Expected occupancy</p>
                <div className={styles.detailDivider} />
                <dl><div><dt>Already booked</dt><dd>{night.booked}%</dd></div><div><dt>Expected occupied</dt><dd>{night.occupied} of 10 rooms</dd></div><div><dt>Available to sell</dt><dd>{night.available} rooms</dd></div></dl>
                <p className={styles.quality}><CircleHelp size={15} aria-hidden="true" /> Medium data quality · 12 matched booking snapshots</p>
              </aside>
            </div>
          </> : <div className={styles.altPreview}><div><p className={styles.detailOverline}>Sample view</p><strong>{view.metric}</strong><span>{view.metricLabel}</span></div><p>{view.note}</p></div>}
        </section>
        <p className={styles.disclaimer}>Prototype with synthetic figures. No hotel records or forecasts are loaded here.</p>
      </div>
    </main>
  </div>;
}
