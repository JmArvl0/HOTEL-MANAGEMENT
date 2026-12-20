# UI task preview (no sign-in)

Builds the real booking and Manager components into static pages with sample data, so the
UI of Tasks 13-18, 22 and 23 can be checked without an account, a server or the database.

    node previews/ui-tasks/build.mjs

Output: `previews/ui-tasks/dist/` (git-ignored): `index.html` (start page), `booking.html`,
`manager.html`, `forecasts.html`. Components, styles and forecast math are imported from the app and not copied.
Only the data (`sample.ts`), the API answers (`api.ts`) and the Next.js helpers (`stubs/`) are
replaced. This folder is never imported by the app.
