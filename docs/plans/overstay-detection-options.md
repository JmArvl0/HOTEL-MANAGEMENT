# Overstay detection: options for the Owner

**Chosen 2026-12-21: option A**, a staff alert with manual follow-up. No automatic task or fee.
Later the same day the Owner also chose to take the overstayed room off sale for tonight once it can no longer be cleaned
in time. Both are built locally: `docs/plans/stay-time-policy-implementation-plan.md`.

Task 26 follow-up, 2026-12-21. The analysis below was written before that.

An **overstay** is a guest who is still checked in after their checkout time, with no approved late checkout that covers it.

## What happens today

| Moment | What HAVEN does |
|---|---|
| Checkout day, after 12:00 PM | Shows "due today", the same as before 12:00 PM. Nothing says the guest is late. |
| From the next day | Haven Today, bookings and Manager attention show "Overdue checkout". |
| Closing the operating day | A guest due out who is still checked in blocks the close. |
| Selling the room | The room counts as free for the night, because the booking has ended. |
| The next guest | Check-in to that room is refused, because it is still occupied. |
| The bill | Nothing is added. |

## Root cause

Rooms are counted by booked nights, and a booking stops counting on its checkout date. The screens compare dates
only, so they cannot see a missed time. No step compares the clock with the guest's own checkout time.

## Detection without a policy

Everything needed is already stored: the stay's status, its checkout date, the checkout time saved with the booking,
and any approved later time. A read-only check needs no new table and makes no decision:

    a guest is past checkout when they are checked in and now is later than
    the later of (checkout date + saved checkout time) and (approved late checkout time)

The query is tested in `scripts/stay-time-limits-db-test.mjs`: it finds a real overstay, ignores a guest who is not due
yet, and respects an approved later time. It can also show whether an arrival needs that room today.

It depends on staff recording checkout on time. A guest who left without being checked out looks like an overstay,
so staff should check the room before acting.

## Options

| Option | What it does | What it does not do | Owner choice needed |
|---|---|---|---|
| A. Show it | Marks the stay "Past checkout" with how long, and warns if an arrival needs the room | No fee, no block, no message to the guest | None. How long to wait before showing it can start at zero |
| B. Show it and assign a follow-up | A, plus a task for Front Desk, then the Manager | No fee, no block | How long to wait, and who follows up |
| C. Protect the room | Stops selling tonight's room while the guest is still in it | No fee. The guest is not blocked | When to stop selling, and who can put it back on sale. Can lose a sale if the guest is about to leave |
| D. Charge | Offers the late checkout fee, or adds it | | Fee, free time, who approves and waives, whether the guest must agree first |

**Recommended first step: A.** It only shows facts staff already have, and it can be removed without side effects. C is
worth deciding next, because it is the only option that prevents selling a room that is still occupied.
