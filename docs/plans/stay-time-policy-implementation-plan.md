# Early check-in and late checkout policy: implementation plan

Task 26, 2026-12-21. **Approved and built locally on 2026-12-21**, with every recommended choice below. Committed to the local branch
on 2026-12-22. Not applied or turned on. Tests: `scripts/stay-time-limits-db-test.mjs`, where each test name starts with its scenario numbers.

Two small differences from the text below: only a delay the hotel caused is recorded at check-in (otherwise the fee simply
stays), and the after-billing waiver sits in the Past checkout panel, not on the bill.

## 1. The rules

| Time from normal | Fee | Who approves |
|---|---|---|
| Up to 30 minutes | Free | Front Desk |
| 31 minutes to 1 hour | 25% of the night's rate | Front Desk |
| Over 1 hour to 2 hours | 25% | Manager |
| Over 2 hours to 3 hours | 50% (replaces the 25%) | Manager |
| Over 3 hours | 50% | Owner |

- Same bands for early check-in (from 3 PM) and late checkout (from noon).
- The rate includes VAT and service charge, after promotions. First night for early check-in, last night for late checkout.
- Early check-in always needs an approved request, even within the free 30 minutes.
- When the room is needed for a 3 PM arrival, nobody can approve a checkout after 1 PM. Rooms that take longer to clean
  have an earlier limit.
- The agreed fee stays when the guest chooses to arrive later or leave sooner. A Manager can waive it, with a reason.

## 2. Choices to confirm

Each has a recommended answer. The plan below assumes it.

| # | Question | Recommended |
|---|---|---|
| A | Which suite cleaning time should be used until Housekeeping confirms? HAVEN needs one number per type | **180 minutes.** It is the safe end of 150 to 180 |
| B | If a guest approved for early check-in arrives after 3 PM, does the fee stay? | **No fee after 3 PM**, because no early time was used. It stays for any arrival before 3 PM |
| C | When does an overstayed room come off sale for tonight? | **When it can no longer be cleaned by 3 PM:** 1 PM for regular rooms, noon for a 180-minute suite |
| D | What does "Manager intervention" at 1 PM require? | **A recorded decision** (section 3.3). The alert stays until the guest checks out or gets more time |
| E | What if a booking has no saved nightly rate? | **HAVEN does not guess.** The request goes to a Manager as "Fee could not be calculated", with no charge |

**C replaces an earlier decision.** Before, overstays were not to stop sales. This plan holds only the one room that is
still in use, and only for that night. Other rooms stay on sale.

## 3. What will be built

### 3.1 Percentage fee
- New fee type "Percentage of the night's rate" with four Owner settings: first percentage, the time it covers, second
  percentage, and free time. The values above are entered as settings, not written into the code.
- Uses the nightly rate saved with the booking and `promo_net_night`, which already takes off that night's promotion.
- **No double tax:** the percentage is taken from the tax-included rate and added to the bill as a tax-included amount.
  Nothing is added on top. Receipts already show the VAT and service charge inside it.
- The fee, rate, percentage and night are saved with the guest's agreement and cannot change later.
- An upgraded guest pays by the rate they booked.

### 3.2 Cleaning time per room type
- New cleaning time on each room type, with a status: "Provisional" or "Confirmed by Housekeeping", with who and when.
- The general setting of 120 minutes is the minimum. A room type can only be longer. This protects the 1 PM limit.
- Used by the late checkout check, the room count, the exact-room check and the website, by the room's real type.
- Early check-in keeps checking that the room is clean and empty at that moment.

| Cleaning time | Latest checkout when the room is needed at 3 PM |
|---|---|
| 120 minutes | 1:00 PM |
| 150 minutes | 12:30 PM |
| 180 minutes | 12:00 noon, so not even the free 30 minutes |

### 3.3 Past checkout alert
One database list decides who is past checkout. Every screen and the room count read it, so they cannot disagree.

| Stage | Regular checkout at noon | What happens |
|---|---|---|
| Past checkout | 12:00 PM | Front Desk sees it in Haven Today, Bookings and the Room Rack |
| Escalated | 12:30 PM | Managers see it too, marked high priority |
| Manager needed | 1:00 PM | A Manager must record a decision |

- **Approved extra time:** the stages start from the approved time. Approved until 2 PM means 2:00, 2:30 and 3:00.
- **Waiting request:** the alert stays and says "Waiting for approval".
- **Next guest:** the alert names the arrival who needs the room, if there is one.
- **Manager decisions:** more time (through the normal late checkout request), extend the stay, guest has left and Front
  Desk checks them out, or check again at a set time. Each needs a note. None of them adds a fee or creates a task by itself.
- **Limit:** alerts appear while HAVEN is open and refresh about every 30 seconds. HAVEN has no timed job that could send
  a phone or email alert at 12:30 PM. That would be separate work.

### 3.4 No overlapping room sales
- An overstayed room counts as taken for tonight from the time in choice C. It is released at checkout.
- Uses the same list and room-type lock as the last-room fix, so the website, Front Desk, holds, extensions and room
  changes all follow it.
- **Bookings already made are protected.** Confirming a deposit counts rooms again. Without care, a guest who booked in
  the morning could have their payment refused because someone else overstayed. Existing bookings and live holds will
  not be blocked by an overstay. The Manager's alert shows the conflict instead.

### 3.5 Waivers and hotel-caused exceptions
- **Before approval:** as now, but the waiver limit becomes a percentage and part of a fee can be waived. The guest
  agrees to what is left before the request is sent.
- **After the fee is on the bill:** a new "Waive fee" action for the Manager. It needs an amount, a reason and a cause:
  "Goodwill" or "Caused by the hotel". It uses a reversal, so the original charge stays visible.
- **Room not ready on time:** if an early guest is checked in after the approved time, Front Desk records whether the
  guest or the hotel caused the delay. "Hotel" sends it to a Manager and leaves the fee off the bill until they decide.
- Over 3 hours, the Owner decides waivers. Front Desk can never waive.

**Two current rules conflict with this.** Bill corrections by a Manager are limited to 5,000 by default, and only the
Manager assigned to close the day may make them. 50% of an 11,600 suite is 5,800, so a full waiver would be refused. The
new action will follow the waiver rules above. The limit for all other corrections stays the same.

## 4. Where the changes go

| Area | Files |
|---|---|
| Database | One new migration after `20261221020000`. The reviewed one stays as it is. Provisional name `20261221050000_stay_time_policy`, checked against other branches first |
| Room count | `lib/booking.ts` and `lib/booking-calendar.ts` keep reading `stay_time_room_claims`. Changes only if the list's shape changes |
| Alert | New `lib/overstay.ts`, `lib/front-desk-today.ts`, `lib/manager-attention.ts`, `lib/reservation-workspace.ts`, `lib/data.ts` |
| Routes | Existing stay-time routes, plus new ones for the Manager's overstay decision and fee waiver |
| Screens | `stay-time-dialog.tsx`, `stay-time-settings.tsx`, room type editor, Haven Today, Bookings, Room Rack, Manager attention, folio |
| Tests and notes | `scripts/stay-time-limits-db-test.mjs`, new unit tests, `SYSTEM.md`, project notes |

## 5. Order of work

1. Percentage fee, with its tests.
2. Cleaning time per room type.
3. Past checkout list and room count, including protection for existing bookings.
4. Waivers and hotel-caused exceptions.
5. Screens, on phone and desktop.
6. Full checks and a browser run. Then a report for review.

Everything starts empty, as now. Entering the policy values is a separate Owner step. The migration must be applied before
the app is released.

## 6. Test scenarios

All use disposable data. "Rate" is a 5,800 night with tax included, unless noted.

### Fee
| # | Scenario | Expected |
|---|---|---|
| F1 | 30 minutes | No fee, Front Desk approves |
| F2 | 31 minutes, 1 hour | 1,450, Front Desk approves |
| F3 | 1 hour 1 minute, 2 hours | 1,450, Manager |
| F4 | 2 hours 1 minute, 3 hours | 2,900 in total, not 4,350, Manager |
| F5 | 3 hours 1 minute | 2,900, Owner |
| F6 | F1 to F5 for early check-in | Same results |
| F7 | Nights at 5,800 then 6,400, 25% | Early 1,450 (first night), late 1,600 (last night) |
| F8 | 10% promotion | 1,305 and 2,610 |
| F9 | Promotion, then the stay is extended | The added night uses its own full rate |
| F10 | Receipt for a 1,450 fee at 12% VAT and 10% service charge | Total stays 1,450, and the parts inside add up to it |
| F11 | Rate or percentage changes after the guest agrees | The saved fee stays. A request not yet sent must be quoted again |
| F12 | No saved nightly rate | No charge, goes to a Manager with the reason shown |
| F13 | Browser sends a different fee | Refused |
| F14 | The same request is sent twice | One charge |

### Cleaning time and the 1 PM limit
| # | Scenario | Expected |
|---|---|---|
| C1 | Regular room needed at 3 PM, checkout 1:00 PM | Allowed |
| C2 | Same, 1:01 PM, asked by Front Desk, Manager and Owner | Refused for all |
| C3 | 180-minute suite needed at 3 PM, checkout 12:15 PM | Refused |
| C4 | 150-minute type, 12:30 PM and 12:31 PM | Allowed, then refused |
| C5 | Room not needed, checkout 2 PM | Allowed, and the room comes off sale for that night |
| C6 | Next guest approved for 2 PM | Regular room limit becomes noon |
| C7 | Room type set below 120 minutes | Refused |
| C8 | Time changes after an approval | The approval keeps its saved time |
| C9 | Guest upgraded to a suite | Suite cleaning time applies |

### Past checkout
| # | Scenario | Expected |
|---|---|---|
| P1 | 11:59 AM, 12:00, 12:30 and 1:00 PM | None, Past checkout, Escalated, Manager needed |
| P2 | Approved until 2 PM | Nothing until 2:00 PM, then 2:30 and 3:00 PM |
| P3 | Request waiting for approval | Alert stays, marked "Waiting for approval" |
| P4 | Guest checks out or extends the stay | Alert ends |
| P5 | Checkout date was yesterday | Manager needed at once |
| P6 | Manager picks "check again at 1:45 PM" | Decision saved, alert stays visible and returns to "Manager needed" at 1:45 PM |
| P7 | Front Desk tries to record the Manager's decision | Refused |
| P8 | Any stage passes | No fee, no task, no message to the guest |
| P9 | Hotel time zone differs from the server | Stages follow hotel time |

### Room sales
| # | Scenario | Expected |
|---|---|---|
| R1 | Last regular room overstayed at 12:59 and 1:00 PM | On sale, then unavailable on the website and at Front Desk |
| R2 | Same for a 180-minute suite at noon | Unavailable from noon |
| R3 | Guest checks out at 1:20 PM | On sale again |
| R4 | Two rooms of the type, one overstayed | One left |
| R5 | A booking and the time limit arrive together | Never two guests for one room without a Manager alert |
| R6 | Booked at 11 AM, deposit confirmed at 1:30 PM while a guest overstays | Deposit accepted, conflict shown to the Manager |
| R7 | Exact-room booking, room change or extension into the overstayed room | Refused |
| R8 | Tomorrow's dates | Not affected |
| R9 | Website count and database count | Always equal |

### Fee kept, waivers and exceptions
| # | Scenario | Expected |
|---|---|---|
| W1 | Approved for 1 PM, arrives 2:30 PM by choice | Full agreed fee |
| W2 | Approved for 1 PM, arrives 3:10 PM | No fee (choice B) |
| W3 | Late checkout until 2 PM, leaves at 12:20 PM | Full agreed fee |
| W4 | Room not ready on time, marked as caused by the hotel | Fee stays off the bill until a Manager decides |
| W5 | Manager waives 100% of 5,800 | Allowed, original charge and waiver both shown |
| W6 | Part of a fee is waived | The rest stays, and the guest agreed to it |
| W7 | Waiver without a reason or cause | Refused |
| W8 | Front Desk waives, or a Manager waives a request over 3 hours | Refused |
| W9 | Waived twice, or by two people at once | Applied once |
| W10 | Waiver after the guest already paid | Bill shows a credit. No refund is sent |
| W11 | Any other Manager correction over 5,000 | Still refused, as now |
| W12 | Booking cancelled or guest never arrives | No early check-in fee |

### Rules that must stay the same
| # | Scenario | Expected |
|---|---|---|
| S1 | Early arrival time given, no approved request | Check-in refused, by staff and by QR code |
| S2 | Early check-in 15 minutes before 3 PM | Needs an approved request, no fee |
| S3 | Everything unset | Behaves as the current branch does |
| S4 | All 25 current database scenarios | Still pass |
| S5 | Task 26 screens at phone and desktop size | Alert, quote, approval, waiver and settings work with keyboard and touch |

Then the full set: unit tests, types, lint, build, the three migration replays and every database suite.

## 7. Not included

- Live database, Finance, commit, push, merge or release.
- Phone, email or text alerts.
- Automatic overstay fees or tasks.
- Confirming the suite times. Housekeeping has to do that.
