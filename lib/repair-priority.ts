import { byId, detect } from "./repair-catalog";

export const IMPACT_FLAGS = ["access","water","electrical","trapped"] as const;
export type ImpactFlag = typeof IMPACT_FLAGS[number];
export const impactLabels: Record<ImpactFlag,string> = {
  access: "Guest cannot enter or stay", water: "Water is spreading",
  electrical: "Smoke, sparks or exposed wires", trapped: "Someone is trapped"
};
export type RepairPriority = "low" | "normal" | "high" | "urgent" | "critical";
export type Rating = {priority:RepairPriority; reason:string; review:boolean; restricted:boolean};
export const holds = (p:string) => ["high","urgent","critical"].includes(p);
export const isEquipment = (key:string) => Object.hasOwn(byId,key);

type Intake = {issue:string; key?:string | null; role?:string; inRoom?:boolean; flags?:readonly string[]};
// Only match named symptoms. Editing or reordering the picker must not change the rules.
const important: Record<string,RegExp> = {
  heater:/no hot water|unstable temperature|not heating/, toilet:/not flushing|clogged|won't flush|broken|barado|ayaw mag flush/,
  shower:/no hot water|no water/, lock:/key card failed|not working/, door:/stuck/, balcony:/damaged track/,
  ceiling:/leak|tulo/, pipe:/leak|no water/, pump:/no pressure|not running/, breaker:/tripping|damaged cover/,
  smoke:/chirping|warning light/, lift:/button stuck|out of service|not working/, rail:/loose|bent|broken/,
  sprinkler:/damaged|loose/, outlet:/loose|cracked|burnt/, switch:/broken|loose/, bed:/broken frame|collapsed/,
  pool:/broken ladder|damaged edge/, generator:/won't start|no output/, window:/cracked glass|won't close/,
  tiles:/loose|uneven/, safe:/won't open|stuck/, dryer:/overheating/, iron:/damaged cord/
};

/** Evaluate the actual report, never the requested priority, guest name or loyalty tier.
 * A flagged hazard wins even if a later sentence describes a minor inconvenience. */
export function assess({issue,key,role="maintenance",flags=[],inRoom=true}: Intake):Rating {
  const text = issue.normalize("NFKC").toLowerCase().replace(/[’‘]/g,"'").replace(/[-‐‑]/g," ").replace(/\s+/g," ").trim();
  const kind=key && key!=="tools" && isEquipment(key) ? key : detect(text) || "tools";
  const result=(level:RepairPriority,why:string,review=false):Rating=>{
    const restricted=role!=="maintenance" && level==="critical";
    const priority=restricted?"urgent":role!=="maintenance"&&level==="low"?"normal":level;
    return {priority,reason:restricted?why+" Needs immediate Maintenance review.":why,restricted,review:review||restricted};
  };
  // Negate only the reported condition, not other clauses or "no power/water".
  const ignored = "(?:broken glass|bleeding|unconscious|tagas ng gas|water (?:on (?:the )?floor|leaks?|near (?:the )?outlet)|(?:fire|smoke) alarm (?:is )?(?:sounding|going off)|sparks?|smoking|smoke(?! (?:detector|alarm))|sparking|flooding|leaks?|leaking|trapped|usok|sunog|baha|umuusok|amoy sunog|gas leak|burning smell|overflowing|gas smell|fire(?! alarm))";
  const negation = new RegExp("\\b(?:no(?: signs? of)?|not|without|walang|hindi|wala nang|di)\\s+(?:any\\s+|visible\\s+)?"+ignored+"(?:(?:,\\s*"+ignored+")*,?\\s+(?:or|and|nor|o|at)\\s+"+ignored+")*\\b","g");
  const t=text.replace(/\b(?:non smoking|smoke free|smoking (?:area|room|policy|sign))\b/g," ").replace(negation," ")
    .replace(/\b(?:no one|nobody|walang tao(?:ng)?) (?:is )?(?:trapped|stuck inside|stuck in|bleeding|naipit|nakulong)\b/g," ");
  if(/\b(?:unconscious|unresponsive guest|not breathing|can(?:not|'t) breathe|difficulty breathing|chest pain|choking|bleeding|collapsed guest|guest collapsed|ambulance|medical emergency|intruder|someone broke in|attempted break in|a break in|threatening|walang malay|nahimatay|hindi makahinga|hirap huminga|dumudugo|may magnanakaw)\b/.test(t))
    return result("critical","A person may need immediate help.");
  if(flags.includes("trapped")||/\b(?:trapped|stuck inside|stuck in (?:the )?(?:elevator|lift)|na stuck sa (?:elevator|lift)|(?:elevator|lift) (?:stopped|stuck) with (?:guests?|people|someone|passengers?) inside|locked inside|locked in (?:the )?(?:bathroom|lift|elevator)|cannot get out|can't get out|naipit|nakulong|di makalabas|hindi makalabas)\b/.test(t))
    return result("critical","Someone may be trapped.");
  if(flags.includes("electrical")||/^(?:fire|sunog|usok)(?:[.!,]|$)/.test(t)||/\b(?:smoking|sparks?|sparking|on fire|fire (?:in|at|near|sa)|flames?|burning smell|smells? (?:like )?burnt|exposed (?:live )?(?:wires?|wiring)|electric shock|electrocuted|gas leak|gas smell|tagas ng gas|smell of gas|umuusok|may usok|amoy (?:sunog|gas)|nagliyab|kumukuryente|nag ?i?spark|nasusunog|(?:fire|smoke) alarm (?:is )?(?:sounding|going off)|tao sa loob ng elevator|electrical fire|may sunog|usok sa|smell gas|amoy gas|water (?:in|near|on) (?:the )?(?:outlet|socket|electrical panel))\b/.test(t)||/\bsmoke\b(?!\s*(?:alarm|detector|sensor))/.test(t))
    return result("critical","Possible immediate danger reported.");
  if(flags.includes("water")||/\b(?:flood(?:ed|ing)?|overflow(?:ing)?|burst pipe|pipe burst|pumutok (?:ang )?tubo|water (?:is )?(?:spreading|pouring|on the floor)|overflowed|tubig sa sahig|baha|bumabaha|umaapaw|tuloy tuloy ang tulo)\b/.test(t))
    return result("urgent","Spreading water or a wet floor was reported.");
  if(/\b(?:broken glass|shattered glass|glass shards?|basag na salamin|slippery (?:floor|stairs)|madulas)\b/.test(t))
    return result("urgent","A hazard needs immediate attention.");
  if(flags.includes("access")||/\b(?:locked out|cannot enter|can't enter|cannot stay|cannot secure|won't lock|di mabuksan|hindi makapasok|hindi maisara)\b/.test(t)||
    (["lock","door","balcony","lift"].includes(kind)&&/jammed|won't close|broken latch|doors stuck|can't lock|cannot lock|will not lock/.test(t)))
    return result("urgent",inRoom?"Guest access or room security is at risk.":"Access or security is at risk.");
  if(/power outage|total blackout|sewage (?:backup|overflow)|ceiling (?:collapsed|falling)/.test(t)||
    (/\b(?:smoke detector|smoke alarm|fire alarm) (?:is )?(?:damaged|broken|disabled|not working)\b/.test(t) || kind==="smoke"&&/damaged|broken|disabled|not working/.test(t))||
    (["sprinkler","heater"].includes(kind)&&/leaking/.test(t)))
    return result("urgent","Essential service or safety equipment is affected.");
  if(/\b(?:no water|no power|walang tubig|walang kuryente|no hot water)\b/.test(t))
    return result("high","An essential utility is unavailable.");
  if((kind==="air"||/\b(?:ac|aircon|air conditioning) (?:is )?not cooling\b/.test(t))&&/\b(?:no cooling|not cooling|won't turn on|hindi lumalamig|di lumalamig|walang lamig|not working|ayaw lumamig|not cold|hindi malamig)\b/.test(t))
    return result("high","Air conditioning is unavailable.");
  if(important[kind]?.test(t))return result("high","An essential function or safety feature is affected.");
  if(/\b(?:scratch(?:ed)?|scuff|cosmetic|minor dent|chipped paint|gasgas)\b/.test(t)&&!/\b(?:broken|leak|stuck|not working|no|crack|loose)\b/.test(t))
    return result("low","Only cosmetic damage was reported.");
  if(byId[kind]?.issues.some(s=>t.includes(s.toLowerCase().replace(/’/g,"'"))))
    return result("normal","No major impact reported.");
  return result("normal","Needs staff review. Add any immediate impact.",true);
}

export function autoRaise(priority:string|null|undefined,note:string){
  return priority==="high"||assess({issue:note,role:"manager"}).priority==="urgent"?"urgent":"high";
}
