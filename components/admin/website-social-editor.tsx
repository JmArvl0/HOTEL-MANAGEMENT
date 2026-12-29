import { useRef, useState } from "react";
import { ArrowUpRight, GripVertical, Plus } from "lucide-react";
import { SocialIcon } from "@/components/landing/social-icon";
import { isDemoSocialLink, socialExamples, socialPlatforms, validSocialUrl, type SocialLink, type SocialPlatform } from "@/lib/website-social";
import { EditDialog, Field, Reorder, Switch } from "./studio-controls";
import "./website-social-editor.css";

export function WebsiteSocialEditor({ links, onChange, isDemo }: {
  isDemo: boolean; links: SocialLink[]; onChange: (links: SocialLink[]) => void;
}) {
  const dragging = useRef<SocialPlatform | null>(null);
  const [notice, announce] = useState("");
  const [editing, setEditing] = useState<{ index: number; link: SocialLink } | null>(null);
  const index = editing?.index ?? -1;
  const current = editing?.link;
  const available = socialPlatforms.filter(p => !links.some((l, i) => i !== index && l.platform === p));
  const valid = current && validSocialUrl(current.platform, current.url, isDemo);
  const adding = index === links.length;
  function set(patch: Partial<SocialLink>) {
    if (current) setEditing({index, link:{...current, ...patch}});
  }
  function move(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= links.length) return;
    const sorted = [...links];
    const [moved] = sorted.splice(from, 1);
    sorted.splice(to, 0, moved);
    onChange(sorted);
    announce(moved.platform + " moved to position " + (to + 1) + " of " + sorted.length + ".");
  }
  return <>
    <span className="hst-sr" role="status">{notice}</span>
    <div className="hst-list">{links.map((link, i) =>
      <div className="hst-item hst-social" key={link.platform}
        onDragOver={e => { if (dragging.current) e.preventDefault(); }}
        onDrop={e => {
          if (!dragging.current) return;
          e.preventDefault();
          move(links.findIndex(item => item.platform === dragging.current), i);
          dragging.current = null;
        }}>
        <span className="hst-handle" draggable aria-hidden="true" onDragStart={e => {
          dragging.current = link.platform;
          e.dataTransfer.setData("text/plain", link.platform);
          e.dataTransfer.effectAllowed = "move";
        }} onDragEnd={() => { dragging.current = null; }}><GripVertical size={16}/></span>
        <button className="hst-summary" type="button" aria-label={"Edit " + link.platform} onClick={() => setEditing({index:i, link})}>
          <i><SocialIcon platform={link.platform}/></i>
          <span>{link.platform}<small>{!link.enabled ? "Hidden" : isDemoSocialLink(link) ? "Demo homepage" : link.url.replace(/^https:\/\/(www\.)?/, "")}</small></span>
        </button>
        <Reorder name={link.platform} index={i} count={links.length} move={to => move(i, to)}/>
      </div>)}
    </div>
    {links.length < socialPlatforms.length && <button type="button" className="hst-btn"
      onClick={() => setEditing({index:links.length, link:{platform:available[0], url:"", enabled:true}})}>
      <Plus size={16}/>Add social link
    </button>}
    {isDemo && links.some(isDemoSocialLink) && <small>Demo links open platform homepages. Replace them before switching to a real property.</small>}
    <small>Phone, email and hours are in Contact &amp; arrival.</small>
    {current && <EditDialog title={adding ? "Add social link" : "Edit social link"} invalid={!valid}
      changed={adding ? !!current.url : JSON.stringify(links[index]) !== JSON.stringify(current)}
      action={adding ? "Add social link" : undefined} apply={save => {
        if (save && valid) {
          const next = [...links];
          next[index] = {...current, url:current.url.trim()};
          onChange(next);
        }
        setEditing(null);
      }} removeText={"Remove " + current.platform} remove={adding ? undefined : () => {
        onChange(links.filter((_, i) => i !== index));
        announce(links[index].platform + " removed from this draft.");
        setEditing(null);
      }}>
      <label className="hst-field"><span>Platform</span>
        <select value={current.platform} onChange={e => set({platform:e.target.value as SocialPlatform, url:""})}>
          {available.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <Field type="url" label={current.platform + " link"} value={current.url} change={url => set({url})}
        maxLength={500} placeholder={socialExamples[current.platform]}
        error={current.url && !valid ? "Use a direct " + current.platform + " link like " + socialExamples[current.platform] : ""}/>
      <Switch checked={current.enabled} label={"Show " + current.platform + " in footer"} change={enabled => set({enabled})}/>
      {valid && <a className="hst-btn" href={current.url.trim()} target="_blank" rel="noopener noreferrer" aria-label={"Test " + current.platform + " link"}>Test link <ArrowUpRight size={15}/></a>}
    </EditDialog>}
  </>;
}
