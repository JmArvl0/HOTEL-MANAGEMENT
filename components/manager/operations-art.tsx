import React from 'react'
const ink='#1c3450',dark='#264873',mid='#5074ac',blue='#3871d2',sky='#9dbffa',ice='#d8e8ff',cream='#fff6dd',gold='#f3b354',tan='#ba652d',mint='#a8e8d9',teal='#188576',red='#d75746',paper='#fff'
const key=<g>
 <path d="M11 18h49v10h-8v7h-7v-7h-6v5h-6v-5H11Z" fill={gold}/>
 <path d="M28 21h26" stroke={cream} strokeWidth="2"/>
 <rect x="0" y="10" width="27" height="26" rx="7" fill={gold}/><rect x="6" y="18" width="6" height="10" rx="3" fill={cream}/>
</g>
const art={
 rooms:<>
  <path d="M27 131V24q0-7 7-7h83q7 0 7 7v107" fill={dark}/><path d="M36 131V25h80v106" fill={sky}/>
  <path d="m42 31 63-6v106l-63 4Z" fill={blue}/>
  <path d="M49 117V38l48-5v81Z" stroke={sky}/><path d="M53 113V42l44-5" stroke={dark}/>
  <path d="M58 56v-7l28-2v7Z" fill={gold}/><path d="M65 51h15" stroke={cream}/>
  <rect x="86" y="68" width="9" height="24" rx="4" fill={dark}/>
  <path d="M91 78H75q-3 0-3-3t3-3h16q4 0 4 3t-4 3" fill={gold}/>
  <g transform="rotate(12 137 86)">
  <rect x="112" y="53" width="57" height="79" rx="10" fill={teal}/><rect x="109" y="50" width="57" height="78" rx="10" fill={mint}/>
  <circle cx="137" cy="71" r="12" fill={paper}/><path d="M134 55a16 16 0 0 0-11 22" stroke={teal}/>
  <path d="M118 88h40m-38 29h36" stroke={teal}/>
  <rect x="120" y="97" width="34" height="11" rx="3" fill={paper}/><path d="M121 108v4m32-4v4m-32-15v-4m6 4v-3h11v3m-18 7h34"/>
  </g>
  <g transform="translate(93 115) rotate(-20) scale(.85)">{key}</g>
 </>,
 clean:<>
  <path d="M21 95v24q0 6 7 6h139q7 0 7-6V93L110 65Z" fill={dark}/>
  <path d="M31 126v9h12v-9m110 0v9h13v-9" fill={mid}/>
  <rect x="21" y="34" width="80" height="68" rx="12" fill={mid}/><rect x="28" y="40" width="67" height="52" rx="8" fill={sky}/>
  <path d="M32 63q-5-14 8-14l38 3q7 0 11 11l4 10-52 11Z" fill={paper}/>
  <path d="M22 91q0-15 13-16l68-10 62 13q9 3 9 13v18H22Z" fill={ice}/>
  <path d="M22 92h151M34 81l58-8" stroke={mid}/>
  <path d="m69 70 30-4 51 9v45l-70-1V81Z" fill={blue}/><path d="M80 83h69m-69 26h69" stroke={sky} strokeWidth="3"/>
  <g transform="translate(119 54) rotate(6)"><rect width="57" height="22" rx="9" fill={mint}/><rect x="6" y="-17" width="49" height="18" rx="8" fill={cream}/><path d="M52 12H10q-6-3 1-5h33m1-14H16" stroke={teal}/></g>
 </>,
 repair:<>
 <path d="M47 130V68q0-24 22-24h42q20 0 20 25v15h25V65q0-45-46-45H65q-42 0-42 45v65Z" fill={sky}/>
 <path d="M30 122V65q0-38 37-38h41q40 0 40 40v10" stroke={paper} strokeWidth="4"/>
 <rect x="16" y="85" width="39" height="13" rx="3" fill={blue}/><rect x="125" y="75" width="37" height="14" rx="3" fill={blue}/>
 <path d="M141 100q-22 30 0 31 23-1 0-31" fill={mint}/><path d="M138 117q-3 6 2 7" stroke={paper} strokeWidth="3"/>
 <g transform="translate(106 57) rotate(35)"><path d="M-9 17q-23-16-2-37V-3H5v-17q22 18 1 37l4 68q0 14-12 14t-12-14Z" fill={gold}/><path d="M-4 22v51" stroke={cream} strokeWidth="4"/><circle cx="-2" cy="86" r="5" fill={ice}/></g>
 </>,
 ride:<>
 <rect x="40" y="25" width="63" height="53" rx="10" fill={gold}/><path d="M53 71V42h37v29" fill={paper}/>
 <path d="M32 83l18-34q5-7 12-7h78q9 0 13 9l13 29Z" fill={mid}/><path d="M47 79l15-29h80l12 29Z" fill={ice}/><path d="m86 51-25 26m36-26L81 69" stroke={paper} strokeWidth="5"/>
 <rect x="31" y="98" width="22" height="35" rx="6" fill={ink}/><rect x="143" y="98" width="22" height="35" rx="6" fill={ink}/>
 <rect x="23" y="77" width="150" height="43" rx="13" fill={blue}/><path d="M74 96h46m-44 7h42" stroke={paper}/><circle cx="45" cy="96" r="9" fill={cream}/><circle cx="152" cy="96" r="9" fill={cream}/>
 <rect x="80" y="112" width="34" height="10" rx="2" fill={gold}/>
 </>,
 audit:<>
 <rect x="63" y="26" width="87" height="47" rx="6" fill={mid}/><path d="M75 67V12l7 4 8-4 8 4 8-4 8 4 8-4 8 4 9-4v55Z" fill={paper}/><path d="M88 29h37M88 39h24" stroke={mid} strokeWidth="3"/>
 <path d="M29 96l24-44h95l23 44v30H29Z" fill={blue}/><rect x="25" y="93" width="150" height="33" rx="5" fill={mid}/>
 <path d="M38 97h122v20H38Z" fill={dark}/><path d="M50 99h96l10 16H40Z" fill={ice}/><path d="M41 102h113v29H41Z" fill={sky}/><path d="M85 114h27" stroke={ink} strokeWidth="5"/>
 <path d="M58 64h63m-66 12h60" stroke={ice} strokeWidth="6" strokeDasharray="8 8" strokeLinecap="butt"/>
 <g transform="translate(154 87)"><circle r="24" fill={gold}/><circle r="17" fill={cream} stroke={tan}/><path d="M-6 10v-20h5c13 0 13 13 0 13h-4m-5-10h21m-21 5h21" strokeWidth="2.8"/></g>
 </>,
 identity:<>
 <g transform="rotate(-13 102 68)"><rect x="25" y="20" width="125" height="80" rx="11" fill={mid}/><path d="M26 38h122" stroke={ice} strokeWidth="9"/></g>
 <rect x="51" y="49" width="123" height="79" rx="10" fill={ice}/><rect x="60" y="58" width="46" height="61" rx="6" fill={sky}/><circle cx="83" cy="79" r="10" fill={cream}/><path d="M67 110q1-25 16-19 16-6 16 19Z" fill={teal}/><path d="M118 70h42m-42 12h31m-31 12h36" stroke={mid} strokeWidth="4"/>
 <g transform="translate(159 112)"><circle r="19" fill={mint}/><path d="m-8 1 5 6L8-7" stroke={ink} strokeWidth="4"/></g>
 </>,
 service:<>
 <rect x="83" y="27" width="28" height="11" rx="5" fill={mid}/><path d="M94 40v13h8V40" fill={dark}/>
 <path d="M40 105a58 58 0 1 1 116 0Z" fill={gold}/>
 <path d="M56 85q9-24 37-29" stroke={cream} strokeWidth="7"/><path d="M143 84q-2-10-10-16" stroke={tan} strokeWidth="5"/>
 <rect x="32" y="99" width="134" height="11" rx="5" fill={cream}/><rect x="23" y="110" width="151" height="17" rx="6" fill={dark}/><path d="M34 117h125" stroke={sky} strokeWidth="3"/>
 <path d="M145 45l12-13m-24 5 5-13m14 31 16-4" stroke={red} strokeWidth="4"/>
 </>
}
export type OperationsMotif = keyof typeof art;
export function OperationsArt({kind}:{kind:OperationsMotif}) {
  return <svg viewBox="0 0 200 150" fill="none" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" className="ob-art" aria-hidden="true" focusable="false">
    <ellipse cx="99" cy="132" rx="83" ry="7" stroke="none" fill="#7a9dce" fillOpacity=".23"/>{art[kind]}
  </svg>;
}
