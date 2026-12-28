import { AlarmClock, BellRing, CalendarDays, CalendarPlus2, ClipboardList, DoorOpen, KeyRound, ReceiptText, WalletCards, type LucideIcon } from "lucide-react";
import type { ApprovalRow } from "@/lib/approval-workflow";

const icons: Record<string, LucideIcon> = {
  room_upgrade: KeyRound, room_type_exception: DoorOpen, guest_escalation: BellRing, refund_exception: ReceiptText,
  guest_compensation: WalletCards, checkout_exception: ReceiptText, late_checkout: AlarmClock, early_check_in: AlarmClock,
  reservation_modification: CalendarDays, stay_extension: CalendarPlus2,
};
function category(row: ApprovalRow) {
  if (row.roomChange) return "rooms";
  if (row.escalation) return "service";
  return ["guest_compensation", "refund_exception", "checkout_exception"].includes(row.type) ? "money" : "time";
}

export function ApprovalIcon({ row }: { row: ApprovalRow }) {
  const Icon = icons[row.type] ?? ClipboardList;
  return <span className="ab-icon" data-kind={category(row)}><Icon size={19} aria-hidden="true" /></span>;
}

export function ApprovalArt({ row }: { row: ApprovalRow }) {
  const cat = category(row);
 const line='#284982', ink='#173862', blue='#3465c9', pale='#d6e6fd',sky='#9bbdf6',white='#f9fcff',mint='#0a8776',sand='#e6ac62'
 return <svg className="ab-art" viewBox="0 0 230 140" fill="none" stroke={line} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
 <ellipse cx="117" cy="123" rx="96" ry="6" fill="#dbe7f6" stroke="none"/>
 {cat==='rooms'?<>
 <path d="M47 17h132q6 0 6 6v81H41V23q0-6 6-6Z" fill={pale}/>
 <path d="M78 17v67m35-67v67m35-67v67" opacity=".45"/>
 <path d="M51 65h122l12 35H39Z" fill={blue}/>
 {[53,113].map(x=><g key={x} transform={'translate('+x+',38)'}>
 <path d="M1 8q0-7 7-7h40q5 0 6 6l4 21H-3Z" fill={white}/>
 <path d="M5 21q1-12 5-13h36M4 26h49" stroke={sky}/>
 <path d="M13 29l1-13q0-3 4-3h19q4 0 4 4l1 12" fill={sky}/></g>)}
 <path d="M39 65h142l15 28v23H26V93Z" fill={white}/>
 <path d="M27 93h168v20H27Z" fill={pale}/><path d="M37 73h146" stroke={sky}/>
 <path d="M33 80h156l7 13v16H26V93Z" fill={blue}/>
 <path d="M27 93h168m-165 6h160" stroke={sky}/><path d="M39 116v6h10v-6m122 0v6h10v-6" fill={ink}/>
 <path d="M26 113h170v5H26Z" fill={ink}/>
 <path d="M21 63v28m-7 0h15"/><path d="M6 63l6-22h19l7 22Z" fill={white}/><path d="M11 59h22" stroke={sand} strokeWidth="3"/>
 <path d="M7 94h22v25H7Z" fill={sky}/><path d="M5 91h26v5H5Z" fill={white}/><circle cx="18" cy="104" r="1" fill={ink}/>
 <g transform="rotate(10 186 80)"><circle cx="184" cy="39" r="18" fill={white}/><circle cx="184" cy="39" r="13" fill={pale}/>
 <path d="M173 46h23l17 20v48q0 7-7 7h-43q-7 0-7-7V66Z" fill={ink}/>
 <path d="M175 50h19l14 17v48h-47V67Z" stroke="#a1c5f4" strokeWidth="1"/>
 <circle cx="184" cy="57" r="3" fill={sand} stroke={sand}/><path d="M184 58V37" stroke={sand} strokeWidth="3"/>
 <path d="M174 80l10-10 10 10m-10-10v19" stroke="white" strokeWidth="3"/>
 <path d="M175 104h19" stroke={sand} strokeWidth="3"/></g></>:cat==='service'?<>
 <path d="M103 42V26h19v16" fill={ink}/><rect x="94" y="20" width="37" height="10" rx="5" fill={sky}/>
 <path d="M40 100a73 62 0 0 1 146 0" fill={pale}/><path d="M44 91q112 6 119-36 22 17 23 43H42" stroke="none" fill={sky}/>
 <path d="M62 71q12-19 33-20" stroke="white" strokeWidth="9"/>
 <rect x="34" y="94" width="158" height="12" rx="5" fill={blue}/><rect x="23" y="106" width="181" height="15" rx="6" fill={ink}/>
 <path d="M37 112h134" stroke={sky}/><path d="M41 27l9 10m-28 8 15 6m130-15 9-12m6 23 17-6" stroke={blue} strokeWidth="4"/>
 </>:cat==='money'?<>
 <rect x="32" y="43" width="153" height="79" rx="13" fill={blue}/><rect x="32" y="43" width="153" height="22" rx="10" fill={ink}/>
 <path d="M62 13l9 6 10-6 10 6 10-6 10 6 10-6 10 6 10-6 11 6v73H62Z" fill={white}/><path d="M75 33h30m-30 9h59M75 53h59" stroke={sky} strokeWidth="4"/>
 <rect x="32" y="63" width="152" height="59" rx="11" fill={sky}/><path d="M39 71h137v43H39Z" strokeDasharray="3 4"/>
 <rect x="133" y="80" width="57" height="27" rx="10" fill={ink}/><circle cx="148" cy="93" r="5" fill={white}/>
 <circle cx="80" cy="91" r="30" fill={sand}/><circle cx="77" cy="91" r="26" fill="#fff1cf"/>
 <path d="M70 106V76h11q14 0 9 12-2 6-12 6h-8m-6-12h31m-31 5h31" stroke={ink} strokeWidth="3"/>
 </>:<>
 <rect x="31" y="25" width="133" height="96" rx="9" fill={white}/><path d="M31 53V35q0-10 10-10h113q10 0 10 10v18Z" fill={blue}/>
 {[55,98,140].map(x=><rect key={x} x={x} y="14" width="8" height="24" rx="4" fill={sky}/>)}
 {Array.from({length:8},(_,i)=><rect key={i} x={47+(i%4)*26} y={65+Math.floor(i/4)*24} width="15" height="15" rx="3" fill={i===5?mint:pale} stroke="none"/>)}
 <circle cx="163" cy="84" r="40" fill={ink}/><circle cx="163" cy="84" r="34" fill={white}/><path d="M163 61v23l18 9" stroke={blue} strokeWidth="5"/><circle cx="163" cy="84" r="4" fill={ink}/>
 </>}
 </svg>
}
