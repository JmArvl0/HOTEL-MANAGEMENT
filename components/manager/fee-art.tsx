// Reuse the same decorative artwork in Operations, the folio and Owner rules.
// Custom fees always keep their exact catalog name, code and price.
const leaf='#257565',shade='#185446',gold='#d99743',milk='#fff8e9',sky='#b6dbd1',ink='#143f42',rose='#c85548'
const drawing={
 BED:<>
   <path fill={shade} d="M12 47V22q0-7 7-7h18q5 0 5 7v18zm1 0h5v7h-5zm52-1h5v8h-5z"/>
   <path fill={milk} d="M16 33q1-10 7-10h13l6 8v4z"/><path fill={sky} d="M16 32h47q7 0 7 7v9H16z"/>
   <path fill={leaf} d="M33 29h30q7 0 7 8v6H33z"/><path fill={gold} stroke="none" d="M49 30h10v13H49z"/><path d="M16 43h54m-21-3h10" stroke={milk}/>
 </>,
 LINEN:<>
  {[0,1,2].map(i=><g key={i} transform={'translate('+(i===1?-3:0)+','+(i*12)+')'}><rect x="19" y="15" width="47" height="13" rx="6.5" fill={[milk,sky,milk][i]}/><path fill="none" d="M55 21h9m-10-6q-6 7 0 13M28 15v13"/><path stroke={gold} strokeWidth="3" d="M32 16v11"/></g>)}
 </>,
 KEY:<g transform="rotate(-15 42 32)"><rect x="15" y="15" width="53" height="36" rx="5" fill={shade}/><rect x="20" y="12" width="51" height="34" rx="4" fill={leaf}/><rect x="26" y="19" width="10" height="8" rx="2" stroke="none" fill="#f0c27c"/><path stroke={milk} strokeWidth="2.5" d="M49 21v15m11-15v15m-11-8h11"/><path d="M27 39h13" stroke={sky}/></g>,
 PRESS:<>
   <path d="M32 15 22 18l-11 11 10 8 5-4v18h30V33l5 4 10-8-11-11-10-3" fill={sky}/>
   <path d="M28 20v30h26V20l-12-3z" fill={milk}/>
   <path d="M33 12h16l4 5-6 10-6-6-6 6-6-10z" fill={leaf}/><path d="M33 12l8 9 8-9" fill={sky}/><path d="M41 22v28m6-20h5v6h-5z" fill="none"/>
   <path d="M44 30v1m0 6v1m0 6v1"/>
 </>,
 SNACK:<>
   <path d="M25 32Q40-6 57 32" stroke={gold} strokeWidth="5" fill="none"/>
   <g transform="rotate(-12 26 30)"><rect x="18" y="18" width="15" height="20" rx="2" fill={leaf}/><path d="M21 24h9m-7 4h4" stroke={milk}/></g>
   <path d="M53 31l5-16 8 4-4 15" fill={sky}/>
   <circle cx="40" cy="29" r="8" fill={rose}/><path d="M15 31h53l-6 19H21z" fill={gold}/><rect x="13" y="29" width="56" height="6" rx="3" fill="#f1cd8d"/><path d="M25 36l3 13m7-13 1 13m19-13-3 13m-7-13-1 13" stroke="#a86a26"/>
 </>,
 BOUQUET:<>
   <path d="M39 38 28 16m14 20 2-25m0 26 11-19M36 34q-15 0-16-11 9-1 16 11m10 0q9-13 18-12-3 12-18 12" fill={leaf}/>
   {([[29,18,rose],[43,12,gold],[54,20,'#ea7e72']] as const).map(([x,y,c])=><g key={x}><circle cx={x} cy={y} r="7" fill={c}/><circle cx={x} cy={y} r="2.4" fill={milk} stroke="none"/></g>)}
   <path d="M32 30h18l3 14q0 10-12 10T29 44z" fill={sky}/><path d="M31 37h20m-21 5h22" stroke={leaf}/>
 </>,
 CRIB:<><path d="M13 38q26 29 57 0M28 39v9m27-10v10" fill="none" strokeWidth="3"/><rect x="17" y="17" rx="4" width="48" height="25" fill={gold}/><path d="M19 22h44v14H19z" fill={milk}/><path d="M19 29h44v7H19z" fill={sky}/><path d="M25 22v14m8-14v14m8-14v14m8-14v14m8-14v14" strokeWidth="2"/></>,
 LAUNDRY:<><path d="M31 22 26 9l8 3 7-4 6 4 9-3-6 13q14 10 14 22t-22 9q-23 0-23-10t12-21" fill={sky}/><path d="M30 20h21v4H30z" fill={gold}/><path d="M51 21q11 4 15 1m-16 0q12 6 11 13" fill="none"/><circle cx="41" cy="38" r="10" fill={leaf}/><path d="M35 34l2 8h8l2-8m-10 3h8" fill="none" stroke={milk}/></>,
 PRINT:<><path d="M25 10h34v31H25z" fill={milk}/><rect x="16" y="21" width="52" height="24" rx="5" fill={leaf}/><circle cx="59" cy="27" r="2" fill={gold}/><path d="M25 34h34v18H25z" fill={milk}/><path d="M31 40h22m-22 5h12"/></>,
 CLOCK:<>
   <circle cx="41" cy="32" r="22" fill={leaf}/><circle cx="41" cy="32" r="17" fill={milk}/>
   <path d="M41 20v12l9 5" strokeWidth="2.5"/><circle cx="41" cy="32" r="2" fill={gold}/>
   <path d="M65 17q-6-10-14-11l2 7m-2-7 7-4" strokeWidth="2.5" stroke={gold}/>
 </>,
 CLEAN:<>
   <path d="M26 20h20l7 27q1 5-5 5H24q-5 0-4-5Z" fill={leaf}/><path d="M31 12h10v9H31z" fill={gold}/>
   <path d="M27 8h19l8 5-4 4-9-3H27z" fill={sky}/><path d="m44 15 3 8-4 2-5-11" fill={milk}/>
   <path d="M24 31h25l2 13H21z" fill={milk}/><path d="M30 38h12" stroke={gold} strokeWidth="3"/>
   <circle cx="61" cy="34" r="6" fill={sky}/><circle cx="58" cy="45" r="3" fill={milk}/>
 </>,
 PARK:<>
   <path d="M22 36H13l6-16q1-4 6-4h30q5 0 6 4l7 16Z" fill={sky}/>
   <rect x="12" y="31" rx="6" width="57" height="16" fill={leaf}/><path d="M17 47h9v5h-9zm38 0h9v5h-9z" fill={shade}/>
   <circle cx="21" cy="39" r="3.5" fill={gold}/><circle cx="60" cy="39" r="3.5" fill={gold}/><path d="M34 40h13" stroke={milk} strokeWidth="3"/>
 </>,
 TAG:<g transform="translate(15 9)">
   <path d="M4 15 17 3h30v39H4z" fill={sky}/><circle cx="19" cy="17" r="4" fill={gold}/>
   <path d="M14 28h22m-22 6h11"/>
 </g>,
};

const categories: [RegExp, keyof typeof drawing][] = [
  [/\b(crib|baby cot|bassinet)\b/, "CRIB"],
  [/\b(linen[s]?|towels?|sheets?|blankets?|pillows?)\b/, "LINEN"],
  [/\b(laundry|dry cleaning)\b/, "LAUNDRY"],
  [/\b(press|pressing|ironing)\b/, "PRESS"],
  [/\b(key|keys|keycard)\b/, "KEY"],
  [/\b(snacks?|minibar|mini bar)\b/, "SNACK"],
  [/\b(booking flowers|flowers?|bouquet)\b/, "BOUQUET"],
  [/\b(print|printing|photocopy)\b/, "PRINT"],
  [/\b(early check ?in|late check ?out|extra hours?)\b/, "CLOCK"],
  [/\b(cleaning|clean|housekeeping)\b/, "CLEAN"],
  [/\b(parking|valet)\b/, "PARK"],
  [/\b(beds?|rollaway|mattress)\b/, "BED"],
];

export function FeeArt({code, name, className = "fee-art"}: {code: string; name: string; className?: string}) {
  const label = (name + " " + code).toLowerCase().replace(/[_-]/g, " ");
  const category = categories.find(([pattern]) => pattern.test(label))?.[1] ?? "TAG";
  return <svg className={className} width="82" height="62" viewBox="0 0 82 62" aria-hidden="true"
    fill="none" strokeLinecap="round" strokeLinejoin="round" stroke={ink} strokeWidth="1.45">
    <ellipse cx="41" cy="54" rx="31" ry="3" fill="#739681" opacity=".22" stroke="none"/>
    {drawing[category]}
  </svg>;
}
