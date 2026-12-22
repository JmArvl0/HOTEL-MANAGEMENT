# Front Desk transportation browser QA
21 December 2026. Isolated Edge with the actual React panel and staff styles, synthetic stays, intercepted API responses, stubbed router navigation and external traffic blocked. The booking form and the round-trip fixture were exercised separately. No live authentication, persistence, dispatch, driver tracking, fare posting or production shell was tested.

## Passed in the browser
- Guest lookup and stay selection. Submission without sharing consent sent zero requests. With consent the form sent a single pickup payload.
- Search with no matches, clear filters, Fleet attention, on the road, completed history and activity disclosure with synthetic state changes.
- Return leg contact attempt, contact reached, escalation and resolution. A 10 AM Manila reminder submitted as 02:00 UTC. Open request count went from zero to one and back to zero. Four entries remained on return, none on outbound. Resolution left ride progress alone.
- Blank note disabled save. Past time blocked submission. Simulated HTTP 503 preserved the event ID on retry. Past reminder appeared as due. Manager and Owner could read history without a logging button.
- Reviewed desktop and mobile. Width checks at 320, 390, 768 and 1024 CSS pixels. Mobile escalation and resolution worked. The 320 px form had no document overflow. The initial three-second All click timeout did not recur on rerun.

## Retest after fixes
Edge with synthetic data passed all three regression checks. With randomUUID disabled, secure fallback IDs worked across the full four-entry sequence. Disabling both secure sources retained the draft without a POST. A failed request reused the same ID on retry. Rapid saves produced one inline notice. Empty search exposed one reset. Booking required consent. The two oversight roles remained read-only. Tested reduced motion and widths from 320 to 1280 CSS pixels.

[Desktop escalation](polished.png), [resolution](resolved.png), [mobile form](qa390.png), [narrow phone](qa320.png), [dark theme](darkReady.png).

## Original findings (resolved locally)
1. High for unsupported contexts. Disable crypto.randomUUID and save a valid note. The handler throws before sending and displays no recovery message. Use a secure UUID helper and handle failures inside the save error boundary. Retest idempotent retry.
2. Medium. Several rapid saves stack notifications over the itinerary and next action. Replace repeated success messages with one status per request. [Mobile overlap](mobile.png) and [desktop overlap](escalated.png).
3. Low. A search without matches shows two Clear filters buttons. Keep one accessible reset. Narrow screens also truncate the search hint and trip selector. Prioritize guest and leg over secondary details.

## Evidence
[Resolved history](final.png), [mobile escalation](phone.png), [320 px entry form](small.png). All names and trips are synthetic.
