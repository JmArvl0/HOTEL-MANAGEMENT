# Homepage location recovery

The public location endpoint returned a published guide with five places
during investigation. The original failed request was not available to
diagnose. Reproduced the full-height error on a local server by simulating
an unavailable location read. The cached homepage can retain that state.

The homepage now checks the uncached guide once when the initial read
failed and supports manual retry. Valid empty and successful responses do
not trigger a fetch. The guide shares its response shape check with the
server. Missing data uses a compact layout and avoids dead links. No
database changes or changes to the standalone HTML prototype.

Edge checks at 390 and 1440 pixels confirmed that retry restored the map,
three highlights and the guide dialog. The local production page on 3296
showed all three highlights without an extra location request. Typecheck,
touched-file ESLint, 41 targeted tests, all 3,280 current-checkout tests
and production build passed. Excluded sibling copies under .worktrees
from Vitest discovery.
