// Each stable key identifies both the equipment drawing and its issue shortcuts.
const groups: Record<string, [string,string,string,string,string?][]>= {
  'Cooling & power': [
  ['air','Aircon','Not cooling|Leaking|Noisy','ac|air con|air conditioning|air conditioner|hvac|a/c','Air conditioning'],
  ['filter','Air filter','Clogged|Damaged|Needs replacing','ac filter|filter','Air conditioning'],
  ['thermostat','Thermostat','Wrong temperature|Blank display|Unresponsive','temperature control','Air conditioning'],
  ['fan','Electric fan','Not spinning|Noisy|Wobbly','ceiling fan|fan|bentilador','Electrical'],
  ['exhaust','Exhaust fan','No airflow|Noisy|Not working','ventilation|extractor|vent','Electrical'],
  ['lamp','Light','Flickering|Not working|Loose','lamp|bedside light|reading light|lights|bulb|light fixture|ilaw|lighting','Electrical'],
  ['outlet','Power outlet','No power|Loose|Cracked cover','outlet|socket|plug|saksakan','Electrical'],
  ['switch','Light switch','Stuck|Broken|Loose','switch','Electrical'],
  ['breaker','Breaker panel','Keeps tripping|Power outage|Damaged cover','power outage|fuse|breaker|electrical panel|brownout','Electrical']
 ],
 'Water & bathroom': [
  ['shower','Shower','Leaking|Low pressure|No hot water','shower head|showerhead|shower hose','Plumbing'],
  ['toilet','Toilet','Not flushing|Clogged|Running water','toilet bowl|flush|inidoro|kubeta|bowl','Plumbing'],
  ['bidet','Bidet','Leaking hose|Low pressure|Broken spray','spray hose|bidet hose','Plumbing'],
  ['heater','Water heater','No hot water|Unstable temperature|Leaking','heater|hot water|shower heater','Plumbing'],
  ['tap','Faucet','Dripping|Loose|No water','tap|gripo|mixer','Plumbing'],
  ['sink','Sink','Cracked|Backing up|Loose','washbasin|basin|lababo|lavatory','Plumbing'],
  ['drain','Floor drain','Clogged|Slow drainage|Bad odor','drain|drainage|drain cover','Plumbing'],
  ['pipe','Water pipe','Leaking|Burst|No water','pipe|plumbing|valve|water line|tubo|water leak','Plumbing'],
  ['tub','Bathtub','Cracked|Not draining|Leaking','bath tub|tub|bathtub stopper','Plumbing'],
  ['mirror','Mirror','Loose|Cracked|Light not working','salamin']
 ],
 'Doors & furniture': [
  ['lock','Door lock','Jammed|Key card failed|Low battery','key card|keycard|door knob|doorknob|handle|lock|latch|deadbolt|kandado'],
  ['door','Room door','Won’t close|Loose hinge|Stuck','door|hinge|pinto|door closer'],
  ['balcony','Balcony door','Stuck|Broken latch|Damaged track','sliding door|balcony|patio door'],
  ['window','Window','Won’t close|Cracked glass|Loose latch','window glass|bintana'],
  ['curtain','Curtain rail','Loose|Stuck|Broken bracket','curtain|curtains|drapes|blinds|kurtina|curtain rod'],
  ['bed','Bed','Broken frame|Squeaky|Damaged mattress','headboard|bed frame|mattress|kama'],
  ['cabinet','Cabinet','Loose hinge|Drawer stuck|Broken handle','wardrobe|closet|drawer|cupboard|aparador'],
  ['desk','Desk','Wobbly|Damaged surface|Broken leg','nightstand|table|mesa|side table'],
  ['chair','Chair','Loose leg|Torn fabric|Broken arm','armchair|sofa|seat|upholstery|upuan|couch'],
  ['safe','Room safe','Won’t open|Low battery|Keypad failed','safe|safety box|safety deposit box|vault']
 ],
 'Electronics & appliances': [
  ['tv','Television','No signal|No sound|Won’t turn on','tv|tv screen|telebisyon','Electrical'],
  ['remote','Remote control','Not responding|Missing|Low battery','ac remote|tv remote|remote','Electrical'],
  ['router','Wi-Fi router','No connection|Slow|Keeps disconnecting','wifi|wi fi|router|internet|network|access point','Electrical'],
  ['phone','Room phone','No dial tone|No sound|Broken handset','phone|telephone|intercom|telepono','Electrical'],
  ['fridge','Minibar fridge','Not cooling|Leaking|Noisy','refrigerator|fridge|minibar|mini bar|freezer|mini fridge','Electrical'],
  ['kettle','Kettle','Not heating|Leaking|Won’t turn on','electric kettle|water boiler','Electrical'],
  ['iron','Iron','Not heating|Leaking|Damaged cord','plantsa|steam iron','Electrical'],
  ['dryer','Hair dryer','No airflow|Overheating|Won’t turn on','hairdryer|blow dryer','Electrical'],
  ['washer','Washing machine','Not draining|Leaking|Won’t spin','washer|laundry machine|laundry dryer','Electrical'],
  ['dispenser','Water dispenser','Leaking|Not cooling|No water','water cooler|dispenser','Electrical']
 ],
 'Shared areas & safety': [
  ['lift','Elevator','Button stuck|Doors stuck|Out of service','lift|elevator button|elevator door','Electrical'],
  ['rail','Railing','Loose|Bent|Broken anchor','handrail|hand rail|pool railing|banister|guardrail'],
  ['pool','Swimming pool','Broken ladder|Poor circulation|Damaged edge','pool|pool ladder'],
  ['pump','Water pump','No pressure|Noisy|Not running','pool pump|pump|pressure pump','Plumbing'],
  ['generator','Generator','Won’t start|Unusual noise|No output','backup generator|genset','Electrical'],
  ['smoke','Smoke detector','Chirping|Damaged|Warning light','fire alarm|smoke alarm|detector','Electrical'],
  ['sprinkler','Fire sprinkler','Leaking|Damaged|Loose cover','sprinkler','Plumbing'],
  ['camera','Security camera','No feed|Blurry|Loose mount','cctv|camera','Electrical'],
  ['wall','Wall','Crack|Peeling paint|Water stain','wall paint|wallpaper|dingding|paint'],
  ['ceiling','Ceiling','Leaking|Water stain|Damaged panel','roof|kisame'],
  ['tiles','Floor tiles','Cracked|Loose|Uneven','tile|floor|flooring|tiles|sahig|carpet']
 ]
}
export const groupsList=Object.keys(groups)
export const inventory=Object.entries(groups).flatMap(([group,items])=>items.map(([id,name,list,aliases,category='General'])=>({id,name,issues:list.split('|'),aliases:aliases.split('|'),category,group})))
export type EquipmentItem = typeof inventory[number]
export const unknown:EquipmentItem={id:'tools',group:'Other',name:'Other equipment',issues:[],aliases:[],category:'General'}
export const byId:Record<string,EquipmentItem>=Object.fromEntries([...inventory,unknown].map(e=>[e.id,e]))
export const common=['air','lock','shower','toilet','lamp','tv','router','outlet','tap','heater','bed','fridge'].map(k=>byId[k])
export const clean=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const terms=inventory.flatMap(e=>[e.name,...e.aliases].map(word=>[clean(word),e.id])).sort((a,b)=>b[0].length-a[0].length)
export function detect(text:string){
 const value=' '+clean(text)+' '
 return terms.find(([word])=>value.includes(' '+word+' '))?.[1]
}
export const describe=(item:EquipmentItem,symptom:string)=>(item.id==='air'?'AC':item.name)+' '+symptom.charAt(0).toLowerCase()+symptom.slice(1)


const fallback: Record<string,string> = {Plumbing:'tap',Electrical:'outlet','Air conditioning':'air',Lighting:'lamp',Access:'lock'}
export function equipmentKey(issue: string, category?: string|null, equipment?:string|null){
  if(equipment&&Object.hasOwn(byId,equipment))return equipment
  return detect(issue) || (category && Object.hasOwn(fallback,category) ? fallback[category] : 'tools')
}
