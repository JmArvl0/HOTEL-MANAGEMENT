"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { placeScene, project, rideScene, roadBetween, type RideFocus, type RideMapEnds } from "@/lib/ride-map";

const themeStore = (notify: () => void) => {
  const watcher = new MutationObserver(notify);
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => watcher.disconnect();
};
const isLight = () => document.documentElement.classList.contains("theme-light");

/** The planned trip only. The car's position is on Fleet's own page, so nothing here moves like a live car. */
export function RideMap({ ends, focus, going, labels }: { ends: RideMapEnds; focus: RideFocus; going: boolean; labels: { from: string; to: string } }) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const light = useSyncExternalStore(themeStore, isLight, () => true);
  const phone = size.width > 0 && size.width <= 760;
  const scene = size.width ? rideScene(ends, focus, phone) : null;
  const wanted = scene ? `/ride-maps/${scene.plate.id}-${light ? "light" : "dark"}.webp` : "";
  const [shown, setShown] = useState("");

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize(old => old.width === width && old.height === height ? old : { width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Decode off the main thread first; swapping in a half-decoded picture drops frames.
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const image = new Image();
    image.src = wanted;
    image.decode().catch(() => {}).then(() => { if (live) setShown(wanted); });
    return () => { live = false; };
  }, [wanted]);

  const view = scene ? placeScene(scene, size.width, size.height, phone) : null;
  const road = scene?.from && scene.to ? roadBetween(ends) : null;
  const path = scene && road ? `M${road.map(point => project(scene.plate, point).map(value => value.toFixed(1)).join(" ")).join("L")}` : "";
  const ready = Boolean(scene) && shown === wanted;
  const pin = (point: { lat: number; lng: number } | null | undefined, kind: "from" | "to") => {
    if (!scene || !view || !point) return null;
    const [x, y] = project(scene.plate, point);
    return <span className={`rt-pin ${kind}`} style={{ transform: `translate(${x * view.scale + view.x}px,${y * view.scale + view.y}px)` }}><i /><b>{labels[kind]}</b></span>;
  };
  return <div className="rt-map" ref={host} data-ready={ready} aria-hidden="true">
    {scene && view && <>
      <div className="rt-view" key={scene.plate.id} style={{ width: scene.plate.w, height: scene.plate.h, transform: `translate(${view.x}px,${view.y}px) scale(${view.scale})` }}>
        {/* A stored picture placed by exact pixel geometry; next/image would resize it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {ready && <img src={wanted} alt="" width={scene.plate.w} height={scene.plate.h} />}
        {path && <svg viewBox={`0 0 ${scene.plate.w} ${scene.plate.h}`} data-going={going} style={{ "--rt-stroke": 5 / view.scale } as React.CSSProperties}>
          <path className="full" pathLength={1} d={path} /><path className="dots" d={path} />
        </svg>}
      </div>
      {pin(scene.from, "from")}{pin(scene.to, "to")}
      <small className="rt-credit">© OpenStreetMap, OpenFreeMap</small>
    </>}
  </div>;
}
