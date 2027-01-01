# DESIGN.md — Haven Hotel design system (live)

The source-of-truth reference for the shipped UI. **Do not apply
`design-system/haven-hotel/MASTER.md`** — it is superseded (see `DESIGN-STATUS.md` F2).
This doc and `app/ui-primitives.css` are the current system.

**Icons.** Reserve sparkles for AI features. Use a brush for cleaning and turnover,
a check for clean rooms, and a calendar for arrivals and booking. Pair status
icons with text so staff can read the state without relying on color.

**Reservation history.** Group events by hotel date. Keep the time, event,
status and relevant amount visible. Pair search and keyboard navigation with
an event inspector on wide screens and a detail sheet on narrow screens.
Preserve links to the original charge, correction, request and receipt.

**Guest feedback.** Postcard previews the masked public review before the
guest publishes. Gallery opens full reviews from booking and the homepage.
Manager Spotlight starts with recent low ratings. Its interactive chart shows
individual recent reviews separately from the 30-day summary.

**Nightly rates.** Start on Calendar. Trends compares the selling and suggested
rates with occupancy for the selected room. Keep the selected night and draft
prices when switching views. Open the same rate-plan desk from Room Types and
Analytics. Show the dates, rate, source and decision before asking for a reason.

**Cancellation and no-show.** Use Desk for the decision, Rooms for group selection
and Timeline for the booking policy. Show the estimated refund, retained charges and
cutoff before confirmation. Keep the reason selected when staff retry a preview.

**Refunds.** Pair Settlement with a searchable Ledger. Tracker separates a refund
request, Finance handoff and confirmed payout. Show a reference only when available.
Keep prior attempts in details and label actions by the outcome being recorded.

**Folio corrections.** Compare the current and proposed balance before posting.
Show the receipt after success. Journal pairs each signed change with the reason
and original charge when available. Stack the history and detail in narrow panes.

**Guest flags.** Desk pairs the active flag list with its instructions and expiry.
On narrow screens open the selected flag in a sheet. Keep restricted notes
and Do Not Rent exceptions inside Manager and Owner review. Confirm the
reservation, purpose and expiry before granting an exception.

**Room assignment.** Start on Floors. Compare the same selection against the
current room or booked type without resetting filters. Show the guest and
destination again before confirming a move. In Approvals, distinguish
candidates for a move from rooms verified for the new dates.

**Stay changes.** Calendar shows the booked and requested checkout dates.
Use server quotes for extra lodging, fees and the projected folio. Separate
extra nights from late checkout. Show guests their request without promising
availability or a price. Keep early check-in on the arrival flow.

**In-house occupants.** Floors groups rooms by their configured floor.
Keep unassigned stays visible. Register is the sortable list for the same
selection and filters. Emergency view always includes every checked-in stay.
Show missing names separately from attendance. Keep the staying guest list
consistent across arrivals, reservation details and departures.

**Identity review.** Compare one pair at a time. Mask contact details until
requested. Lead with differences and preserve the same left and right profiles
through field choices and final confirmation. Keep any blockers in view.

**Hotel fees.** Counter pairs searchable fee tiles with a receipt. The catalog
shows a sample. Only a checked-in Front Desk folio can request a quote and
post it. Show the stay, quantity and quoted amount together before posting.
Owner edits in Haven Money compare current and proposed rates and availability.

**Past checkout & fees.** Open the compact alert into Desk, with a searchable
queue beside the selected stay or fee. Clock compares elapsed time on one
scale. Keep selection and search across switches. On narrow screens open the
selected item in a sheet. Show arrival impact, the current fee, any hold and
the remaining guest charge before asking for confirmation.

**Room issues.** Compare shows the recorded occupancy beside the observation.
Floors groups the same issues by actual floor. Keep the activity trail with
the issue, including the report and investigation times when available.
Distinguish resolving a discrepancy from updating its linked follow-up.

**Day close.** Brief separates blocking checks from work that carries forward.
The interactive net receipts chart links to saved closes. Keep the current
operating day distinct from a selected historical date. Use Steps for required
checks, reconciliation, carry-forward work and sign-off. Keep closed records
and Finance exports behind their existing permissions.

**Concierge, staff AI and search.** Guest Timeline pairs each time with an action.
Keep Services, Requests and Rides beside the composer for eligible stays. Use the
same detail and review dialogs on desktop and in the full-screen phone panel.
Staff Brief puts the first decision ahead of the queue. Guide keeps all task choices
visible on small screens. Pulse pairs selectable chart points with exact figures
and a table. Preserve the conversation across views.

Search uses Split on desktop and Quick through 700px. Select to preview on desktop,
tap to open on a phone, or use arrows and Enter. Keep Edit pins beside the filters.
Show private booking matches only for a query. Keep sign-out behind confirmation.

**Maintenance.** Dispatch opens with the work queue and one selected repair.
Keep the place, issue and urgency scannable. Show the next action, room hold and
arrival impact with the selected order. Floors and Route share the same selection
and filters. On small screens use one queue filter and open tapped rows in detail.
Owner oversight uses read-only controls. Keep priority distinct from repair status.

Use the equipment picker for known items, allow free text and show a generic
toolbox when uncertain. The illustration identifies equipment. Original and
progress photos belong in the authorized history. Show the calculated level,
reason and room impact before submission. Capture observed conditions instead
of asking staff to rank risk. Use actual words and an icon for safety warnings.

**Forecast Accuracy.** Each Predictive Insights tab starts with the result for the
selected task. The room outlook gives the booked room count and expected occupancy
for tomorrow, with exact daily figures available below the chart. Forecast Accuracy
shows which forecast was closer and each method’s average error. Occupancy and
housekeeping can be reviewed at 1, 3, or 7 days ahead. Actual uses a solid
line, the HAVEN forecast a dashed line, and the seven-day average a dotted line.
Technical scores and forecast records are keyboard-accessible disclosures.

**Seasonal Occupancy.** The second Predictive Insights tab opens a month or exact-date view.
The filter tray pairs the target with a reference year and matching rule. Bookings, the historical baseline,
and the occupancy estimate use a divided summary, backed by a gap-aware chart and daily
records. A plain-language result above the summary gives the expected rooms for an exact
date or explains when earlier records are missing.

**Hotel Command Center and Reports.** Haven Brief gives Managers four workload cards,
a ranked decision list beside department queues, a single daily agenda and the
seven-night planner. Haven Executive separates Owner decisions,
business performance and the current operating board.
Reports and Executive Reports open Trends. Pair seven selectable measures and
their small trend lines with one interactive chart. Keep the measures in a
scrollable strip on small screens. Compare the selected line or bars with a dashed
previous period. Use arrow keys to inspect exact values and open a day or week.
Keep missing values as gaps and show the coverage of each period. Separate
booked and recorded occupancy. Keep service, maintenance and forecast accuracy
hotel-wide. Only bookings and room types use the extra filters.
Use a centered task dialog on desktop and the shared bottom sheet on phones.
These surfaces reuse staff light and dark tokens and tabular figures.

**Lost & Found.** Open Desk with one selected item, its found place and time,
storage, custodian, release progress and the permitted next action. Show five
other items alongside it on wide screens. On phones put queue navigation
above the detail. Desk and Gallery share search, filters and selection.
Gallery uses up to 12 illustrated buttons per page and opens the same details
in a dialog. A category illustration is a visual hint, never evidence.
Keep claim notes out of Housekeeping. Show custody history on request.

**Account, Help and Stay guide (2026-12-30, local).** Index keeps identity and
navigation together beside one editable section. On phones, keep the section
labels visible above the form. Use the guest's or staff member's own photo or
the person icon. Search puts a question field and common topics before the
answers. Keep Front Desk available even when a search has no results. Today
leads with the selected stay's next action, a date rail and a short agenda.
Show details on demand and provide a way back from nested information.

**Guest services and shared notifications (2026-12-30, local).** Ride Pass
leads with the time, route, trip status and vehicle identification. Keep
the planned map on demand and identify Fleet as the live location source.
Put pickup details and cancellation inside Ride details. In Haven Rewards,
show available credit on the membership card, an estimate beside it and
the interactive Ledger chart with its history. Keep estimates separate
from posted points. Notifications opens in Brief with a single lead
update. Keep the filtered list accessible from Inbox details, including
previous and next on phones. Use the same pattern across authorized
roles and keep read state separate from operational work.

**Guest portal (2026-12-30, local).** My Stay uses Pocket. Put the stay and
Express Pass together on a navy key card with the next action and shortcuts
beside it. Show the assigned room only after check-in. Keep the actual QR
inside the pass and photos, booking reference and payment figures in Stay
details. Unfinished stays lead with the requirement and its deadline.
Concierge stays in the header. On phones keep the guest shortcuts clear of
the request tray, with a 44px touch target for each.

My Requests combines the illustrated Gallery and Tray. Preserve selections
when filtering and editing. Keep the active request and its progress easy to
find. Show batch outcomes, repairs and eligible withdrawals in the details.
Payments & Folio opens Wallet. Show the amount and status together, with
verified payments and credit distinct. Only show the segmented paid meter
when the amounts reconcile. Keep the linked reservation, charge breakdown,
activity and eligible receipts in reach. Use the shared light and dark themes.

Rewards shows the current benefit first, then
static metallic tier faces, checkmarked benefits and a collapsible program guide.
Guest task sheets follow the selected portal theme with a soft navy backdrop.
Guests use full pages and staff use the same Index inside My settings. Keep
discard and save feedback close to the form. Separate sound from sign-in security.
Guest service, ride, pickup and reservation change forms use centered modals
on desktop and full-width bottom sheets on mobile. Keep cancellation
confirmation centered. Use anchored quantity controls for towels and pillows.
Show password requirements with the new password. Put live match feedback
directly below the confirmation input and keep space for it while typing.
The count describes rule completion only.
Guest reviews in the booking flow use `components/booking/booking-trust`: amber
stars (#b45309), a Playfair score, white 12px cards, a sideways snap row on
phones. Ways to pay sit under the booking terms as small bordered chips with the
GCash and Maya wordmarks and plain Card/Cash labels (no card-network logos).
Use the shared CompactCalendar for date, month and local date-time fields.
The field opens one anchored month with a year shortcut in either theme.
Keep empty values unselected. Leave form names, date limits, required fields
and typed entry on the original controls. Keep time-only controls separate.
The booking form and homepage planner use the same grid with range endpoints,
a lighter middle and 50px cells for prices. Show each night's lowest price
in green and “Full” in amber with the date struck through. Keep the
availability legend above Cancel in the search picker.
Booking flow accessibility floor (2026-12-19): `components/booking/booking-a11y.css`
is loaded by every booking page; it stops motion under reduced motion and keeps
header/breadcrumb links at 44px. Re-check with `scripts/booking-a11y-qa.mjs`
(axe WCAG 2.2 AA, 44px targets, focus rings, reduced motion; first pass found
no axe violations).
**Guest Gallery (2026-12-27, local).** Public search and Find a Room use
one featured type with a photo viewer, a short list of facts, a stay price
and estimated deposit. The thumbnail chooser marks the current type and
shows prices or availability. Keep sorting, bed filters and a two-room
comparison within reach. Multi-room stays use photo tiles by floor.
Details and email verification share the same estimate. Narrow screens put
the amount above the form with an expandable breakdown. Optional requests
and transportation keep their own controls.
Unsaved guest details use a confirmation on in-app departure and the browser
warning for reload or close. Returning to a history entry with a valid draft
restores the form and displays a status above the fields. The folio picker
keeps matching totals and filter counts with its paged results. Changes to
search and status return to the first page and Requests keeps all items in a
submission together.
Search and exact-room browsing use compact controls and
deposit estimates; the hold remains the pricing authority.
Review Pocket, Wallet, Gallery and Tray with their connected screens in both
themes. Include narrow screens, hold release, verification, unavailable bills
and return focus when closing a task.

**Linked rooms, booking holds and change requests (2026-12-31).** Start linked
rooms on Board. Search by room, type, guest, status or floor. Floor plan uses
illustrative room diagrams grouped by recorded floor. Keep unassigned rooms
visible. Filtering changes the list only. Totals, collections and cancellations
keep their original booking scope and each room has its own pass and folio.

The guest hold ticket pairs the deadline with the amount due and Resume booking.
Show the progress of verification separately from the reservation outcome.
Keep release behind confirmation and provide a safe way back from expiry.
The Owner's Online payments desk puts late captures and uncertain checkouts
first. Keep references in details, then show findings before closing a review.

Use Compare for the current and requested stay, Calendar for overlapping nights,
and a timeline for the decision and subsequent application. Label the original
stay only when a snapshot exists. Show quoted amounts only when available.
Guest, staff and approval views use the same comparison and role-specific actions.

**Reservation checkout (2026-12-15, local).** Review and payment show the hold
timer by the heading. At desktop widths, the stay summary alongside the main
panel shows the room photo, dates, guests, total, deposit and remaining balance.
When the checkout pane is 820px or narrower, the stay and amount due today
open the same breakdown above the guest or payment controls.
Xendit shows the deposit and full-payment choices when both are available.
The stay summary and wallet action reflect the selected amount. GCash and
Maya sit side by side when the container has room, and stack on smaller screens.
Keep local wallet logos, native keyboard radios, 78px choice rows, a 48px
action and unbroken peso values. Both screens use customer light and dark
tokens. Keep test mode visible and collect no wallet credentials on Haven.
Shared presentation lives in held-stay.css and wallet controls in xendit-checkout.css.

**Booking confirmation (2026-12-15, local).** Lead with the actual reservation
outcome and a selectable booking reference with a copy action. Place management
and eligible PDF actions near the heading. Show dates and check-in times beside
the payment summary. On narrow screens put the Digital Express Pass directly
after the dates for confirmed stays. Keep the payment summary separate from
pre-booking estimates so it can show actual charges, refunds and fees.

For verified Xendit bookings, the navy receipt panel holds the booking
reference beside the confirmation heading and actions. On phones it sits
between the heading and actions. The paper feeds down in 1.05 seconds,
then the Paid stamp appears. Reserve the full panel height, keep the heading
and actions usable throughout, and show the finished receipt immediately
with reduced motion. This animation belongs only on booking confirmation.

**Manage reservation (2026-12-15, local).** Use the same booking reference,
dates and type as confirmation. Pair the room with a small catalog image and
label illustrative fallbacks. Keep the pass immediately after the dates on
mobile. Put eligible change, cancellation and PDF controls below the payment
summary. Its shortcut moves keyboard focus to Charges & payments. Emphasize
the deposit for pending bookings and the remaining balance for active stays.
Keep motion subtle and respect reduced motion.

**Homepage scroll reveals (2026-11-13).** Below the hero, room cards, section
headings and the amenities, location, FAQ and closing content enter once with
a 650ms fade and 6px rise using the shared premium easing. Room and review
cards stagger by up to 140ms, and photos settle over 1.3s. The observer starts
just before the viewport edge to avoid a visible reset. Gallery retains
its own entrance. `HotelScrollReveal` observes section content within the
existing main element, including streamed Location content. Content is visible
by default. Reduced motion skips the effect and keyboard focus cancels an
active entrance. Initially visible content appears immediately.

**Breakfast pass (2026-12-30, local).** A date rail switches between eligible
service dates. The ticket presents venue, hours, covered guests, remaining meals,
the QR and a manual code. The optional Download pass image action generates a
separate PNG with the same date and QR. The image presents the booked allowance.
Front Desk and Manager use a small service form with code entry or local PNG
reading and a distinct confirmation for recording meals.

**Homepage first screen (2026-11-13).** The photographic hero and Plan your
stay form share a stage at least one viewport tall. The hero fills the space
above the form. Rooms & suites and its decorative arch begin after this stage.
Narrow layouts let the stage grow with the booking form. The booking terms
are on the dedicated booking policy page, accessible from the footer.

**Booking policy (2026-12-31).** My Dates pairs a published room image and deposit terms
with a selectable cancellation timeline. On phones, show deadlines first. Use explicit
refund labels with pine, amber and rust, and mark elapsed periods with their end dates.
Keep the date editor shared with public booking. The calculators use centered sheets on
desktop and bottom sheets on mobile. Below the sticky policy shortcuts, Guide starts on
arrival. Answers has question search, topic filters, expandable replies and Front Desk
contact. Preserve the light ivory canvas, display headings and keyboard focus.

**Amenities & dining (2026-11-12).** The supplied reference owns this section:
centered Playfair heading, sprout divider, ivory/navy/gold palette, subtle
botanical artwork and wave linework. Arrow-free facility cards use a growing
two-column grid, stacking on phones; the forest-green dining photo card stays
top-aligned on desktop and follows the facilities on narrower screens. The
homepage section above 680px fills one viewport below the fixed nav with
heading/card spacing. Short screens omit the optional flourish, dining icon
and, when needed, subtitle. Extra/long desktop facilities scroll within their
pane. Tablets scroll the combined content below the section heading. At 680px
and below the full list and dining card scroll with the page.
The complete copy remains accessible by keyboard and native touch. Clicking
Amenities resets the content panes and keeps its nav underline. The
first eight enabled facilities are followed by a native View all disclosure
when needed. Full availability/fee descriptions remain readable without text
clamping. Dining imagery has a layered legibility scrim, and time values keep
their AM/PM together. The optional demo art is disclosed. The same component
fits the editor preview using container queries. See
`docs/qa/amenities-dining-2026-11-12.md` and
`docs/qa/amenities-screen-fit-2026-11-12.md`.

**Public navigation (2026-11-12).** A single gold underline moves to the
current section during page scrolling and anchor navigation. Desktop includes
FAQ; the drawer uses the same current-location state. The demo omits its
duplicate Contact shortcut. A navy Top button appears after scrolling and
returns focus to the brand, with instant scrolling for reduced motion. All
homepage nav targets reserve the header once through the root scroll padding.
The homepage header centers its desktop section links and places Book your
stay on the right. The button stays visible beside the mobile menu, where
guests can still log in or open their account.

**Header planner (2026-12-15).** Book your stay opens a compact ivory dialog
with a Playfair heading, a live nights and guests summary, paired date buttons,
one month and a guest stepper. Forest green marks the active field, range
endpoints and Check availability action. The interior dates use a pale green
wash. Unselected dates show Select date. Check availability becomes active
only after both dates are chosen. Short windows allow scrolling, and reduced motion skips the entrance.
The separate hero booking bar retains its original layout and empty dates.

**Before you arrive FAQ (2026-11-12).** The supplied reference is adapted to
the existing ivory canvas, with a centered Playfair heading, gold sprout divider,
botanical shadow, doorway outline and two closing wave lines. Gold icon shortcuts
open and focus native FAQ disclosures without filtering questions. The wide
accordion and compact support strip use Inter, visible focus and reduced-motion
fallbacks. Shortcuts scroll horizontally on phones; support actions stack.
The Contact Front Desk and Email us actions use the configurable Website Content
phone/email in both client and demo modes. Demo contacts are mock values, as
explicitly requested by the user.

**Homepage arrival and labels (2026-11-12).** The homepage skips the timed
startup splash. The hero copy is readable before client hydration and uses a
short position transition when motion is allowed. Booking labels use sentence
case, and the affected room, gallery and location labels use at least 13px.
The compact Rooms layout recovers space around the labels and actions.
The homepage goes directly from the hero/booking panel to Rooms & suites;
the former Make yourself at home introduction is removed. Rooms & suites and
Amenities & dining center both their headings and supporting copy.

**Public website backgrounds (2026-11-12).** The hero wave, homepage sections,
full gallery and public policy pages use the same warm ivory canvas. Brass
doorway outlines frame the room and gallery photography. Gallery linework can
cross section boundaries while the carousel stays clipped horizontally. The
closing availability panel overlaps the navy footer, echoing the hero booking
bar. Background accents are decorative and never capture pointer events.

**Public footer (2026-12-15).** The closing card pairs live text and a navy
availability action with a decorative gold courtyard illustration. The shared
footer groups the hotel identity, Explore, Your stay and contact information
on navy. Compact screens collapse navigation groups and keep contact actions
visible. Demo profiles show guest information instead of fictional contact
details. Social icons use a 44px circular target with gold hover and focus.
Default demo icons link to platform homepages. Their tooltips, accessible
names and editor labels identify them as demo destinations.
The footer replaces the floating Top button while it is in view.

**Location section (2026-11-12).** The supplied reference owns this scoped
ivory/green/gold editorial layout: centered Inter/Playfair header, a 1.52:1
photo/map pair, gold arc/chips/directions CTA and three photo-led highlights.
The map fills its entire rounded card; the user removed the address/action
footer. The homepage overview fits the viewport below the fixed header, sharing
the remaining height between the photo/map and highlights. The main pair stays
side by side above680px and stacks on phones; below1100px highlights use native
horizontal snap scrolling. Compact screens omit optional chips/subtitle, while
expanded photo notes and very short windows use normal page flow.
The photo layers share a grid and use
`overflow:clip`, preventing its oversized decorative arc from creating a
scrollable card when links receive keyboard focus. Saved property images,
client copy, native map controls and the full searchable guide remain connected.
A centered Explore Nearby Places button opens the ivory full-screen guide.
Desktop pairs a live area map with photo cards and a scrollable results pane.
Phones lead with the list and use a bottom View map / View list action. The
close control and Escape restore focus to the homepage button. Place cards with
map targets show a Show on map action, use a gold outline when selected, and
switch to the focused map on phones. Map reset restores the area overview.
See `docs/qa/location-reference-2026-11-12.md` and
`docs/qa/location-screen-fit-2026-11-12.md`.

**Inside Haven gallery (2026-12-12).** The Shutters layout places up to five
expanding panels on ivory beneath the fixed navigation. Side titles run vertically
on desktop. Narrow screens stack the panels and use horizontal titles. The demo
features the lobby between the pool, room, dining and dusk photos. Uploaded
collections follow their saved order. The expanded panel opens Cinema with
thumbnail navigation. Short windows use normal page flow.
All photos opens a full-screen overlay over the homepage. All Photos is
selected initially, with three columns sized to show the nine demo photos
together on common desktop and phone screens. The grid scrolls when more space
is needed, and the close control stays visible. Category filters narrow the
collection. A selected tile opens Cinema. Fit photo shows the uncropped image. Photo credits,
Inter/Playfair, 44px controls, keyboard navigation, reduced motion and
the focus-contained full-screen viewer are part of the component. The untouched
fictional seed uses disclosed local concepts; edited/published client galleries
use CMS photos, categories and supporting captions. See
`docs/qa/landing-gallery-2026-11-12.md` and
`docs/qa/full-gallery-grid-2026-11-12.md`.

**Haven Studio and Explore (3C–3D).** Keep the guest-facing section preview
next to the editor on wide screens and switch between Edit and Preview on
phones. The gallery preview shows the first three guest photos and the
remaining count. Show which version is live, identify unsaved changes and
link each publication check to the relevant section. In Explore, use the
same selection across the searchable list and numbered map pins. On small
screens, switch between list and map without losing filters. Keep a text
alternative to pin selection and review affected records before saving.

**Public hotel and Website Content (2026-11-11).** The hero places Playfair
display copy over a representative photo. The light Inter booking form sits
below the image. Its anchored calendar presents a date range without clipping, and
the room cards retain the search intent. Location now follows the supplied
photo/map/highlights reference described above. The account handoff
places the room, dates and party size above the form, with secondary details in a
disclosure. Owner/Admin Website Content pairs editor fields with a guest preview
and shows the published and saved values side by side before publication. See
`docs/qa/landing-audit-implementation-2026-11-11.md`.

**Front Office workspaces (2026-11-04):** Separate Room Management, Bookings
and Guest Management navigation entries. The Bookings calendar keeps its room
column and date header visible inside a horizontally scrollable frame. Named stay
bars carry status, reference and dates, with distinct lanes for overlapping allocations.
Bookings opens the Reservation Desk. Search, filters and a sliding queue selector
sit above the grouped stays. Keep the time or date, guest, room and one short cue
in each row. The selected stay carries the copyable reference, stay dates, next
authorized action, guest and room links, folio, requests and history. Use the same
navy harbor header and tab controls when opening a reservation from Calendar,
Rooms or Guests. Keep complete instructions in the detail and row actions.
At 850px of workspace width or less, open the stay on selection and return focus
to its row on Back. Calendar replaces Desk in place and retains the search.
Keep Manager oversight accessible separately and preserve each role's actions.

**Front Desk dashboard spacing (2026-11-03):** Approved metric cards use
top-right icons and aligned values/helper text. Direct panel headings in
`.overview-role-front_desk` have zero left/right padding. Shared staff
`.panel-heading` styles also have zero top padding; existing bottom padding
and outer article padding remain intact.

**Front Office workflow.** The shared staff booking form keeps guest selection,
stay dates and room choice in one dialog. Use a fixed footer for the quoted
total in tabular figures and the next action. Room Management surfaces next-arrival risks before
the rack, and the dossier separates occupancy, housekeeping, serviceability and
inventory. The arrivals ledger sends staff directly to the relevant task.

Room Management's large card follows the supplied room reference with a curved
catalog photo, white surface, Playfair room heading and separate status pills.
Guest and stay dates share a panel when a stay is linked. Available cards without
a stay show Ready for check-in. Group headers show the room type in plain text,
and the light-mode Room Management workspace has a white background.
The large card stacks the image over the details
when the card is narrower than 680px. The compact grid retains room, floor,
status and stay information. A single result uses the large card automatically,
and the Room card layout control can expand all results.

Front Desk uses the shared left sidebar for Room Management, Bookings and Guest
Management. Bookings opens as a list and offers an explicit List and
Calendar switch that keeps its search and queue. Room Rack, Booking List,
Room Calendar, Guest Requests, Lost & Found, Housekeeping, Guest Management,
Approvals and the four accounting ledgers use individual workload cards. Phone-sized booking and guest rows fit within the viewport, and the
booking form keeps the selected quote next to Review reservation while completed
steps open for editing.

**Shared panel dividers (2026-11-03):** Direct `.panel > .panel-heading`
dividers extend to the container edges across staff portals. The divider inset
tracks the panel's actual padding, including analytics, reports and AI responsive
variants; heading and body spacing remain unchanged. Flush `.data-panel` headers
retain their existing full-width borders.

**Approved HMS workflows (2026-11-03):** `app/hms-workflows.css` follows
`staff-theme.css` and precedes the final shared sidebar layer. Inventory uses
the approved table/history plus adjacent issue/count form. Cash & Shifts uses
Split with a navy drawer summary beside the physical count or the permitted
next action. Stack at 850px of available width. Collapse opening cash, cash
received and payouts under Breakdown at that width. Keep expected cash and
the entered count and difference visible. Use the shared Modal for bill
counting and final review, centered on desktop and bottom-aligned on phones.
Keep recent transactions and follow-up below the count. The sliding rail
switches between Drawer, Activity, History and Handover. Use Inbox on desktop
and Focus on phones for Handover.
`CashCountPanel` keeps the draft across filters, resizing and same-drawer
refresh. Unavailable counts never imply agreement.

Operational Handover opens in Brief. Keep one selected follow-up, the
sender, assignee and next action together. Show Up next and a searchable
queue. Four workload cards cover the authorized feed before filters.
Prioritize personal work awaiting acknowledgement, then personal work in
progress, followed by team work in the same order. Show the oldest first
within each group. Keep receipt and resolution separate. Show history and
source details on demand. Use a centered task dialog on desktop and a bottom
sheet on phones for creation, review, acknowledgement and resolution. Guest and uploaded-ID
forms preserve the existing portal/arrival shell. Labels, draft preservation,
stable retry keys, truthful status/error feedback and keyboard focus are part of
the workflow; no prototype/sample records are wired into production screens.

**Approvals & Escalations (2L).** Open Brief on one request. Show the
status and any high or critical priority with a label and icon. Compare
recorded terms, requested changes and impact. Keep the reason, blockers and
permitted next action visible. Put additional rates in a disclosure and the
timeline in Case history. Use compact role-specific queue filters and show
up to five other requests beside the case. On phones, lead with the case and
offer Queue beside Case history. Keep the searchable full queue available at
all widths. Retain a selection during refresh while it still matches.
Confirm one action at a time with the relevant figures and any required
reason or replacement room. Separate guest acceptance and execution.

**Daily operations.** Show two weeks of selectable bars for collections, arrivals
or departures. Distinguish no submission, a missing figure and a real zero.
Keep status counts and filters in History. Pair Today, Yesterday and the selected
date with the next Front Desk action. Show the exact collections, arrivals,
departures and signed cash variance before method and shift details. Distinguish
missing cash figures from balanced counts. Keep rooms at generation separate from
activity during the hotel day. Print all breakdowns, including collapsed ones.
Open a saved version in the same reader as the selected day. Retain search,
date range, pagination and previous/next controls. Show Manager
notes and revision history with the saved version. Use the shared staff task
dialog for submissions and review decisions. Owner has read-only access.

**Staff Cash & Shifts integration (2026-12-27, local).** Activity uses the
Register step graph next to the transaction list. Plot up to six points at
once, with arrow controls and keyboard navigation through the shift. Mark
refunds with a minus sign and show the selected transaction, time and balance.
History prioritizes the cashier, opening time, difference and review status.
A single row expands in place for the amounts, note, full record, linked
activity and permitted review action. Search, filters, page changes and Escape
close the disclosure. Keep hidden details out of keyboard navigation.
Cash links select the authorized follow-up. Show an unavailable state if a
selected record leaves the ledger. Manager Cash Review and Owner Haven Money
reuse the navy summary and review layout with their own authorized data and
light and dark themes.

**Front Desk age verification (2026-11-22):** The Staying guests panel shows the
scheduled check-in date and the primary guest's current age requirement. The
inline form shows one evidence field at a time and records the Front Desk ID
attestation. Staff can reopen verification when the date changes.

**Cash safeguards (2026-11-05, local):** Count review distinguishes unsaved edits,
an explicitly saved server draft, resume/fresh count and final Close. Changed
cash activity requires recounting; stale versions and unconfirmed close responses
retain recoverable input. Refund payout uses the existing Modal and native
method/drawer selectors, with an explicit completed-payout confirmation. Closed
drawers show scoped handover and report status/actions within the current drawer
stack and history detail. Handover prefill and report-date navigation never submit
automatically. Existing light/dark tokens, mobile stacking and 44px label/action
targets are retained; the payout checkbox remains 20px inside its larger label.

**Verified cash UI gaps (2026-11-06):** Actual-app light/dark QA confirms the
cash workspace reflows at 320/390/768/1024/1440px, but the shared header clips
controls at 320/390/1024px. Modal actions measure 36px high and refund selectors
40px, short of the 44px target above; the checkbox's larger label is intentional.
Report currency display drops centavos and a closed drawer's own handover can say
“Other cash shift.” These remain findings, not implemented design changes.
Evidence: `docs/qa/cash-delivery-ui-qa-2026-11-06.md` (CD-02–05).

- **Companions:** `DESIGN-STATUS.md` (what is off / what got fixed), `SYSTEM.md` (behavior).
- **Snapshot:** working tree on `main`, 2026-10-06 staff-layer rewrite fold
  (see `DESIGN-STATUS.md` and `.impeccable/surfaces/app-booking-search.md`).

---

## 1. How CSS is loaded (what wins)

**Account navigation (2026-12-20).** The table below is historical.
`components/ui/account-sidebar.tsx` renders the shared role menu. The staff
layout and Guest shell import `app/sidebar-navigation.css`. Expanded uses
232px with 40px rows. Compact and Auto-hide use a 72px navy rail with
44px targets. The temporary list overlays the page after 200ms of hover and
retracts 350ms after pointer exit. Its controls also work by click and keyboard.
Keep sibling rows stationary when changing the active link. The list scrolls
natively without a visible scrollbar. Guest drawers use the existing 900px
breakpoint and staff drawers use 1000px. Housekeeping retains the bottom tabs.

**Glide tabs (2026-12-29).** Pages sharing a menu entry use the Glide switcher
under the top bar (`components/ui/page-tabs.tsx`). Pair each label with its icon.
The active tab sits on a raised surface that slides on selection. Use the same
`SlidingRail` for views inside a page and in dialogs. Keep arrow keys, Home,
End, visible focus, reduced motion and horizontal scrolling on narrow screens.
Menu groups follow each role's allowed pages. Linked pages keep a back button.

**Accounts, governance and website editing (2026-12-29).** Admin and Owner use
the Roster for accounts. Open the profile for details, permissions and history.
Desk keeps the selected role or Admin report beside its comparison or queue.
Show only the permitted account actions. Studio pairs a section picker with
the website form and guest preview. On a phone, switch between editing and
previewing without resetting the form. Location has a separate save and map.

The shared theme toggle uses a brief crossfade with a soft ink wash at the
control. Animate transform and opacity only. Skip the effect for reduced
motion, unsupported browsers and constrained devices. Repeated input cancels
pending motion while preserving the latest theme.


`app/layout.tsx` imports, in order — later files win at equal specificity:

| # | File | Role |
|---|---|---|
| 1 | `app/globals.css` | Shared base: tokens, `.btn`, `.badge`, `.modal`, `.toast`, landing + login + app-shell base (staff mobile drawer: `.sidebar{transform…}` at ≤1000px) |
| 2 | `app/guest-booking.css` | Booking flow, guest/account portal |
| 3 | `app/responsive.css` | Mobile hardening, touch targets, micro-interactions, reduced-motion |
| 4 | `components/ui/Modal.css` | Modal / form-dialog, Breadcrumb, PageHeader, chart styles |
| 5 | `components/ui/haven-select.css` | HavenSelect listbox |
| 6 | `components/ui/haven-data-controls.css` | Toolbar / search / filter badges / empty state |
| 7 | `components/booking/room-details.css` | Room detail sheets |
| 8 | `app/design-tokens.css` | Legacy token re-map (legacy OS-dark `@media` block kept off-path) |
| 9 | `app/ui-primitives.css` | **Normalization layer** — shared control metrics + action-row spacing |
| 10 | `components/customer/notification-history.css` | Notification history modal |
| 11 | `app/customer-portal.css` | Customer portal palette + layout (`.customer-shell`) |
| 12 | `components/auth/session-expiry.css` | Session expiry banner |
| 13 | `components/ui/command-palette.css` | Command palette |
| 14 | `components/ui/haven-account-modal.css` | Account modal |
| 15 | `app/staff-theme.css` | **THE staff layer (2026-10-06 rewrite, last import)** — merged `manager-dashboard-theme` + `staff-ops` + `haven-tailadmin` + `fleetops` into one sheet, per-property newest-wins; all rules `.app-shell`-scoped |

Page-scoped sheets import with their chunk: `(landing-page)/landing.css`,
`(booking)/booking/search/search.css`,
`auth-vault.css`, `components/ui/haven-loader.css`.

Rule of thumb: **palettes live in each surface's scoped rules** (`.customer-shell …`, `.app-shell …`,
`.theme-light …`); **shared control *metrics* and spacing live in `ui-primitives.css`**. That split
keeps guest / booking / staff character while giving every surface the same button height, radius,
motion, focus ring, and action-row gap.

## 2. Color

Palettes live inside each surface's scoped rules (the 2026-09-09 `coastal-theme.css` overlay was
retired with the 2026-10-06 staff-layer rewrite — its file is deleted and its hexes no longer ship
in any sheet; the same hexes may remain in DESIGN-STATUS history):

- **Staff dashboards:** `.app-shell` dark FleetOps neutrals (`--db/--ds/--ds2/--dl/--dt/--dm/--dg`
  in `app/staff-theme.css`, plus `--tail-*` primitives); `.theme-light` mirrors use the
  `--ops-*` scale. Light mode is a `.theme-light` rule set (colors only — sizes/metrics inherit
  the dark block).
- **Guest / booking:** neutral ink family in `app/globals.css` — `--ink/--forest/--accent` all
  alias `#111827` (dark-consumable), `--green` `#10b981`, grays for line/muted. Terracotta
  `#c9783c` is retired from brand use.
- **Customer portal:** the `--cp-*` scale (`app/customer-portal.css`, dark base + `.theme-light`
  mirrors); light `var(--tail-*)`-adjacent values also re-declared in `globals.css` scope.
- **Extended-family retirement (2026-09-10):** descendant-local modal tokens, booking-search
  gradients, room details, QR placards, staff accent literals, chart slices, loader copy, and
  guest-email presentation were audited and moved from the surviving forest/terracotta family to
  the coastal palette. Semantic success, warning, danger, payment, and reservation-status colors
  remain intentionally distinct.
- **Staff dashboards:** `.app-shell` dark `#141815` family; light mode is a `.theme-light` rule set
  (colors only — sizes/metrics inherit the dark block).
- **Badge status families** (green / amber / red) exist in two mirror palettes on purpose:
  *public/light* = soft pastel background + deep text (`#def1e8`/`#267056`, amber `#fff0dd`/`#a45a22`,
  red `#f9e3e1`/`#a44843`); *app-shell dark* = deep background + bright text (`#173024`/`#65d3a5`,
  `#34291c`/`#dfa062`, `#351f21`/`#ef797e`). Coverage gap closed 2026-09-05: `active`,
  `on_leave`, `suspended`, `escalated` added in both contexts (see `DESIGN-STATUS` F5).
- **Room-type badge colors** (2026-09-25, migration `20260925010000`): each active room type owns
  one semantic key from an eight-color HAVEN palette — `sage`, `gold`, `ocean`, `plum`,
  `terracotta`, `slate`, `sand`, `lavender` — stored on `room_types.badge_color_key` and rendered
  by the shared `RoomTypeBadge` (`lib/room-type-badge.ts`) as `.room-type.rt-<key>` pills.
  Each variant defines a dual palette via custom properties (`--rt-bg`/`--rt-fg` for the dark
  shell, `--rt-bg-l`/`--rt-fg-l` for light theme + shared light modal panels); e.g. sage
  `#173024`/`#65d3a5` dark, `#def1e8`/`#267056` light. Null/unknown keys fall back to the neutral
  pill (`#232823`/`#a8b3a8` dark, `#e8e8e2`/`#4a524a` light). These are **type identity**
  colors only — room-status and housekeeping badge colors are separate rules and never derive
  from the type key. Swatches in the Room Types & Photos editor render as the badge itself.
  Governance (`20260927010000`): a color is reserved by active types *and* types with pending rate
  proposals; creation requires a choice (no neutral escape hatch — null is legacy-fallback only);
  the `terracotta` key is a categorical badge hue and is not the retired brand accent `#c9783c`.
  Physical rooms inherit their type's key — there is no per-room color control anywhere.

**Theming:** `.theme-light` on `<html>`, set pre-paint by the inline script in `app/layout.tsx`.
A staff light palette is a `.theme-light` rule set inside `app/staff-theme.css`. The landing is
**light-only** via `landing.css` `color-scheme: light`. A second, OS-driven block in
`design-tokens.css` is legacy and can drift — keep new dark-theme work
inside `.theme-light`-aware rules, not `@media (prefers-color-scheme: dark)`.

## 3. Typography

- **Inter** (sans) + **Playfair Display** (serif display). Bundled with SIL licenses in `app/fonts` and loaded once via `next/font/local` on `<body>`,
  which writes `--font-sans` / `--font-display` directly. `design-tokens.css` `:root` fallbacks are
  plain stacks (inert vs. the body variables — harmless, no self-reference).
- **No per-role fonts** — surfaces differentiate by palette only.
- **Readability floor (staff, raised 2026-09-05, F4):** nothing below ~9–11px for secondary text /
  row actions / table cells; metadata 8–10px; `.brand small` and captions 8px+. Density comes from
  padding and line-height, not shrinking type.
- **Mobile:** body ≥16px (iOS zoom guard lives in `responsive.css`).

## 4. Spacing

- One 4px scale (`--space-1..24`) is the source; **`gap` for sibling rhythm, not child margins**.
- Action rows (`.btn-row`, `.form-actions`, `.modal-actions`, `.customer-request-form>div`, …) are
  flex + `gap` + `flex-wrap: wrap` — buttons never touch and never overflow on narrow widths.
- A single 12px rhythm separates stacked cards/sections in the guest shell (e.g.
  `.customer-request-list-wrap`, `.customer-detail-grid + .customer-detail-card`).

### 4a. Breakpoints — the 6-step scale (HUI-008 contract)

New responsive rules **must** use one of these `max-width` steps — not an ad-hoc
width. The named scale covers phone → executive desktop:

| Step | Purpose |
|---|---|
| 360 | smallest phone (390px iPhone class gets inside this gate) |
| 480 | large phone / small foldables |
| 680 | tablet-portrait / narrow window (the existing touch-floor gate) |
| 900 | tablet-landscape / small laptop split collapse |
| 1100 | desktop sidebar + dense-grid collapse |
| 1440 | executive desktop (4+ column arrangements) |

`min-width` variants use the same numbers (e.g. `@media(min-width:1201px)`
exceptions already shipped may stay; new ones pick 1101/1441 conventions).
Migration is **opportunistic** — migrate a module's media query when you are
already editing it; do not bulk-rewrite working blocks.

## 5. Buttons — one metric system, two densities

Canonical base (in `ui-primitives.css`, overrides the three legacy `.btn` blocks):

- `min-height:40px`, `gap:8px`, `border-radius:6px`, padding 13px 20px in `globals.css`.
- Hover/active/focus 150–300ms; `:focus-visible` outline 2px offset 2px; `:disabled` not-allowed.
- `svg` never shrinks; icon buttons hold their box.

**Two deliberate densities:**

1. **Public/guest/booking** — base `.btn` at 40px (`.btn-sm` 32px, `.btn-lg` 48px opt-ins).
2. **Staff `.app-shell .btn`** — intentional compact variant at **36px / 11px** (denser panels), not a
   bug. If reviewers want parity, widen there — do not blanket-bump to 40px.
3. **Mobile (≤680px)** — everything lifts to a 44px touch floor; header CTAs collapse to an icon
   square **only** when genuinely icon-only (`:has(> svg:only-child)`), so text-only header buttons
   (Manage users, Update policy, …) never turn into blank squares (bug fixed in `ui-primitives.css`).

## 6. Forms & modals

**Large dialogs with a live result (2026-12-25, option B).** The Owner found the plain dialogs small, compact and
hard to read, and picked option B for every modal and confirmation. These sizes replace the smaller ones below.

- **Size.** Title 29px (26px on phones), subtitle 17px, labels 16px, body 17 to 18px. Nothing in a dialog is under 15px,
  except key hints and calendar cells. Footer buttons 56px, inputs 54 to 58px, choice chips 52px, close 48px, corners 24px.
- **Width.** Small 600, medium 640, large 820, extra large 1100, and 1000 with a result panel.
- **Live result.** A question that changes money, a room, a task or a drawer shows the outcome in the dark right panel
  while the person fills it in (`aside` on `askForm`, `askPrompt`, `askConfirm`, `askRoom`). It goes under the fields on a phone.
  Build it from `SideSlip`, `SideRoom`, `SideTicket`, `SideDrawer` or `SideRoute` in `components/ui/modal-parts.tsx`;
  the staff dashboard's versions are in `components/manager/action-asides.tsx`.
- **Detail dialogs** use the panel too. View details shows the stay price, staff Room N shows whether the room is in use, clean and
  who is next, and Change your reservation shows the stay and price after the change. On phones, `modal-brief` repeats the main number in the footer.
- **Simple questions** ("Leave without saving?") stay one large card with no panel.
- **Fields.** A required choice of up to six becomes chips, not a select. Peso amounts use the `money` field.
- **Footer.** The main action fills the footer with the way out beside it. On phones they stack, main action first.
- Styles live in `components/ui/Modal.css`. A dialog's own file must not go below these sizes.
- **Menus and pop-ups** (dropdowns, calendars, room actions, notifications, account menus, New reservation, messages, menu width) use the same scale:
  main text 16px, small text 15px, rows and buttons at least 44px. Sizes live in `components/ui/popups.css`; add a new pop-up there.

**One look for every modal (2026-12-24).** The Owner picked look A for all modals and
look B for New promo code only. This replaces the ink branded header.

- **Look A.** Plain header in the panel color with a round close.
  The answer comes first (`ModalAnswer`, 34px value on a soft panel), then label and value rows
  (`ModalRows`), then a note only when something needs attention (`ModalNote`: ok, warn, bad, info).
  The footer names the action ("Extend to Sep 15, 2026", not "Confirm") and never scrolls away.
- **Look B.** `Modal` takes an `aside`: the form on the left, a dark live result on the right.
  On a phone the result goes under the form and the footer repeats the main number.
- **Tokens.** Colors come from `--modal-*` in `components/ui/Modal.css`, set once for staff light,
  staff dark and the guest portal. The public website stays light. Do not write fixed colors in a dialog.
- **Place.** A dialog is centered on desktop
  and a full-width bottom sheet on a phone.
- **Red** is only for actions that end or remove something.
- Final actions stay in the footer, joined to the form in the body with the native `form` attribute.

**Dialogs shaped by their job (2026-12-25).** The Owner chose a layout per dialog for the ones look A did
not fit. Reuse these parts from `components/ui/modal-parts.tsx` before making a new one.

- **Ask the question in the title** ("Why is this shift short?", "Who goes in room 104?").
- **Live result aside** (look B): drawer count by bill, refund receipt, pickup time, report dates.
- **`ModalChange`** for confirmations: what it is now, then what it becomes.
- **`ModalChips`** for a short list of reasons or people, instead of a select.
- **`ModalAction`** for a list of things to do, with one primary action first.
- **Sticky note** (`.modal-memo`) for handovers. **Queue** (`.modal-queue`) for skipping or retrying a message.
- **Report dates**: two months, plus and minus one day, Earlier and Later, and shortcuts, up to 90 days.
- **Own look on purpose**: the dark lock screen, the driver name sign (yellow on black, plate below),
  the room photo viewer (photo strip, with facts, price and the booking button beside the photo) and the hotel gallery.
- **Leaving unsaved guest details** uses `LeaveBookingDialog`, not the browser prompt. Navigation goes through
  `leaveBooking(go)`. Closing the tab still shows the browser's own prompt.

**Check-in and check-out (2026-12-27).** Use Split with the
searchable guest queue from Board. Open Arrivals or Departures on demand
and search by guest, room or reference. Keep the current stay in view.
At check-in pair the guest’s registration, ID, time and folio with ready
rooms, then show final review. At check-out pair guest and room with the
itemized folio, keep the amount due visible and confirm release separately.
The check-out exception path also asks whether the guest has left.

Bookings review keeps the ink header, stay strip and Overview, Folio,
Requests and History tabs. Pair the first readiness issue with guest
and room links. Put additional blockers under a disclosure. The status
includes the assessment time and refresh control. Staying guests uses a
compact register with the saved-member tally, a labeled incomplete
notice, guest names followed by primary or companion details,
and a quiet information and Refresh line. The primary row starts the prefilled
edit draft. Companion entry opens only after a saved primary exists. Drafts
show Pending save and do not increase the registered tally. Its edit fields
expand within the register and stack on phones. The scrolling body retains
the recorded financial, request and room history in
their respective tabs. The fixed footer keeps the folio link and
Reservation tools within reach. Actions follow the signed-in role. Tabs support arrow-key navigation and stack
the cards on narrow screens.

The Deposit Verification section uses a two-pane review workspace: queue on
the left, selected payment and proof on the right. Compact metric cards and
queue filters surface manual reviews, past-SLA items, provider waits, and
history. On phones the queue and detail become separate views with an explicit
Back control; decisions stay in a reachable footer. Accounting's verify/reject
actions open a confirmation dialog, while Front Desk has a read-only view and
no private proof preview. All status colors use staff theme tokens in light and
dark mode.

Billing's deposit/stay-payment detail entry point uses `PaymentDetailsDialog`, matching the
user-supplied green-header receipt reference (2026-11-04), with the actual
HAVEN Hotel & Residences name and shared `HavenLogo` mark (white on the green
header in both themes). Garden Twin is a room type, never the hotel brand. This
scoped exception keeps cream paper, subtle leaves, dotted rows, sage Paid/clay
Cancelled chips, a beige total strip and scalloped bottom in
both themes. The responsive follow-up replaces screenshot-sized geometry with a
560px preferred desktop/laptop width (90vw cap), a tablet width capped at 520px,
and mobile width `100vw - 24px` with 12px minimum side margins (≤680px). Height
is automatic, capped at 88dvh/720px with safe viewport margins; short windows
prioritize the available height. Titles use 26–34px, values 13–15px and labels
10–12px with fluid padding. The branded header and its 44px X control remain
outside the keyboard-accessible scrolling record; the redundant bottom Close
button is removed, with balanced paper padding below Total. Proof content expands the
scroll region. No scale transforms. Values remain live. The common title is
Payment Details; Purpose distinguishes the payment type. The same detail-row
component renders both sections. Deposits include Expected Deposit and over/under
comparison. Payment Details is a read-only record. Pending Xendit payments show
provider settlement status. Legacy manual submissions show their recorded status and proof.

- `.form-actions` / `.multistep-actions` right-align with a 10px gap; the multi-step **Back** button
  sits alone on the left, Cancel + primary hug the right. No spacer elements — the old
  `<div style={{width:80px}}/>` was removed and replaced by
  `.multistep-actions > .btn:first-child:nth-last-child(3){margin-right:auto}`.
- On ≤480px, action rows become `column-reverse` full-width buttons — primary first, Cancel/Back
  beneath.

## 7. Focus & motion

- `:focus-visible` on every interactive element (buttons get an explicit ring in
  `ui-primitives.css`).
- Micro-interactions: 150–300ms; active presses nudge (`translateY(1px) scale(.98)`); fully disabled
  under `prefers-reduced-motion` (`responsive.css`).

## 8. Public booking search

Guest audit changes retain the Haven identity and use the existing booking
motion, controls and type. Unavailable dates offer Edit stay dates first.
Inventory and the booking channel have distinct messages. Correctable search
errors stay in the editor beside the rejected values. Inside a narrow
confirmation card, the Digital Express Pass stacks its code, instructions and
actions. Mobile portal search remains available in the menu, and the floating
concierge is hidden during phone checkout so amounts and actions stay clear.

**Approved prototype implementation (2026-11-11):** Room-type selection opens a
dedicated numbered-room page, preserving the neutral Inter/Playfair Haven identity.
Three desktop room columns collapse to two at900 and one at480. Unavailable rooms
remain gray, last and unbookable; details and full-photo access remain available.
The account page carries the selected room above log in/create account (section 26). Guest/review/payment/confirmation retain room identity. A shared searchable
flag/calling-code mobile input defaults toPH+63 and preserves the normalized number
in form submission. A keyboard-focusable range calendar supplements the editable
stay dates. These are real catalog/availability screens, not the static sample data.
Browser visual verification is pending; see the feature QA report.

**Landing Featured Stays (approved 2026-11-07):** The supplied reference and
reviewed prototype replace the horizontal four-card track with a two-column,
two-row comparison for the four current active room types. Each white rounded
card pairs 46% photography with 54% details: display heading, room facts,
description, up to four warm neutral amenity chips, three image-selection
thumbnails and the base-rate/Explore room row. Catalog content and photo order
are admin-managed. The shared full-photo viewer shows uncropped room/bathroom
images and the rest of a longer gallery. Above 900px the four desktop types fit
the 2×2 comparison beneath the nav. At 681–900px the cards use two columns with
photography above details. At 680px and below they form one vertical column.
The section grows with its cards using normal page scrolling. Full descriptions,
amenities, thumbnails and booking actions have natural space, with 16px description
text. Extra desktop types remain scrollable inside the region; short desktop
landscape/zoomed windows use normal flow. All image controls have visible focus
and 44px minimum targets.

Public room search, room selection and guest details extend the Haven landing-page identity.

- Room search keeps the Haven wordmark and a sticky navigation bar. Center the desktop links between the brand and account/stay controls. Use **Edit stay** for a dated search and **Add dates** for browsing. Keep this action visible beside the mobile menu. Breadcrumbs communicate location and a wide-screen indicator communicates booking progress.
- Search, exact-room selection, and My Stay's Find a Room share a compact disclosure for dates and guest count. Room photos and rates appear ahead of the date editor when it is closed. Card and navigation actions open the editor, and searched results keep the stay and rates that were last checked.
- The summary includes the number of nights. Place the room count and sort control above the results. Wide cards align the photograph, room details and rates in three columns. Rates move below details at 960px and photos stack above them at 820px. Booking help follows the rooms.
- Availability comes from inventory. Pair a static status dot with a readable count. Keep the photo viewer visible on touch screens and respect reduced motion.
- Show the room type photo, shared amenities and rates once above the list of room numbers. Each row includes the floor, availability, its own amenities and the applicable booking choices. Keep unavailable rooms legible and disable their booking action.
- Use a compact checkout header for guest details. Keep the selected room, dates, deposit and balance together alongside the form. On narrow screens, provide links between the form and the summary so guests can check the price without leaving the page.
- Support copy must remain operationally truthful: live inventory, the configured 15-minute hold, and deposit/terms disclosed before submission. Do not add invented ratings, scarcity, guarantees, sustainability claims, or chain-wide claims.
- The booking routes share search styles and scope room selection and visitor checkout in `rooms.css` and `details.css`. Shared booking validation, availability, rates, and reservation behavior remain in their existing components and domain libraries.

**Express check-in.** The public kiosk has a Haven header and a visible Front
Desk help link. Its camera states, retry action, manual QR-code entry, errors,
and success screen share a compact layout. The manual field takes the code
encoded on the Express Pass. A signed-out verification attempt links back to
sign-in while preserving the kiosk destination.

## 9. Customer payments & folio

Payments uses a stay directory and one selected bill. With multiple matching stays,
a navy summary separates outstanding, paid, credit and settled figures. Counts
and totals follow the guest's authorized, filtered stays. Search and the stay and
payment filters keep their URL state and pagination. A single result puts its own
figures first. Narrow screens switch between the directory and the selected stay.
Keep the payment breakdown, history and eligible receipts together. Use text for
status and show missing amounts explicitly. Receipt actions remain guest-specific.

## 9a. Customer rewards

The page thinks in pesos (Owner's pick, 2026-12-26). One panel has two halves: the discount the guest has now, on
the tier's metal color, and a slider that shows what a next stay would earn and when it moves them up. The history
below names each change in plain words with the points left after it. Tier rules sit in one closed section.
Do not list a benefit the hotel has not confirmed: the page shows points and multipliers only.
The API payload stays authoritative, and the estimate uses `lib/loyalty.ts`, the same rule as checkout.
Styles: `components/customer/loyalty-summary.css`.

## 10. Module quick-overview cards (staff dashboards)

The former joined strips opt into the shared workload presentation in
`ModuleSummaryCards`. Use `layout="workload"` for counts and
`layout="amounts"` for ledger rows with exact currency. Give each metric
its own neutral surface, a short operational hint and a semantic icon when
space permits. Keep hints visible on phones. Keep filterable cards as
buttons with a distinct pressed state. Guest Requests has its own filters
and read-only summary. Other overview and reporting components retain
their existing layout.

**Housekeeping (2026-12-28).** Split opens a short task list beside the room
handoff. Floors groups rooms by their saved floor and opens details on demand.
Focus is the phone default with one room, a task picker and a short Up next
list. Keep all three layouts switchable and preserve the selected task and
checklist draft. Show the room, one status with an icon, arrival, attendant
and next permitted action first. Put times and secondary facts in activity.
Keep high-priority, arrival, active work and inspection filters, suggestions,
workforce details and Guest Requests accessible. Owner uses the same layouts
for read-only oversight. Show older work under Room Details → Housekeeping.

`ModuleSummaryCards` (`components/manager/module-summary-cards.tsx`, styled by the
`.mod-kpis` / `.mod-kpi` block in `app/staff-theme.css` — dark and `.theme-light`
mirrors) is the single pattern for the compact operational snapshot at the top of a staff
module. Each card is label / strong value (count or peso total) / one-line hint / icon chip.
It is deliberately **not** the big Overview `metric-card`: 10px label, 22px number, 9px
hint, 13–14px padding — dense enough to read as a snapshot above a table.

- **Tones are accents, not backgrounds.** The four semantic tones (`attention`, `today`,
  `active`, `done`) tint only the icon chip background; the card surface stays neutral.
- **Clickable where a filter exists.** A card with a `queue` renders as `<button
  aria-pressed>` and drives the module's existing filter state (Reservations queues,
  Transportation queues, Approvals workload filters, Front
  Desk report history). The report cards replace the old status chips. Cards without a
  matching filter (e.g. Reservations "Active" or "Arrivals needing prep") are informational
  `<article>`s. Selected state = ring/border via `aria-pressed`, not color flips.
- **Counts are the filters.** Values derive from the same predicates, the same grouped
  queue (Housekeeping), and the same Asia/Manila `today` string as the module's filters,
  so card == chip == table rows. Guest Requests keeps role-wide KPIs separate
  from searchable queue counts as described in Front Desk 2H.
- **Ordering is fixed.** Page title → cards → filter chips → search → table; the strip is
  the module's snapshot, read before any control.
- **Grid: one row, any count.** `repeat(auto-fit,minmax(0,1fr))` keeps 2–6 cards on one
  row with equal columns. ≤1000px → 2 columns, with an odd last card spanning the full row
  so nothing dangles; ≤480px → 1 column. Zero is a valid value and renders; the workspace
  loading gate means no false zeros while fetching.
- **Haven Activity** shares read-only Audit trail and Security events between Owner
  and Admin. Desk opens a list beside one selected event. On narrow screens open
  the details in a sheet. Timeline groups expandable rows by hotel date and
  shows the chart. Desk can also reveal it without leaving the selected event.
  Keep full-period counts separate from the filtered timeline and selected interval.
  Default to Breakdown, with an interactive legend and distinct
  line patterns for the permitted categories. Keep curves within measured counts.
  Total activity combines the filtered series. Compare shows one metric across
  adjacent periods on a shared scale. Place a thin guide behind the curves and show
  counts together below them. For coincident points, select the interval before
  choosing a category. Support tap, keyboard and a compact interval picker.
  Open Custom beside its trigger with the shared compact calendar. Select one day
  or pick two dates in either order. Limit the inclusive range to 31 hotel days.
  Keep direct entry behind the pencil and commit only on Apply dates.
  Keep the event list in the current period even when comparing earlier counts.
  Keep before and after values together. Distinguish failed attempts from verified
  attribution, missing evidence from unchanged fields and unavailable reads from zero.
- **Haven Security (2Y)** lets Admin compare the sign-in journey for a new
  guest and staff. Pair selectable steps with dated email diagnostics.
  Preview the effect of OTP and session edits before review. Use the same
  before/after table for reviewing a policy and reading its history. Recovery
  uses the Activity date picker, status totals and the same Desk and Timeline
  controls. Show request, verification and completion separately. Inspect a
  recorded photo only on demand. Keep absent evidence distinct from failure.
- **Haven Access (2X)** gives Admin and Owner one searchable directory with scoped
  workload buttons, an Inbox on desktop and one focused profile on mobile. Keep
  the account identity, access state and consequences next to each action. Show
  read-only reasons for protected profiles. Keep recovery links out of notifications
  and history. Use the fixed role catalogue for both profile permissions and the
  read-only role comparison. Group matching entries once. Show account details by
  default, with permissions and history on demand. Reset to Details on a new selection.
- **Admin governance modules** share the workload strip, search-first toolbar,
  filtered counts and clear-filters empty state. Hotel Policies Studio groups the
  rules into five subjects. Keep typed controls alongside draggable times and
  refund days. Offer the guest preview on demand. Preserve edits when switching
  subjects and review the combined changes before saving. Keep other recorded
  settings and the link to payment setup in Other settings.
- **Payment Diagnostics** shows the saved checkout state and setup evidence first.
  Keep the interactive guest preview independent of real settings. Identify the
  affected bookings and require a reason before changing checkout. Only Owner
  gets the history dialog. Use the same layout in Admin System Health.

- **Public pages (2026-12-24).** One light header on every public page carries the chosen stay. Room cards
  show the price for the whole stay, facts drawn to scale, and a two-room comparison. The guest
  portal reuses the same list with its own tokens, light and dark. The concierge opens on the
  guest's own stay and requests; the AI answers only when asked.
- **Data toolbar convention (search-first).** Every combined search/filter surface
  follows the same DOM and visual order: search → quick-filter badges → advanced
  filters → results. Search updates after a 350ms debounce and never needs Apply;
  quick filters and `HavenSelect` changes apply immediately. `All` is first and is
  the default unless the workflow explicitly opens a scoped queue. ≤720px keeps
  the same order while stacking full-width; customer touch targets rise to 44px.
  Search inputs carry accessible labels and clear controls. See
  `docs/HAVEN_UI_STANDARDS.md` for the canonical primitives and migration rules.

- **Front Desk workstation density.** Bookings keeps Desk, Calendar and Billing beside
  the booking actions, with compact summary metrics above the existing
  search/filter sequence. The calendar retains sticky time and room references.
  Automatic Room Management cards use shorter photos on short workstations.
  Incoming desk alerts use the header bell, while a transaction can still show
  its own feedback. The staff foreground token keeps sidebar group labels
  readable in both themes.

## 11. Dropdowns & selects — one Haven language, two mechanisms

`HavenSelect` (`components/ui/haven-select.tsx`, styled by
`components/ui/haven-select.css`, tokens `--select-*` mapped to the coastal
palette in both `.app-shell` dark and `.theme-light` mirrors) is the single
shared dropdown primitive. Zero dependencies beyond `lucide-react` (no
Radix/shadcn — banned in `docs/ui-motion-guidelines.md`).

- **Filter/selector UI uses `HavenSelect`** (button + listbox): 44px trigger,
  11px radius, pale-teal selected row with a right checkmark, grouped options
  where the native control used optgroups, ≤720px full-width triggers with a
  60vh scrollable menu. Keyboard: arrows/Home/End + Enter + Escape, focus
  returns to the trigger; the menu carries "<field> options" as its label so
  it never collides with the trigger's accessible name.
- **Form data-entry keeps the styled native `<select>`** (same border/radius/
  focus/error language + custom chevron via `haven-select.css`): mobile
  pickers, form validation, and date/time inputs are untouched. Never nest a
  `HavenSelect` inside a `<label>` — labels forward clicks on non-interactive
  descendants to the toggle and would reopen the menu; use the neutral
  `.haven-filter` div (filters) or `.arrival-field.haven-field` div (forms)
  with the trigger's stable `aria-label` as the accessible name.
- **Out of scope by design:** action menus (⋮/profile/New-reservation),
  date/time inputs and the room radiogroup keep
  their own semantics and share only radius/type/shadow. Expected arrival is
  exactly such an input — a native `<input type="time">` beside Nationality,
  the same control as Pickup time under Need a ride.

## 12. Reports and Executive Reports

`HotelReports` in `components/manager/analytical-report-panel.tsx` is the shared
Manager and Owner entry. Use one title and the Performance and Daily operations
switch. Front Desk goes straight to `FrontDeskReportsPanel`. Notifications and
shift close-out can open a particular daily report directly.

- **Performance.** Keep the date presets, filter scope and export together.
  Let the user select a measure, point or week and inspect the contributing days.
  A saved day links to its exact version. Returning from a daily report or
  forecast accuracy restores the chart selection. The Daily figures tables
  provide the underlying values for both periods.
- **Breakdowns.** Open bookings and rooms, service, recurring maintenance and
  forecast accuracy on demand. Show booking filters only where they apply.
  Include the applied filters, coverage and both periods in exports.
- **Review.** Keep submit, acknowledge and return actions separate from
  downloading. A revision preserves the old snapshot and the reviewer's note.
  Keep Manager review and Front Desk submission controls out of Owner views.

## 13. Known-open items

- **F6 — landing double-styling** (`globals.css` vs `landing.css`): **closed 2026-09-07** — the
  interactive landing redesign consolidated every landing rule into `app/(landing-page)/landing.css`;
  `globals.css` / `guest-booking.css` / `responsive.css` keep only shared primitives (`.btn` family,
  `.eyebrow`, `.brand`, focus-visible, `scroll-padding-top`).
- **`.customer-status` vs `StatusBadge`** convergence on the guest portal: started 2026-10-18 —
  payments surfaces now render StatusBadge (with label passthrough preserving the
  STATUS_LABELS copy); remaining `.customer-status` consumers (reservation detail,
  transportation list) migrate when edited next.

- **Stage 3a StatusBadge entity-map unification** (2026-10-20, commits 6309c1a, 83824a5, 85001c2):
  retired informational `badge ${...}` spans across manager, owner, catalog, guest requests,
  housekeeping, staff duty, transportation, unified room matrix; unified to `StatusBadge`
  with canonical vocabulary (haven-status tokens in `haven-data-controls.css`). Tone
  canonicalization: checked_in→green (was amber), assigned→amber (was amber), audit chips
  info-blue (was amber), inactive→amber (was red), info→blue (was neutral). Raw `.badge`
  families retained: advance buttons (→ `.room-advance` in `haven-data-controls.css`),
  loyalty tiers, source badges, nav badges, demand badges, gateway badges, customer
  portal pills. Generic `.app-shell .badge.*` rules removed from `staff-theme.css` (86 lines);
  scoped families retained (room-card header, room-rack, grp-inventory, tp-table,
  grp-approval, owner-workspace). `.room-advance` added to `haven-data-controls.css`.

## 14. Universal interaction foundation

`HavenDataToolbar`, `HavenSearchInput`, `HavenFilterBadges`, `HavenEmptyState`,
`HavenButton`, `HavenSelect`, `StatusBadge`, `Modal`, and `TablePagination` form
the shared behavior layer. Customer and internal contexts keep different density
and surfaces while sharing keyboard, focus, state, responsive-order, and feedback
semantics. The complete contract and reference consumers are documented in
`docs/HAVEN_UI_STANDARDS.md`.

## 15. Modern Luxury Hospitality SaaS (official direction, approved 2026-09-19)

Reference: `reference/` (Executive Overview + Executive Operations images) plus
the written brief. One token family, two densities (D-017); dark toggle kept
with light default. Reproduce the reference's visual language, never its sample
content — KPI figures always come from authoritative sources, never fabricated.

- **Page hero.** `PageHeader` (`components/ui/Navigation.tsx`) is the single hero:
  `variant="default"` is the compact premium header (forms, settings, dense
  screens); `variant="band"` is the full deep-teal band (dashboards, major
  module landings). Same markup either way. Band tokens `--hero-*` live in
  `design-tokens.css`; the band is a fixed self-contained surface (both themes).
- **KPI cards.** `ModuleSummaryCards` (`components/manager/module-summary-cards.tsx`)
  is the canonical card grammar (label / value / hint / icon chip, queue-click
  where a filter exists). Deltas render only from computed comparison data.
- **Tables.** One grammar: white rounded container, small-caps gray headers,
  hairline dividers, pastel status pills, right-aligned text row-actions,
  footer "View full…" link. The unused TanStack `DataTable` was deleted
  (2026-09-19); surfaces keep their existing tables until converged onto this
  grammar phase by phase.
- **New CSS uses tokens.** The repo-wide hardcoded-hex sweep is deferred to the
  final consistency phase; all new rules reference `design-tokens.css` tokens.

## 16. Organization Executive Dashboard theme — staff pages (2026-09-20, D-025)

Authoritative spec: `reference/design.mdd (1).txt` (FleetOps Executive
Dashboard language, adapted to hotel operations — tokens and grammar only,
never fleet content). Applies to **staff pages only** (every role dashboard,
module, table, form, modal, report, notification surface under `.app-shell`,
plus staff-only `qr-placard`). Landing, customer portal, booking flow, and
auth screens are explicitly out of scope and untouched.

- **Delivery mechanism:** `app/staff-theme.css`, imported last in
  `app/layout.tsx`. Every rule is scoped under `.app-shell` (dark base) or
  `.theme-light .app-shell` (light default) and wins by import order at equal
  specificity — no shared-file edits, no `!important` sprawl.
- **Palette:** Midnight Ink `#111827` (primary buttons, active nav, primary
  text), Cool Paper `#f3f3f3` (light floor), Surface `#ffffff`, Slate border
  `#d1d5db`, secondary `#4b5563`, muted `#6b7280`, status
  `#10b981/#f59e0b/#ef4444/#3b82f6`, Deep Navy `#0b132b` reserved for the
  HAVEN AI intelligence pill. Small status text uses 700-level variants
  (`#047857`, `#b45309`, `#b91c1c`, `#1d4ed8`) over ~10% tints.
- **Type:** Inter only on staff (no serif display); Display 22/600, Title
  18/600, panel title 15/600, Body 14/400 (tables 13), Label 12/500, Caption
  11/400; tabular numerals for financial/room/date/ID/report figures.
- **Shapes:** controls 12px, cards/panels/modals 16px, KPI/stat cards 24px,
  micro 4–8px. Shadows structural only (rest/lift/float); KPI hover lifts
  `translateY(-1px)` on a 280ms tactile curve; page entrance is a single
  0.6s fade-up; all gated on `prefers-reduced-motion`.
- **Headers:** the deep-teal `PageHeader variant="band"` hero is retired on
  staff (manager overview + all 10 owner sections now `variant="default"`);
  cross-role `.page-title` bands, the admin command band, and the
  staff-duty/housekeeping heroes are flat executive headers in the override
  layer. The `.band` variant itself is untouched for other consumers.
- **Cards/panels/tables/badges/buttons/forms/modals/charts/AI:**
  ModuleSummaryCards and overview `metric-card`s share the 24px stat grammar
  (tinted icon chip, 30px/24px semibold tabular value, note + muted trend;
  linked cards are buttons with `aria-pressed`, focus ring, press physics);
  panels carry title/description/`View … →` with skeleton / `role="alert"`
  error / truthful-empty states; tables keep search→quick-filters→advanced→
  results order with All-first; one state = one color (DB status strings
  unchanged; room-type identity keys preserved); primary = ink, secondary =
  white/ink, danger = muted red; modals 16px with ink branded headers
  (staff-scoped); chart heights 220/260/300; the one donut (`roomMix`)
  genuinely partitions room inventory, so the Partition-Only rule holds with
  no change; severity travels on tinted chips, never border bars (owner tone
  insets removed); no pulse/beacon on static records (none existed).
- **Dark variant kept + refined** (user decision, plan phase): ink-family
  surfaces, white primary buttons, same token names.
- **Superseded for staff only:** D-024 teal band hero, dark-green shell,
  7–9px micro-type, decorative metric-card stripes. Landing/customer/auth
  keep their existing systems.

## 17. Session warning (2026-12-24)

- No header shows a permanent countdown. In the last five minutes staff see one band:
  "You will be signed out in m:ss" with **Stay signed in**. Guests keep the guard without the band.
- Screen readers hear it when the minute changes, not every second.
- Expiration opens a blocking, focus-directed dialog with one action:
  **Sign in again**.

## 18. Role-based overview composition (2026-09-21)

**System Administrator overview (2026-12-08).** The approved governance desk
uses a compact 22–26px title band, four linked summary cards, a filterable
review queue with selected evidence, and separate System posture and audit
activity cards. Signals come from live account flags, recent failed-auth events,
and confirmed System Health probes; unknown checks are labeled rather than
shown as healthy. It stays inside the Admin shell and stacks panels on narrow
screens. The HAVEN AI button remains available without an initial preview
covering the landing content. Other roles keep their designated dashboards.

Staff overviews share the shell and role-scoped `DashboardData` payload.
Each role chooses the composition and queues that support its work.

- **Manager:** decisions-first — `Decisions & exceptions` panel leads
  visually (`order:-1`, DOM unchanged) with approvals, escalations, and a
  Predictive Insights link; occupancy-area chart retained (only role with
  one, plus Owner Reports).
- **Dashboard views.** Open Brief for Manager, Owner, Admin, Front Desk,
  Housekeeping and Maintenance. Use the shared sliding switch to open Timeline.
  Pair the next permitted action with a role-specific chart or progress view.
  Retain visible warning labels, especially when a room looks ready but the
  guest requires review. Show recorded clock times only. Place selected event
  details beside the schedule on desktop and below a short list on phones.
- **Manager Today panel** stays under the Manager command center with operational
  summaries and booking links. Financial amounts stay private to Front Desk.
- **Shift homes for Maintenance and Housekeeping (2026-12-24):** `components/shift/shift-kit.*`. One card says
  what to do now, why, and has one main button. A dark plate carries the room number. Finishing shows
  a short "done" moment, then an Undo for 8 seconds (30 at most while the note is pointed at). Everything else is quieter below or at the side,
  and empty panels are hidden. Room color always comes with an icon and words. Taps are at least
  44px. Motion stops under reduced motion. Never say a room is Ready before the server does.
- **Owner decisions (2U)** uses the same Brief. Open on pending exceptions,
  critical first, then oldest escalation. Show why the case was referred and
  what authorization will do. Repeat the impact inside the confirmation.
  History separates the Owner's decision from guest acceptance and execution.
- **Owner · Haven Oversight (2T)** starts in Floor map for Operations and
  Departments. Direct queue links open Watch. Keep search, sorting and filters
  available. Use one labelled row per floor, separated buttons for rooms and a
  consistent center line for room and warning icons. Stack labels above the
  room buttons on phones. Keep linked work in the desktop dialog or mobile sheet.
- **Owner · Haven Executive (2S)** pairs authorizations with revenue trends. Lead
  with room revenue, then booked occupancy, ADR and RevPAR. One comparison selector
  drives signed changes and keyboard-accessible details. Pair completed nights with
  the next 30 booked nights. Solid and dashed lines, distinct markers, persistent
  values, a calendar and a table expose the same comparison. Group booking sources
  with cancellations, then current operations with department follow-ups. Keep
  operational monitoring separate from authorization. Use the staff theme in both
  modes, with button actions and a compact two-column layout on phones where it fits.
- **Manager · Haven Brief (2R)** leads with the first active priority, then shows
  three areas by default. Use a separate filter for decisions, keep cleared areas optional,
  and show source failures outside the clear count. The daily agenda combines arrival
  notes per stay and distinguishes overdue departures. The weekly trend pairs solid
  booked circles with dashed expected squares. Break at missing estimates. Date buttons
  update both occupancy and scheduling. The full table stacks on phones. Finish with
  the dated financial snapshot and masked guest reviews with expandable comments.
- **Front Desk · Haven Today (2026-12-20)** uses the hotel date and
  update time, one large next task with its button and Skip, a line of four linked counts, and the
  rest of the tasks ranked by urgency and time.
  Each booking gets one row with the current blocker, the next permitted action and
  expandable notes. The schedule opens in Timeline. Room readiness
  compares clean supply with arrival demand by type. Shared drawer amounts retain
  centavos. Shift follow-ups and recent bookings link to their existing workspaces.
  Use the staff shell tokens in both themes. Narrow screens keep two cards per row
  and put priorities first in one page scroll. Respect reduced motion.
- **Accounting:** financial card set (pending verifications with oldest-age
  hint, past-SLA, pending refunds, collections, outstanding, refunds today)
  + `Pending financial actions` panel; no occupancy chart.
- **Housekeeping:** the shift home leads with current tasks and Manila-day
  progress. On phones the bottom navigation provides Home, Tasks, Rooms,
  Requests, and More. `app/housekeeping-theme.css` scopes the role shell and
  its dialog portals, and since 2026-12-09 its `--hk-*` values follow the shared
  staff palette (§16): Cool Paper, white and Midnight Ink in light mode, navy
  neutrals with white primary buttons in dark mode. The earlier warm ivory and
  champagne palette is retired. Status follows §21: green completed, amber
  pending and urgent, blue in progress, red only for danger (maintenance
  blocks, errors, out of stock). Queue cards carry no colored border bars.
  On phones (≤680px) a task card shows one full-width primary action and its
  other actions in a three-up 44px grid, and pressable controls scale to
  0.97 on tap (off under reduced motion). The hotel image appears on Home
  with an ink shade. Room cards use a bed icon when the operational data does
  not include a photo.
- **Maintenance:** the task-first queue replaces the chart and room-activity
  panel. The `Needs attention` panel avoids duplicating queue items and still
  lists cross-department approvals.
- Overview action items link to existing module sections only (never to a
  filter the target module does not support); counts are the same
  predicates the modules use. `overview-role-<role>` scopes composition
  CSS; `≤1000px` stacks `.dashboard-grid` to one column.
- Customer `/account` stays the dedicated personal dashboard (stay hero,
  attention list, folio/requests/notifications cards, quick actions);
  `/my-reservations` stays the separate history module. Start with the selected
  Stay pass and switch to Calendar inline. Keep date range, reservation status,
  balance when known, pass and detail actions together. Overlapping stays have
  a reservation picker. Never present a sample photo as the assigned room.

## 19. Predictive Analytics workspace (2026-11-22)

- The Owner view uses a compact white title band with an unboxed forecast
  status, calculation and saved times, and the forecast period. Its occupancy
  view shows seven selectable hotel nights as paired booked and expected bars
  on a shared 0–100% scale. Selecting a night updates the connected detail.
  Other roles retain the standard workspace header and charts. The Owner's
  longer forecast horizons retain their existing outlook presentation.
- **Analytics "How to read this" (2026-12-19):** a 44px disclosure under every forecast header,
  closed by default (summary ends in Show / Hide). Three columns (What it shows, How to read it,
  What to do with it) that stack at ≤860px. Shell tokens only, no motion.
- Occupancy Forecast, Demand & Rate Forecast, Housekeeping Workload,
  Inventory Consumption and Recurring Maintenance Risk share the Manager
  shell, staff theme tokens and workspace tabs. Seasonal Outlook and
  Forecast Accuracy remain available through the same navigation.
- Each view starts with its date range or evidence window. A KPI strip leads
  into a chart and a plain-language summary. Supported accuracy previews use
  saved matched comparisons and link to the detailed evidence. The main
  grid uses available workspace width after the sidebar. Compact laptops
  get a full-width chart with summary cards below and four compact KPIs.
  The pricing table follows its chart within the same column. The summary
  rail shifts below that column on compact desktop workspaces. A compact
  view selector complements the sidebar, and the workspace caps at 1740px.
  Scrollable tables retain their columns and keyboard focus.
- Occupancy uses an area timeline with a solid recorded series, dashed
  forecast series and a Today divider. Booked occupancy is available in the
  daily breakdown and on chart dates without a prediction. Housekeeping uses
  paired bars for checkout cleans and estimated hours, highlights its
  busiest date by task count, and provides a separate accuracy chart.
  Inventory shows daily logged usage and the projected daily
  mean for the selected item. Maintenance charts recorded weekly work
  orders for flagged issues and shows priority, evidence and a suggested
  action for the selected pattern.
- The occupancy chart offers 7, 30, 60 and 90 days as four 44px buttons. Longer views add a shaded
  likely range and say in words where the estimate becomes less certain and then only a rough guide.
  Point markers are dropped above 40 nights.
- The Occupancy **Forecast accuracy** card leads with one plain sentence ("Usually off by about
  6 points"), then the same figure by days ahead. MAPE and the method sit in a disclosure. Without
  enough past nights it says so and shows no score.
- Pricing labels the effective selling rate and suggested nightly rate
  separately and identifies hotel-wide occupancy as booked or expected. A
  room-type filter scopes the nightly rate series on the secondary currency
  axis. The rate table has a stay-date filter and a shortcut from the
  featured recommendation. The review action exposes the selected count
  across filters and keeps those dates selected until review. The page
  headers use existing Haven photography and the staff sidebar retains
  its standard background.

## 20. System Health and Integration Status · Command

Use four state filters above Guest experience and Infrastructure. Each service
opens a focused dialog. Sort by severity and keep the selected service open
across refreshes even when its severity changes. Show the
recorded time, service state, staff impact and relevant action together. Keep
unmonitored services, unavailable evidence, failed refreshes and confirmed
outages distinct. Diagnostic copies exclude audit actors. Show pending and
remote-only migrations together in Differences. Keep dates marked when
approximate. Wrap identifiers and names on mobile. Confirm a reminder run or
retry before sending and keep its returned outcome with the job.

Keep Live and Test separate on Integration Status. Lead with partner status
and messages holding up later work. Place attempt history and identifiers in
the message dialog. Show the scope and consequence of each review action.
On Admin Forecast Accuracy, combine the comparison with keyboard-accessible
daily values and open the full evidence table on request.

### Haven Command and Spaces (3A–3B)

Keep urgent evidence and its source action together on the Admin dashboard.
Use the existing Pulse service vocabulary. Show the audit timeline and latest
events for the same period. Keep unknown checks separate from confirmed alerts.

Room Configuration opens Floor Studio. Group by floor and wing, label the
diagram and keep selected room details beside it or in a dialog on mobile.
Directory is for finding a room and Workshop compares amenity exceptions
against type defaults. Preserve filters across views. Show occupancy and
housekeeping apart from inventory status. Explain restricted edits before confirmation.
Show changed fields only in the review. Keep catalog publication, rate review
and archived states explicit and label illustrative cover photography.

Room Types & Photos uses Studio across Manager, Owner and Admin. Lead each
card with the cover, publication state, room facts and nightly base rate.
Show pending pricing separately. Keep the roster, photo order, rate plans,
guest preview, history and archive checks in the selected room type.
Keep Breakfast beside Rooms and label estimates clearly.

### Haven Governance (3G)

Lead with how many accounts can sign in, then what to review first. Every number
opens a list of the same size. Keep working accounts neutral in role meters so
only exceptions carry color. Below 760px of workspace the detail opens in a sheet.
When nothing needs review, say what was checked. After a failed first check, show
no numbers.

### Staff & Duty

Open on Team Board with Coverage as a switchable shift chart. Keep search
and filters when switching views. Show work beside the staff member who has
it. Name the room in Needs attention and put unassigned work in its own row.
Distinguish unverified shifts from no open work. Link to the department
queue for changes.

### Haven Services (3I)

Show guest-facing choices as one list in the order guests see them, with demand
beside each row. Edit in a centered dialog and keep changes in a draft until a
before/after review. Withdraw Undo after a later edit. Do not place list, editor
and preview side by side; give the guest preview its own tab.

### Hotel Supplies

Open with illustrated Shelves grouped by category. Keep a clearly labeled
Logbook switch for scanning quantities across categories. Preserve the search
and filters between views. Both open the same item. Keep movement history in
Activity. Owner mirrors the switch within read-only low stock oversight.
Rank by what runs out first and mark the minimum on each shelf gauge.
Put the incoming delivery on the row that needs it. Offer common reasons as
choices and keep typing for the exception. Show the balance before and after.
Count one supply at a time and save only reviewed differences.

### Billing Desk (3M)

Use one navy financial overview with labeled departure bars and separate figures
for collections, credit and settled folios. Keep the scope visible. Pair a
searchable guest and room directory with one selected folio. On narrow screens
switch between list and detail and return focus to the selected guest.
Lead with the current balance and one permitted action. Keep line items, payments,
documents and history close to the bill. Group secondary actions. Review exact
amounts before recording money and show the effect of corrections in plain language.
Managers and Owners use the same hierarchy with role-specific controls.

### Haven Money (3O) and HAVEN AI (3P)

Haven Money opens with a closed-day trend and the next action. Let the Owner
switch measures, pick a day with the keyboard and see gaps where figures are
unavailable. Group open amounts by who holds them. Records opens the ledger
and related bills. Keep fee rules and approval limits distinct.
HAVEN AI groups figures by when they matter. Live figures never depend on AI, forecasts use a blue
outline, and a figure that could not be read uses a dashed tile with words, never 0.

### Haven Cash Review (3N)

Lead with the biggest drawer difference. Group drawers by day and refunds by Finance step,
with a shared summary and labeled status controls. In the list, draw the difference from a center line:
left is short, right is over. Never add short and over together, because they hide each other.

### Haven Repairs (3L)

Lead with the one repair to fix first and say who it affects. Below it, show the
hotel floor by floor and color only the rooms with work. Use light tiles. Only work
that affects a guest or a sale today gets the full color. Keep the ranked list in
its own tab. Give every repair
one next step, with the rare steps inside the open repair. Keep the dialog open
from claim to close, with the same large step track as the guest ride.

## 21. Canonical severity color code (2026-09-26)

One vocabulary everywhere — red is crucial, amber is attention, green is
success, blue is informing:

| Severity | Meaning | Transport |
|---|---|---|
| `critical` / red | Act now — failures, rejections, critical states | Badge/chip + icon + text (`expired`, `failed`, toast `error`) |
| `attention` / amber | Needs attention this cycle — the single attention family (`urgent` included) | Badge/chip + icon + text (`pending`, toast `warning`) |
| `success` / green | Completed well | Badge/chip + icon + text (`healthy`, `applied`, `succeeded`, toast `success`) |
| `info` / blue | Informing, no action needed | Badge/chip + icon + text (`info`, toast `info`) |

Rules: color never travels alone (icon + text label always); severity lives
on chips/badges/icon-chips only — never colored border bars, never whole-card
tints; small text uses AA-safe 700-level variants. Sources:
`lib/notifications.ts` (`NOTIFICATION_SEVERITY`, bell + history chips),
`ToastStack` tones (the reference implementation, all shells),
`HavenActionItem` tones (incl. `info`), `StatusBadge` families, System Health
queue badges. Unknown notification types default to info — never alarming on
the unrecognised.

Phase 2 (2026-09-26): `urgent` unified into the amber family (icon + label
kept); `refunded`/`closed` moved to green as completed outcomes while
`checked_out` stays informational blue; approval `critical`/`high` severities
gained real theme rules (danger red / warning amber — previously unstyled
gray); reservation `.mr-issue.info` moved from neutral gray to informing blue.
Modal `danger`/`warning` map to the same red/amber tokens — no change needed.

UPDATE 2026-10-19 - Stage 1 chart-token consolidation (reference-design roadmap).
Recharts panels no longer declare private palettes: lib/chart-tokens.ts is the single source for chart hexes (grid, axis, occupancy fact #176773, report occupancy #2a9098, forecast #b8860b, template line #1d4ed8), consumed by the manager overview, HAVEN AI predictive chart, performance reports, and the tailadmin visual template; lib/chart-tokens.test.ts pins the values and forbids raw hex series attributes in those files. Values shipped unchanged - this is an ownership consolidation, no visual change expected; rendered-chart spot checks go to the manual browser checklist. The status tint grammar (10% fill + 700/800-level text variant, FleetOps reference rule) is now stated in app/design-tokens.css comment form.

UPDATE 2026-10-19 - Stage 2: THE one KPI/overview card (reference-design roadmap,
commits b964270..1244d58). One card format for staff AND guest surfaces:
.mod-kpis/.mod-kpi lives solely in app/ui-primitives.css (section 7), painted
per-surface by token fallback chains (--st-* staff, --cp-* customer) with
--kpi-* component tokens set by two small theme mirrors (staff dark / light).
Absorbed families deleted outright: .sd-kpi (staff-duty), .report-kpi
(performance reports, horizontal -> vertical form change), .haven-ai-kpi
(HAVEN AI; skeleton kept until Stage 3 shared skeleton work), .folio-kpi-card
(guest payments), .loyalty-kpi (executive gradients + corner badges retired
per product decision), and the unrouted tailadmin-haven kit + visual template
(StatCard/TailAdmin* deleted from components/ui). Component:
components/manager/module-summary-cards.tsx - tones attention/today/active/
done/danger/gold (icon-chip tints follow the 10% fill + 700-ink grammar),
aria-pressed queue cards (buttons), articles otherwise, disabled support,
optional 'extra' slot (loyalty progressbar). Known visual deltas on staff
surfaces: dark cards drop to 16px 18px padding / 24px stat radius (light
theme's documented values), chips become 46x46 absolute top-right with the
dark theme acquiring the light theme's tone-tint grammar; HAVEN AI's 5-across
mini strip becomes the standard card at 20px gap; report cards go vertical.
Manual browser checks required: staff dark + light, guest payments + loyalty,
HAVEN AI skeleton, report print.

## 22. Staff AI drawer (removed 2026-12-25)

The right-edge drawer, its toggle and its peek card are gone. Staff ask HAVEN AI from the header bar
(`components/ai/ask-bar.tsx`). The Guest concierge is the only AI side panel.

## 23. Local recovery of pre-reconciliation staff designs

UPDATE 2026-12-02 - The exact tracked source tree at redesign commit `5d42340`
is retained in `design-archive/pre-merge-58-conflicts-5d42340.zip` (1,958
entries). This precedes merge `f439932`, which resolved 58 conflicts. The
archive includes deleted workspace components and styles; it is a recoverable
design source, not a replacement runtime for today's API and permission model.

The live local staff screens now use the earlier compact Room Management
group/card treatment; connected Guest Requests and Transportation queue/detail
layouts; the Cash & Shifts visual sheet; and scoped Housekeeping, Manager
Overview, Approvals, Accounting/guest table, guest profile, and Manager Reports
styling. Lost & Found's pre-merge presentation had largely survived the merge.
These adaptations keep the current data, server actions, role checks, and newer
controls. The retired feature Billing and Guest Management workspaces are in
the archive, while their current live equivalents keep their supported routes.
The Manager Overview uses the current command-center data because the older
`managerOverview` payload no longer exists.

**Front Desk 2D (2026-12-20, local)** supersedes the earlier Room Management
card sizing and calendar controls. Keep Compact as the initial rack density.
Detailed adds catalog imagery when available, booking and housekeeping facts,
and the next known arrival. Keep the chosen density even for a single result.
In Rooms needing attention, pair each room number with a written reason
and a small dot. Amber means an arrival is due, red indicates a blocked
room and neutral marks other pending work. The whole button opens the room.
In both densities, center one full-width action inside the bottom of each
card. Use high contrast for a ready check-in or due checkout, soft neutral
buttons for routine work and a popover for secondary actions. Omit repeated
diagonal arrows on these controls.
In both views, distinguish the room's present condition from assigned nights.
The timeline keeps its dates and room column pinned. Use the daily agenda
first on small screens and keep both layouts available. Prioritize arriving
guests with room blockers and expose unassigned stays above the calendar.

**Front Desk 2E (2026-12-20, local)** keeps the guest, reference, room,
stay dates and nights together in the booking list. Show the folio balance
separately from payment status. Highlight a ready check-in or due checkout
and keep routine actions quiet. A guest name opens the reservation. Put
secondary actions and additional requirements in anchored popovers. While
arrival checks are pending, wait for the result before showing a count.
Daily attention and summary totals stay independent of the filtered list.
Keep the search visible on phones and place the main action directly below
the stay and payment details. Reuse the same rows and theme tokens.

**Task dialogs (2026-12-20, local)** share placement in `components/ui/Modal.css`.
Center them horizontally and vertically above 700px. At 700px and below,
anchor them to the bottom edge with a safe-area footer. Retain the same
content, focus handling and form state at both sizes.

**Guest Requests (2026-12-28, local)** uses Next up. Lead with one
submission, its room, wait, receiving team and the action the staff member
can take. Keep stock and blockers beside the affected service. Show the
quantity and shared instructions once. Opening another request leaves
priority order intact. Keep the full queue searchable on mobile and desktop.
Put workload metrics in the collapsed shift summary. Keep withdrawn items,
pending decisions and fulfillment distinct. Give the guest a separate
review step, current progress and a detail with individual outcomes.
Owner oversight uses the same hierarchy with limited read-only information.

**Room Board and Guest Concierge (2026-12-26, local)** use flat surfaces,
navy for the selected guest and arrival priority, and labelled status icons.
Detailed, Compact and Calendar share a sliding view control. Calendar stays
inside Rooms with a pinned room column, date selection and a daily agenda.
An empty night still requires an availability check. Rooms and guests link
through their shared details where the current role has access.

At 800px of workspace width the grouped guest directory sits beside the
selected keycard. Smaller workspaces open one guest with Back to directory.
The stay plan shows the current or next stay, a copyable booking reference
and Open booking. Contact, identity, preferences and permitted finances
expand on demand. Requests shows service requests and Stays keeps complete
activity history. The editor confirms before discarding edits or reloading
a changed profile. All view switches support keyboard use and reduced motion.

**Front Desk Compare (2026-12-27, local)** uses a single dialog for
Walk-in and New Booking. Show Guest beside Stay & room when they fit,
with a separate review before creation. Keep the quoted total and action
in the footer. Room photos open details and return focus to the same row.
Search saved guests first, reuse the shared country and phone field, and
show validation at the field. Offer only available room types and keep
physical assignment and readiness separate. Allow edits from review
without losing the draft. Compare old and refreshed prices only for the
same room type, dates and guest count. Require a fresh selection on change.
Check-in and reservation details follow the active staff theme, including
the success cue, readiness checks, guest register, tabs and footer.

UPDATE 2026-12-03 - The approved Guest Management prototype is integrated into
the live Front Desk and Manager guest section. Its archived directory and inline
profile design now read the current protected guest APIs; the full row selects
the guest, and the guest-name button supports keyboard access. Existing profile
edits, flags, booking links, and Front Desk Book again remain available. The
separate prototype still uses synthetic data for design comparison.

UPDATE 2026-12-04 - Guest profile views no longer offer Book again. Customers
choose new stays through the guest booking flow; staff still have the separate
Reservations workflow.

UPDATE 2026-12-28 - Hotel Operations opens on Brief with role-scoped
workload cards, one concern and its next action, then Up next. Use the same
section controls on phones with horizontal scrolling. Keep longer notes and
history in the detail dialog. Keep the operating date and close status
on a flat surface. Use labeled icons and horizontal separators in attention
and audit lists. Avoid gradient banners and colored left borders in both
themes. Present explicit staff row actions as visible buttons, with one
keyboard target for a row that performs one action. Group Department follow-ups
by urgency in Manila time. Keep recorded attendance distinct from physical presence.
Compare system occupancy with the observation before resolving an issue.
Separate required checks from advisories. Reconfirm the business date before
close and show the resulting profile before identity merge. Only confirmed
server outcomes receive success feedback.

Use a static profile icon when no photo is available. Staff and guests choose,
preview, change or remove their own photos in Settings. Avoid generated or
animated portraits. Show a photo only for a linked account.

UPDATE 2026-12-21 - Transportation requests uses New request and Record follow-up.
Keep a single inline success notice above the workload cards and one filter reset.
Separate Awaiting confirmation from Needs attention and local requests.
Transportation uses the shared workload cards and
staff Inbox. Group the queue by urgency and hotel time. Keep the selected
leg prominent with an origin, destination and time for each direction.
Place the permitted next action and Pickup & Fleet beside the itinerary.
Separate guest instructions from internal notes. Keep progress compact
and activity details expandable. Narrow workspaces show one trip with
Previous, Next, jump and Up next controls. Use centered desktop dialogs
and mobile bottom sheets for local transitions.

Guest Requests starts at All. The on-demand stock view lists active
inventory-linked request types with on-hand quantity, reorder level and
availability. Review, fulfillment and stock movements remain role-gated.

Browser spot checks on the signed-in local Front Desk screen covered Room
Management cards, the Guest Requests queue/detail, and Transportation with
real local records at a 964px browser width. Other role-specific screens and
print layouts still need a manual visual pass. See the restoration plan and
Codex session record for verification details.

## 24. Promo codes

- **Guest details:** a quiet "Have a promo code?" button opens one field with Apply. Once applied it becomes
  a chip with the code, the offer and Remove. The stay summary then adds Room charge and Promo lines above the
  total, and the same two lines follow the booking to review, payment, confirmation, the guest reservation,
  receipts and staff views. A refusal is one plain sentence under the field.
- **Staff screen:** Brief opens with pending proposals first. Keep the offer, dates and status in the list.
  The selected detail holds the terms, a sample stay, decision history and permitted actions.
- Text inside a header button that also has an icon needs its own `<span>`; bare text hides on phones.

## 25. Stay rules

- **Calendar:** a closed check-in date has light hatching, a small calendar icon and one line under the month:
  "No check-in on these days. You can stay through them." It uses `aria-disabled`, so it stays focusable and a
  screen reader hears why. "Full" keeps its own look. After check-in is chosen, "Minimum 3 nights" joins the
  prompt and check-out dates that are too early are dimmed.
- **Room cards:** the chip says "Date limit", an amber line gives the reason and the main button is Change dates.
- **Staff:** Promo codes and Stay rules share Brief and an inline Calendar. Preserve the selected day
  when switching tabs. Separate booking dates from stay nights and mark restricted arrivals.
  Open details in a dialog on small screens. Test stay is a preview and creates no booking.

## 26. Account screens and the Walk transition (2026-12-27)

Log in, email code, create account, forgot password, verification and the one-time reset link share one frame
(`components/auth/auth-vault-shell.tsx`, `auth-vault.css`, `key-card.tsx`, `key-walk.ts` and `key-walk.css`).

- **Layout:** the form sits on ivory at the left, at most 440px wide. The room door, reader and navy key card fill the
  right. At 900px and below, a responsive strip above the form gets shorter for long forms and booking details.
- **Order:** email, password, **Log in**, then **Email me a code**. One page for everyone, with no wording about staff.
  These screens say "Log in", not "Sign in".
- The navy card moves on its own, with the entered name and email. The door has no room number.
  Code digits light the reader. Amber changes to red with a short shake on refusal, or green on success.
- Walk starts when sign-in succeeds, after verification if required. The card taps the reader during navigation.
  Once the authorized account screen mounts, the brass lever turns and the door swings inward to reveal
  My Stay for guests or the staff member’s own dashboard. There is no intermediate photo or public homepage.
- The scene is hidden from screen readers. A click or key skips the transition. Reduced motion bypasses it.
  Booking and other specific return links keep their destinations.
- **Create account** asks for details, then a password, with Back and one save. An error on a detail returns to it.
- **Booking:** a small stay card above the form keeps the room, dates, guests, estimated total, Change room or dates
  and the note about when the hold begins.
- **Codes** are one real input over six drawn boxes, so paste, autofill and screen readers keep working.
- Colors are the guest palette, declared on `.haven-vault`: ivory `#f8f6f0`, navy `#172639`, brass `#8a632d`. Light only.
  Fields and buttons use an 8px radius, at least 44px high.

## 27. One main thing first (2026-12-26)

The Owner's picks for seven older pages. Shared parts: `components/ui/staff-focus.tsx` for staff, `components/booking/booking-focus.css` for guests.

- **Reservations (Manager):** the title says how many need attention. Each problem row names the cause, who fixes it and the button.
- **Haven Today:** one next task in full. Skip moves it to the end until something about it changes.
- **Promo codes and Stay rules:** reserve the ticket for the selected detail. See sections 24 and 25.
- **Seven staff pages** (Guest Requests, Guest Management, Transportation, Approvals, Handover, Daily Report, Activity) use `si-large`:
  smallest text 15px, body 16px, controls 48px, no change of layout.
- **Guest details:** plain questions at the left and a navy booking card at the right (`booking-pass.tsx`) that fills in the name,
  arrival time, breakfast, ride and prices while the guest types. On a phone the card comes first, without the photo.
  Two-way choices use `choice-card.tsx`. Common arrival times are one tap; the exact time field stays.
- **Review:** a timeline from today's payment to check-out, then "Your details" with a Change link that opens that exact answer.
  The full price list is one closed section, open for several rooms. On a phone the first step has the Pay button too.
