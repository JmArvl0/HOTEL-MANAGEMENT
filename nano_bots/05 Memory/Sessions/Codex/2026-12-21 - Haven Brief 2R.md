# Haven Brief · Manager Dashboard 2R

Implemented 2R.1–2R.5 locally. A single refresh coordinates the independent command, agenda and weekly feeds. One row per stay, explicit overdue checkouts, precise transfer destinations, current vs projected stock, unavailable estimates and manager-authority priorities. The seven-night chart selects booked and expected occupancy with scheduled cleaning cover. The live navigation uses Operational Handover, so the week table reviews staffing and a separate button opens handover.

Verification used clean copies of HEAD with only the 2R source and tests, no local environment files. The full run passed 3,651 tests in 390 suites before final copy refinements and two extra regressions. Production build, typecheck and touched-file ESLint passed. Local Edge rendered the actual components against synthetic data in light and dark at 320, 390, 768, 940 and 1320 px. Checked keyboard date selection, actions and callback targets, filters, agenda, expanded comparison and page overflow. No authenticated end-to-end session, live database, external Finance or physical device test. No migrations or deployment.

Final single-worker regression run passed all 89 tests in 12 suites, including Owner feed isolation and incomplete inventory estimates.
