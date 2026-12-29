import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, ImagePlus, Images, Plus, Replace, Trash2, Upload } from "lucide-react";
import { Modal, ModalCloseButton, ConfirmDialog } from "@/components/ui/Modal";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { WEBSITE_GALLERY_CATEGORIES, websitePhotoKeys, type WebsiteContent, type WebsiteImage } from "@/lib/website-content";
import { galleryCategory } from "@/lib/website-gallery";
import { WEBSITE_SAMPLE_PHOTOS, websitePhoto } from "@/lib/website-media";
import { EditDialog, Field, Reorder, type ChangeDraft } from "./studio-controls";

export type MediaProps = {
  draft: WebsiteContent; saved: WebsiteContent; published: WebsiteContent; images: WebsiteImage[];
  change: ChangeDraft; updateImages: (next: WebsiteImage[]) => void;
};

type Gallery = WebsiteContent["media"]["gallery"];

export function StudioPhoto({ src, alt, width, height }: {src:string; alt:string; width:number; height:number}) {
  const [failed,setFailed] = useState("");
  if (!src || failed === src) return <span className="hst-missing">Photo unavailable</span>;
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
  return <label className="hst-drop" onDragOver={event => event.preventDefault()} onDrop={event => {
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


function PhotoLibrary({ source, initial, close, action, choose, protect }: {
  source: MediaProps; initial?: string; close: () => void; action: string;
  choose: (key: string) => void; protect?: string;
}) {
  const { draft, saved, published, images, updateImages } = source;
  const [id, select] = useState(initial || images[0]?.id || "room");
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [kind, setKind] = useState("property");
  const [upload, setUpload] = useState(false);
  const [confirm, ask] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const [notice, announce] = useState("");
  const photo = websitePhoto(id, images, true);
  const image = images.find(p => p.id === id);
  const usage = websitePhotoKeys(published).includes(id) ? "On website" : websitePhotoKeys(saved).includes(id)
    ? "Saved draft" : websitePhotoKeys(draft).includes(id) || id === protect ? "In edits" : "";
  const keys = [...images.map(p => p.id), ...Object.keys(WEBSITE_SAMPLE_PHOTOS)];
  const duplicate = action === "Add to gallery" && draft.media.gallery.some(p => p.key === id);
  function pick(key: string) { select(key); warn(""); announce(""); }
  async function write(remove: boolean) {
    if (busy || (remove ? !image || usage : !file)) return;
    setBusy(true); warn(""); announce("");
    try {
      const form = new FormData();
      if (file) { form.set("file", file); form.set("alt", alt); form.set("imageKind", kind); }
      const r = await fetchPublic("/api/admin/website/images", remove
        ? {method:"DELETE", headers:{"Content-Type":"application/json"}, body:JSON.stringify({id})}
        : {method:"POST", body:form});
      const body = await readResponse(r);
      if (!r.ok) throw Error(body.error);
      if (remove) {
        const remaining = images.filter(p => p.id !== id);
        updateImages(remaining); select(remaining[0]?.id || "room");
        announce("Unused photo deleted.");
      } else {
        updateImages([body.data, ...images]); select(body.data.id);
        setUpload(false); setFile(null); setAlt("");
        announce("Photo uploaded privately. Choose it to use it in your draft.");
      }
    } catch (e) {
      warn(userMessage(e, remove ? "Photo deletion failed." : "Photo upload failed."));
    } finally { setBusy(false); }
  }
  return <Modal isOpen className="hst-modal" size="lg" title="Photo library" onClose={close}
    unsaved={!!file} confirmDiscard={!!file} showCloseButton={!busy} closeOnEscape={!busy} closeOnOverlayClick={!busy}
    footer={<>
      {!upload && image && !usage && <button type="button" className="btn btn-soft hst-remove" disabled={busy}
        onClick={() => ask(true)}><Trash2 size={16}/>{image.deleting ? "Retry file cleanup" : "Delete unused photo"}</button>}
      <ModalCloseButton disabled={busy}>Cancel</ModalCloseButton>
      {upload ? <button type="button" className="btn btn-accent" disabled={busy || !file || alt.trim().length < 3}
        onClick={() => void write(false)}>{busy ? "Uploading…" : "Upload private photo"}</button>
        : <button type="button" className="btn btn-accent" disabled={busy || !photo || duplicate}
          onClick={() => { choose(id); close(); }}>{duplicate ? "Already in gallery" : action}</button>}
    </>}>
    <fieldset disabled={busy} className="hst-stack">
      <SlidingRail active={String(upload)} className="haven-glide" role="group" aria-label="Photo source">
        <button type="button" aria-pressed={!upload} onClick={() => {setUpload(false); warn("");}}><Images size={16}/>Library</button>
        <button type="button" aria-pressed={upload} onClick={() => {setUpload(true); warn(""); announce("");}}><Upload size={16}/>Upload</button>
      </SlidingRail>
      {upload ? <>
        <UploadTarget file={file} choose={value => {
          const invalid = value && (!["image/png","image/jpeg","image/webp"].includes(value.type) || value.size > 5*1024*1024);
          warn(invalid ? "Choose a JPEG, PNG or WebP photo up to 5 MB." : "");
          setFile(invalid ? null : value); setAlt("");
        }}/>
        {file && <>
          <Field label="Photo description (alt text)" value={alt} change={setAlt} hint="Use at least three characters."/>
          <label className="hst-field"><span>Photo category</span><select value={kind} onChange={e => setKind(e.target.value)}>
            <option value="property">Actual property</option><option value="area">Nearby area</option>
          </select></label>
        </>}
      </> : <>
        <div className="hst-library">{keys.map(key => {
          const item = websitePhoto(key, images, true);
          const linked = images.find(p => p.id === key);
          return <button type="button" key={key} aria-pressed={id === key} onClick={() => pick(key)}>
            {item ? <StudioPhoto src={item.src} width={240} height={160} alt=""/> : <span className="hst-missing">Cleanup pending</span>}
            <span>{item?.label || linked?.alt}</span>{id === key && <i><Check size={15}/></i>}
          </button>;
        })}</div>
        <div role="status">
          <strong>{image ? image.image_kind === "property" ? "Property" : "Nearby area" : photo?.isIllustrative ? "Illustrative sample" : "Area sample"}</strong>
          {" · "}{usage || "Unused"}
          <small>{photo?.alt}</small>
        </div>
      </>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="hst-error" role="alert">{error}</p>}
    </fieldset>
    {confirm && <ConfirmDialog isOpen title="Delete this photo?" message="It isn't used on any page. You can't undo this."
      variant="danger" confirmText="Delete photo" onConfirm={() => {ask(false); void write(true);}} onClose={() => ask(false)}/>}
  </Modal>;
}

export function StudioCover(source: MediaProps & {contact?: boolean}) {
  const [open, show] = useState(false);
  const key = source.contact ? "contactBackgroundImageKey" : "heroImageKey";
  const title = source.contact ? "Contact background" : "Hero photo";
  const selected = source.draft.media[key];
  const photo = websitePhoto(selected, source.images, true);
  return <div className="hst-cover">
    <div className="hst-line"><strong>{title}</strong>
      <button type="button" className="hst-link" onClick={() => show(true)}><Replace size={15}/>Change</button>
    </div>
    <button type="button" className="hst-image" aria-label={"Choose " + title.toLowerCase()} onClick={() => show(true)}>
      {photo && <StudioPhoto src={photo.src} alt={photo.alt} width={460} height={180}/>}
      <span><Images size={14}/>{photo?.label || "Choose photo"}</span>
    </button>
    {open && <PhotoLibrary source={source} initial={selected} action="Use photo"
      choose={value => source.change(next => { next.media[key] = value; })} close={() => show(false)}/>}
  </div>;
}

export function StudioMedia(source: MediaProps) {
  const { draft, images, change } = source;
  const gallery = draft.media.gallery;
  const [picker, show] = useState(false);
  const [entry, edit] = useState<{index: number; item: Gallery[number]} | null>(null);
  const [notice, announce] = useState("");
  const item = entry?.item, index = entry?.index ?? -1;
  const preview = item && websitePhoto(item.key, images, true);
  function update(patch: Partial<Gallery[number]>) {
    if (item) edit({index, item:{...item, ...patch}});
  }
  function choose(key: string) {
    if (item) {update({key}); return;}
    const photo = websitePhoto(key, images, true);
    if (!photo || gallery.length >= 24) return;
    change(next => next.media.gallery.push({key, label:photo.label.slice(0, 150), alt:photo.alt.slice(0, 150)}));
    announce("Added to gallery. Review the caption and alt text.");
  }
  return <>
    <div className="hst-line"><strong>Gallery order</strong>
      <button type="button" className="hst-link" onClick={() => show(true)}><Images size={15}/>Library</button>
    </div>
    <div className="hst-list">{gallery.map((row, i) => {
      const photo = websitePhoto(row.key, images, true);
      const hero = row.key === draft.media.heroImageKey;
      return <div className="hst-item hst-gallery" key={row.key + i}>
        <button className="hst-summary" type="button" aria-label={"Edit photo " + (i + 1) + " · " + row.label} onClick={() => edit({index:i, item:row})}>
          {photo && <StudioPhoto src={photo.src} alt="" width={140} height={110}/>}
          <span>{row.label}<small>{galleryCategory(row)}</small></span>
        </button>
        <Reorder name={row.label} index={i} count={gallery.length} move={to => {
          change(next => next.media.gallery.splice(to, 0, ...next.media.gallery.splice(i, 1)));
          announce(row.label + " moved to position " + (to + 1));
        }}/>
        <button type="button" className="hst-link" disabled={hero} onClick={() => {
          change(next => { next.media.heroImageKey = row.key; }); announce("Hero photo changed in this draft.");
        }}>{hero ? <><Check size={14}/>Current hero</> : "Use as hero"}</button>
      </div>;
    })}</div>
    <span className="hst-sr" role="status">{notice}</span>
    <button className="hst-btn" type="button" disabled={gallery.length >= 24} onClick={() => show(true)}>
      <Plus size={16}/>Add gallery photo
    </button>
    <small>Use a façade photo first in Exterior. The gallery holds up to 24 photos.</small>
    {item && <EditDialog title="Edit gallery photo" changed={JSON.stringify(item) !== JSON.stringify(gallery[index])}
      apply={save => {if (save) change(next => {next.media.gallery[index] = item;}); edit(null);}}
      removeText="Remove from gallery" remove={() => {change(next => next.media.gallery.splice(index, 1)); edit(null);}}>
      <button type="button" className="hst-image" onClick={() => show(true)}>
        {preview && <StudioPhoto src={preview.src} alt={item.alt} width={480} height={210}/>}
        <span><Replace size={15}/>Replace photo</span>
      </button>
      <Field label="Caption" value={item.label} change={label => update({label})}/>
      <Field label="Alt text" value={item.alt} change={alt => update({alt})}/>
      <label className="hst-field"><span>Gallery category</span>
        <select value={galleryCategory(item)} onChange={e => update({category:e.target.value as typeof item.category})}>
          {WEBSITE_GALLERY_CATEGORIES.map(category => <option key={category}>{category}</option>)}
        </select>
      </label>
      <Field label="Supporting caption" value={item.caption ?? ""} rows={2} maxLength={250} required={false} change={caption => update({caption})}/>
    </EditDialog>}
    {picker && <PhotoLibrary source={source} initial={item?.key} protect={item?.key} choose={choose}
      action={item ? "Use photo" : "Add to gallery"} close={() => show(false)}/>}
  </>;
}
