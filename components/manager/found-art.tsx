const ink = "#192f4d";
const navy = "#2d476d";
const slate = "#516e93";
const blue = "#3468c9";
const ice = "#dae9fd";
const sky = "#9abcf2";
const white = "#fbfdff";
const gold = "#ecab51";
const pale = "#ffe0a1";
const umber = "#b9663a";
const leather = "#dc8548";
const mint = "#a6e0d4";
const teal = "#228f86";
const pine = "#126b67";
const coral = "#eb7560";
const blush = "#ffc1a5";

// Reuse static drawings across the selected record and queue.
const artwork = {
  headphones: <g transform="rotate(-11 100 76)">
    <path fill={ink} d="M36 80V65a64 58 0 0 1 128 0v15h-14V65a50 46 0 0 0-100 0v15Z"/>
    <path d="M42 60C44-3 150-7 158 57" stroke={slate} strokeWidth="5"/>
    <path d="M50 36Q71 4 113 14" stroke={ice} strokeWidth="2.3"/>
    <path fill={navy} d="M34 52l17 1-1 21H36Z M147 53l18-3-2 24h-14Z"/>
    <path fill={sky} d="M39 62l8 1v19h-8Z M153 63l7-2v19h-7Z"/>
    <g transform="rotate(-16 54 92)">
      <rect x="43" y="68" width="35" height="53" rx="14" fill={ink}/>
      <path d="M65 73q7 0 7 12v20q0 11-7 11" stroke={slate} strokeWidth="3"/>
      <rect x="28" y="71" width="32" height="47" rx="14" fill={navy}/>
      <ellipse cx="40" cy="94" rx="11" ry="19" fill={slate}/>
      <path d="M34 92q0-10 6-13" stroke={ice}/>
      <path d="M52 86v14" stroke={ink} strokeWidth="3"/>
    </g>
    <g transform="rotate(20 142 96)">
      <rect x="120" y="68" width="34" height="55" rx="15" fill={ink}/>
      <path d="M135 73q-9 1-9 14v15q0 11 7 15" stroke={slate} strokeWidth="3"/>
      <rect x="137" y="69" width="34" height="53" rx="16" fill={navy}/>
      <ellipse cx="157" cy="95" rx="15" ry="24" fill={slate}/>
      <ellipse cx="159" cy="96" rx="12" ry="20" fill={navy}/>
      <path d="M165 84q6 14-2 27" stroke={sky}/>
      <rect x="153" y="91" width="11" height="4" rx="2" fill={gold}/>
      <path d="M141 100v6" stroke={ice}/>
    </g>
  </g>,
  wallet: <g transform="rotate(-7 100 74)">
    <rect x="32" y="36" width="131" height="81" rx="10" fill={umber}/>
    <path d="M42 45h112v31H42Z" fill={ink}/>
    <g transform="rotate(-10 75 58)">
      <rect x="47" y="22" width="84" height="58" rx="6" fill={mint}/>
      <path d="M54 29h67v45H54Z" stroke={pine}/><circle cx="89" cy="49" r="12" fill={teal}/>
    </g>
    <g transform="rotate(8 116 43)">
      <rect x="69" y="25" width="87" height="55" rx="6" fill={ice}/>
      <path d="M70 35h85v10H70" fill={navy}/>
    </g>
    <rect x="34" y="48" width="128" height="74" rx="10" fill={leather}/>
    <path d="M36 57h124v54q0 9-9 9H44q-8 0-8-9Z" fill="#e99d5f" stroke="none"/>
    <path d="M43 54h108q5 0 5 6v50q0 6-6 6H43" stroke={pale} strokeDasharray="3 4"/>
    <path d="M48 49v72" stroke={umber} strokeWidth="4"/>
    <path d="M166 71h-34a14 14 0 0 0 0 28h34q4 0 4-4V75q0-4-4-4Z" fill={umber}/>
    <path d="M137 76h25" stroke={blush}/>
    <circle cx="133" cy="85" r="7" fill={gold}/><path d="M130 83l4-2" stroke={white}/>
  </g>,
  keys: <g>
    <circle cx="91" cy="39" r="31" fill="none" strokeWidth="8"/>
    <circle cx="91" cy="39" r="31" fill="none" stroke={ice} strokeWidth="4"/>
    <g transform="rotate(38 68 57)">
      <path d="M62 65h14v30l7 6-7 5 7 5-9 14H62Z" fill={sky}/>
      <rect x="49" y="36" width="39" height="38" rx="12" fill={ice}/>
      <path d="M67 79v39" stroke={white} strokeWidth="3"/>
      <circle cx="68" cy="46" r="5" fill={navy}/><path d="M68 46l-8-11" stroke={slate} strokeWidth="4"/>
    </g>
    <g transform="rotate(10 94 67)">
      <path d="M86 71h15v21l8 5-6 7 6 5-11 19H86Z" fill={gold}/>
      <path d="M91 121V78" stroke={pale} strokeWidth="3"/>
      <circle cx="93" cy="64" r="20" fill={gold}/><circle cx="93" cy="64" r="15" fill={pale}/>
      <circle cx="93" cy="57" r="5" fill={navy}/><path d="M93 57l5-12" stroke={slate} strokeWidth="4"/>
    </g>
    <g transform="rotate(-31 122 55)">
      <path d="M116 43h13l16 20v49q0 7-7 7h-31q-7 0-7-7V63Z" fill={teal}/>
      <path d="M118 48h9l13 17v48h-35V65Z" stroke={mint}/>
      <circle cx="122" cy="55" r="4" fill={white}/><path d="M122 55V34" stroke={slate} strokeWidth="4"/>
      <path d="M117 96v-8h-5a10 10 0 0 1 20 0h-5v8Z" fill={mint} transform="rotate(180 122 86)"/>
    </g>
  </g>,
  watch: <g transform="rotate(32 100 70)">
    <path d="M74 30l4-22h44l4 22v80l-5 23H79l-5-23Z" fill={navy}/>
    <path d="M81 30l3-17h32l3 17m0 78-3 20H84l-3-20" stroke={sky} strokeDasharray="2 4"/>
    <path d="M72 25h56v88H72Z" fill={sky}/>
    <rect x="138" y="62" width="11" height="16" rx="3" fill={gold}/>
    <circle cx="100" cy="70" r="43" fill={slate}/>
    <circle cx="98" cy="69" r="42" fill={ice}/>
    <circle cx="98" cy="69" r="35" fill={white}/>
    {Array.from({length:12},(_,i)=><path key={i} d="M98 39v4" strokeWidth="2.5" transform={'rotate('+30*i+' 98 69)'}/>)}
    <path d="M81 67l17 2 7-22" stroke={ink} strokeWidth="5"/>
    <path d="M98 69l19 15" stroke={coral} strokeWidth="2"/>
    <circle cx="98" cy="69" r="4" fill={gold}/>
  </g>,
  glasses: <g transform="rotate(-7 99 80)">
    <path d="M26 65l86-32q17-5 28 7l8 13m23 14L86 29q-18-6-27 5l-9 12" stroke={ink} strokeWidth="8"/>
    <path d="M26 65l86-32q17-5 28 7m31 27L86 29q-18-6-27 5" stroke={slate} strokeWidth="2"/>
    <path d="M14 57q40-6 71 3 14 5 30 0 32-8 70-3v12l-7 5-5 21q-5 18-31 17t-32-21l-5-15q-6-6-12 0l-6 15q-4 20-31 20T24 95l-6-22-5-5Z" fill={ink}/>
    {[0,87].map(x=><g key={x} transform={'translate('+x+' 0)'}>
      <path d="M27 70q0-7 10-7c24-2 48 0 48 9l-5 19q-4 13-24 13-19 0-23-11Z" fill={slate}/>
      <path d="M33 88l27-25h13l-36 36Zm9 13l37-36 4 2-35 36Z" fill={sky} opacity=".55" stroke="none"/>
    </g>)}
    <path stroke={gold} strokeWidth="3" d="M19 64h5m151 0h5m-86 3h10"/>
  </g>,
  bag: <g>
    <path d="M76 56V34a21 23 0 0 1 42 0v17" strokeWidth="10"/>
    <path d="M76 56V34a21 23 0 0 1 42 0v17" stroke={umber} strokeWidth="6"/>
    <path d="M48 43l102-3 9 11 12 65-22 8-117-4Z" fill={umber}/>
    <path d="M48 43l99 4 2 77-118-4Z" fill={pale}/>
    <path d="M145 47l14 4-5 49 17 16-22 8Z" fill={leather}/>
    <path d="M155 100l-6 23 M45 56l101 4" stroke={umber}/>
    <path d="M32 104l117 5v15l-118-4Z" fill={leather}/>
    <path d="M59 120l10-81a22 24 0 0 1 44 0l4 83" strokeWidth="10"/>
    <path d="M59 120l10-81a22 24 0 0 1 44 0l4 83" stroke={leather} strokeWidth="6"/>
    <path d="M74 70l31 1v20l-16 6-17-7Z" fill={gold}/>
    <path d="M74 75h30" stroke={pale}/>
    <circle cx="66" cy="60" r="2.5" fill={gold}/><circle cx="114" cy="61" r="2.5" fill={gold}/>
  </g>,
  phone: <g transform="rotate(27 100 70)">
    <rect x="65" y="10" width="73" height="122" rx="14" fill={slate}/>
    <rect x="61" y="9" width="71" height="122" rx="13" fill={ice}/>
    <rect x="64" y="12" width="65" height="116" rx="10" fill="#9bb3cd" stroke={white}/>
    <path d="M66 94l62-62v19l-62 62Zm1 25 61-60v5l-58 59Z" stroke="none" fill={ice} opacity=".5"/>
    <rect x="69" y="16" width="39" height="43" rx="9" fill={sky}/>
    {[[80,28],[80,47],[97,38]].map(([cx,cy])=><g key={cy}><circle cx={cx} cy={cy} r="8" fill={ink}/><circle cx={cx-2} cy={cy-2} r="3" fill={sky} stroke="none"/></g>)}
    <circle cx="97" cy="24" r="4" fill={pale}/>
    <path d="M135 48v16m0 6v10" stroke={ink} strokeWidth="3"/>
  </g>,
  umbrella: <g transform="rotate(12 100 65)">
    <path d="M100 14v95c0 23-30 23-30 0" stroke={ink} strokeWidth="7"/>
    <path d="M99 20v91c0 18-27 18-27 0" stroke={ice} strokeWidth="2"/>
    <path d="M100 106v4c0 21-30 21-30 0" stroke={umber} strokeWidth="9"/>
    <path d="M100 106v4c0 21-30 21-30 0" stroke={gold} strokeWidth="5"/>
    <path d="M21 84Q26 25 100 19q73 8 79 65-14-13-37-3-21-11-42 1-24-12-42-1-18-10-37 3Z" fill={blue}/>
    <path d="M58 81q4-43 42-62-12 20 0 63-24-12-42-1Z" fill={sky}/>
    <path d="M142 81q-4-43-42-62 47 8 63 59-11-2-21 3Z" fill={sky}/>
    <path d="M35 62q11-18 28-27" stroke={ice} strokeWidth="4"/>
    <path d="M100 19v-7" strokeWidth="5"/>
    <path d="M20 85v3m38-6v3m42-3v3m42-3v3m38 0v3" strokeWidth="3"/>
  </g>,
  bottle: <g transform="rotate(-16 100 70)">
    <path d="M91 24V12q0-6 6-6h10q6 0 6 6v12" strokeWidth="6"/>
    <path d="M120 28q32 3 32 33-1 19-16 25l-15-20" strokeWidth="6"/>
    <path d="M120 28q32 3 32 33-1 19-16 25l-15-20" stroke={gold} strokeWidth="3"/>
    <path d="M79 29h44v12l10 12v63q0 12-12 12H80q-12 0-12-12V53l11-12Z" fill={teal}/>
    <path d="M79 37h31l10 17v62q0 11-12 11H80q-11 0-11-10V53Z" fill={mint} stroke="none"/>
    <rect x="76" y="17" width="50" height="16" rx="5" fill={navy}/>
    <path d="M84 21v8m6-8v8m6-8v8m6-8v8m6-8v8m6-8v8m6-8v8" stroke={slate}/>
    <path d="M77 111V58l6-9" stroke={white} strokeWidth="4"/>
    <path d="M69 114h64v3q0 11-11 11H79q-10 0-10-11Z" fill={pine}/>
    <path d="M100 66q-10 13-10 18a10 10 0 0 0 20 0q0-5-10-18Z" fill={white}/>
  </g>,
  scarf: <g transform="rotate(-9 100 70)">
    <path d="M44 41h91l-9 75-92-3Z" fill={umber}/>
    <path d="M38 116l-1 8m9-8-1 9m10-9-1 9m10-9-1 9m10-9-1 9m10-8-1 9m10-9-1 9m10-9-1 9m10-9-1 9m10-9-1 9" stroke={coral} strokeWidth="5"/>
    <path d="M53 31h73q20 0 21 17l5 19-117 46 4-57q0-15 14-25Z" fill={coral}/>
    <path d="M40 70l77-30M39 80l74-29" stroke={pale} strokeWidth="4"/>
    <path d="M34 93q0-9 10-14l74-31q9-4 12-16l26 18q12 7 6 26l-7 15-88 29q-33 4-33-27Z" fill={blush}/>
    <path d="M79 33l-8 34m27-40-8 32M90 69l21 36m-6-43 21 37" stroke={coral} strokeWidth="6"/>
    <path d="M54 27Q85 6 130 20q27 10 27 31-17-15-38-10L53 65Q33 61 39 45Z" fill={coral}/>
    <path d="M57 31q25-10 53-6M50 93l7 16" stroke={pale} strokeWidth="5"/>
  </g>,
  camera: <g transform="rotate(-6 100 70)">
    <rect x="45" y="24" width="22" height="11" rx="3" fill={navy}/><rect x="130" y="23" width="18" height="12" rx="3" fill={sky}/>
    <rect x="26" y="34" width="145" height="83" rx="11" fill={ice}/>
    <path d="M27 52h144v53H27Z" fill={navy}/>
    <path d="M28 53h19q8 0 8 8v43H28Z" fill={ink}/>
    <path d="M73 46l10-25h37l11 25Z" fill={white}/>
    <rect x="88" y="26" width="28" height="10" rx="2" fill={slate}/>
    <circle cx="104" cy="79" r="42" fill={ink}/>
    <circle cx="100" cy="80" r="39" fill={sky}/>
    <circle cx="100" cy="80" r="33" fill={slate}/>
    <circle cx="100" cy="80" r="26" fill={ink}/>
    <circle cx="98" cy="81" r="18" fill={blue}/>
    <circle cx="101" cy="80" r="12" fill={ink}/>
    <path d="M81 76q5-14 18-15" stroke={ice} strokeWidth="4"/>
    <circle cx="108" cy="86" r="5" fill={sky}/>
    <circle cx="153" cy="65" r="4" fill={coral}/>
    <path d="M37 63v31m7-31v31" stroke={slate}/>
  </g>,
  generic: <g>
    <path d="M37 36l79-20 48 20v67l-82 21-45-22Z" fill={gold}/>
    <path d="M37 36l79-20 48 20-82 21Z" fill={pale}/>
    <path d="M37 36l45 21v67l-45-22Z" fill={leather}/>
    <path d="M69 28l49 20v25l9-7 8 3V44L86 24Z" fill={white}/>
    <path d="M96 95l25-6v12l-25 6Z" fill={ice}/>
    <path d="M139 93l13-4m-13-2 13-4" strokeWidth="3"/>
  </g>,
};

export const foundChoices = {
  headphones: "Headphones", wallet: "Wallet", keys: "Keys", watch: "Watch",
  glasses: "Glasses", bag: "Bag", phone: "Phone", umbrella: "Umbrella",
  bottle: "Bottle", scarf: "Scarf", camera: "Camera", generic: "Other",
} as const;
export type FoundCategory = keyof typeof foundChoices;

const categories: [FoundCategory, RegExp][] = [
  ["headphones", /\b(?:headphones?|headsets?|earphones?|earbuds?|airpods?)\b/i],
  ["wallet", /\b(?:wallets?|card[ -]?holders?|pitaka)\b/i],
  ["keys", /\b(?:keys?|key[ -]?(?:chains?|rings?|fobs?)|susi)\b/i],
  ["watch", /\b(?:(?:smart|wrist)?watch(?:es)?|relo)\b/i],
  ["glasses", /\b(?:(?:sun|eye)?glasses|eyewear|shades|salamin)\b/i],
  ["bag", /\b(?:totes?|(?:hand|sling|crossbody|eco)?bags?|backpacks?|purses?|duffels?)\b/i],
  ["phone", /\b(?:(?:cell|smart|i)?phones?|mobile|cp)\b/i],
  ["umbrella", /\b(?:umbrellas?|payong)\b/i],
  ["bottle", /\b(?:bottles?|tumblers?|flasks?)\b/i],
  ["scarf", /\b(?:scarfs?|scarves|shawls?)\b/i],
  ["camera", /\b(?:cameras?|dslr|gopro)\b/i],
];

// Staff may describe the item freely or add its type to the visible label.
export function foundCategory(description: string): FoundCategory {
  const label = description.split("·", 1)[0].trim().toLowerCase();
  for (const [key, name] of Object.entries(foundChoices)) {
    if (name.toLowerCase() === label) return key as FoundCategory;
  }
  return categories.find(([, pattern]) => pattern.test(description))?.[0] ?? "generic";
}

export function FoundArt({ description, category, className }: {
  description: string; category?: FoundCategory; className?: string;
}) {
  const kind = category ?? foundCategory(description);
  return <svg className={className} viewBox="0 0 200 140" width="100%" height="100%" fill="none" stroke={ink} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <ellipse cx="100" cy="124" rx="72" ry="6" fill="#9cb7da" fillOpacity=".26" stroke="none"/>
    {artwork[kind]}
  </svg>;
}
