"use client";

import { useId, useState } from "react";
import type { Graph } from "@/lib/ai/graph";

/** A small graph under an answer. Point at, tap or focus a column to read its values. The same values are in a table for screen readers. */
export function GraphCard({ graph }: { graph: Graph }) {
  const { title, kind, series, points, note } = graph, id = useId();
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const top = Math.max(graph.max ?? 0, ...points.map(({ values }) => kind === "columns" ? sum(values) : Math.max(...values)), 1);
  const [chosen, setChosen] = useState(() => points.reduce((best, point, index) => sum(point.values) > sum(points[best].values) ? index : best, 0));
  const size = (value: number) => `calc((100% - 24px) * ${value / top})`;
  return <figure className="ab-graph" aria-labelledby={id}>
    <figcaption><b id={id}>{title}</b>{series.length > 1 && <span>{series.map((name, index) => <span key={name}><i data-series={index} />{name}</span>)}</span>}</figcaption>
    {kind === "columns"
      ? <><div className="ab-columns">{points.map((point, index) => <button key={point.name} type="button" aria-pressed={index === chosen} aria-label={`${point.name}: ${point.text}`} onClick={() => setChosen(index)} onFocus={() => setChosen(index)} onPointerEnter={() => setChosen(index)}>
          <span className="ab-column"><small>{point.marks[0]}</small>{point.values.map((value, part) => value > 0 ? <i key={part} data-series={part} style={{ height: size(value) }} /> : null).reverse()}</span><span>{point.label}</span></button>)}</div>
        <p aria-hidden="true"><b>{points[chosen].name}</b> {points[chosen].text}</p></>
      : <div className="ab-rows" aria-hidden="true">{points.map(point => <div key={point.name}><span>{point.label}</span>
          {point.values.map((value, part) => <div key={part}><i data-series={part} style={{ width: `calc((100% - 92px) * ${value / top})` }} /><small>{point.marks[part]}</small></div>)}</div>)}</div>}
    {note && <p><small>{note}</small></p>}
    {kind === "rows" && <table className="sr-only"><caption>{title}</caption><tbody>{points.map(point => <tr key={point.name}><th scope="row">{point.name}</th><td>{point.text}</td></tr>)}</tbody></table>}
  </figure>;
}
