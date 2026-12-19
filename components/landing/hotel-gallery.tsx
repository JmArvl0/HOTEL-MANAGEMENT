"use client";

import { LandingImage as Image } from "./landing-image";
import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, BedDouble, Building2, ChevronLeft, Expand, Maximize, Minimize, Grid2X2, Landmark, Leaf, Utensils, X } from "lucide-react";
import { WEBSITE_GALLERY_CATEGORIES, type WebsiteGalleryCategory } from "@/lib/website-content";
import type { HotelGalleryPhoto } from "@/lib/website-gallery";
import { HavenLogo } from "@/components/ui/haven-logo";
import "./hotel-gallery.css";

type Category = "All Photos" | WebsiteGalleryCategory;
const categoryIcons = { "All Photos": Grid2X2, Exterior: Building2, Rooms: BedDouble, Dining: Utensils, Amenities: Leaf, "Shared Spaces": Landmark };
const wrap = (value: number, length: number) => (value + length) % length;

function useGallerySwipe(step: (delta: number) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      suppressClick.current = false;
      start.current = event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
    },
    onPointerCancel() { start.current = null; },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      const point = start.current;
      start.current = null;
      if (!point) return;
      const dx = event.clientX - point.x;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(event.clientY - point.y) * 1.25) {
        suppressClick.current = true;
        step(dx < 0 ? 1 : -1);
      }
    },
    onClickCapture(event: React.MouseEvent<HTMLDivElement>) {
      if (suppressClick.current && event.detail) event.stopPropagation();
      suppressClick.current = false;
    },
  };
}

function windowStart(index: number, length: number) {
  return Math.max(0, Math.min(index - 2, length - 5));
}

export function HotelGalleryCarousel({ photos, preview = false }: { photos: HotelGalleryPhoto[]; preview?: boolean }) {
  // Only the sample lobby has this ID. Published photos keep their saved order.
  const [selectedId, setSelectedId] = useState(() => (photos.find(photo => photo.id === "lobby") ?? photos[0])?.id);
  const [start, setStart] = useState(0);
  const [cinema, setCinema] = useState(false);
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [failedIds, setFailedIds] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const activePanel = useRef<HTMLButtonElement>(null);
  const collectionTrigger = useRef<HTMLButtonElement>(null);
  const collectionScroll = useRef(0);
  const selected = Math.max(0, photos.findIndex(item => item.id === selectedId));
  const current = photos[selected];
  const offset = selected >= start && selected < start + 5 && start <= photos.length - 5 ? start : windowStart(selected, photos.length);
  const panels = photos.slice(offset, offset + 5);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setRevealed(true); observer.disconnect(); }
    }, { threshold: 0.15 });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  function openCollection() {
    collectionScroll.current = window.scrollY;
    setCollectionOpen(true);
  }

  function closeCollection() {
    setCollectionOpen(false);
    collectionTrigger.current?.focus({ preventScroll: true });
    window.scrollTo({ top: collectionScroll.current, behavior: "instant" });
  }

  function choose(index: number) {
    if (!photos[index]) return;
    if (index < offset || index >= offset + 5) setStart(windowStart(index, photos.length));
    setSelectedId(photos[index].id);
  }

  function step(delta: number) {
    if (photos.length > 1) choose(wrap(selected + delta, photos.length));
  }
  const swipe = useGallerySwipe(step);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest("dialog") || event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case "ArrowRight": step(1); break;
      case "ArrowLeft": step(-1); break;
      case "Home": choose(0); break;
      case "End": choose(photos.length - 1); break;
      default: return;
    }
    event.preventDefault();
    if ((event.target as HTMLElement).closest(".haven-shutter")) {
      requestAnimationFrame(() => activePanel.current?.focus({ preventScroll: true }));
    }
  }

  return <div ref={rootRef} className={`haven-gallery haven-shutters${revealed ? " is-revealed" : ""}${preview ? " haven-gallery-preview" : ""}`}
    role="region" aria-roledescription="carousel" aria-label="Hotel photos" onKeyDown={onKeyDown}>
    <header className="haven-shutters-heading">
      <h2>Inside Haven</h2>
      {!preview && current && <p>Choose a photo for a closer look.</p>}
    </header>
    {current ? <>
      <div className="haven-shutters-stage" role="group" aria-label="Choose a photo" {...swipe}>
        {panels.map((item, i) => {
          const active = item.id === current.id;
          return <button key={item.id} ref={active ? activePanel : null} type="button" className="haven-shutter"
            aria-expanded={active} aria-haspopup={active && !preview ? "dialog" : undefined}
            aria-label={active && !preview ? `View ${item.label} fullscreen` : `Show ${item.label}`}
            onClick={() => active && !preview ? setCinema(true) : choose(offset + i)}>
            {failedIds.includes(item.id)
              ? <span className="haven-shutter-error">Photo unavailable</span>
              : <Image src={item.photo.src} alt={active ? item.alt : ""} fill unoptimized={preview} sizes="(max-width: 680px) 90vw, 54vw" draggable={false}
                  style={{ objectPosition: item.photo.objectPosition }} onError={() => setFailedIds(ids => ids.includes(item.id) ? ids : [...ids, item.id])} />}
            <span className="haven-shutter-index">{offset + i + 1}</span>
            <span className="haven-shutter-title">{item.label}</span>
            {active && !preview && <span className="haven-shutter-open"><span>Open cinema</span><Expand size={18} aria-hidden="true" /></span>}
          </button>;
        })}
      </div>
      <footer className="haven-shutters-footer">
        {(current.photo.isIllustrative || current.photo.sourceUrl) && <details className="haven-gallery-credit">
          <summary>{current.photo.isIllustrative ? "Illustrative images" : "About this photo"}</summary>
          <p>{current.photo.caption}{current.photo.author && ` · ${current.photo.author}`}{current.photo.license && ` · ${current.photo.license}`}{current.photo.sourceUrl && <> · <a href={current.photo.sourceUrl} target="_blank" rel="noopener noreferrer">Photo source</a></>}{current.photo.isIllustrative && ". Concept imagery for the fictional Haven Hotel."}</p>
        </details>}
        <span className="haven-gallery-status" role="status">{current.label}. Photo {selected + 1} of {photos.length}.</span>
        {photos.length > 1 && <div className="haven-photo-controls">
          <button type="button" aria-label="Previous gallery photo" onClick={() => step(-1)}><ArrowLeft aria-hidden="true" /></button>
          <span>{selected + 1} / {photos.length}</span>
          <button type="button" aria-label="Next gallery photo" onClick={() => step(1)}><ArrowRight aria-hidden="true" /></button>
        </div>}
        {!preview && <button className="haven-shutters-all" ref={collectionTrigger} type="button" aria-haspopup="dialog" onClick={openCollection}>
          <Grid2X2 size={18} aria-hidden="true" />All {photos.length} {photos.length === 1 ? "photo" : "photos"}
        </button>}
      </footer>
    </> : <div className="haven-gallery-empty"><Building2 size={32} aria-hidden="true" /><h3>Property photos are being updated.</h3></div>}
    {cinema && current && <GalleryLightbox photos={photos} index={selected} onChange={choose} panel={activePanel} onClose={() => setCinema(false)} />}
    {collectionOpen && <GalleryCollectionDialog photos={photos} onClose={closeCollection} />}
  </div>;
}

function GalleryCollectionDialog({ photos, onClose }: { photos: HotelGalleryPhoto[]; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    closeRef.current?.focus({ preventScroll: true });
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  return <dialog ref={dialogRef} className="haven-gallery-dialog" aria-labelledby={titleId} onClose={event => {
    if (!event.currentTarget.open) onClose();
  }}>
    <header className="haven-gallery-dialog-bar">
      <h2 id={titleId}>Inside Haven</h2>
      <button ref={closeRef} type="button" onClick={() => dialogRef.current?.close()}><X size={20} aria-hidden="true" />Close gallery</button>
    </header>
    <div className="haven-gallery-dialog-body"><HotelGalleryGrid photos={photos} inDialog /></div>
  </dialog>;
}

export function HotelGalleryGrid({ photos, inDialog = false }: { photos: HotelGalleryPhoto[]; inDialog?: boolean }) {
  const [category, setCategory] = useState<Category>("All Photos");
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [failedIds, setFailedIds] = useState<string[]>([]);
  const id = useId();
  const filtered = category === "All Photos" ? photos : photos.filter(item => item.categories.includes(category));
  const lightboxIndex = filtered.findIndex(item => item.id === lightboxId);
  const credited = filtered.filter(item => item.photo.isIllustrative || item.photo.sourceUrl);

  return <section className="haven-gallery haven-gallery-collection" aria-labelledby={inDialog ? undefined : `${id}-title`}>
    {!inDialog && <>
      <Link className="haven-gallery-back" href="/#gallery"><ChevronLeft size={18} aria-hidden="true" />Back to hotel</Link>
      <header className="haven-gallery-collection-heading"><h1 id={`${id}-title`}>Inside Haven</h1><p>Explore the spaces that shape your stay.</p></header>
    </>}
    <div className="haven-gallery-filters" role="group" aria-label="Photo categories">
      {(["All Photos", ...WEBSITE_GALLERY_CATEGORIES] as const).map(name => {
        const Icon = categoryIcons[name];
        return <button key={name} type="button" aria-pressed={category === name} aria-controls={`${id}-photos`} onClick={() => setCategory(name)}><Icon size={19} strokeWidth={1.5} aria-hidden="true" /><span>{name}</span></button>;
      })}
    </div>
    <p className="haven-gallery-collection-count" role="status">{filtered.length} {filtered.length === 1 ? "photo" : "photos"}{category !== "All Photos" && ` · ${category}`}</p>
    {filtered.length ? <ul id={`${id}-photos`} className="haven-gallery-grid" aria-label={`${category} collection`}>
      {filtered.map((item, index) => <li key={item.id}><figure>
        <button type="button" className="haven-gallery-grid-photo" aria-label={`View ${item.label} fullscreen`} onClick={() => setLightboxId(item.id)}>
          {failedIds.includes(item.id) ? <span className="haven-gallery-grid-error">Photo unavailable. Open photo to try again.</span> : <Image src={item.photo.src} alt={item.alt} fill loading={index < (inDialog ? 9 : 3) ? "eager" : undefined} sizes={inDialog ? "31vw" : "(max-width: 680px) 46vw, (max-width: 1000px) 47vw, 31vw"} style={{ objectPosition: item.photo.objectPosition }} onError={() => setFailedIds(ids => ids.includes(item.id) ? ids : [...ids, item.id])} />}
          <span className="haven-gallery-grid-expand"><Expand size={18} aria-hidden="true" /></span>
        </button>
        <figcaption>{item.label}</figcaption>
      </figure></li>)}
    </ul> : <div id={`${id}-photos`} className="haven-gallery-empty"><h2>{photos.length ? `${category} photos are being updated.` : "Property photos are being updated."}</h2>{photos.length > 0 && <button type="button" onClick={() => setCategory("All Photos")}>Browse all photos <ArrowRight size={17} aria-hidden="true" /></button>}</div>}
    {credited.length > 0 && <details className="haven-gallery-collection-credit"><summary>About these photos</summary><ul>{credited.map(item => <li key={item.id}><strong>{item.label}</strong><p>{item.photo.caption}{item.photo.author && ` · ${item.photo.author}`}{item.photo.license && ` · ${item.photo.license}`}{item.photo.sourceUrl && <> · <a href={item.photo.sourceUrl} target="_blank" rel="noopener noreferrer">Photo source</a></>}{item.photo.isIllustrative && ". Concept imagery for the fictional Haven Hotel."}</p></li>)}</ul></details>}
    {lightboxIndex >= 0 && <GalleryLightbox photos={filtered} index={lightboxIndex} onChange={index => setLightboxId(filtered[index].id)} onClose={() => setLightboxId(null)} />}
  </section>;
}

// Grow the viewer out of the active shutter. Grid tiles use a fade.
function setOrigin(dialog: HTMLDialogElement | null, panel?: HTMLButtonElement | null) {
  const rect = panel?.getBoundingClientRect();
  if (!rect || !rect.width || !rect.height) return;
  dialog?.style.setProperty("--cinema-origin",
    `inset(${rect.top}px ${innerWidth - rect.right}px ${innerHeight - rect.bottom}px ${rect.left}px round 14px)`);
}

function GalleryLightbox({ photos, index, onChange, onClose, panel }: {
  photos: HotelGalleryPhoto[];
  index: number;
  onChange: (index: number) => void;
  onClose: () => void;
  panel?: RefObject<HTMLButtonElement | null>;
}) {
  const [fit, setFit] = useState(false);
  const start = windowStart(index, photos.length);
  const swipe = useGallerySwipe(delta => onChange(wrap(index + delta, photos.length)));
  const closeRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDialogElement>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ index, onChange, onClose });
  useEffect(() => { latest.current = { index, onChange, onClose }; });
  const item = photos[index];

  useLayoutEffect(() => { setOrigin(rootRef.current, panel?.current); }, [panel]);

  function close() {
    if (timer.current) return;
    setOrigin(rootRef.current, panel?.current);
    setClosing(true);
    timer.current = setTimeout(() => latest.current.onClose(), window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : 320);
  }
  useEffect(() => {
    const dialog = rootRef.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    const returnFocus = () => {
      const target = panel?.current ?? opener;
      if (target?.isConnected) target.focus({ preventScroll: true });
    };
    const priorOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    closeRef.current?.focus({ preventScroll: true });
    function keydown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeRef.current?.click(); }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") { event.preventDefault(); event.stopPropagation(); latest.current.onChange(wrap(latest.current.index + (event.key === "ArrowRight" ? 1 : -1), photos.length)); }
      if (event.key === "Tab") {
        const controls = rootRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]");
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        event.stopPropagation();
      }
    }
    document.addEventListener("keydown", keydown, true);
    return () => {
      document.removeEventListener("keydown", keydown, true);
      if (dialog.open) dialog.close();
      document.body.style.overflow = priorOverflow;
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      returnFocus();
    };
  }, [photos.length, panel]);

  return createPortal(<dialog ref={rootRef} aria-label="Haven photo gallery"
    className={`haven-lightbox${panel ? " from-shutter" : ""}${fit ? " is-fit" : ""}${closing ? " is-closing" : ""}`}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header>
      <span className="haven-cinema-brand"><HavenLogo size={42} /><span>Hotel &amp; Residences</span></span>
      <button ref={closeRef} type="button" aria-label="Close gallery" onClick={close}><X size={22} aria-hidden="true" /></button>
      <button type="button" className="haven-cinema-fit" aria-pressed={fit} onClick={() => setFit(value => !value)}>
        {fit ? <Maximize size={18} aria-hidden="true" /> : <Minimize size={18} aria-hidden="true" />}
        {fit ? "Fill screen" : "Fit photo"}
      </button>
    </header>
    <div className="haven-lightbox-stage" {...swipe}>
      {failedId === item.id
        ? <div className="haven-lightbox-error"><p>This photo couldn’t be loaded.</p><button type="button" onClick={() => setFailedId(null)}>Try again</button></div>
        : <Image key={item.id} src={item.photo.src} alt={item.alt} fill unoptimized sizes="100vw" draggable={false}
            style={{ objectPosition: fit ? "center" : item.photo.objectPosition }} onError={() => setFailedId(item.id)} />}
    </div>
    <footer>
      <div className="haven-cinema-info" aria-live="polite">
        <h3>{item.label}</h3>
        {fit && item.caption && <p>{item.caption}</p>}
        {item.photo.isIllustrative && <small>Illustrative hotel concept</small>}
        {item.photo.sourceUrl && <a href={item.photo.sourceUrl} target="_blank" rel="noopener noreferrer">{item.photo.author} · {item.photo.license} · Photo source</a>}
      </div>
      {photos.length > 1 && <>
        <div className="haven-cinema-reel" role="group" aria-label="Choose a fullscreen photo">
          {photos.slice(start, start + 5).map((photo, i) => <button key={photo.id} type="button" aria-label={`Show ${photo.label}`}
            aria-pressed={photo.id === item.id} onClick={() => onChange(start + i)}>
            <Image src={photo.photo.src} alt="" fill sizes="(max-width:680px) 18vw, 110px" draggable={false} style={{ objectPosition: photo.photo.objectPosition }} />
          </button>)}
        </div>
        <div className="haven-photo-controls">
          <button type="button" aria-label="Previous fullscreen photo" onClick={() => onChange(wrap(index - 1, photos.length))}><ArrowLeft aria-hidden="true" /></button>
          <span>{index + 1} / {photos.length}</span>
          <button type="button" aria-label="Next fullscreen photo" onClick={() => onChange(wrap(index + 1, photos.length))}><ArrowRight aria-hidden="true" /></button>
        </div>
      </>}
    </footer>
  </dialog>, document.body);
}
