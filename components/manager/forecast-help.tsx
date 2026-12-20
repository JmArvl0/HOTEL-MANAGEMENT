import { CircleHelp } from "lucide-react";
import type { ForecastTab } from "./forecast-workspace";
import styles from "./forecast-help.module.css";

/**
 * "How to read this" for every Predictive Analytics view (Task 23). Same three questions
 * everywhere, in plain words: what the view shows, how to read the chart, and what to do
 * with it. Facts and estimates are always named apart. Closed by default.
 */
export type ForecastHelpView = ForecastTab;
type Help = { shows: string; read: string[]; act: string };

export const FORECAST_HELP: Record<ForecastHelpView, Help> = {
  occupancy: {
    shows: "How full the hotel was on past nights and how full it may be on the nights ahead.",
    read: [
      "Bars are rooms already booked. They are facts.",
      "The line after today is HAVEN's estimate, from how many rooms usually get booked late at the same distance from the night.",
      "The shaded band, when shown, is the likely range: about 8 in 10 similar nights ended inside it.",
      "No line means HAVEN does not have enough past bookings to estimate yet, so trust the bars.",
    ],
    act: "Busy nights: plan staff and hold back discounts. Quiet nights: consider a promotion or lower rate.",
  },
  rates: {
    shows: "A suggested nightly price for each room type and night, based on how full that room type is.",
    read: [
      "The suggested rate goes up when a room type is filling up and down when it is quiet. Fridays and Saturdays get a small lift.",
      "Suggestions always stay between 80% and 135% of the base rate.",
      "\"Booked\" means the suggestion used rooms already sold. \"Expected\" means it used the forecast.",
    ],
    act: "Pick the rates you agree with and send them to the Owner. Nothing changes on the booking site until the Owner approves.",
  },
  revenue: {
    shows: "Room money already on the books for the nights ahead, and what it may become.",
    read: [
      "\"On the books\" is money from bookings that exist today, at their agreed prices.",
      "The estimate adds the bookings that usually still come in, and takes off usual cancellations.",
      "ADR is the average price per room sold. RevPAR is room money divided by all rooms, sold or not.",
    ],
    act: "A low month ahead is a cue to review rates and promotions early, not on the day.",
  },
  housekeeping: {
    shows: "How much cleaning and room work to expect each day.",
    read: [
      "Room cleans come from guests checking out (full clean) and guests staying on (stayover service).",
      "Work hours appear only when HAVEN has timed enough past cleanings. Until then you see task counts.",
      "Inspections are counted separately from cleaning hours.",
    ],
    act: "Compare the busiest days with the housekeeping roster and add shifts before the day, not during it.",
  },
  inventory: {
    shows: "Supplies that may run short over the next 3 full days.",
    read: [
      "Recorded usage is what staff logged as used. Blank days were not logged; they are not counted as zero.",
      "Expected use follows the guests already booked when there is enough history, otherwise the usual daily use.",
      "\"May be short by\" is how much more you would need than is in stock.",
    ],
    act: "Order flagged items now, or move stock between storerooms. Keep logging usage so the forecast improves.",
  },
  maintenance: {
    shows: "Rooms and equipment where the same kind of problem keeps coming back.",
    read: [
      "Each row is a room or item with repeated work orders of one kind in the last 90 days.",
      "Rising means more work orders in the last 30 days than the 30 days before.",
      "Risk is about repeat problems, not how urgent today's work order is.",
    ],
    act: "Book a root-cause check or a replacement for high-risk rows instead of fixing the same thing again.",
  },
  seasonal: {
    shows: "This month or date compared with the same time in an earlier year.",
    read: [
      "Past-year figures come only from nights that were checked and closed. Missing nights stay blank.",
      "This year's line shows rooms booked so far, so future dates may still go up.",
    ],
    act: "Use last year's busy weeks to plan rates, staff and supplies early.",
  },
  evaluation: {
    shows: "How close past forecasts were to what really happened.",
    read: [
      "Each point compares a forecast made 1, 3 or 7 days ahead with the real result for that night.",
      "The simple guess is \"same as last week\". A good forecast should beat it most of the time.",
      "A smaller error is better. A few checked nights are not enough to judge the model.",
    ],
    act: "Rely more on forecasts that keep beating the simple guess, and be careful with ones that do not.",
  },
};

export default function ForecastHelp({ view }: { view: ForecastHelpView }) {
  const help = FORECAST_HELP[view];
  return <details className={styles.help} data-view={view}>
    <summary><CircleHelp size={15} aria-hidden="true" />How to read this</summary>
    <dl className={styles.body}>
      <div><dt>What it shows</dt><dd>{help.shows}</dd></div>
      <div><dt>How to read it</dt><dd><ul>{help.read.map(line => <li key={line}>{line}</li>)}</ul></dd></div>
      <div><dt>What to do with it</dt><dd>{help.act}</dd></div>
    </dl>
  </details>;
}
