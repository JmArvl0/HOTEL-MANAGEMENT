export function RoomDoor({selected,complete}:{selected:boolean;complete:boolean}) {
  return <svg width="32" height="35" viewBox="0 0 44 50" aria-hidden="true" className="or-door">
    <path fill="currentColor" opacity=".12" d="M5 47V7q0-3 3-3h22q3 0 3 3v40z"/>
    <path stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" d="M1 47h42M5 47V7q0-3 3-3h22q3 0 3 3v40M9 47V8h20v39"/>
    <path fill="currentColor" opacity={selected?'.32':'.1'} d="M10 46V9h18v37z"/>
    <path stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" d="M17 17h4m3 13h4m-1 0v3M37 13h5m-4 3h3"/>
    {!complete&&<path d="M37 22h5v9h-5z" fill="currentColor"/>}
  </svg>;
}

export function Skyline() {
  return <svg viewBox="0 0 170 92" aria-hidden="true" className="or-scene">
    <circle cx="134" cy="36" r="24" fill="#f2cb81"/>
    <path d="M3 84h163M10 36h24M4 41h19M40 22h18" stroke="#8fbcad" strokeWidth="1.2"/>
    <path d="M28 84V58h22V39h31v45M74 84V19h8v-6h23v6h8v65M113 84V52h24v32" stroke="#afd2c6" strokeWidth="1.6" fill="#104d46"/>
    <path d="M80 84V28h26v56" fill="#357266"/>
    {[0,1,2,3].map(row=>[0,1,2].map(col=><rect key={col} x={84+col*7} y={32+row*11} width="3.5" height="6" fill={(row+col)%3?'#f7da9c':'#133b38'}/>))}
    <path d="M54 47h4v6h-4zm8 0h4v6h-4zm0 10h4v6h-4zm-8 10h4v6h-4zm58 0h19v2h-19zm0-8h19v2h-19z" fill="#94c1af"/>
  </svg>;
}
