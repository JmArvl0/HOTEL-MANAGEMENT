# Mobile map emulation

Local only. Edge 159 with Playwright at 390px and DPR 2 rendered a 177 × 92
cross-site viewport inside the 354 × 183 map frame. A bare 300 × 220 frame
also shrank to 150 × 110. Matching the Chromium launch scale to the device
DPR fixed both. Only the mobile-chrome project changes. Ad hoc browser
scripts must also match the launch scale to their chosen DPR.

The isolated Playwright regression failed before and passed after on Edge.
Local production homepage checks used mobile widths 320/360/390/393/430
at DPR 1/2/2/2.75/3 and desktop 1440 at DPR 1. A parallel desktop load
stayed on its placeholder past 16 seconds, then passed in isolation.
With Google blocked, the separate directions link and five nearby places
remained accessible. The map returned after unblocking and reloading.
Screenshots are in .tmp/map-dpr-qa. No physical phone verification.
