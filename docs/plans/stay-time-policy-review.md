# Early check-in and late checkout policy: review

Task 26, updated 2026-12-21 with the decisions received that day. Review only. No setting was changed, nothing was
applied, and none of the missing parts below were built.

## The policy as decided

Times are counted from noon (checkout) or 3 PM (check-in). The same bands apply to both.

| Time from normal | Fee | Who approves |
|---|---|---|
| Up to 30 minutes | Free | Front Desk |
| 31 minutes to 1 hour | 25% of the night's rate | Front Desk |
| Over 1 hour to 2 hours | 25% | Manager |
| Over 2 hours to 3 hours | 50% (replaces the 25%) | Manager |
| Over 3 hours | 50% | Owner |

- The rate is the booked rate after promotions: the first night for early check-in, the last night for late checkout.
- The guest hears the fee and agrees before the request is sent.
- A Manager may waive up to 100% with a reason and an audit record. Front Desk may not waive.
- The room must be ready and not needed by another booking, with 2 hours for cleaning.
- If the room is needed for a 3 PM arrival, checkout after 1 PM is refused for everyone.
- Giving an early arrival time is not approval. Early check-in always needs a request, even within the free 30 minutes.
- Past checkout: staff see an alert and follow up themselves. No automatic task, fee or stop on sales.

## What HAVEN can do today

| Part | Today | What is missing |
|---|---|---|
| Normal times, free 30 minutes, 1-hour and 3-hour limits | Supported | |
| Fee and agreement before the request | Supported | |
| 1 PM limit when the room is needed | Supported once cleaning time is set to 120 minutes. Exactly 1 PM is allowed | |
| Early check-in always needs approval | Supported with "Always need approval". Covers staff and QR check-in, and existing bookings too | |
| Front Desk may not waive | Supported | |
| Manager waives up to 100% | Works, but the limit is a peso amount, so it must be set very high | A percentage limit, optional |
| 25% and 50% of the night's rate | **Not built** | A percentage fee with two bands |
| Rate after promotions | The night's rate and its share of the promotion are already stored and calculated | Use that calculation in the fee |
| Cleaning time by room type | **Not built** | One value covers every room type today |
| Same-day Past checkout alert | **Not built** | See below |

## Conflicts to settle

### 1. "Before tax" and the bill
Room rates in HAVEN already include VAT and service charge, and receipts work the tax out from inside each amount.
If a before-tax fee were added to the bill as it is, the receipt would take tax out of it again and the hotel would
undercharge. The tax has to be added back first, which gives the same total as the percentage of the listed rate.

Example with the default 12% VAT and 10% service charge, for a listed rate of 5,800:

| | 25% | 50% |
|---|---|---|
| Fee before tax and service charge | 1,176.95 | 2,353.90 |
| Added to the bill and told to the guest | 1,450.00 | 2,900.00 |

Suggested: show and charge the total with tax included, and let the receipt show the breakdown as it does now.

### 2. The 2-hour cleaning time is not verified for any room type
- HAVEN has no planned cleaning time per room type. Reports show hotel-wide averages only, not one per type.
- The room types set up in this code are Garden Twin (32 sqm), Deluxe King (36), Ocean Suite (52) and Executive Suite
  (60). The live list may differ and was not checked, because this work does not use the live database.
- **Likely exceptions:** the two suites, because of their size, separate living areas and the Executive Suite's bathtub.
  Deep cleaning and repairs can also take longer in any room.
- The 2 hours must cover waiting for a cleaner, cleaning and inspection, not only cleaning.
- **Needed:** Housekeeping confirms a time for each type. If any type needs more than 2 hours, HAVEN needs a setting per
  type. Until then, one setting must use the longest time. At 3 hours, for example, the 1 PM limit becomes noon.

### 3. The cleaning time works differently for early check-in
HAVEN checks that the room is clean, empty and free of repairs at that moment. It does not also wait 2 hours after the
last guest leaves. Suggested: keep this, since the room's real status is a stronger check. It also means early
check-in cannot be promised before the room is ready.

### 4. Past checkout is detected by date only
- On the checkout day HAVEN says a guest is due out, but not that noon has passed. "Overdue" appears the next day.
  **A same-day alert does not work today.**
- The needed facts are stored, and a read-only check was tested on sample data. The alert itself still has to be built.
- It would use the approved late checkout time when there is one.
- An occupied room, or one not marked clean, already cannot be given to an arriving guest. HAVEN does not record that
  someone looked inside the room, so that check stays a staff step.
- **Risk of not stopping sales:** the room still counts as free that night, so the last room of a type can be sold while
  the guest is still in it. The new guest would then arrive to an occupied room.

### 5. Smaller points
- **Bookings without saved nightly rates:** older bookings may not have them. HAVEN should not guess a fee for these.
- **Upgraded guests:** the fee would follow the rate they booked, not the better room's rate.
- **Early check-in fee:** it is based on the approved time. A guest approved for 12:30 PM who arrives at 2:30 PM would
  still pay 50%, not nothing. A guest who arrives after 3 PM pays nothing.
- **Late checkout fee:** it is added when the approval is applied, and stays if the guest leaves sooner.
- **Late checkouts after 1 PM** take the room off sale for that night, so a 25% or 50% fee can be less than a new booking.
- **Guest-facing text:** the reservation page says early check-in is "Offered" or "Not Offered" from a separate setting.
  It should agree with the approval rule.

## Still to decide

1. Is the fee shown and charged with VAT and service charge included, as suggested in point 1?
2. What cleaning time does Housekeeping confirm for each room type?
3. Does the Past checkout alert start at noon, or at 12:30 PM after the free 30 minutes? Suggested: noon, because late
   checkout needs a request even when it is free.
4. If the guest arrives later or leaves sooner than approved, does the agreed fee stay? Suggested: yes, because the room
   was held for them.

## If the Owner approves building it

1. Percentage fee with two bands, using the stored nightly rate after promotions.
2. Cleaning time per room type, if Housekeeping confirms exceptions.
3. Past checkout alert in Haven Today, bookings and the Room Rack.

Settings would still start empty. Turning the policy on is a separate Owner step.
