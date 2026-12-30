# Restaurant breakfast pass handoff

**One deliberate scan records one covered breakfast.** Restaurant staff scan the
guest’s dated pass in the POS. The POS server sends `redeem` with `quantity: 1`
directly to Haven. Staff do not need a second confirmation or a hotel screen.
An optional `verify` lookup only reads the current balance.

[Import the OpenAPI 3.0 contract](contracts/restaurant-breakfast-v1.openapi.json)
and replace its placeholder server with the agreed HTTPS sandbox origin. This is
a handoff for the existing v1 endpoint. Restaurant integration and sandbox
acceptance are pending.

## Responsibilities

- **Haven** issues one breakfast pass per covered date through My Reservations,
  validates eligibility and keeps the authoritative meal count. A guest may show
  the QR on their phone or a downloaded PNG. One pass may cover several diners.
- **Restaurant** owns the operator sign-in, scanner, duplicate suppression,
  pending requests and reconciliation. Show staff what happened and whether
  they can serve the next diner. Keep covered meals off the POS bill. Handle
  extras and their taxes separately. [Charge-to-room](RESTAURANT_CHARGE_TO_ROOM.md)
  has its own contract.

## Connect the POS server

Send JSON to `POST /api/integrations/restaurant/breakfast/v1` over HTTPS with
`Content-Type: application/json` and `Authorization: Bearer <outlet-token>`.
Keep the credential on the POS server. Exchange credentials out of band.
Exclude raw QR values, pass images and credentials from logs, receipts,
analytics and support tickets.

Haven v1 supports one configured outlet. Haven sets
`HAVEN_RESTAURANT_BREAKFAST_OUTLET`, `HAVEN_RESTAURANT_BREAKFAST_TOKEN` and
`HAVEN_RESTAURANT_BREAKFAST_ENABLED=true` in the designated environment.
The POS sends no outlet ID or hotel staff credentials. Keep production disabled
until acceptance. Breakfast sales have a separate `HAVEN_BREAKFAST_ENABLED`
flag and require a published offer. Use a synthetic booking with a covered
date in the sandbox.

## Scan and record

1. Arm the scanner for **one diner**. On the first decoded breakfast QR, pause
   capture. Treat the entire scanned string as opaque and case-sensitive.
   Room placards, check-in passes and booking references cannot redeem meals.
2. Before sending, durably save the outlet, a fresh UUID and the exact request
   body together in a protected POS pending record. Associate repeat callbacks
   and device retries with that same intent. Keep pending requests recoverable
   across restarts. Restrict access and remove the stored pass code once
   reconciled.
3. Send this body, replacing the placeholders with the scan and saved UUID.

   ```json
   {
     "action": "redeem",
     "passCode": "<scanned-breakfast-pass>",
     "quantity": 1,
     "requestId": "<persisted-uuid>"
   }
   ```

4. Only `200 recorded` confirms the entry. Save `redemptionId` and settle the
   pending item once. If `replayed` is true, link the original result to the
   same entry. Never count or serve a second meal for a replay. The returned
   `used` and `remaining` describe the balance immediately after that entry.
5. Suppress repeat camera frames, keyboard scanner repeats and double taps.
   Require the previous QR to leave the frame and an explicit next-diner
   action before accepting the same pass again. A new intentional scan for
   another diner gets a new UUID. A timer alone cannot distinguish diners.

Haven serializes redemptions against the daily allowance. Two terminals
competing for the last meal can record only one. Distinct IDs **can both
succeed** when two meals remain. Coordinate across terminals so staff resolve
a pending entry instead of rescanning for the same diner on another device.
The POS should share pending state across its terminals.

### Read the balance

For an explicit balance inquiry, send only
`{"action":"verify","passCode":"<scanned-breakfast-pass>"}`.
A `200 valid` response includes `serviceDate`, nullable `roomNumber`,
`allowance`, `used` and `remaining`. This read reserves nothing. It cannot
resolve which specific operation consumed a meal. A redemption response
includes the date and counts, `redemptionId` and `replayed`, without a room
number. Both actions reject extra fields.

Haven checks service dates and hours using the booking’s hotel time zone.
Service starts at the opening time and ends just before the closing time.
Confirmed and checked-in stays are eligible with coverage. A checked-out
stay must have checked out on its scheduled departure date and the pass must
be for that same morning. Never infer eligibility from the image or POS clock.

## Recovery

If the connection drops, the response is unreadable, or Haven returns a server
error, keep the entry pending. Retry the **same UUID, same body and same outlet**
with bounded backoff. Reuse this record after a restart. Escalate unresolved
entries to the integration owner with the request ID and time. Never submit a
fresh redemption to test an uncertain result.

Haven deduplicates accepted requests by outlet and UUID. A retry can return
the original result after service closes. Only accepted requests are stored.
Stop retrying a definite rejection. The API accepts integer quantities 1–8,
but this scan flow always sends one.

| HTTP | Body status | POS response |
| --- | --- | --- |
| 400 | `invalid` | Check the request format, UUID and pass type. |
| 404 | `invalid` | Ask for the dated Haven breakfast pass. |
| 401, 403 | `unauthorized`, `forbidden` | Stop and check configuration with the integration owner. |
| 409 | `outside_service` | Check the returned service date and the pass hours. |
| 409 | `ineligible` | Refer the booking to Haven for eligibility review. |
| 409 | `used` | All meals for this date were already recorded. |
| 409 | `insufficient` | The requested quantity exceeds the current balance. No partial entry was recorded. |
| 409 | `conflict` | An accepted UUID was reused with a different known pass or quantity. Reconcile the original entry. |
| 503 | `unavailable` | Check endpoint enablement and service health. Preserve any pending redemption. |

## Sandbox acceptance

- Verify a pass twice. Confirm that neither read consumes a meal.
- With two meals available, redeem one directly. Simulate repeated frames and
  confirm one POS intent, one UUID and one recorded meal. Deliberately scan for
  a second diner and confirm the balance reaches zero.
- Drop a successful response. Restart the POS, retry the saved request and
  check the same redemption ID with `replayed: true`. Repeat after closing.
  Change the quantity on an accepted UUID and expect `409 conflict`.
- Race two distinct UUIDs for the final meal. Expect one `recorded` and one
  `used`. Test two terminals presenting the same pending intent as well.
- Check wrong QR type, unknown pass, future service, exact closing time,
  cancelled booking, checkout morning, disabled endpoint and denied credentials.
- Confirm covered meals create no new charge and no raw codes appear in logs.

Earlier [local guest checks](../qa/breakfast-guest-browser-2026-11-13.md)
cover the booking and dated PNG. Restaurant staff still need to validate the
scanner and recovery workflow in their sandbox.

## Message for the restaurant team

> Please connect your sandbox POS to Haven’s breakfast v1 API. Each deliberate
> scan records one covered meal. Save the request UUID before sending, reuse
> it on retries and suppress repeat frames. Keep covered meals off the POS bill.
> Please share your sandbox contact and outlet ID so we can exchange credentials
> securely and run the acceptance cases together.
