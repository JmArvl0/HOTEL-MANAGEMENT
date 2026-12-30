"use client";

import { useId, useState } from "react";
import type { Graph } from "@/lib/ai/graph";

/** Column segments add to the daily total. Comparison rows have independent scales
 * across items, shared by both values. Never draw a forecast for a missing value. */
export function GraphCard({ graph }: { graph: Graph }) {
  const { title, kind, series, points, note } = graph;
  const id = useId();
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const top = Math.max(graph.max ?? 0, ...points.map(({ values }) => kind === "columns" ? sum(values) : Math.max(...values)), 1);
  const [index, choose] = useState<number>();
  if (!points.length) return <p role="status">No chart data available.</p>;
  const initial = kind === "rows" ? 0 : points.reduce((best, point, i) => sum(point.values) > sum(points[best].values) ? i : best, 0);
  const selected = index != null && points[index] ? index : initial;
  return <figure className="ab-graph" aria-labelledby={id}>
    <figcaption><b id={id}>{title}</b>{series.length > 1 && <span>{series.map((name, part) => <span key={name}><i data-series={part} />{name}</span>)}</span>}</figcaption>
    <div className={kind === "columns" ? "ab-columns" : "ab-rows"} onKeyDown={event => {
      const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
      const at = buttons.indexOf(event.target as HTMLButtonElement);
      const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 }[event.key];
      if (at < 0 || next === undefined) return;
      event.preventDefault();
      buttons[(next + buttons.length) % buttons.length].focus();
    }}>
      {points.map((point, i) => <button type="button" key={point.name} aria-label={point.name + ": " + point.text}
        aria-pressed={i === selected} onClick={() => choose(i)} onFocus={() => choose(i)}
        onPointerEnter={event => { if (event.pointerType === "mouse") choose(i); }}>
        {kind === "columns" ? <>
          <span className="ab-column">
            <small>{point.marks[0]}</small>
            {point.values.map((value, part) => value > 0 ?
              <i key={part} data-series={part} style={{ height: `calc((100% - 24px) * ${value / top})` }} /> : null).reverse()}
          </span><span>{point.label}</span></> :
          <><strong>{point.label}</strong>{point.values.map((value, part) =>
            <span key={part}><i data-series={part} style={{ width: Math.max(0, value / top * 100) + "%" }} /><small>{point.marks[part]}</small></span>)}</>}
      </button>)}
    </div>
    <p className="ab-exact" role="status" aria-live="polite"><b>{points[selected].name}</b> {points[selected].text}</p>
    {note && <p><small>{note}</small></p>}
    <details><summary>View all figures</summary>
      <table><caption className="sr-only">{title}</caption><tbody>{points.map(point =>
        <tr key={point.name}><th scope="row">{point.name}</th><td>{point.text}</td></tr>)}</tbody></table>
    </details>
  </figure>;
}
