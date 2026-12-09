const patterns = [
  {id:"confirm",name:"Approve room change",family:"Confirmation",scope:"Staff",icon:"shield",summary:"A short decision with the consequence visible before approval.",points:["Keep the request and outcome in one glance.","Use a compact panel and one clear primary verb.","Return focus to the action that opened it."]},
  {id:"form",name:"Record refund payout",family:"Form",scope:"Accounting",icon:"receipt",summary:"A payment form with the amount, method, and cash-drawer rule in view.",points:["Put the money and method first.","Explain the drawer constraint beside the field.","Keep validation close to the action."]},
  {id:"select",name:"Assign a room",family:"Selection",scope:"Front Desk",icon:"bed",summary:"Choose one eligible room with its readiness and type beside it.",points:["Make options easy to compare without opening a second dialog.","Keep the selected state obvious.","Only show rooms eligible for this booking in a live version."]},
  {id:"detail",name:"Room 408",family:"Detail",scope:"Staff",icon:"bed",summary:"A wide record view with tabs and a stable action area.",points:["Separate overview, stays, and activity.","Keep status and identity visible in the header area.","Let the body scroll while actions remain reachable."]},
  {id:"wizard",name:"Check in Melissa Tan",family:"Multi-step",scope:"Front Desk",icon:"calendar",summary:"A guided check-in that makes progress and prerequisites visible.",points:["Show only the current task and the next decision.","Use Back without losing entered state.","Review the outcome before the final action."]},
  {id:"danger",name:"Cancel reservation",family:"Destructive",scope:"Guest",icon:"shield",summary:"A final review of the effect of cancellation before committing.",points:["Use a distinct danger action without tinting the whole dialog.","State the effect in plain language.","Require a deliberate final action after the review."]},
  {id:"receipt",name:"Payment details",family:"Receipt",scope:"Staff",icon:"receipt",summary:"The existing paper and forest receipt character within the shared frame.",points:["Preserve the receipt's separate visual identity.","Keep amount and purpose easy to scan.","Make proof and review actions available only in the right context."]},
  {id:"account",name:"Account & notifications",family:"Utility",scope:"All roles",icon:"user",summary:"Compact profile and notification views that use the same closure and focus rules.",points:["Keep utility dialogs narrow and quick to leave.","Give account and notification content a clear hierarchy.","Share header, close, and keyboard behavior."]},
  {id:"guest",name:"Request a stay change",family:"Guest form",scope:"Guest",icon:"calendar",summary:"A guest-facing form using HAVEN's ink header, white panel and clear review copy.",points:["Keep the public and guest identity connected to HAVEN.","Explain that a request is reviewed before it is applied.","Use the same labels, validation, and mobile action pattern."]},
  {id:"profile",name:"Update guest profile",family:"Account form",scope:"Guest",icon:"user",summary:"A profile form with paired fields, a clear account identity card, and actions that stay in view.",points:["Keep every paired field level and readable.","Use the same ink action palette as other guest modals.","Keep account security separate from profile saving."]},
  {id:"transport",name:"Request transportation",family:"Guest form",scope:"Guest",icon:"calendar",summary:"Service, stay window, pickup details, and submission stay in one reviewable form.",points:["Make the selected service obvious.","Align dates, times, and passenger fields.","Keep the submit action available while the form scrolls."]},
  {id:"housekeeping",name:"Complete room checklist",family:"Operational",scope:"Housekeeping",icon:"check",summary:"A compact operational checklist with a deliberate completion action.",points:["Show the room and task before completion.","Keep check states visible without using status color as decoration.","Prevent completion until required checks are marked."]},
  {id:"workorder",name:"Resolve maintenance work order",family:"Operational form",scope:"Maintenance",icon:"shield",summary:"A repair review that keeps diagnosis, parts, and serviceability in one focused form.",points:["Show the room impact before changing work state.","Pair technical details with their labels and hints.","Keep the resolution action visible below long notes."]},
  {id:"dispatch",name:"Dispatch a reclean",family:"Operational",scope:"Front Desk",icon:"bed",summary:"A short confirmation that states the room and the housekeeping effect.",points:["Keep the reason and destination team visible.","Put the final action in one stable footer.","Return to the room board after dismissal."]},
  {id:"payment",name:"Collect payment",family:"Finance form",scope:"Accounting",icon:"receipt",summary:"Amount and method remain level, with a clear ledger note and a stable payment action.",points:["Keep amount and method adjacent.","Use the system ink for the primary action and red only for danger.","Show the financial effect before recording."]},
  {id:"reconcile",name:"Reconcile cash shift",family:"Finance form",scope:"Accounting",icon:"receipt",summary:"The variance is framed as a neutral fact while notes and the final record action stay clear.",points:["Show the recorded difference without inventing a correction.","Keep notes aligned with the review facts.","Make the final action reachable on long records."]},
  {id:"extend",name:"Extend a stay",family:"Reservation form",scope:"Manager",icon:"calendar",summary:"A date change proposal shows the current stay and requested outcome before submission.",points:["Pair current and requested dates on one aligned grid.","Keep rate and approval notes in a visible inset.","Use a stable footer for the decision."]},
  {id:"roster",name:"Manage physical room",family:"Catalog form",scope:"Manager",icon:"bed",summary:"Room identity and operational status use the same aligned controls and neutral inset grammar.",points:["Keep room number, type, and wing easy to compare.","Separate the current room fact from editable values.","Reserve status color for true status."]},
  {id:"admin",name:"Edit location content",family:"Content form",scope:"Admin",icon:"calendar",summary:"A long content editor with grouped sections, level controls, and a footer that remains available.",points:["Use section insets to organize a long form.","Keep fields readable in both staff themes.","Keep Save and Cancel outside the scrolling body."]},
  {id:"system",name:"Review pending migrations",family:"System detail",scope:"Admin",icon:"receipt",summary:"A read-only system list with a copy action and unambiguous operational status.",points:["Keep system status distinct from a proposed action.","Make long filenames wrap without breaking the modal.","Place copy and close controls in the footer."]},
  {id:"owner",name:"Inspect audit event",family:"Evidence detail",scope:"Owner",icon:"shield",summary:"Read-only governance evidence uses clear labels and neutral fact boxes.",points:["Preserve exact record values.","Align long IDs and timestamps without truncating evidence.","Keep the close action visible while evidence scrolls."]},
  {id:"qr",name:"Scan a room or check-in code",family:"Utility",scope:"Front Desk",icon:"shield",summary:"Camera and manual entry share one focused utility modal without changing the primary dialog frame.",points:["Offer a manual fallback when camera access is unavailable.","Separate the scan result from entry controls.","Keep the next action specific to the resolved code."]}
];

const patternRoles = {
  confirm:["Front Desk","Manager","Admin","Accounting","Owner"], form:["Accounting"], select:["Front Desk"], detail:["Guest","Front Desk","Accounting","Manager"], wizard:["Front Desk"],
  danger:["Guest"], receipt:["Guest","Accounting"], account:["Guest","Front Desk","Housekeeping","Maintenance","Accounting","Manager","Admin","Owner"],
  guest:["Guest"], profile:["Guest"], transport:["Guest"], housekeeping:["Housekeeping"], workorder:["Maintenance"], dispatch:["Front Desk","Housekeeping"], payment:["Accounting","Front Desk"],
  reconcile:["Accounting"], extend:["Manager"], roster:["Manager","Admin"], admin:["Manager","Admin"], system:["Admin"], owner:["Owner"], qr:["Front Desk","Housekeeping","Maintenance"]
};
const roles = ["All accounts","Guest","Front Desk","Housekeeping","Maintenance","Accounting","Manager","Admin","Owner"];
const roleInitials = {"All accounts":"HV",Guest:"GU","Front Desk":"FD",Housekeeping:"HK",Maintenance:"MT",Accounting:"AC",Manager:"MG",Admin:"AD",Owner:"OW"};
const coverage = [
  {role:"Guest",flows:[["Reservation cancellation","danger"],["Stay change request","guest"],["Guest request","guest"],["Transportation request","transport"],["Guest profile","profile"],["Account security","account"],["Notification history","account"],["Receipt and refund detail","receipt"],["Room details and photos","detail"]]},
  {role:"Front Desk",flows:[["Room board actions","select"],["Arrival assignment","select"],["Check-in review","wizard"],["Walk-in booking","wizard"],["Dispatch reclean","dispatch"],["QR scanner","qr"],["Reservation detail","detail"],["Collect payment","payment"]]},
  {role:"Housekeeping",flows:[["Room task checklist","housekeeping"],["Room and task action confirmation","dispatch"],["QR room placard","qr"],["Account and notifications","account"]]},
  {role:"Maintenance",flows:[["Work order diagnosis","workorder"],["Progress and parts update","workorder"],["Resolve work order","workorder"],["Close technical task","workorder"],["Preventive asset service","workorder"],["QR room placard","qr"],["Account and notifications","account"]]},
  {role:"Accounting",flows:[["Refund payout","form"],["Collect payment","payment"],["Cash count review","reconcile"],["Cash reconciliation","reconcile"],["Cash shift detail","detail"],["Deposit verification","confirm"],["Payment detail receipt","receipt"]]},
  {role:"Manager",flows:[["Extend stay","extend"],["Room dossier","detail"],["Physical room editor","roster"],["Room type and rate plans","roster"],["Request and transfer catalogs","roster"],["Predictive rate review","detail"],["Staff duty detail","detail"],["Handover note","admin"]]},
  {role:"Admin",flows:[["Location content editor","admin"],["Pending migrations","system"],["Identity selfie proof","system"],["User and policy confirmation","confirm"],["Catalog maintenance","roster"],["Settings","account"]]},
  {role:"Owner",flows:[["Audit event evidence","owner"],["Security event evidence","owner"],["Governance approvals","confirm"],["Read-only record detail","owner"],["Account and notifications","account"]]}
];

const icon = name => `<svg aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
const patternList = document.querySelector("#pattern-list");
const modalRoot = document.querySelector("#modal-root");
let selected = "form";
let selectedRole = "All accounts";
let staffTheme = "dark";
let open = null;
let lastFocus = null;
let step = 0;
let activeTab = "overview";
let room = "408";
let toastTimer;
let error = "";
let wizardChecks = { id: false, present: false };

function renderList() {
  const visible = patterns.filter(p => selectedRole === "All accounts" || patternRoles[p.id].includes(selectedRole));
  patternList.innerHTML = visible.map(p => `<button type="button" class="pattern" data-select="${p.id}" aria-current="${p.id === selected}"><span class="pattern-icon">${icon(p.icon)}</span><span><strong>${p.name}</strong><small>${p.family} · ${p.scope}</small></span><svg class="pattern-arrow" aria-hidden="true"><use href="#icon-arrow"></use></svg></button>`).join("");
  document.querySelector("#pattern-count").textContent = `${visible.length} previews`;
}

function renderRoles() {
  document.querySelector("#role-filters").innerHTML = roles.map(role => `<button type="button" class="role-filter${selectedRole === role ? " active" : ""}" data-role="${role}" aria-pressed="${selectedRole === role}">${role}</button>`).join("");
  const role = selectedRole;
  const nav = {
    Guest:["Overview","My reservations","Requests","Payments","Profile"],
    "Front Desk":["Overview","Bookings","Room board","Guests","Billing"],
    Housekeeping:["Overview","Room tasks","Room board","Handover","Notifications"],
    Maintenance:["Overview","Work orders","Assets","Room status","Handover"],
    Accounting:["Overview","Cash & shifts","Payments","Refunds","Reports"],
    Manager:["Overview","Reservations","Rooms","Staff duty","Reports"],
    Admin:["Overview","Users","Hotel content","Settings","System health"],
    Owner:["Overview","Audit","Security","Approvals","Reports"]
  }[role] || ["Overview","Bookings","Guests","Billing","Notifications"];
  const navIcons = ["bed","calendar","user","receipt","bell"];
  document.querySelector("#role-nav").innerHTML = `<span class="nav-caption">${role === "Guest" ? "GUEST PORTAL" : "WORKSPACE"}</span>${nav.map((item,index) => `<span class="nav-item${index === 1 ? " current" : ""}">${icon(navIcons[index])} ${item}</span>`).join("")}`;
  document.querySelector("#role-location").innerHTML = `${role} <span>/</span> Interface patterns`;
  document.querySelector("#role-avatar").textContent = roleInitials[role];
  document.body.dataset.context = role === "Guest" ? "guest" : "staff";
  syncTheme();
}

function syncTheme() {
  const theme = selectedRole === "Guest" ? "light" : staffTheme;
  document.body.dataset.theme = theme;
  document.querySelectorAll(".theme-button").forEach(item => { const active = item.id === `theme-${theme}`; item.classList.toggle("active", active); item.setAttribute("aria-pressed", String(active)); });
}

function renderCoverage() {
  document.querySelector("#coverage-map").innerHTML = coverage.map(group => `<article class="coverage-role"><h3>${group.role}</h3><p>${group.flows.length} live flows mapped to the previews</p><div>${group.flows.map(([name,preview]) => `<button type="button" data-preview="${preview}" data-role="${group.role}">${name}${icon("arrow")}</button>`).join("")}</div></article>`).join("");
}

function setRole(role) {
  selectedRole = role;
  if (role !== "All accounts" && !patternRoles[selected].includes(role)) selected = patterns.find(p => patternRoles[p.id].includes(role)).id;
  renderRoles();
  renderList();
  renderInspector();
}

function renderInspector() {
  const p = patterns.find(item => item.id === selected);
  document.querySelector("#inspector-tag").textContent = `${p.family.toUpperCase()} · ${p.scope.toUpperCase()}`;
  document.querySelector("#inspector-title").textContent = p.name;
  document.querySelector("#inspector-description").textContent = p.summary;
  document.querySelector("#inspector-points").innerHTML = p.points.map(point => `<li>${point}</li>`).join("");
}

function setSelected(id) {
  selected = id;
  renderList();
  renderInspector();
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add("show");
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3400);
}

function field(label, control, help = "") {
  return `<label class="field"><span>${label}</span>${control}${help ? `<small>${help}</small>` : ""}</label>`;
}

function bodyFor(id) {
  if (id === "confirm") return `<div class="context-strip"><strong>Reservation BK-10487</strong><span class="badge warning">Review needed</span></div><p>Melissa Tan requested a move from Deluxe King to Superior Queen for 29 Nov – 2 Dec. Approving this change updates the assigned room type for the stay.</p><div class="decision-summary"><div><span>Current room type</span><strong>Deluxe King</strong></div><div><span>Requested room type</span><strong>Superior Queen</strong></div></div><div class="callout"><strong>Before approving</strong>Confirm availability and any rate difference in the live reservation record.</div>`;
  if (id === "form") return `<div class="context-strip"><strong>Refund RF-2084</strong><span class="badge warning">Ready to record</span></div><div class="decision-summary"><div><span>Eligible payout</span><strong>₱2,450.00</strong></div><div><span>Basis</span><strong>Within policy</strong></div></div>${error ? `<div class="error-message" role="alert">${error}</div>` : ""}<form id="payout-form" novalidate><div class="field-grid">${field("Payout amount (PHP)",'<input name="amount" type="number" min="0.01" max="2450" step="0.01" value="2450" required>')}${field("Payout method",'<select name="method" required><option value="">Select a method</option><option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="gcash">GCash</option></select>')}</div>${field("Transaction reference",'<input name="reference" maxlength="120" placeholder="Reference shown on the payout record">',"Required for non-cash payouts.")}<div class="callout"><strong>Cash payout rule</strong>Cash requires the selected open drawer and sufficient recorded cash. The live app verifies this before saving.</div></form>`;
  if (id === "select") return `<p>Only rooms that match the reservation and are ready for arrival should appear here in the live workflow.</p><div class="option-list">${[["408","Deluxe King · 4th floor","Ready"],["412","Deluxe King · 4th floor","Ready"],["516","Deluxe King · 5th floor","Ready"]].map(item => `<button type="button" class="option" data-room="${item[0]}" aria-pressed="${room === item[0]}"><span class="radio"></span><span><strong>Room ${item[0]}</strong><small>${item[1]}</small></span><span class="badge" style="margin-left:auto">${item[2]}</span></button>`).join("")}</div>`;
  if (id === "detail") return `<div class="context-strip"><strong>Deluxe King · Floor 4</strong><span class="badge">Ready for arrival</span></div><div class="tabs" role="tablist" aria-label="Room details">${["overview","stays","activity"].map(tab => `<button type="button" role="tab" data-tab="${tab}" aria-selected="${activeTab === tab}" tabindex="${activeTab === tab ? 0 : -1}">${tab[0].toUpperCase()+tab.slice(1)}</button>`).join("")}</div>${activeTab === "overview" ? `<div class="detail-grid"><div><small>Room condition</small><strong>Available</strong></div><div><small>Housekeeping</small><strong>Clean</strong></div><div><small>Next arrival</small><strong>Today, 3:00 PM</strong></div></div><div class="timeline"><div><span><strong>Arrival prepared</strong><small>Final readiness check completed · 11:20 AM</small></span></div><div><span><strong>Housekeeping complete</strong><small>Room marked clean · 10:54 AM</small></span></div></div>` : activeTab === "stays" ? `<div class="detail-grid"><div><small>Incoming guest</small><strong>Melissa Tan</strong></div><div><small>Stay</small><strong>29 Nov – 2 Dec</strong></div><div><small>Booking</small><strong>BK-10487</strong></div></div><p style="margin-top:18px">Stay details are illustrative in this preview. The live room dossier reads the current reservation.</p>` : `<div class="timeline"><div><span><strong>Room marked ready</strong><small>Housekeeping · 11:20 AM</small></span></div><div><span><strong>Service completed</strong><small>Housekeeping · 10:54 AM</small></span></div><div><span><strong>Previous guest checked out</strong><small>Front Desk · 9:42 AM</small></span></div></div>`}`;
  if (id === "wizard") return `<div class="steps">${["Identity","Payment","Room","Review"].map((label,index) => `<span class="step ${index === step ? "active" : index < step ? "done" : ""}">${label}</span>`).join("")}</div><div class="step-content">${step === 0 ? `<h3>Verify the guest</h3><p>Compare the guest's ID with the reservation before proceeding.</p><div class="check-row"><input type="checkbox" id="id-verified" ${wizardChecks.id ? "checked" : ""}><label for="id-verified"><strong>Valid ID reviewed</strong><small>The identity check is performed by Front Desk.</small></label></div><div class="check-row"><input type="checkbox" id="guest-present" ${wizardChecks.present ? "checked" : ""}><label for="guest-present"><strong>Guest present at the desk</strong><small>Confirm the arriving party before room assignment.</small></label></div>` : step === 1 ? `<h3>Review payment</h3><p>Confirm the reservation's financial state in the live record.</p><div class="decision-summary"><div><span>Deposit</span><strong>Recorded</strong></div><div><span>Balance</span><strong>₱0.00</strong></div></div><div class="callout">This sample does not verify a payment. The real workflow rechecks the current ledger.</div>` : step === 2 ? `<h3>Assign a ready room</h3><p>Choose an eligible room before check-in.</p><div class="option-list">${["408","412"].map(number => `<button type="button" class="option" data-room="${number}" aria-pressed="${room === number}"><span class="radio"></span><span><strong>Room ${number}</strong><small>Deluxe King · Ready</small></span></button>`).join("")}</div>` : `<h3>Review check-in</h3><p>Confirm the guest, booking, and room before completing the live check-in.</p><div class="detail-grid"><div><small>Guest</small><strong>Melissa Tan</strong></div><div><small>Booking</small><strong>BK-10487</strong></div><div><small>Room</small><strong>${room}</strong></div></div>`}</div>${error ? `<div class="error-message" role="alert" style="margin-top:17px">${error}</div>` : ""}`;
  if (id === "danger") return `<div class="danger-note"><span>!</span><span><strong>This action ends the reservation.</strong><br>The room will be released after the live cancellation is processed.</span></div><div class="decision-summary"><div><span>Reservation</span><strong>BK-10489</strong></div><div><span>Stay</span><strong>29 – 30 Nov</strong></div></div><p>Review any deposit and refund outcome in the live reservation before cancelling. The final button should state the exact action.</p>`;
  if (id === "receipt") return `<div class="receipt-title"><span><strong>HAVEN Hotel &amp; Residences</strong><br><span class="subtle" style="font-size:11px">Payment record · illustrative</span></span><span class="badge">Paid</span></div><div class="receipt-rows"><div><span>Purpose</span><strong>Reservation deposit</strong></div><div><span>Guest</span><strong>Melissa Tan</strong></div><div><span>Booking</span><strong>BK-10487</strong></div><div><span>Method</span><strong>Card</strong></div><div><span>Recorded</span><strong>29 Nov 2026 · 10:14 AM</strong></div></div><div class="receipt-total"><span>Total paid</span><strong>₱3,200.00</strong></div>`;
  if (id === "account") return `<div class="tabs" role="tablist" aria-label="Utility views"><button type="button" role="tab" data-tab="overview" aria-selected="${activeTab === "overview"}" tabindex="${activeTab === "overview" ? 0 : -1}">Account</button><button type="button" role="tab" data-tab="activity" aria-selected="${activeTab === "activity"}" tabindex="${activeTab === "activity" ? 0 : -1}">Notifications</button></div>${activeTab === "overview" ? `<div class="profile-hero"><span class="avatar">${roleInitials[selectedRole]}</span><span><strong>${selectedRole === "All accounts" ? "Shared" : selectedRole} account</strong><small>Sample identity · ${selectedRole === "Guest" ? "guest portal" : "staff workspace"}</small></span></div><div class="notice-list"><div><strong>Profile and preferences</strong><small>Manage visible account details and theme.</small></div><div><strong>Security</strong><small>Password and active sessions live in the account settings flow.</small></div></div>` : `<div class="notice-list"><div><span class="badge info">Info</span><strong>Notification history</strong><small>Recent updates for this account appear here.</small></div><div><span class="badge warning">Attention</span><strong>Review needed</strong><small>Role-specific work remains in the appropriate queue.</small></div><div><span class="badge">Done</span><strong>Task completed</strong><small>A completed action was recorded in the relevant module.</small></div></div>`}`;
  if (id === "profile") return `<div class="profile-hero"><span class="avatar">GU</span><span><strong>Guest account</strong><small>Illustrative profile · verified contact</small></span></div><form id="sample-form" class="sample-form"><div class="field-grid">${field("Full name",'<input name="name" value="Melissa Tan" required>')}${field("Email",'<input name="email" type="email" value="melissa@example.com" disabled>')}${field("Mobile number",'<input name="mobile" type="tel" placeholder="+63 900 000 0000">')}${field("Nationality",'<input name="nationality" placeholder="Country of citizenship">')}</div>${field("Home / billing address",'<textarea name="address" placeholder="Street, city, province, country"></textarea>')}</form>`;
  if (id === "transport") return `<div class="context-strip"><strong>BK-10487 · Deluxe King</strong><span class="badge info">Upcoming</span></div><form id="sample-form" class="sample-form">${field("Service type",'<select name="service" required><option value="pickup">Airport pickup</option><option value="dropoff">Hotel drop-off</option><option value="roundtrip">Round trip</option></select>')}<div class="callout"><strong>Available ride window</strong>29 Nov – 2 Dec. The hotel confirms the driver and schedule after review.</div><div class="field-grid">${field("Pickup date",'<input name="date" type="date" required>')}${field("Pickup time",'<input name="time" type="time" required>')}${field("Passengers",'<input name="passengers" type="number" min="1" max="20" value="2" required>')}${field("Pickup location",'<input name="pickup" placeholder="Terminal or address" required>')}</div>${field("Special instructions",'<textarea name="notes" placeholder="Flight, luggage, or access details"></textarea>')}</form>`;
  if (id === "housekeeping") return `<div class="context-strip"><strong>Room 408 · Turnover</strong><span class="badge warning">Needs review</span></div><p>Confirm the room is ready before marking the task complete. Required checks stay visible while the list scrolls.</p><div class="sample-checklist"><label class="check-row"><input type="checkbox" class="sample-check"><span><strong>Room inspected</strong><small>Bed, bath, and amenities match the task.</small></span></label><label class="check-row"><input type="checkbox" class="sample-check"><span><strong>Supplies replenished</strong><small>Required inventory is present.</small></span></label><label class="check-row"><input type="checkbox" class="sample-check"><span><strong>Final condition recorded</strong><small>Any exception is sent to the responsible team.</small></span></label></div>`;
  if (id === "workorder") return `<div class="context-strip"><strong>Work order WO-2084 · Room 408</strong><span class="badge warning">In progress</span></div><div class="decision-summary"><div><span>Reported issue</span><strong>Air-conditioning</strong></div><div><span>Room impact</span><strong>Serviceability blocked</strong></div></div><form id="sample-form" class="sample-form"><div class="field-grid">${field("Resolution status",'<select name="status" required><option value="resolved">Resolved</option><option value="waiting">Waiting for parts</option><option value="deferred">Deferred</option></select>')}${field("Parts status",'<select name="parts"><option>All parts available</option><option>Parts ordered</option><option>No parts required</option></select>')}</div>${field("Diagnosis and work completed",'<textarea name="diagnosis" minlength="3" required placeholder="Record the technical finding and repair"></textarea>')}<div class="callout"><strong>Room readiness remains separate</strong>Maintenance restores serviceability; Housekeeping still owns the final room-ready check.</div></form>`;
  if (id === "dispatch") return `<div class="context-strip"><strong>Room 408</strong><span class="badge warning">Reclean requested</span></div><div class="decision-summary"><div><span>Current state</span><strong>Needs attention</strong></div><div><span>Assigned team</span><strong>Housekeeping</strong></div></div><p>Dispatching creates an urgent housekeeping task. The turnover queue owns completion and Front Desk can follow its status.</p>`;
  if (id === "payment") return `<div class="context-strip"><strong>BK-10487 · Melissa Tan</strong><span class="badge info">Balance due</span></div><div class="decision-summary"><div><span>Folio balance</span><strong>₱3,200.00</strong></div><div><span>Shared drawer</span><strong>Open</strong></div></div><form id="sample-form" class="sample-form"><div class="field-grid">${field("Amount (PHP)",'<input name="amount" type="number" min="0.01" step="0.01" value="3200" required>')}${field("Payment method",'<select name="method" required><option value="cash">Cash</option><option value="card">Card</option><option value="gcash">GCash</option></select>')}</div>${field("Transaction reference",'<input name="reference" placeholder="Required for electronic payments">')}<div class="callout"><strong>Before recording</strong>The live flow verifies the drawer or electronic reference and saves the folio and receipt together.</div></form>`;
  if (id === "reconcile") return `<div class="context-strip"><strong>Shift #CS-2084</strong><span class="badge warning">Review variance</span></div><div class="decision-summary"><div><span>Expected cash</span><strong>₱18,750.00</strong></div><div><span>Counted cash</span><strong>₱18,700.00</strong></div></div><div class="callout"><strong>Recorded difference · ₱50.00</strong>Reconciliation records the review. It does not rewrite payments or the original cash count.</div><form id="sample-form" class="sample-form">${field("Reconciliation notes",'<textarea name="notes" minlength="3" required placeholder="Record what was reviewed"></textarea>')}</form>`;
  if (id === "extend") return `<div class="context-strip"><strong>BK-10487 · Melissa Tan</strong><span class="badge info">Checked in</span></div><div class="decision-summary"><div><span>Current check-out</span><strong>2 Dec 2026</strong></div><div><span>Room</span><strong>Deluxe King</strong></div></div><form id="sample-form" class="sample-form"><div class="field-grid">${field("Requested check-out",'<input name="checkout" type="date" required>')}${field("Room type",'<select name="room"><option>Keep Deluxe King</option><option>Superior Queen</option></select>')}</div>${field("Reason for extension",'<textarea name="reason" required placeholder="Why the extra night is needed"></textarea>')}<div class="callout"><strong>Review before saving</strong>Availability, nightly rate, and approvals must be confirmed in the live reservation.</div></form>`;
  if (id === "roster") return `<div class="context-strip"><strong>Physical room · 408</strong><span class="badge">Ready</span></div><div class="decision-summary"><div><span>Current type</span><strong>Deluxe King</strong></div><div><span>Floor</span><strong>4</strong></div></div><form id="sample-form" class="sample-form"><div class="field-grid">${field("Room number",'<input name="number" value="408" required>')}${field("Room type",'<select name="type"><option>Deluxe King</option><option>Superior Queen</option></select>')}${field("Wing",'<input name="wing" value="Garden">')}${field("Floor",'<input name="floor" type="number" value="4" min="0">')}</div>${field("Operational note",'<textarea name="note" placeholder="Optional room note"></textarea>')}</form>`;
  if (id === "admin") return `<div class="context-strip"><strong>Hotel location · content draft</strong><span class="badge warning">Draft</span></div><form id="sample-form" class="sample-form"><fieldset class="sample-section"><legend>Content details</legend><div class="field-grid">${field("Display name",'<input name="name" value="HAVEN Hotel & Residences" required>')}${field("Publication status",'<select name="status"><option>Draft</option><option>Published</option></select>')}</div>${field("Arrival notes",'<textarea name="notes" placeholder="Clear directions for guests"></textarea>')}</fieldset><fieldset class="sample-section"><legend>Map and verification</legend><div class="field-grid">${field("Latitude",'<input name="lat" type="number" step="any" placeholder="Verified coordinate">')}${field("Longitude",'<input name="lng" type="number" step="any" placeholder="Verified coordinate">')}${field("Verified on",'<input name="verified" type="date">')}${field("Source URL",'<input name="source" type="url" placeholder="https://…">')}</div></fieldset></form>`;
  if (id === "system") return `<div class="context-strip"><strong>Deployment ledger</strong><span class="badge warning">2 pending examples</span></div><p>This is an illustrative view of the administrative migration check. It does not read the live ledger.</p><div class="record-table" role="table" aria-label="Illustrative pending migrations"><div role="row"><b role="columnheader">Version</b><b role="columnheader">Migration file</b></div><div role="row"><span role="cell">Example A</span><span role="cell">room-policy-update.sql</span></div><div role="row"><span role="cell">Example B</span><span role="cell">notification-index.sql</span></div></div><div class="callout"><strong>Deployment command</strong><code>supabase db push</code> is shown for review only in this prototype.</div>`;
  if (id === "owner") return `<div class="context-strip"><strong>Governance record</strong><span class="badge info">Read only</span></div><div class="decision-summary"><div><span>Event</span><strong>Policy reviewed</strong></div><div><span>Actor</span><strong>Owner account</strong></div><div><span>Record time</span><strong>29 Nov 2026 · 10:14</strong></div><div><span>Entity</span><strong>Hotel policy</strong></div></div><div class="sample-section evidence"><h3>Before and after</h3><p>Illustrative evidence only. The live audit dialog keeps the exact recorded values and identifiers available without truncation.</p><div class="record-table"><div><b>Before</b><span>Prior published policy</span></div><div><b>After</b><span>Updated published policy</span></div></div></div>`;
  if (id === "qr") return `<div class="scan-stage"><span class="scan-mark">${icon("shield")}</span><strong>Camera preview</strong><small>Permission and camera availability are checked in the live scanner.</small></div><form id="sample-form" class="sample-form"><div class="field-grid">${field("Enter a code manually",'<input name="token" value="ROOM-408" required>')}${field("Code type",'<select name="type"><option>Room placard</option><option>Guest check-in</option></select>')}</div></form><div class="callout"><strong>After resolution</strong>The live scanner shows only actions permitted for the signed-in role.</div>`;
  return `<div class="context-strip"><strong>BK-10487 · Deluxe King</strong><span class="badge info">Upcoming</span></div><p>Send a request to change the dates or room type. The hotel will review availability and contact you; this preview makes no change.</p>${error ? `<div class="error-message" role="alert">${error}</div>` : ""}<form id="guest-form" novalidate><div class="field-grid">${field("New check-in",'<input name="checkin" type="date" required>')}${field("New check-out",'<input name="checkout" type="date" required>')}</div>${field("Room type",'<select name="roomtype"><option value="Deluxe King">Keep Deluxe King</option><option value="Superior Queen">Superior Queen</option></select>')}${field("Reason for request",'<textarea name="reason" required minlength="3" placeholder="Tell us what you need to change"></textarea>')}</form>`;
}

function footerFor(id) {
  const cancel = `<button type="button" class="button secondary" data-action="close">Cancel</button>`;
  if (id === "confirm") return `<span class="footer-note">No change until approved.</span>${cancel}<button type="button" class="button primary" data-action="complete">Approve change</button>`;
  if (id === "form") return `${cancel}<button type="button" class="button primary" data-action="submit-payout">Record payout</button>`;
  if (id === "select") return `${cancel}<button type="button" class="button primary" data-action="complete">Assign room ${room}</button>`;
  if (id === "detail") return `<span class="footer-note">Illustrative room dossier</span><button type="button" class="button secondary" data-action="close">Close</button><button type="button" class="button primary" data-action="complete">View reservation</button>`;
  if (id === "wizard") return `${step > 0 ? `<button type="button" class="button secondary back" data-action="back">Back</button>` : `<span class="footer-note">Step 1 of 4</span>`}${cancel}<button type="button" class="button primary" data-action="next">${step === 3 ? "Complete check-in" : "Continue"}</button>`;
  if (id === "danger") return `${cancel}<button type="button" class="button danger" data-action="complete">Cancel reservation</button>`;
  if (id === "receipt") return `<span class="footer-note">Recorded payment detail</span><button type="button" class="button secondary" data-action="close">Close</button>`;
  if (id === "account") return `<button type="button" class="button secondary" data-action="close">Close</button>`;
  if (["profile","transport","workorder","payment","reconcile","extend","roster","admin","qr"].includes(id)) return `${cancel}<button type="button" class="button primary" data-action="submit-sample">${({profile:"Save profile",transport:"Send ride request",workorder:"Review resolution",payment:"Record payment",reconcile:"Record reconciliation",extend:"Request extension",roster:"Save room",admin:"Save draft",qr:"Preview resolution"})[id]}</button>`;
  if (id === "housekeeping") return `${cancel}<button type="button" class="button primary" data-action="submit-checklist">Complete task</button>`;
  if (id === "dispatch") return `${cancel}<button type="button" class="button primary" data-action="complete">Dispatch reclean</button>`;
  if (id === "system") return `<span class="footer-note">Illustrative ledger</span><button type="button" class="button secondary" data-action="copy-sample">Copy command</button><button type="button" class="button primary" data-action="close">Close</button>`;
  if (id === "owner") return `<span class="footer-note">Illustrative evidence</span><button type="button" class="button secondary" data-action="close">Close</button>`;
  return `${cancel}<button type="button" class="button primary" data-action="submit-guest">Send request</button>`;
}

function renderModal(focusSelector) {
  if (!open) return;
  const p = patterns.find(item => item.id === open);
  const size = {confirm:"sm",form:"md",select:"md",detail:"xl",wizard:"lg",danger:"sm",receipt:"md",account:"sm",guest:"md",profile:"md",transport:"lg",housekeeping:"md",workorder:"md",dispatch:"sm",payment:"md",reconcile:"md",extend:"md",roster:"md",admin:"lg",system:"md",owner:"md",qr:"md"}[open];
  const descriptions = {confirm:"Review the request before approving.",form:"Accounting records a completed payout.",select:"Choose a room for this arrival.",detail:"Room status, stay and activity.",wizard:"Front Desk arrival · BK-10487",danger:"Review the effect before continuing.",receipt:"Reservation deposit · BK-10487",account:"Account and notification preview.",guest:"Ask the hotel to review a change."};
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close"></div><div class="modal-viewport"><section class="preview-modal size-${size} ${open === "receipt" ? "receipt" : open === "account" ? "account" : patternRoles[open].includes("Guest") ? "guest" : ""}" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-description" tabindex="-1"><header class="modal-heading"><div><h2 id="modal-title">${p.name}</h2><p id="modal-description">${descriptions[open] || p.summary}</p></div><button type="button" class="close" data-action="close" aria-label="Close dialog">${icon("close")}</button></header><div class="modal-body">${bodyFor(open)}</div><footer class="modal-footer">${footerFor(open)}</footer></section></div>`;
  const focusTarget = focusSelector && modalRoot.querySelector(focusSelector);
  (focusTarget || modalRoot.querySelector(".preview-modal")).focus();
}

function openModal(id) {
  lastFocus = document.activeElement;
  open = id;
  step = 0;
  activeTab = "overview";
  room = "408";
  error = "";
  wizardChecks = { id: false, present: false };
  document.body.classList.add("modal-open");
  renderModal();
}

function closeModal() {
  open = null;
  modalRoot.innerHTML = "";
  document.body.classList.remove("modal-open");
  if (lastFocus?.isConnected) lastFocus.focus();
}

function complete() {
  const label = patterns.find(p => p.id === open).name;
  closeModal();
  showToast(`${label}: preview only. No record was changed.`);
}

function showFormError(message, form) {
  modalRoot.querySelector(".error-message")?.remove();
  const alert = document.createElement("div");
  alert.className = "error-message";
  alert.setAttribute("role", "alert");
  alert.textContent = message;
  form.before(alert);
  form.querySelector("input, select, textarea")?.focus();
}

function handleAction(action) {
  if (action === "close") return closeModal();
  if (action === "complete") return complete();
  if (action === "copy-sample") {
    if (!navigator.clipboard?.writeText) return showToast("Clipboard is unavailable in this preview.");
    navigator.clipboard.writeText("supabase db push").then(() => showToast("Command copied. No deployment ran.")).catch(() => showToast("Clipboard is unavailable in this preview."));
    return;
  }
  if (action === "submit-checklist") {
    const checks = [...modalRoot.querySelectorAll(".sample-check")];
    if (checks.some(check => !check.checked)) return showFormError("Complete all three checks before marking this task done.", modalRoot.querySelector(".sample-checklist"));
    return complete();
  }
  if (action === "submit-sample") {
    const form = modalRoot.querySelector("#sample-form");
    if (!form?.checkValidity()) return showFormError("Complete the required fields before continuing.", form);
    return complete();
  }
  if (action === "back") { step = Math.max(0, step - 1); error = ""; return renderModal(); }
  if (action === "next") {
    if (step === 0 && (!wizardChecks.id || !wizardChecks.present)) { error = "Complete both identity checks before continuing."; return renderModal("#id-verified"); }
    if (step === 3) return complete();
    step += 1; error = ""; return renderModal();
  }
  if (action === "submit-payout") {
    const form = modalRoot.querySelector("#payout-form");
    const amount = Number(form.elements.amount.value);
    const method = form.elements.method.value;
    const reference = form.elements.reference.value.trim();
    if (!(amount > 0 && amount <= 2450) || !method || (method !== "cash" && reference.length < 2)) return showFormError("Enter an eligible amount, choose a method, and add a reference for non-cash payouts.", form);
    return complete();
  }
  if (action === "submit-guest") {
    const form = modalRoot.querySelector("#guest-form");
    const start = form.elements.checkin.value;
    const end = form.elements.checkout.value;
    if (!start || !end || end <= start || form.elements.reason.value.trim().length < 3) return showFormError("Enter valid stay dates and a reason of at least 3 characters.", form);
    return complete();
  }
}

patternList.addEventListener("click", event => { const button = event.target.closest("[data-select]"); if (button) setSelected(button.dataset.select); });
document.querySelector("#role-filters").addEventListener("click", event => { const button = event.target.closest("[data-role]"); if (button) setRole(button.dataset.role); });
document.querySelector("#coverage-map").addEventListener("click", event => { const button = event.target.closest("[data-preview]"); if (button) { setRole(button.dataset.role); setSelected(button.dataset.preview); openModal(button.dataset.preview); } });
document.querySelector("#open-selected").addEventListener("click", () => openModal(selected));
document.querySelectorAll(".theme-button").forEach(button => button.addEventListener("click", () => { staffTheme = button.id === "theme-light" ? "light" : "dark"; syncTheme(); }));
modalRoot.addEventListener("click", event => {
  const action = event.target.closest("[data-action]");
  if (action) return handleAction(action.dataset.action);
  const choice = event.target.closest("[data-room]");
  if (choice) { room = choice.dataset.room; return renderModal(`[data-room="${room}"]`); }
  const tab = event.target.closest("[data-tab]");
  if (tab) { activeTab = tab.dataset.tab; return renderModal(`[data-tab="${activeTab}"]`); }
});
modalRoot.addEventListener("change", event => {
  if (event.target.id === "id-verified") wizardChecks.id = event.target.checked;
  if (event.target.id === "guest-present") wizardChecks.present = event.target.checked;
});
modalRoot.addEventListener("submit", event => {
  event.preventDefault();
  if (event.target.id === "payout-form") handleAction("submit-payout");
  if (event.target.id === "guest-form") handleAction("submit-guest");
  if (event.target.id === "sample-form") handleAction("submit-sample");
});
document.addEventListener("keydown", event => {
  if (!open) return;
  if (event.key === "Escape") { event.preventDefault(); return closeModal(); }
  if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) && document.activeElement?.getAttribute("role") === "tab") {
    const tabs = [...modalRoot.querySelectorAll('[role="tab"]')];
    const index = tabs.indexOf(document.activeElement);
    if (index >= 0) {
      event.preventDefault();
      const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      activeTab = tabs[next].dataset.tab;
      renderModal(`[data-tab="${activeTab}"]`);
    }
    return;
  }
  if (event.key !== "Tab") return;
  const focusable = [...modalRoot.querySelectorAll(".preview-modal button:not([disabled]), .preview-modal input:not([disabled]), .preview-modal select:not([disabled]), .preview-modal textarea:not([disabled]")].filter(el => el.tabIndex !== -1);
  if (!focusable.length) return;
  const first = focusable[0], last = focusable.at(-1);
  if (event.shiftKey && (document.activeElement === first || document.activeElement.classList.contains("preview-modal"))) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});
renderList();
renderInspector();
renderRoles();
renderCoverage();
