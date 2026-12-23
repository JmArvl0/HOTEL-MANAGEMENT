# Night audit go-live runbook

Plain-English steps for turning on the daily close ("night audit") for HAVEN,
running it every day, and showing it at the capstone defense.

Target go-live: **around Monday, 5 January 2027**, one to two weeks before the
defense (second or third week of January), so the system has a few real closed
days to show.

What the night audit does: once a day, the hotel "closes" the previous date.
HAVEN first checks that nothing is left hanging: no guest still checked in past
their check-out date, no arrival left waiting, no cash drawer left open. If all
is clear, the day is locked, a summary is kept, the hotel date moves forward
by one, and a day summary is sent to Finance (`finance_handoffs`, kind
`operating_day`).

Each close also posts **one room charge per booked room** for that night, so room
revenue lands on the right day. The guest already owes the whole stay from booking,
so these charges never raise a balance. Nights before tracking starts are not posted.
This needs migration `20261223010000_nightly_room_charges.sql`, applied before the
matching app version is deployed and before the first close.

Who may close: the **Owner**, or one of the two **day-close Managers** the Owner
assigns (main and backup). Front Desk can see what is blocking the close but
cannot close.

---

## Part A — Go-live checklist (about 5 January 2027)

Do these in order. Each step says who does it.

### 1. Put Task 1 live, together with its database change (Owner and developer)

- Review and merge branch `task-1-remove-accounting` into `main`, then deploy
  the app.
- Apply the database migration
  `supabase/migrations/20261212010000_retire_accounting_role.sql` to Supabase
  **at the same time** as the deploy. The new screens and the new database
  rules must go live together.
- Applying a migration to the live database is the Owner's decision and is
  done by the Owner or the developer they choose. Back up the database first.

### 2. Suspend the one Accounting account (Owner or System Admin)

The Accounting role is retired. Production has one Accounting account (active,
no open drawer, checked 12 December 2026). The Owner chose to suspend it.

- Open **System Admin → Users**, find the Accounting account, change its
  status to **Suspended**, and give a reason such as "Accounting role retired;
  finance moved to the Finance subsystem".
- Its history stays readable. If you later want to reuse the person's login,
  change its role to Front Desk or Manager and set it back to Active.

### 3. Find any stuck stays and drawers (developer or Owner, read-only)

Run this in **Supabase → SQL Editor**. It only reads and counts. It shows no
guest names, emails or phone numbers and changes nothing.

```sql
-- Read-only. Counts only: no guest names, emails or phone numbers.
with today as (select hotel_today() d)
select 'arrival not checked in' as issue, r.check_in as due_date, count(*) as stays
  from reservations r, today t
  where r.status in ('pending','confirmed') and r.check_in <= t.d
  group by r.check_in
union all
select 'guest still checked in after check-out date', r.check_out, count(*)
  from reservations r, today t
  where r.status = 'checked_in' and r.check_out <= t.d
  group by r.check_out
union all
select 'cash drawer still open', (s.opened_at at time zone p.hotel_timezone)::date, count(*)
  from cash_shifts s, hotel_operational_policies p
  where p.key = 'default' and s.status = 'open'
  group by 2
order by 2, 1;
```

No rows means nothing is stuck. Old test bookings usually show up here.
Website bookings still waiting for online payment may appear too; they clear on
their own when the payment time runs out.

### 4. Clear what is stuck, the normal way (Front Desk)

Use the normal Front Desk screens. Do not edit the database by hand.

| What the query shows | What Front Desk does |
|---|---|
| Arrival not checked in | Check the guest in, or record a no-show, or cancel the booking |
| Guest still checked in after check-out date | Check the guest out (settle the balance first), or extend the stay |
| Cash drawer still open | The cashier counts and closes the drawer in **Cash & Shifts** |

Run the query again until it returns no rows (or only today's normal
arrivals).

### 5. Assign the day-close Managers (Owner)

- Owner dashboard → **Executive Operations**, then the **Operating day & close** tab.
- In **Close Day coverage**, pick a **main** and a **backup** Manager (two
  different, active Manager accounts), write a reason, and save.
- In the same place, check the **Manager correction limit** (default
  PHP 5,000 per correction). Change it if the hotel wants a different amount.

### 6. Turn on operating-day tracking (main day-close Manager)

- Manager workspace → **Hotel Operations → Operating day & close**.
- Click **Start operating-day tracking**, then **Confirm tracking activation**.
- Tracking starts with today's hotel date (Manila time). Older records keep
  their original dates.
- Once on, tracking stays on. There is no off switch in the app.

### 7. Close the first day (main day-close Manager)

- The next morning (any time after midnight, Manila time), open
  **Operating day & close**.
- If the list under **Required before close** is empty, tick
  **I reviewed the assessment, ledger and carry-forward work** and click
  **Close operating day**.
- If something is listed, follow Part B below.
- After the close, the Owner sees the day under the close history and in the
  Finance handoffs list.

---

## Part B — Daily routine

**Who closes:** the main day-close Manager. If they are away, the backup
Manager. The Owner can always close.

**When:** once a day, any time after midnight (Manila time) for the day that
just ended. Doing it at the start of the morning shift works well. If a day is
missed, HAVEN shows a banner that the operating day "remains open"; close the
missed days one at a time, oldest first.

**How:**

1. Open **Hotel Operations → Operating day & close** (the Owner finds it under
   **Executive Operations**).
2. Read **Required before close**. Each line says what is wrong and who fixes
   it. Lines about a booking have an **Open booking** button.
3. Ask the right person to fix each item the normal way (see the table below),
   then click **Refresh night audit**.
4. When the list is empty, tick the review box and click **Close operating
   day**. HAVEN checks everything again at that moment; if something changed,
   it refuses and you refresh and try again.

**What to do when blocked:**

| Message on screen | Who fixes it | How |
|---|---|---|
| A guest due to leave is still checked in | Front Desk | Check the guest out, or extend the stay |
| An arrival is still waiting | Front Desk | Check in, record a no-show, or cancel |
| A cash drawer from this day is still open | Its cashier, or the day-close Manager | Count and close it in **Cash & Shifts** |
| This calendar day has not ended yet / no-show cutoff not passed | Nobody | Wait until after midnight |
| A guest folio does not add up | Day-close Manager | Review it in **Guest Folios** |
| A stay is missing its saved nightly rate | Day-close Manager or Owner | Review the booking |

"Carry-forward work" (for example a closed drawer that still needs variance
review, or open handover items) does **not** stop the close. Deal with it
during the day.

**If you are a Manager and there is no close button:** the screen says "Ask the
Owner to assign you". Only the main and backup day-close Managers (and the
Owner) can close.

---

## Part C — 3-minute defense demo script

**Prepare the night before** (with practice data):

- Make sure one practice guest is **checked in** with a **check-out date of
  that same day**, and that their balance is fully paid.
- Do **not** close that day. On the morning of the defense, HAVEN will be
  waiting to close it, and the practice guest will block the close.
- Have three logins ready in separate browser windows: **Front Desk**, the main
  **day-close Manager**, and the **Owner**.

**On stage** (about 3 minutes):

1. **(30 s) Set the scene — Manager window.** Open **Hotel Operations →
   Operating day & close**. "Every morning the day-close Manager closes
   yesterday. HAVEN checks first that nothing is left hanging."
2. **(30 s) Show the block.** Point at **Required before close**: "A guest due
   to leave is still checked in. Front Desk checks the guest out." The **Close
   operating day** button stays disabled. "HAVEN will not lock a day while a
   guest is still in a room they should have left."
3. **(45 s) Front Desk fixes it — Front Desk window.** Open the booking (the
   Manager's **Open booking** button shows which one), and click **Check out**.
   Mention that Front Desk can see the same list but cannot close the day.
4. **(45 s) Close the day — Manager window.** Click **Refresh night audit**. The
   list is now empty. Open **Room charges for this close** to show each room and its
   amount for the night. Tick the review box and click **Close operating day**.
   HAVEN shows "Operating day … closed. … room charges posted." and the hotel date moves forward one
   day.
5. **(30 s) The summary goes to Finance — Owner window.** Open **Executive
   Operations**, then the **Operating day & close** tab, and show the new close in the history
   and in the Finance handoffs list. "Accounting is handled by the separate
   Finance subsystem. HAVEN hands it a day summary; Finance does the books."

Backup plan: the same story runs on a local copy with
`node scripts/night-audit-rehearsal-db-test.mjs` (see below), which prints each
step as it passes.

---

## Rehearsal script (for developers)

`scripts/night-audit-rehearsal-db-test.mjs` replays the whole story on a
throwaway local PostgreSQL database, never on Supabase:

1. The Owner assigns a main and a backup day-close Manager.
2. Before tracking starts, the assessment says the day is not active.
3. The main Manager turns on tracking.
4. A guest due to leave is still checked in.
5. The close is refused with `UNRESOLVED_DEPARTURE`, and nothing is sent to
   Finance.
6. Front Desk sees the blocker but cannot close.
7. Front Desk checks the guest out the normal way.
8. The Manager closes the day; the date moves forward by one.
9. Exactly one `finance_handoffs` row of kind `operating_day` is written, and
   the close is in the audit log under the Manager.

Run it after `node scripts/backend-remediation-db-test.mjs` has built the local
template database (local PostgreSQL on 127.0.0.1:55432).
