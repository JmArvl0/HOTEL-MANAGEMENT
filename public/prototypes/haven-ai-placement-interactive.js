/* Fictional, local-only prototype. Uses the generated placement map; no fetch or hotel write. */
(() => {
  "use strict";
  const placements = window.HAVEN_AI_PREVIEW_MODULES;
  const roles = {
    front_desk: ["Front Desk", "Bookings"], housekeeping: ["Housekeeping", "Housekeeping"],
    maintenance: ["Maintenance", "Maintenance"], accounting: ["Accounting", "Deposit Verification"],
    manager: ["Manager", "Approvals & Escalations"], owner: ["Owner", "Financial Overview"],
    admin: ["System Administrator", "System Health"],
  };
  // Each module has its own sample case. The account map adds role-specific purpose and scope.
  const examples = {
    "Admin Governance": ["Account review queue", "Review the unresolved governance change before accepting its effect on staff access.", "Open governance review", [["Open changes", "One awaiting Owner review"], ["Access effect", "Role assignment"]]],
    "Admin Reports": ["Governance summary", "Inspect the missing configuration line before sharing the administration report.", "Open report details", [["Configuration", "One incomplete section"], ["Report", "Draft"]]],
    "Approvals & Escalations": ["Exception EX-104", "Compare the policy and submitted evidence before deciding this exception.", "Open exception brief", [["Policy", "Manager review required"], ["Evidence", "Room status attached"]]],
    "Audit Logs": ["Recent configuration changes", "Review the clustered policy edits and their recorded outcomes.", "Inspect sanitized audit entries", [["Change group", "Policy settings"], ["Window", "This shift"]]],
    "Billing": ["Folio FO-2041", "Trace the remaining balance to the charge and payment entries before collection.", "Open folio details", [["Balance", "₱1,200 recorded"], ["Payment", "Deposit review pending"]]],
    "Bookings": ["Reservation HN-2041 · arrival today", "Resolve the room assignment and await Accounting's deposit review before check-in.", "Open room board", [["Room", "No eligible assignment yet"], ["Deposit", "Submitted · Accounting review pending"]]],
    "Cash & Shifts": ["Drawer SH-17 · closing review", "Recount the drawer variance and inspect the unmatched movement before closing.", "Open count comparison", [["Count variance", "₱500 recorded"], ["Movement", "One unmatched entry"]]],
    "Critical Policies": ["Proposed booking policy change", "Review the effect on existing reservations before saving this policy value.", "Open policy impact", [["Policy", "Booking cutoff"], ["Affected work", "Existing reservations"]]],
    "Dashboard": ["Today's operating priorities", "Review the unresolved arrival and service queues before assigning the next task.", "Open priority queue", [["Arrivals", "One needs room review"], ["Service", "Two open items"]]],
    "Departments": ["Department workload overview", "Review the department with unresolved work before changing staffing priorities.", "Open department summary", [["Queue", "Housekeeping carry-forward"], ["Owner", "Shift lead assigned"]]],
    "Deposit Verification": ["Deposit DV-2041", "Compare the submitted deposit evidence with the booking obligation before verification.", "Open payment evidence", [["Obligation", "₱2,000 recorded"], ["Evidence", "Submitted · not verified"]]],
    "Executive Operations": ["Cross-department outlook", "Review the room-readiness blocker that may affect arrivals today.", "Open operations summary", [["Arrival risk", "One room unready"], ["Handover", "Open for next shift"]]],
    "Executive Reports": ["Executive report draft", "Review the forecast basis and missing daily report section before using this narrative.", "Open report basis", [["Forecast", "Prediction · limited history"], ["Daily report", "One incomplete section"]]],
    "Financial Documents": ["Receipt request FD-92", "Confirm the payment is settled before issuing a receipt for this folio.", "Open payment status", [["Payment", "Submitted · not settled"], ["Document", "Not issued"]]],
    "Financial Overview": ["Current financial outlook", "Inspect the outstanding balance and its source before interpreting the revenue trend.", "Open balance breakdown", [["Collections", "Recorded in HAVEN"], ["Outstanding", "One balance needs review"]]],
    "Guest Management": ["Stay record GM-2041", "Review the visible service flag before the next guest interaction.", "Open permitted stay context", [["Stay", "Arrival today"], ["Service flag", "Follow-up requested"]]],
    "Guest Requests": ["Request batch GR-310", "Keep this mixed request batch with Front Desk for review; one item may require a charge.", "Open batch review", [["Items", "Extra pillow + late check-out"], ["Eligibility", "Mixed batch · staff review"]]],
    "HAVEN AI": ["General assistant", "Use this dedicated workspace for cross-module questions within Manager access.", "Open general assistant", [["Scope", "Manager-authorized modules"], ["Action", "Manual Ask"]]],
    "Hotel Operations": ["Hotel-day close", "Resolve the open handover blocker before marking the operating day ready.", "Open readiness checklist", [["Readiness", "One blocker recorded"], ["Handover", "Pending owner follow-up"]]],
    "Hotel Policies": ["Policy setting review", "Check dependent workflows before the new policy value is saved.", "Open policy dependencies", [["Setting", "Review proposed"], ["Dependency", "Booking workflow"]]],
    "Housekeeping": ["Room 208 · arrival 15:00", "Prioritize the pending inspection for Room 208 before the arrival window.", "Open room task", [["Cleaning", "Completed"], ["Inspection", "Pending"]]],
    "Inventory": ["Supply watch", "Check the recorded stock before treating the projected shortage as a reorder need.", "Open item history", [["On hand", "Low recorded stock"], ["Demand", "Prediction · limited history"]]],
    "Location & Places": ["Public location content", "Correct the missing distance basis before publishing this nearby-place entry.", "Open content editor", [["Place", "Draft entry"], ["Distance", "Basis missing"]]],
    "Lost & Found": ["Item LF-28 · claim review", "Complete the custody and claimant checks before any release decision.", "Open custody timeline", [["Custody", "Stored at Front Desk"], ["Claim", "Verification pending"]]],
    "Maintenance": ["Work order MT-18", "Investigate the repeat room fault and confirm serviceability before returning the room to use.", "Open work order", [["Room impact", "Blocked from service"], ["History", "Repeat issue recorded"]]],
    "Operational Handover": ["Next-shift handover", "Carry forward the unresolved item with its source and assigned owner.", "Open handover draft", [["Open item", "One needs follow-up"], ["Owner", "Assigned department"]]],
    "Owner Exceptions": ["Owner exception OE-12", "Compare the requested policy deviation with its business effect before deciding.", "Open exception evidence", [["Decision", "Owner review pending"], ["Impact", "Financial effect attached"]]],
    "Password reset audit": ["Recovery trend", "Inspect the failure-category spike without opening recovery links or tokens.", "Open sanitized counts", [["Failures", "Above usual range"], ["Sensitive data", "Not shown"]]],
    "Payment Settings": ["Payment destination review", "Check the incomplete payment route configuration before enabling it.", "Open settings review", [["Route", "Disabled"], ["Configuration", "One required field missing"]]],
    "Predictive Insights": ["Forecast explanation", "Review the observation count before using the predicted occupancy for planning.", "Open forecast basis", [["Known bookings", "Recorded fact"], ["Forecast", "Prediction · limited history"]]],
    "Reconciliation": ["Ledger difference RC-17", "Compare the unmatched ledger entry with its source document before reconciling.", "Open difference group", [["Difference", "₱500 recorded"], ["Source", "One document unmatched"]]],
    "Refunds": ["Refund RF-14", "Confirm the approved amount and payout preconditions before processing the refund.", "Open refund review", [["Approval", "Recorded"], ["Payout", "Not processed"]]],
    "Reports": ["Daily report draft", "Complete the missing report section before staff submission.", "Open daily report", [["Snapshot", "Generated"], ["Section", "One incomplete"]]],
    "Request Types": ["Request catalog routing", "Review the category with no department route before making it visible to guests.", "Open request type", [["Visibility", "Draft"], ["Routing", "Department missing"]]],
    "Roles & Permissions": ["Capability review", "Check the fixed role capability before changing an account assignment.", "Open capability catalogue", [["Capability", "Role-defined"], ["Access change", "Not applied"]]],
    "Room Configuration": ["Room setup review", "Correct the missing room configuration before it affects availability.", "Open room configuration", [["Room", "Draft setup"], ["Required field", "Missing"]]],
    "Room Management": ["Room 208 · upcoming arrival", "Keep this room unavailable until the pending inspection is recorded.", "Open room board", [["Cleaning", "Completed"], ["Inspection", "Pending"]]],
    "Room Types": ["Room type setup", "Complete the missing type details before activating the catalog entry.", "Open room type", [["Status", "Inactive"], ["Content", "Missing detail"]]],
    "Room Types & Photos": ["Room-type catalog review", "Complete the missing photo and review the forecast basis before proposing a rate.", "Open type details", [["Photo", "Missing"], ["Rate basis", "Prediction · review needed"]]],
    "Security Configuration": ["Session setting review", "Review the access effect before saving this session setting.", "Open setting details", [["Setting", "Proposed change"], ["Secret values", "Not shown"]]],
    "Security Events": ["Security event trend", "Review the event-category increase through the authorized investigation flow.", "Open safe event summary", [["Trend", "Above usual range"], ["Raw identities", "Not shown"]]],
    "Security events": ["Security event trend", "Review the event-category increase through the authorized investigation flow.", "Open safe event summary", [["Trend", "Above usual range"], ["Raw identities", "Not shown"]]],
    "Staff & Duty": ["Duty coverage", "Review the uneven task load before changing assignments.", "Open duty board", [["Workload", "One team above usual"], ["Assignments", "Manager controlled"]]],
    "System Audit": ["Governance changes", "Inspect the sanitized change pattern before opening the underlying audit entries.", "Open audit summary", [["Pattern", "Configuration edits"], ["Raw event data", "Restricted"]]],
    "System Health": ["Health check · migration ledger", "Investigate the failed migration-status probe before attempting a repair.", "Open health diagnostics", [["Probe", "Migration status failed"], ["Repair", "No action taken"]]],
    "Transactions": ["Payment TX-2041", "Trace the unmatched transaction to its source before marking the ledger reviewed.", "Open transaction trail", [["Status", "Unmatched"], ["Source", "Folio link missing"]]],
    "Transfer Vehicles": ["Fleet coverage", "Review the vehicle capacity conflict before changing availability.", "Open vehicle schedule", [["Demand", "Two overlapping trips"], ["Capacity", "One vehicle available"]]],
    "Transportation": ["Pickup TR-31", "Resolve the overlapping pickup window before confirming dispatch.", "Open trip schedule", [["Pickup", "Arrival window today"], ["Vehicle", "Schedule conflict"]]],
    "Users & Staff": ["Staff account setup", "Complete the missing account requirement before enabling access.", "Open account checklist", [["Account", "Pending setup"], ["Requirement", "One item missing"]]],
  };
  const overrides = {
    "accounting/Bookings": "Check the payment and refund status attached to this booking; leave check-in steps with Front Desk.",
    "front_desk/Deposit Verification": "Wait for Accounting's deposit review; use the recorded status to prepare the arrival.",
    "manager/Bookings": "Review this booking's room and payment blockers; route execution to Front Desk.",
    "manager/Guest Requests": "Review the aging request batch and confirm which department owns the next step.",
    "housekeeping/Guest Requests": "Check the approved, routed request and record the fulfillment step in Housekeeping.",
    "manager/Housekeeping": "Compare turnover load with arrivals before adjusting department priorities.",
    "front_desk/Housekeeping": "Follow the pending inspection that may delay this booked arrival.",
    "manager/Maintenance": "Review the repeat issue and service impact before coordinating the next department action.",
    "front_desk/Approvals & Escalations": "Collect the missing evidence before filing an exception for Manager review.",
    "housekeeping/Approvals & Escalations": "Attach the room-care evidence before requesting a Manager exception.",
    "maintenance/Approvals & Escalations": "Attach the work-order evidence before requesting a Manager exception.",
    "accounting/Approvals & Escalations": "Check the approved exception and financial evidence before any Accounting action.",
    "owner/Transportation": "Review transfer demand and exceptions at the executive summary level.",
    "admin/Roles & Permissions": "Check the fixed capability catalogue before assigning a role; no access is changed here.",
    "owner/Roles & Permissions": "Review the capability impact before a governance decision on access.",
  };
  // The expanded recommendation explains the sample evidence and gives two checks before action.
  const details = {
    "Admin Governance": ["An account change is waiting for Owner review and would affect a role assignment.", ["Compare the requested role with the fixed capability catalogue.", "Confirm the recorded review outcome before treating access as changed."]],
    "Admin Reports": ["The report is still a draft and one configuration section is incomplete.", ["Open the incomplete section and inspect its source entries.", "Confirm the report period and unresolved items before sharing."]],
    "Approvals & Escalations": ["The exception has room-status evidence, but its policy still requires a Manager decision.", ["Compare the normal rule with the submitted evidence.", "Check the authorized decision owner and any operational or financial impact."]],
    "Audit Logs": ["Several policy-setting edits occurred in this shift and need outcome review.", ["Inspect the sanitized change sequence and timestamps.", "Confirm which changes succeeded before investigating a pattern."]],
    "Billing": ["The folio shows a recorded balance while the attached deposit is still under review.", ["Match each charge and applied payment to the folio.", "Confirm the remaining balance before discussing collection."]],
    "Bookings": ["This sample arrival is due today; no eligible room is assigned and the deposit remains in Accounting review.", ["Confirm an eligible room through HAVEN availability.", "Refresh deposit status and complete the normal identity and QR checks before check-in."]],
    "Cash & Shifts": ["A recorded ₱500 variance remains and one drawer movement has no match.", ["Recount the physical cash against the saved count.", "Trace the unmatched movement before the human closes the shift."]],
    "Critical Policies": ["The proposed booking cutoff could affect reservations already recorded in HAVEN.", ["Compare the proposed value with current policy and affected bookings.", "Review the effective date and approval path before saving."]],
    "Dashboard": ["An arrival needs room review while two service items remain open.", ["Open the arrival blocker and identify its owner.", "Rank the service work by due time and assigned department."]],
    "Departments": ["Housekeeping has carry-forward work with a shift lead already assigned.", ["Inspect the unresolved queue and its age.", "Compare workload with upcoming arrivals before changing priorities."]],
    "Deposit Verification": ["The sample booking requires ₱2,000; evidence was submitted but no verification is recorded.", ["Compare permitted evidence and payment metadata with the booking obligation.", "Leave the verification decision with Accounting's guarded workflow."]],
    "Executive Operations": ["One unready room may affect an arrival, and the blocker is still in handover.", ["Trace the blocker to its department owner.", "Review the next-shift plan before treating capacity as ready."]],
    "Executive Reports": ["A forecast has limited history and the daily report is missing a section.", ["Read the forecast basis separately from recorded facts.", "Complete or flag the missing report section before using the narrative."]],
    "Financial Documents": ["The payment is submitted but not settled, and no receipt has been issued.", ["Open the payment source and confirm its authoritative settlement state.", "Issue a document only through the existing eligible folio workflow."]],
    "Financial Overview": ["Collections are recorded, but one outstanding balance needs source review.", ["Open the balance breakdown and identify its folio.", "Separate recorded revenue from any forecast or explanation."]],
    "Guest Management": ["The arriving stay has a visible service flag requesting follow-up.", ["Read only the permitted stay context and flag.", "Record the actual service outcome in the guest workflow."]],
    "Guest Requests": ["The batch contains an extra pillow and late check-out; the mixed eligibility requires staff review.", ["Check the active catalog, charge, timing, and stock for the whole batch.", "Route any uncertain item to Front Desk; do not treat the batch as auto-approved."]],
    "HAVEN AI": ["The Manager workspace supports cross-module questions within authorized scope.", ["Choose a hotel question within Manager access.", "Check any cited fact against its source before acting."]],
    "Hotel Operations": ["A readiness blocker and unfinished handover prevent a clean hotel-day close.", ["Open the blocker and confirm the responsible department.", "Review the handover owner before marking the day ready."]],
    "Hotel Policies": ["A proposed setting has a dependency in the booking workflow.", ["Compare the new value with the currently active policy.", "Review dependent bookings and the approval path before saving."]],
    "Housekeeping": ["Room 208 is cleaned but its inspection remains pending ahead of the 15:00 arrival.", ["Open the assigned room task and confirm its due time.", "Record the actual inspection result before marking the room ready."]],
    "Inventory": ["Recorded stock is low, while predicted demand has limited historical support.", ["Read the movement history and current on-hand count.", "Treat the forecast as a planning signal; confirm need before reordering."]],
    "Location & Places": ["The draft place entry has no recorded distance basis.", ["Confirm the source location and distance method.", "Correct the public content before publishing."]],
    "Lost & Found": ["The item is stored at Front Desk, but claimant verification is still pending.", ["Inspect the chain of custody and claim evidence.", "Leave ownership and release to the authorized staff workflow."]],
    "Maintenance": ["The room is blocked from service and a repeat fault is recorded.", ["Review severity, prior orders, and current room impact.", "Record investigation and serviceability checks before closing the order."]],
    "Operational Handover": ["One open item needs a next-shift owner and source-linked follow-up.", ["Check the original record and current status.", "Edit the suggested note, assign the owner, and submit it as staff."]],
    "Owner Exceptions": ["The proposed deviation is awaiting Owner review and has a financial effect.", ["Compare the normal policy with the submitted reason.", "Review the exact business impact before recording a decision."]],
    "Password reset audit": ["Recovery failures are above the usual range, but sensitive links and tokens are excluded.", ["Compare safe failure categories over the same time window.", "Use the authorized investigation path for any account-level follow-up."]],
    "Payment Settings": ["The payment route is disabled and one required configuration field is missing.", ["Review the route's completeness without exposing account secrets.", "Confirm the authorized review outcome before enabling it."]],
    "Predictive Insights": ["Known bookings are facts; the occupancy forecast is a prediction with limited history.", ["Check observation count and forecast quality.", "Use recorded bookings for current state and label forecast-based planning separately."]],
    "Reconciliation": ["A recorded ₱500 difference includes one unmatched source document.", ["Group the ledger entries behind the difference.", "Compare the source document before posting a reconciliation result."]],
    "Refunds": ["A refund approval is recorded, but payout has not been processed.", ["Confirm the approved amount and current policy.", "Verify payout preconditions before Accounting executes the refund."]],
    "Reports": ["The daily snapshot exists, but one report section is incomplete.", ["Open the missing section and verify its source.", "Have authorized staff complete and submit the report."]],
    "Request Types": ["The category is still a draft and has no department route.", ["Choose the correct department and confirm fulfillment capacity.", "Review visibility separately from any automatic-approval eligibility."]],
    "Roles & Permissions": ["Capabilities are fixed by role; the sample access change has not been applied.", ["Read the capability catalogue for the requested action.", "Use the authorized account workflow for any role assignment."]],
    "Room Configuration": ["The room setup is a draft with a required field missing.", ["Identify the missing field and check for conflicts.", "Save configuration only after the responsible administrator reviews it."]],
    "Room Management": ["Cleaning is complete, but inspection has not been recorded for an upcoming arrival.", ["Check authoritative availability and room holds.", "Keep the room unavailable until inspection and serviceability are confirmed."]],
    "Room Types": ["The type is inactive and has incomplete catalog content.", ["Complete the required type details.", "Review the effect on visible availability before activation."]],
    "Room Types & Photos": ["The room type lacks a photo and its rate basis uses a prediction requiring review.", ["Complete the catalog content and inspect the forecast basis.", "Keep any rate change as a proposal for an authorized decision."]],
    "Security Configuration": ["A session setting is proposed; secret values are deliberately absent from this view.", ["Review the effect on authentication and active sessions.", "Use the authorized settings workflow without sharing keys or tokens."]],
    "Security Events": ["The safe event summary shows a category above its usual range.", ["Compare category counts and timestamps.", "Leave account-level investigation to authorized security staff."]],
    "Security events": ["The safe event summary shows a category above its usual range.", ["Compare category counts and timestamps.", "Leave account-level investigation to authorized security staff."]],
    "Staff & Duty": ["One team carries more recorded work than usual, while assignments remain Manager controlled.", ["Compare duty load and upcoming service deadlines.", "Review a reassignment with the responsible Manager."]],
    "System Audit": ["Sanitized configuration edits form a pattern, while raw event data is restricted.", ["Inspect the change types and recorded outcomes.", "Escalate only through the authorized audit workflow."]],
    "System Health": ["The migration-status probe failed; no repair has been attempted.", ["Open the probe diagnostics and compare the local and remote ledger.", "Have an administrator choose any repair after verifying the cause."]],
    "Transactions": ["The transaction is unmatched because its folio link is missing.", ["Trace the provider or payment source and folio entry.", "Resolve the mismatch before marking the ledger reviewed."]],
    "Transfer Vehicles": ["Two trips overlap and only one vehicle is available in the sample schedule.", ["Compare pickup windows and vehicle capacity.", "Adjust availability only after the responsible staff confirms coverage."]],
    "Transportation": ["The pickup falls in an arrival window with a vehicle scheduling conflict.", ["Check trip timing and the assigned vehicle.", "Confirm a conflict-free dispatch in the transportation workflow."]],
    "Users & Staff": ["The account setup is pending because one required item is missing.", ["Open the account checklist without exposing recovery data.", "Complete the required step before enabling staff access."]],
  };
  const detailOverrides = {
    "accounting/Bookings": ["The booking has a submitted deposit still awaiting Accounting review; room assignment is outside this account's decision.", ["Compare the booking obligation with permitted payment evidence.", "Resolve payment or refund status in Accounting; leave check-in to Front Desk."]],
    "front_desk/Deposit Verification": ["The deposit is submitted but not verified by Accounting, so Front Desk sees status only.", ["Check the current booking and deposit status.", "Wait for Accounting's recorded decision before check-in."]],
    "manager/Bookings": ["This arrival has room and payment blockers, but Front Desk owns check-in execution.", ["Review the blockers and responsible departments.", "Coordinate follow-up without bypassing Front Desk checks."]],
    "manager/Guest Requests": ["The mixed batch requires Front Desk review and may need cross-department coordination.", ["Check age, routing, and any escalation.", "Assign follow-up without approving the batch from this summary."]],
    "housekeeping/Guest Requests": ["Only an approved, routed request reaches Housekeeping work.", ["Confirm the request is assigned to Housekeeping.", "Record fulfillment in the department workflow."]],
    "manager/Housekeeping": ["The pending inspection may affect arrival capacity across the hotel.", ["Compare inspection load with the arrival window.", "Adjust priorities through Manager's staffing controls."]],
    "front_desk/Housekeeping": ["The pending inspection may delay this booked arrival.", ["Check the room's current readiness.", "Coordinate with Housekeeping; do not mark its task complete."]],
    "manager/Maintenance": ["The blocked room and repeat fault may affect near-term capacity.", ["Check open orders and room impact.", "Coordinate the responsible team; do not close the order from this summary."]],
  };
  const $ = (id) => document.getElementById(id);
  const state = { role: "front_desk", module: "Bookings", case: "record", result: "current", revision: 0, activeTab: "recommendation", navOpen: false, aiOpen: false };
  const tabs = ["recommendation", "evidence", "ask"];
  const entries = () => placements[state.role];
  const entry = () => entries().find((item) => item.name === state.module);
  const example = () => examples[state.module];
  const recommendation = () => overrides[state.role + "/" + state.module] || example()[1];
  const recommendationDetail = () => state.case === "overview"
    ? ["This is a module-level focus. Open a relevant record to see the specific evidence behind a case recommendation.", ["Choose a record in " + state.module + ".", "Check its current HAVEN status and the authorized workflow before acting."]]
    : detailOverrides[state.role + "/" + state.module] || details[state.module];
  const timeSensitive = new Set(["Bookings", "Cash & Shifts", "Guest Requests", "Hotel Operations", "Housekeeping", "Maintenance", "Room Management", "Transportation"]);
  const awareness = new Set(["Admin Reports", "Dashboard", "Departments", "Executive Operations", "Executive Reports", "Financial Overview", "Guest Management", "Predictive Insights", "Reports", "Staff & Duty", "System Audit"]);
  const priorityFor = () => state.case === "overview" || awareness.has(state.module) ? "awareness" : timeSensitive.has(state.module) ? "time" : "review";
  const setText = (id, value) => { $(id).textContent = value; };
  const statusNames = { current: "Current", stale: "Needs review", absent: "No stored result", unavailable: "Unavailable" };
  const visibleFacts = (item, sample) => {
    const facts = state.case === "record" ? sample[3] : [["AI purpose", item.purpose], ["Access", roles[state.role][0] + " scope"]];
    return state.revision ? [...facts, ["Latest sample event", "Relevant source revision " + (state.revision + 1)]] : facts;
  };

  function closeOverlays() {
    state.navOpen = false; state.aiOpen = false;
    $("module-nav").classList.remove("open"); $("ai-panel").classList.remove("open");
    $("nav-toggle").setAttribute("aria-expanded", "false"); $("mobile-ai-toggle").setAttribute("aria-expanded", "false");
    $("mobile-scrim").hidden = true;
  }
  function selectTab(name, focus = false) {
    state.activeTab = name;
    tabs.forEach((tab) => {
      const selected = tab === name;
      const button = $("tab-" + tab);
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      $("panel-" + tab).hidden = !selected;
      if (selected) $("panel-" + tab).scrollTop = 0;
    });
    if (focus) $("tab-" + name).focus();
  }
  function renderNav() {
    const roleSelect = $("role-select");
    if (!roleSelect.options.length) {
      Object.entries(roles).forEach(([key, value]) => roleSelect.add(new Option(value[0], key)));
    }
    roleSelect.value = state.role;
    const list = $("module-list");
    list.replaceChildren();
    const query = $("module-search").value.trim().toLocaleLowerCase();
    const visible = entries().filter((item) => item.name.toLocaleLowerCase().includes(query));
    setText("module-count", visible.length + " OF " + entries().length + " MODULE VIEWS");
    if (!visible.length) { const empty = document.createElement("p"); empty.className = "no-results"; empty.textContent = "No matching module"; list.append(empty); }
    visible.forEach((item) => {
      const button = document.createElement("button");
      button.type = "button"; button.textContent = item.name;
      if (item.name === state.module) button.setAttribute("aria-current", "page");
      button.addEventListener("click", () => { state.module = item.name; state.result = "current"; state.case = "record"; state.revision = 0; state.activeTab = "recommendation"; closeOverlays(); render(); });
      list.append(button);
    });
  }
  function renderCase() {
    const item = entry(), sample = example();
    setText("role-label", roles[state.role][0].toUpperCase() + " / SAMPLE MODULE");
    setText("module-title", state.module);
    setText("module-description", item.description);
    setText("case-status", state.case === "record" ? "Selected case" : "Module overview");
    const card = $("case-card"); card.replaceChildren();
    const focus = document.createElement("p"); focus.className = "case-focus";
    focus.textContent = state.case === "record" ? sample[0] : item.purpose;
    card.append(focus);
    const table = document.createElement("div"); table.className = "case-table";
    const facts = visibleFacts(item, sample);
    facts.forEach(([label, value]) => { const cell = document.createElement("div"); cell.className = "case-cell"; const caption = document.createElement("span"); caption.textContent = label; const strong = document.createElement("strong"); strong.textContent = value; cell.append(caption, strong); table.append(cell); });
    card.append(table);
    const foot = document.createElement("p"); foot.className = "case-foot"; foot.textContent = "Fictional context shown to review the UI. Select another module or case to compare the guidance.";
    card.append(foot);
    $("case-select").value = state.case;
    $("result-select").value = state.result;
  }
  function renderAssistant() {
    const item = entry(), sample = example(), dedicated = state.role === "manager" && state.module === "HAVEN AI";
    $("ai-panel").hidden = dedicated;
    $("mobile-ai-toggle").hidden = dedicated;
    if (dedicated) {
      const card = $("case-card"); card.replaceChildren();
      const box = document.createElement("div"); box.className = "dedicated";
      const title = document.createElement("h3"); title.textContent = "Dedicated HAVEN AI workspace";
      const copy = document.createElement("p"); copy.textContent = "This Manager page already has its own cross-module assistant. It does not open a second contextual drawer.";
      box.append(title, copy); card.append(box);
      return;
    }
    setText("assistant-context", roles[state.role][0] + " · " + state.module);
    setText("result-badge", statusNames[state.result]);
    $("result-badge").className = "state-pill " + (state.result === "current" ? "" : state.result);
    const isCurrent = state.result === "current";
    const isStale = state.result === "stale";
    const rec = state.case === "overview" ? item.description : recommendation();
    setText("recommendation-heading", isCurrent ? "Recommended action" : isStale ? "Older recommendation" : "AI status");
    setText("recommendation-text", isCurrent || isStale ? rec : state.result === "absent" ? "No stored recommendation is available for this context yet." : "AI guidance is temporarily unavailable.");
    $("recommendation-card").classList.toggle("not-current", !isCurrent);
    $("priority-band").hidden = !isCurrent;
    $("priority-scale").hidden = !isCurrent;
    if (isCurrent) {
      const priority = priorityFor();
      $("priority-band").dataset.priority = priority;
      $("priority-scale").dataset.priority = priority;
      setText("priority-text", priority === "time" ? "Time-sensitive" : priority === "review" ? "Review needed" : "For awareness");
      setText("priority-icon", priority === "awareness" ? "i" : "!");
      setText("priority-context", state.case === "overview" ? item.purpose : sample[0]);
    }
    $("recommendation-detail").hidden = !isCurrent;
    if (isCurrent) {
      const [reason, checks] = recommendationDetail();
      setText("recommendation-reason", reason);
      const steps = $("review-steps"); steps.replaceChildren();
      checks.forEach((check) => { const line = document.createElement("li"); line.textContent = check; steps.append(line); });
    }
    $("next-step").hidden = !isCurrent;
    $("next-step").replaceChildren();
    if (isCurrent) {
      const label = document.createElement("strong"); label.textContent = "Suggested next step";
      const action = document.createElement("span"); action.textContent = state.case === "overview" ? "Open the relevant " + state.module + " record" : sample[2];
      $("next-step").append(label, action);
    }
    const message = isStale ? "A relevant source changed. Review current HAVEN facts before relying on this older guidance." : state.result === "absent" ? "Opening this module does not generate an AI result." : state.result === "unavailable" ? "HAVEN facts and ordinary staff workflows remain available." : "";
    $("status-message").hidden = !message; setText("status-message", message);
    setText("why-heading", isCurrent ? "Why this recommendation?" : isStale ? "Why this needs review" : "What HAVEN knows now");
    setText("why-intro", isCurrent ? "See the HAVEN facts, reasoning, and checks behind this guidance." : "The facts below remain available even without a current recommendation.");
    $("why-route").hidden = !isCurrent;
    setText("analysis-time", isCurrent ? (state.revision ? "Sample refreshed after relevant event" : "Sample analysis · 09:42") : isStale ? "Older sample analysis" : "No current analysis");
    $("show-basis").hidden = false;
    $("basis-details").replaceChildren();
    const basis1 = document.createElement("p");
    const sourceLabel = document.createElement("strong"); sourceLabel.textContent = "Source: ";
    basis1.append(sourceLabel, document.createTextNode(state.module + " sample records"));
    const basis2 = document.createElement("p"); basis2.textContent = "Role scope: " + roles[state.role][0] + ". " + item.description;
    $("basis-details").append(basis1, basis2);
    const facts = visibleFacts(item, sample);
    setText("situation-context", state.case === "record" ? sample[0] : "Module overview");
    setText("fact-count", facts.length + " FACTS");
    const list = $("fact-list"); list.replaceChildren();
    facts.forEach(([label, value]) => { const row = document.createElement("div"); row.className = "fact"; const name = document.createElement("span"); name.textContent = label; const result = document.createElement("strong"); result.textContent = value; row.append(name, result); list.append(row); });
    const preview = $("fact-preview"); preview.replaceChildren();
    facts.slice(0, 2).forEach(([label, value]) => { const row = document.createElement("div"); row.className = "preview-fact"; const marker = document.createElement("span"); marker.className = "preview-marker"; marker.setAttribute("aria-hidden", "true"); const copy = document.createElement("div"); const name = document.createElement("span"); name.textContent = label; const result = document.createElement("strong"); result.textContent = value; copy.append(name, result); row.append(marker, copy); preview.append(row); });
    setText("purpose-text", item.description);
    setText("ask-context-module", state.module + " · " + roles[state.role][0]);
    setText("ask-context-case", state.case === "record" ? sample[0] : "Module overview");
    setText("ask-context-guidance", isCurrent ? rec : message);
    $("ask-answer").hidden = true; $("ask-answer").textContent = "";
    selectTab(state.activeTab);
  }
  function render() { renderNav(); renderCase(); renderAssistant(); }
  $("role-select").addEventListener("change", (event) => { state.role = event.target.value; state.module = roles[state.role][1]; state.case = "record"; state.result = "current"; state.revision = 0; state.activeTab = "recommendation"; $("module-search").value = ""; closeOverlays(); render(); });
  $("module-search").addEventListener("input", renderNav);
  $("case-select").addEventListener("change", (event) => { state.case = event.target.value; renderCase(); renderAssistant(); });
  $("result-select").addEventListener("change", (event) => { state.result = event.target.value; renderAssistant(); });
  $("event-button").addEventListener("click", () => { state.revision++; state.result = "current"; renderCase(); renderAssistant(); });
  document.querySelectorAll(".assistant-tab").forEach((button) => {
    button.addEventListener("click", () => selectTab(button.dataset.tab));
    button.addEventListener("keydown", (event) => {
      const index = tabs.indexOf(button.dataset.tab);
      const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
      if (next < 0) return;
      event.preventDefault(); selectTab(tabs[next], true);
    });
  });
  $("show-basis").addEventListener("click", () => selectTab("evidence", true));
  document.querySelectorAll("[data-prompt]").forEach((button) => button.addEventListener("click", () => { $("ask-question").value = button.dataset.prompt; $("ask-question").focus(); }));
  $("ask-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const question = $("ask-question").value.trim();
    if (!question) { $("ask-question").focus(); return; }
    const outside = /\b(code|script|password|secret|token|poem|recipe)\b/i.test(question);
    const [reason, checks] = recommendationDetail();
    const answer = outside ? "Sample boundary: HAVEN AI only helps with authorized hotel work and cannot reveal secrets or write code."
      : state.result !== "current" ? "Sample answer: There is no current stored recommendation. Review the HAVEN facts and the module record first."
      : /\bwhy|basis|reason\b/i.test(question) ? "Sample explanation: " + reason + " Source: " + state.module + " sample records."
      : "Sample next steps: " + recommendation() + " 1. " + checks[0] + " 2. " + checks[1];
    setText("ask-answer", answer); $("ask-answer").hidden = false;
  });
  $("theme-toggle").addEventListener("click", () => { const dark = document.body.classList.toggle("dark"); $("theme-toggle").textContent = dark ? "Light preview" : "Dark preview"; $("theme-toggle").setAttribute("aria-pressed", String(dark)); });
  $("nav-toggle").addEventListener("click", () => { const next = !state.navOpen; closeOverlays(); state.navOpen = next; $("module-nav").classList.toggle("open", next); $("nav-toggle").setAttribute("aria-expanded", String(next)); $("mobile-scrim").hidden = !next; });
  $("mobile-ai-toggle").addEventListener("click", () => { const next = !state.aiOpen; closeOverlays(); state.aiOpen = next; $("ai-panel").classList.toggle("open", next); $("mobile-ai-toggle").setAttribute("aria-expanded", String(next)); $("mobile-scrim").hidden = !next; if (next) $("close-ai").focus(); });
  $("close-ai").addEventListener("click", () => { closeOverlays(); $("mobile-ai-toggle").focus(); });
  $("mobile-scrim").addEventListener("click", closeOverlays);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && (state.navOpen || state.aiOpen)) closeOverlays(); });
  render();
})();
