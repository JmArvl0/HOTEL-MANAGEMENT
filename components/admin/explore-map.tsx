import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";

export type ExplorePoint = { id:string; label:string; latitude:number|null; longitude:number|null; hotel?:boolean };
export function validPin(lat:unknown, lng:unknown) {
  return typeof lat === "number" && Math.abs(lat) <= 90 && typeof lng === "number" && Math.abs(lng) <= 180;
}

export function ExploreMap({ points, selected, choose }: {
  points: ExplorePoint[]; selected?:string; choose?: (id:string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<LeafletMap | null>(null);
  const markers = useRef(new Map<string,Marker>());
  const [error,setError] = useState("");
  const [ready,setReady] = useState(false);
  const [street,setStreet] = useState(false);
  const [revision,setRevision] = useState(0);
  useEffect(() => {
    const node = host.current;
    if (!node || !window.ResizeObserver) return;
    let disposed = false;
    let observer: ResizeObserver | undefined;
    const pins = markers.current;
    const render = async () => {
      const L = await import("leaflet");
      if (disposed) return;
      const map = L.map(node,{scrollWheelZoom:false,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false,maxZoom:19});
      instance.current = map;
      L.control.scale({imperial:false, maxWidth:100}).addTo(map);
      const extent = L.latLngBounds([]);
      points.forEach((point,i) => {
        if (point.latitude == null || point.longitude == null || !validPin(point.latitude, point.longitude)) return;
        const position = L.latLng(point.latitude,point.longitude);
        extent.extend(position);
        const face = document.createElement("span");
        face.textContent = point.hotel ? "H" : String(i+1);
        const marker = L.marker(position,{
          title:point.label, alt:point.label, keyboard:!!choose, interactive:!!choose,
          icon:L.divIcon({className:"explore-pin",html:face,iconSize:[34,34],iconAnchor:[17,17]}),
        }).addTo(map);
        if (choose) {
          // Leaflet creates marker elements only after the map has its first view.
          marker.once("add", () => {
            const element = marker.getElement();
            if (!element) return;
            element.setAttribute("aria-label",point.label);
            element.addEventListener("keydown",event => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              event.stopPropagation();
              if (!event.repeat) choose(point.id);
            });
          });
          const label = document.createElement("span");
          label.textContent = point.label;
          marker.bindTooltip(label,{direction:"top",offset:[0,-16],className:"explore-tooltip",opacity:1,permanent:true});
          marker.on("click",() => choose(point.id));
        }
        pins.set(point.id,marker);
      });
      if (extent.isValid()) map.setView(extent.getCenter(),14);
      const fit = () => {
        if (!node.clientWidth || !extent.isValid()) return;
        map.invalidateSize({animate:false,pan:false});
        map.fitBounds(extent,{padding:[44,56],maxZoom:16,animate:false});
      };
      fit();
      if (street) {
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{
          maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).on("tileerror",() => { if(!disposed) setError("Some street tiles are unavailable. Pins still use saved coordinates."); }).addTo(map);
      }
      observer = new ResizeObserver(fit);
      observer.observe(node);
      setReady(true);
      setRevision(n => n+1);
    };
    void render().catch(() => { if (!disposed) setError("Map unavailable. Use the directory and coordinates."); });
    return () => { disposed=true; observer?.disconnect(); pins.clear(); instance.current?.remove(); instance.current=null; };
  },[points,choose,street]);

  useEffect(() => {
    markers.current.forEach((marker,id) => {
      const active = id === selected;
      marker.getElement()?.classList.toggle("is-selected",active);
      if (marker.options.keyboard) marker.getElement()?.setAttribute("aria-pressed",String(active));
      marker.setZIndexOffset(active ? 1000 : 0);
      const map = instance.current;
      if (active && map) {
        if (map.getSize().x) map.panInside(marker.getLatLng(),{animate:false,padding:[44,56]});
        marker.openTooltip();
      } else marker.closeTooltip();
    });
  },[selected,revision]);

  return <div className="explore-atlas">
    <div className="explore-chart" role="region" aria-label="Location map" ref={host}/>
    {!ready && !error && <span role="status">Preparing map…</span>}
    {error && <small role="status">{error}</small>}
    {ready && <div className="explore-key">
      <small>{street ? "Street map" : "Coordinate view"} · {points.length} {points.length === 1 ? "pin" : "pins"}</small>
      <button type="button" className="si-button" onClick={() => { setError(""); setStreet(value => !value); }}>{street ? "Hide streets" : "Show streets"}</button>
    </div>}
  </div>;
}
