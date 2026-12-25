import { ChevronRight, Sparkles } from "lucide-react";
import { askHavenAi } from "@/lib/ai/ask";
import { planDay, type PlanStep, type WeekPlan } from "@/lib/analytics/week-plan";
import { ForecastCard, ForecastHeader, forecastPeriod } from "./forecast-workspace";
import frame from "./forecast-workspace.module.css";
import styles from "./week-plan-view.module.css";

const OPEN: Record<PlanStep["view"], string> = { occupancy: "See night", rates: "See rates", housekeeping: "See cleaning", inventory: "See supplies", maintenance: "See repairs" };
const TONE: Record<PlanStep["tone"], string> = { bad: "Urgent", warn: "Plan ahead", watch: "Good to know" };

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }), monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const savedAt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

/** What to do in the next seven days, and what moved since the last saved forecast. The steps are fixed rules over the other views. */
export default function WeekPlanView({ plan, showChanges, onOpen }: { plan: WeekPlan; /** Only for a role that may read the room forecast. */ showChanges: boolean; onOpen: (step: PlanStep) => void }) {
  const { steps, changes, comparedWith } = plan;
  return <article className={frame.view} role="tabpanel" id="forecast-panel-plan" aria-labelledby="forecast-tab-plan" tabIndex={0}>
    <ForecastHeader title="Weekly Plan" period={forecastPeriod(plan.from, plan.through)}>
      <button type="button" className={frame.textButton} onClick={() => askHavenAi("What should I do first from this week's plan, and why?")}><Sparkles size={14} aria-hidden="true" /> Ask HAVEN AI</button>
    </ForecastHeader>
    <div className={showChanges ? frame.split : undefined}>
      <ForecastCard title="What to do">
        {steps.length === 0 ? <p className={frame.description}>Nothing stands out in the next 7 days.</p> : <ol className={styles.steps}>{steps.map(step => <li key={step.id} data-tone={step.tone}>
          <button type="button" onClick={() => onOpen(step)}>
            <time dateTime={step.date}>{step.date === plan.from ? <b>Today</b> : <b>{weekday.format(new Date(`${step.date}T00:00:00Z`))}</b>}<span>{monthDay.format(new Date(`${step.date}T00:00:00Z`))}</span></time>
            <span className={styles.what}><strong>{step.title}</strong><em>{TONE[step.tone]}</em><span>{step.detail}</span></span>
            <span className={styles.open}>{OPEN[step.view]}<ChevronRight size={16} aria-hidden="true" /></span>
          </button></li>)}</ol>}
      </ForecastCard>
      {showChanges && <ForecastCard title="What changed">
        <p className={frame.description}>{comparedWith ? `Since the forecast saved ${savedAt.format(new Date(comparedWith))}.` : "There is no earlier forecast to compare with yet."}</p>
        {comparedWith && (changes.length === 0 ? <p className={frame.description}>No night changed much.</p>
          : <ul className={styles.changes}>{changes.map(change => <li key={change.date}><time dateTime={change.date}>{planDay(change.date)}</time><strong>{change.title}</strong><span>{change.detail}</span></li>)}</ul>)}
      </ForecastCard>}
    </div>
  </article>;
}
