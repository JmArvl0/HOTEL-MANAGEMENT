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
const mint = "#a6e0d4";
const teal = "#228f86";
const pine = "#126b67";
const coral = "#eb7560";

// Reuse static drawings across the selected record and queue.
const artwork = {
  stay: <g>
    <path d="M75 46V14q0-5 5-5h30q5 0 5 5v32" strokeWidth="7"/>
    <path d="M75 44V19m40 0v25" stroke={ice} strokeWidth="3"/>
    <rect x="57" y="110" width="12" height="16" rx="5" fill={ink}/>
    <rect x="120" y="110" width="12" height="16" rx="5" fill={ink}/>
    <rect x="39" y="31" width="111" height="86" rx="15" fill={blue}/>
    <rect x="40" y="31" width="95" height="85" rx="14" fill={sky}/>
    <path d="M53 42h64m-62 9v50m15-50v50m15-50v50m15-50v50m15-50v50" stroke={ice} strokeWidth="4"/>
    <path d="M60 51v50m15-50v50m15-50v50m15-50v50m15-50v50" stroke={blue}/>
    <rect x="76" y="43" width="31" height="12" rx="3" fill={white}/>
    <path d="M85 49h13" stroke={blue} strokeWidth="3"/>
    <g transform="rotate(15 144 91)">
      <rect x="120" y="57" width="49" height="67" rx="6" fill={ink}/>
      <path d="M127 58h9v65h-9Z" fill={slate}/>
      <circle cx="153" cy="85" r="6" stroke={pale} strokeWidth="3"/>
      <path d="M153 91v13m0-2h5m-5-5h4" stroke={pale} strokeWidth="3"/>
    </g>
  </g>,
  repair: <g>
    <path d="M65 56V37q0-6 6-6h42q6 0 6 6v19" strokeWidth="8"/>
    <rect x="30" y="57" width="130" height="64" rx="7" fill={blue}/>
    <path d="M38 85h80v26H38Z" fill={navy}/>
    <path d="M27 73V59l9-11h114l13 11v14Z" fill={sky}/>
    <path d="M30 60h131" stroke={white}/>
    <rect x="50" y="65" width="15" height="18" rx="3" fill={gold}/>
    <rect x="116" y="65" width="15" height="18" rx="3" fill={gold}/>
    <g transform="rotate(33 141 69)">
      <path d="M127 46a21 21 0 0 1 5-35v21h18V11a21 21 0 0 1 3 36l-1 60q0 15-12 15t-12-15Z" fill={ice}/>
      <path d="M132 48q8 4 16 0v50h-16Z" fill={sky}/>
      <circle cx="140" cy="109" r="6" fill={navy}/>
    </g>
  </g>,
  cash: <g>
    <path d="M42 34h113l17 50-145 2Z" fill={navy}/>
    <rect x="27" y="79" width="145" height="43" rx="7" fill={slate}/>
    <rect x="36" y="88" width="126" height="25" rx="4" fill={ink}/>
    <path d="M79 98h37" stroke={ice} strokeWidth="5"/>
    <g transform="rotate(8 97 42)">
      <rect x="53" y="18" width="95" height="54" rx="4" fill={teal}/>
      <rect x="47" y="12" width="95" height="54" rx="4" fill={mint}/>
      <path d="M54 27q9 0 9-8h63q0 8 9 8v24q-9 0-9 8H63q0-8-9-8Z" fill={white} stroke={pine}/>
      <circle cx="94" cy="39" r="16" fill={teal}/>
      <path d="M66 39h5m45 0h5" stroke={teal} strokeWidth="5"/>
    </g>
    <circle cx="152" cy="95" r="29" fill={gold}/>
    <circle cx="152" cy="95" r="23" fill={pale} stroke={umber}/>
    <circle cx="152" cy="95" r="13" fill={gold} stroke={umber}/>
  </g>,
  service: <g>
    <rect x="91" y="19" width="18" height="26" rx="4" fill={umber}/>
    <rect x="81" y="14" width="38" height="11" rx="5" fill={gold}/>
    <path d="M35 94a65 60 0 0 1 130 0Z" fill={gold}/>
    <path d="M75 93q-4-47 26-58 21 8 25 58Z" fill={pale} stroke="none"/>
    <path d="M48 78q8-26 35-33" stroke={white} strokeWidth="6"/>
    <path d="M85 86h71" stroke={umber} strokeWidth="3"/>
    <rect x="31" y="94" width="138" height="11" rx="5" fill={pale}/>
    <rect x="20" y="105" width="160" height="16" rx="7" fill={ink}/>
    <path d="M30 111h98" stroke={sky} strokeWidth="3"/>
    <path d="M37 23l12 14M21 45l15 6m127-28-12 14m28 8-15 6" stroke={blue} strokeWidth="4"/>
  </g>,
  cleaning: <g>
    <path d="M58 39L46 58" stroke={ink} strokeWidth="7"/>
    <path d="M31 23h45q10 0 10 10v10H66L52 34H31Z" fill={sky}/>
    <rect x="28" y="21" width="13" height="15" rx="3" fill={blue}/>
    <rect x="66" y="43" width="21" height="12" fill={navy}/>
    <path d="M65 55h22l18 40v17q0 10-9 10H53q-11 0-11-10V85Z" fill={mint}/>
    <path d="M43 87h55v26H43Z" fill={teal}/>
    <path d="M54 99V85l13-18" stroke={white} strokeWidth="5"/>
    {[0,1,2].map(i=><g key={i} transform={'translate('+(i===1?76:81)+' '+(61+21*i)+')'}>
      <rect width="93" height="21" rx="10" fill={i===1?sky:ice}/>
      <path d="M11 8h64" stroke={white} strokeWidth="3"/>
      <path d="M66 1v19m6-19v19" stroke={blue}/>
      <path d="M89 13q0-7-6-7t-4 9q4 3 5-1"/>
    </g>)}
  </g>,
  note: <g transform="rotate(-9 100 70)">
    <rect x="45" y="15" width="99" height="111" rx="9" fill={blue}/>
    <rect x="54" y="24" width="81" height="93" rx="4" fill={white}/>
    <path d="M70 18h12a12 12 0 0 1 24 0h12v13H70Z" fill={sky}/>
    <circle cx="94" cy="17" r="5" fill={white}/>
    {[46,70,94].map(y=><g key={y} transform={'translate(65 '+y+')'}>
      <path d="M0 0h12v12H0Z" fill={mint} stroke={teal}/>
      <path d="M21 2h36M21 10h23" stroke={slate} strokeWidth="3"/>
    </g>)}
    <path d="M66 51l5 5 9-12" stroke={pine} strokeWidth="3"/>
    <g transform="rotate(39 137 85)">
      <rect x="130" y="24" width="15" height="83" rx="4" fill={gold}/>
      <path d="M130 37V27q0-4 4-4h7q4 0 4 4v10Z" fill={coral}/>
      <path d="M135 43v56" stroke={pale} strokeWidth="3"/>
      <path d="M130 105h15l-7 20Z" fill={pale}/>
      <path d="M135 118h6l-3 7Z" fill={ink}/>
    </g>
  </g>
};

const bySource = {
  reservation: "stay", guest_request: "service", maintenance: "repair",
  housekeeping: "cleaning", cash_shift: "cash",
} as const;

export function HandoverArt({ source, className }: { source: string; className?: string }) {
  const kind = Object.hasOwn(bySource, source) ? bySource[source as keyof typeof bySource] : "note";
  return <svg className={className} viewBox="0 0 200 140" width="100%" height="100%" fill="none" stroke={ink} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <ellipse cx="100" cy="124" rx="72" ry="6" fill="#9cb7da" fillOpacity=".26" stroke="none"/>
    {artwork[kind]}
  </svg>;
}
