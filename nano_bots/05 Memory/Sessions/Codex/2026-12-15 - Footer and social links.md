# Footer and social links

Implemented the illustrated closing panel, responsive public footer and
Owner/Admin social link editor. The existing versioned Website Content JSON
holds the optional list. No migration or permissions change. The public
footer hides empty/disabled links and fictional contact details.

Edge checks used sample profiles on a separate local server from 320 to
1440px. The editor component ran with a read-only local data fixture. Drag
reordering updated its preview. Automated tests covered input validation,
link order, visibility, removal and the save/review/publish sequence.
No authenticated write, publication or deployment was performed.

Production build, typecheck, touched-file ESLint, 46 targeted tests and
3,291 current-checkout tests passed. Vitest excluded unrelated sibling
copies under .worktrees. The local production build on 3296 showed the
demo footer without accounts, the booking anchor and Back to top worked,
and the shared footer rendered on Gallery and Privacy.

Follow-up added four default platform homepages for demo profiles with
no saved social list. Explicit removals and disabled entries persist.
Edge verified the links on the local homepage at 320–1440px, Gallery and
Privacy. The read-only Owner fixture verified editing, hiding, removing
and switching profiles. Build, typecheck, touched-file ESLint, 28 targeted
tests and all 3,292 current-checkout tests passed. No live content writes.
