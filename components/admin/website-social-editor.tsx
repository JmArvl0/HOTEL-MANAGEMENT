import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, GripVertical, Plus, Trash2 } from "lucide-react";
import { SocialIcon } from "@/components/landing/social-icon";
import { isDemoSocialLink, socialExamples, socialPlatforms, validSocialUrl, type SocialLink, type SocialPlatform } from "@/lib/website-social";
import "./website-social-editor.css";

export function WebsiteSocialEditor({ links, onChange, busy, isDemo }: {
  isDemo: boolean;
  links: SocialLink[];
  onChange: (links: SocialLink[]) => void;
  busy: boolean;
}) {
  const id = useId();
  const dragging = useRef<SocialPlatform | null>(null);
  const [selected, select] = useState<SocialPlatform>("Facebook");
  const [announcement, announce] = useState("");
  const remaining = socialPlatforms.filter(name => !links.some(item => item.platform === name));
  const nextPlatform = remaining.includes(selected) ? selected : remaining[0];

  function update(index: number, patch: Partial<SocialLink>) {
    onChange(links.map((item, i) => i === index ? { ...item, ...patch } : item));
  }

  function move(from: number, to: number) {
    if (busy || from === to || from < 0 || to < 0 || to >= links.length) return;
    const sorted = [...links];
    const [moved] = sorted.splice(from, 1);
    sorted.splice(to, 0, moved);
    onChange(sorted);
    announce(moved.platform + " moved to position " + (to + 1) + " of " + sorted.length + ".");
  }

  function add() {
    if (!nextPlatform) return;
    onChange([...links, { platform: nextPlatform, url: "", enabled: true }]);
    requestAnimationFrame(() => document.getElementById(id + nextPlatform)?.focus());
  }

  return <div className="ws-editor">
    <h2>Footer &amp; social links</h2>
    <p>Add the hotel’s official accounts. Only visible links appear after you publish. Drag the handle or use the arrows to change their order.</p>
    {isDemo && links.some(isDemoSocialLink) && <p>Demo links open the platform’s homepage. Replace them with hotel profiles before switching to a client property. Unchanged demo links will be removed on switching.</p>}
    <span className="ws-announcement" role="status">{announcement}</span>
    {links.map(({ platform, url, enabled }, index) => {
      const valid = validSocialUrl(platform, url, isDemo);
      const fieldId = id + platform;
      return <div className="ws-row" key={platform}
        onDragOver={event => { if (dragging.current) event.preventDefault(); }}
        onDrop={event => {
          if (!dragging.current) return;
          event.preventDefault();
          move(links.findIndex(item => item.platform === dragging.current), index);
          dragging.current = null;
        }}>
        <div className="ws-top">
          <span className="ws-handle" draggable={!busy} aria-hidden="true"
            onDragStart={event => { dragging.current = platform; event.dataTransfer.setData("text/plain", platform); event.dataTransfer.effectAllowed = "move"; }}
            onDragEnd={() => { dragging.current = null; }}><GripVertical size={17} /></span>
          <SocialIcon platform={platform} /><strong>{platform}</strong>
          <button type="button" disabled={busy || index === 0} aria-label={"Move " + platform + " up"} onClick={() => move(index, index - 1)}><ArrowUp size={16} /></button>
          <button type="button" disabled={busy || index === links.length - 1} aria-label={"Move " + platform + " down"} onClick={() => move(index, index + 1)}><ArrowDown size={16} /></button>
          <button type="button" disabled={busy} aria-label={"Remove " + platform} onClick={() => {
            onChange(links.filter(item => item.platform !== platform));
            announce(platform + " removed from this draft.");
          }}><Trash2 size={16} /></button>
        </div>
        <label className="website-field" htmlFor={fieldId}>
          <span>{platform} link{isDemo && isDemoSocialLink({ platform, url }) && <small aria-hidden="true"> · Demo homepage</small>}</span>
          <input type="url" id={fieldId} placeholder={socialExamples[platform]} autoComplete="off" spellCheck={false}
            value={url} maxLength={500} disabled={busy} onChange={event => update(index, { url: event.target.value })}
            aria-invalid={!!url && !valid} aria-describedby={!valid ? fieldId + "-hint" : undefined} />
        </label>
        {!valid && <p id={fieldId + "-hint"} className={url ? "ws-error" : "ws-help"}>
          {url ? "Use a direct " + platform + " link like " + socialExamples[platform] : "Enter a profile link or remove this account before saving."}
        </p>}
        <div className="ws-bottom">
          <label className="website-check"><input type="checkbox" checked={enabled} disabled={busy}
            aria-label={"Show " + platform + " in footer"} onChange={event => update(index, { enabled: event.target.checked })} />Show in footer</label>
          {valid && <a href={url.trim()} target="_blank" rel="noopener noreferrer" aria-label={"Test " + platform + " link"}>Test link <ArrowUpRight size={15} aria-hidden="true" /></a>}
        </div>
      </div>;
    })}
    {nextPlatform && <div className="ws-add">
      <label className="website-field"><span>Platform</span>
        <select value={nextPlatform} disabled={busy} onChange={event => select(event.target.value as SocialPlatform)}>
          {remaining.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <button type="button" disabled={busy} onClick={add}><Plus size={17} aria-hidden="true" />Add account</button>
    </div>}
    <p>Manage the phone, email and Front Desk hours in Contact &amp; arrival. Demo contact details stay hidden on the public site.</p>
  </div>;
}
