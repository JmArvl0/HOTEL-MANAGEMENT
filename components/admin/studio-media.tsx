import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, ImagePlus, Plus, Star } from "lucide-react";
import { websitePhotoKeys, type WebsiteContent, type WebsiteImage } from "@/lib/website-content";
import { websitePhoto } from "@/lib/website-media";

type Gallery = WebsiteContent["media"]["gallery"];

export function StudioPhoto({ src, alt, width, height }: {src:string; alt:string; width:number; height:number}) {
  const [failed,setFailed] = useState("");
  if (!src || failed === src) return <span className="studio-missing">Photo unavailable</span>;
  return <Image src={src} alt={alt} width={width} height={height} unoptimized onError={() => setFailed(src)}/>;
}

export function UploadTarget({ file, choose }: { file: File | null; choose: (file:File | null) => void }) {
  const preview = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!file || !preview.current) return;
    const src = URL.createObjectURL(file);
    preview.current.src = src;
    return () => URL.revokeObjectURL(src);
  },[file]);
  return <label className="studio-drop" onDragOver={event => event.preventDefault()} onDrop={event => {
    event.preventDefault(); choose(event.dataTransfer.files[0] ?? null);
  }}>
    {file ? <Image ref={preview} src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" width={108} height={72} alt="Selected upload" unoptimized/> : <ImagePlus size={25}/>}
    <strong>{file?.name ?? "Drop a photo or choose a file"}</strong>
    <small>JPEG, PNG or WebP · Up to 5 MB</small>
    <input type="file" aria-label="Photo file" accept="image/jpeg,image/png,image/webp" onChange={event => {
      choose(event.target.files?.[0] ?? null); event.target.value = "";
    }}/>
  </label>;
}

export function StudioMedia({ draft, saved, published, images, change, remove, fields }: {
  draft: WebsiteContent; saved: WebsiteContent; published: WebsiteContent; images: WebsiteImage[];
  change: (edit:(next:WebsiteContent) => void) => void; remove:(id:string) => void;
  fields:(photo:Gallery[number],index:number) => ReactNode;
}) {
  const gallery = draft.media.gallery;
  const [selection,setSelection] = useState(0);
  const [message,announce] = useState("");
  const index = Math.min(selection, gallery.length-1);
  const used = new Set(websitePhotoKeys(draft));
  const inDraft = new Set(websitePhotoKeys(saved));
  const live = new Set(websitePhotoKeys(published));
  const current = gallery[index];
  function move(to:number) {
    if (!current || to < 0 || to >= gallery.length) return;
    change(next => {
      const [photo] = next.media.gallery.splice(index,1);
      next.media.gallery.splice(to,0,photo);
    });
    setSelection(to);
    announce(current.label + " moved to position " + (to + 1));
  }
  function add(key = "room", alt = "Illustrative hotel room") {
    change(next => next.media.gallery.push({ key, label:alt.slice(0,150), alt:alt.slice(0,150) }));
    setSelection(gallery.length);
    announce("Added to gallery. Review the caption and alt text.");
  }
  return <>
    <div className="studio-row"><h3>Gallery · {gallery.length}/24</h3>
      <button className="si-button" disabled={gallery.length >= 24} onClick={() => add()}><Plus size={15}/>Add gallery photo</button>
    </div>
    <p>Choose a thumbnail to edit it. The first exterior image should show the façade.</p>
    <div className="studio-film">{gallery.map((photo,i) => {
      const image = websitePhoto(photo.key,images,true);
      return <button key={i} aria-label={"Select photo " + (i+1) + " · " + photo.label} aria-pressed={i === index} onClick={() => setSelection(i)}>
        {image ? <StudioPhoto src={image.src} width={112} height={80} alt=""/> : "Missing"}
        <span>{i+1}</span>
      </button>;
    })}</div>
    {current && <>
      <div className="website-inline">
        <button className="si-button" disabled={!index} onClick={() => move(index-1)}><ChevronLeft size={16}/>Earlier</button>
        <button className="si-button" disabled={index === gallery.length-1} onClick={() => move(index+1)}>Later<ChevronRight size={16}/></button>
        <button className="si-button" disabled={draft.media.heroImageKey === current.key}
          onClick={() => { change(next => { next.media.heroImageKey = current.key; }); announce("Hero photo changed in this draft."); }}>
          <Star size={15}/>{draft.media.heroImageKey === current.key ? "Hero photo" : "Use as hero"}</button>
      </div>
      {fields(current,index)}
    </>}
    <small role="status">{message}</small>
    <h3>Private library</h3>
    {!images.length && <p>Uploaded photos will appear here. They stay private until you publish the website.</p>}
    <div className="website-library">{images.map(image => {
      const photo = websitePhoto(image.id,images,true);
      const linked = live.has(image.id) || inDraft.has(image.id) || used.has(image.id);
      return <figure key={image.id}>
        {photo && !image.deleting && <StudioPhoto src={photo.src} alt={image.alt} width={240} height={150}/>}
        <figcaption>{image.alt}</figcaption><small>{image.image_kind === "property" ? "Property" : "Area"} · {live.has(image.id) ? "On website" : inDraft.has(image.id) ? "Saved draft" : used.has(image.id) ? "In edits" : "Unused"}</small>
        {!image.deleting && <button className="si-button" disabled={gallery.length >= 24 || gallery.some(p => p.key === image.id)}
          onClick={() => add(image.id,image.alt)}>Add to gallery</button>}
        {!linked && <button className="si-button danger" onClick={() => remove(image.id)}>{image.deleting ? "Retry file cleanup" : "Delete unused photo"}</button>}
      </figure>;
    })}</div>
  </>;
}
