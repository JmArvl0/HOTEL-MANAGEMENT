# Housekeeping mobile web design system

Implemented locally for the Housekeeping staff workspace. The supplied Modern Luxury concept guided the room photo and compact surfaces. Card Focus guided the placement of room identifiers and actions. The latest palette uses warm ivory in light mode and charcoal in dark mode. The image-to-code skill was unavailable, so the supplied reference and specification guided the implementation directly.

## Workspace coverage

Housekeeping uses the existing `/manager_dashboard` route. The authorized module selection is stored in `?view=` in the same workspace.

| View | Updated surfaces |
| --- | --- |
| Home | Branded header, Manila greeting and date, assigned-task progress, Pending / In progress / Completed tiles, priority actions, and room readiness |
| Tasks | Search, filters, My Tasks, queue groups, suggestions, status, timing, and cleaning, inspection, defer, and Maintenance forms |
| Rooms | Search, room-type filtering, paginated cards, and room detail with Overview, Housekeeping, Maintenance, operational history, and existing discrepancy reporting |
| Requests | Queue summary, search and existing filters, request cards, fulfillment, escalation, and related forms |
| More | Existing authorized links, Appearance, workspace search, and HAVEN AI drawer |
| Hotel Operations | Shift handover view, departments, and permitted links to related work |
| Hotel Supplies | Stock, stock movement forms and history, and purchase order receiving when orders are present |
| Approvals & Escalations | Housekeeper’s filed items, filters, existing record detail and status feedback |
| Operational Handover | Handover log, filters, and existing creation, acknowledgment, and resolution flows |
| Lost & Found | Register, authorized item details, and found-item form |
| Account and notifications | Account menu, Settings, notifications popover, and notification history |

The existing role navigation and server authorization control access. The table lists the surfaces covered by the theme. The verification below identifies the actions exercised with test records.

## Shared implementation

- `app/housekeeping-theme.css` defines the role’s surfaces, text, borders, focus, actions, and semantic states. It maps those tokens to the existing staff, control, and button themes. The review moved Housekeeping-specific CSS into this stylesheet and removed the superseded dashboard shortcut.
- `components/manager/manager-dashboard-client.tsx` provides the role shell, five phone destinations, and More. `housekeeping-shift.tsx` uses the existing authorized task API, assigned-worker ID, Manila date, and queue order. Progress measures tasks. It uses open assignments plus tasks completed on the current Manila date.
- `components/shared/unified-room-matrix.tsx` adds the compact Housekeeping presentation to the shared Rooms component. `room-detail-modal.tsx` uses an existing room-type photo when available and an icon fallback otherwise. Room cards use an icon because the room-list response has no associated image.
- `Modal.tsx`, `StatusBadge.tsx`, and the existing theme toggle carry the shared presentation through dialogs and light and dark mode. Existing API routes, task handlers, validation, and policy gates support all writes.

The UI removes the extra welcome sentence, repeated page eyebrows, introductory Requests and Lost & Found copy, and finance-facing labels from Housekeeping room detail. It retains room and floor, task type, actual deadline and priority when supplied, housekeeping and room state, required checklists and notes, and permission or retry messages.

| Palette role | Light | Dark |
| --- | --- | --- |
| Workspace | Warm ivory `#F6F3EE` | Charcoal `#14161B` |
| Cards and dialogs | Porcelain `#FFFDF9` | Slate `#1E2128` |
| Secondary surface | Oat `#EEEAE3` | Raised slate `#282C34` |
| Primary action | Ink `#303946` | Champagne `#E4C599` |
| Keyboard focus | Blue `#345E9B` | Pale blue `#A9C9FB` |

Status colors stay attached to the work. Pending uses amber, active uses blue, complete uses sage, and urgent uses rose.

## Edge screenshots

These images show the local application with disposable test records and the existing HAVEN logo. The photo on Home is a project asset used as a decorative background.

Compare the [previous green dark mode](evidence/pre-neutral-housekeeping-home-390-dark.png) with the [current charcoal dark mode](evidence/luxury-home-390-dark.png).

| Screen | Before | Redesigned light | Redesigned dark |
| --- | --- | --- | --- |
| Home, 390 px | [Light](evidence/mobile-refresh-home-light.png) · [Dark](evidence/mobile-refresh-home-dark.png) | [Home](evidence/luxury-home-390-light.png) | [Home](evidence/luxury-home-390-dark.png) |
| Home, 320 px | [Home](evidence/post-audit-home-320.png) | [Home](evidence/luxury-home-320-light.png) | [Home](evidence/luxury-home-320-dark.png) |
| Tasks | [320 px queue](evidence/mobile-refresh-tasks-320.png) | [Tasks, 320 px](evidence/luxury-tasks-320-light.png) · [Tasks, 390 px](evidence/luxury-tasks-390-light.png) | [Tasks, 390 px](evidence/luxury-tasks-390-dark.png) |
| Rooms | [Room detail](evidence/HK-UX-002-room-dossier-390.png) | [Rooms](evidence/luxury-rooms-390-light.png) · [Room detail](evidence/luxury-room-detail-390-light.png) | [Rooms](evidence/luxury-rooms-390-dark.png) · [Room detail](evidence/luxury-room-detail-390-dark.png) |
| Requests | [Requests](evidence/housekeeping-requests-390.png) | [Requests](evidence/luxury-requests-390-light.png) | [Requests](evidence/luxury-requests-390-dark.png) |
| More | — | [More](evidence/luxury-more-390-light.png) | [More](evidence/luxury-more-390-dark.png) |
| Operational forms | [Checklist, 320 px](evidence/HK-UI-001-completion-320.png) | [Cleaning checklist](evidence/luxury-completion-390-light.png) | [Found-item form](evidence/luxury-found-item-390-dark.png) |
| Account and notifications | — | [Settings](evidence/luxury-settings-390-light.png) | [Notification history](evidence/luxury-notifications-390-dark.png) |

Additional Edge evidence shows [Shift handover](evidence/luxury-shift-handover-390-light.png), [Hotel Supplies](evidence/luxury-inventory-390-dark.png), [Approvals & Escalations](evidence/luxury-approvals-390-dark.png), and [Operational Handover](evidence/luxury-team_operations-390-dark.png).

## Verification

The final local Edge run passed 29 checks.

- Edge at 320, 360, 375, 390, 414, 430, 768, and 1366 CSS pixels checked Home, Tasks, Rooms, and Requests in light mode. Dark checks covered 320 and 390. The document fit its viewport in the tested screens. The five phone navigation targets and main cleaning action measured at least 44 px.
- At 390 px, Edge opened all five operational links in More, Shift handover, the found-item form, workspace search, the AI drawer, settings, and notification history in both modes. It exercised the room-type filter, opened the room dossier, closed it with Escape while returning focus to the triggering button, and navigated Back and Forward between Tasks and Rooms.
- A Housekeeping sign-in started cleaning from Home, completed the checklist and recorded a passed inspection. A fresh API read confirmed the completed task and clean room. A separate guest request went from open to fulfilled, stock went from 10 to 9, and re-completing it returned HTTP 409 with stock still at 9.
- The reservation resource returned HTTP 403 for Housekeeping. A direct Payments view URL loaded the authorized Home view, the room dossier omitted booking and pricing fields, and guest request records omitted guest identity. The empty room photo fallback rendered with the sample room type.
- A simulated network failure displayed a retry. The empty assignment response displayed its empty state. Reloading restored live task counts, and the Home layout was checked in a 568 × 320 viewport.
- Measured normal-text contrast was 11.67:1 in light mode and 9.77:1 in dark mode on the main Home action. Home status labels measured 6.52:1 in light mode and 8.49:1 in dark mode. Checklist instructions measured 5.52:1 in light mode. Room facts headings met the 4.5:1 test in both themes.
- The full Vitest checkpoint passed 2,844 tests. A targeted rerun initially hit worker startup timeouts. Across the targeted runs, all 69 selected tests passed after retrying the affected controls file by itself. TypeScript and the final local production build passed. ESLint reported zero errors. Two existing warnings remain in the shared Prompt and Select dialogs, where the effects reset form state and focus on open.

## Remaining verification

Physical phones, browser toolbar changes, native on-screen keyboards, property feedback, and staging remain open. The local data exercised the main work and read-only paths. Signed-in device validation with the property’s own rooms, media, purchasing records, and shift practices is still pending. The local AI check covered opening the assistant and its shell with external requests blocked. No payment, deployment, or hosted service was used.
