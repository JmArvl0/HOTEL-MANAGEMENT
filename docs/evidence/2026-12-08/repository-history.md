# Repository history snapshot — 8 December 2026

Captured in `C:\Projects\HOTEL-MANAGEMENT` with read-only Git commands. The checkout had unrelated concurrent modifications and untracked files when the screenshots and local checks were run. The evidence package itself was also uncommitted. Therefore HEAD identifies the last committed base, not the exact working tree rendered in the screenshots.

| Command | Result |
| --- | --- |
| `git branch --show-current` | `main` |
| `git rev-parse HEAD` | `6c905a6f08241b4e31661fcaf8c596efa4b5724b` |
| `git rev-list --count HEAD` | `309` |
| `git remote -v` | `origin` = `https://github.com/JmArvl0/HOTEL-MANAGEMENT.git` (fetch/push) |

## Recent committed development

| Commit | Date | Subject |
| --- | --- | --- |
| `6c905a6` | 2026-12-06 | Match live Cash and Shifts layout to approved prototype |
| `a6e6ddf` | 2026-12-06 | Apply approved Cash and Shifts layout to live workspace |
| `1584c03` | 2026-12-06 | fix: restore cash shifts desktop grid |
| `9c993ab` | 2026-12-06 | feat: integrate staff cash and shift workflows |
| `250b735` | 2026-12-05 | feat: improve staff workflows and add review prototypes |
| `8de879b` | 2026-12-04 | Remove rebooking action from guest profiles |
| `633799d` | 2026-12-04 | feat: restore staff designs and transportation dispatch |
| `e6243b7` | 2026-12-04 | feat: integrate guest management workspace |
| `ed77a28` | 2026-12-01 | Merge modal and HAVEN AI rollout into main |
| `db6073b` | 2026-12-01 | feat: refine modal system and HAVEN AI guidance |
| `833ef4e` | 2026-11-26 | Merge pull request #1: staff workspaces and HAVEN AI panel |
| `d8af121` | 2026-11-26 | Wait for reservation change submission in CI test |

`git log -12 --date=short --format='%h %ad %s'` generated the table. For the earlier frozen defense candidate and its exact CI/Preview association, see [`docs/qa/defense-release-2026-11-22.md`](../../qa/defense-release-2026-11-22.md).
