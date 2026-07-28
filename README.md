# Collections Insight-to-Action — operations console

A working UI prototype for a collections **operations manager** on an unsecured retail book.

The premise it is built around: conversation intelligence is not the product. The product is what
happens after the insight. This platform's only execution channel is **voice** — every other
recommendation it makes is a row in somebody else's system (the lender's LMS, the mandate/NACH
team, the service desk, the campaign engine). Until that row is executed, the insight has produced
nothing and the account keeps aging. The Action Queue exists to make that gap expensive to ignore.

## Run it

No build step, no dependencies, no server required:

```
open insight-to-action-prototype/index.html
```

If you would rather serve it (edits then show on reload without fighting the browser cache):

```
python3 serve-prototype.py     # http://localhost:8751/index.html
```

## The four screens

| Screen | Question it answers |
| --- | --- |
| **Today** | What do I do this morning? |
| **Worklist** | Who do I work today? |
| **Action Queue** | What has the platform recommended that nobody has executed? |
| **What's Working** | Where is this actually earning its keep? |

An **account drawer** opens from any Worklist or Queue row. It carries the transcript quote and the
typed CDP attributes behind a recommendation — including the `null`s, where extraction fell below
the confidence threshold and refused to guess.

This is a **point-in-time** view: a static snapshot of one voice book. There is no day-advancing
simulation — every number comes straight from the seed and is derived on each render, so no surface
can hold a stale count.

## What it argues, and how

- **Decisions, not insights.** The Today deck is derived from the live book, capped at five, ranked
  by severity then ₹ at risk. Each card names a *mechanism* — "28 accounts: salary arrives after the
  EMI date" — and carries the bulk action that fixes it. Queue the action and the card shrinks.
- **Two orthogonal axes.** Tier (T1–T3, client-supplied, sets cost allowance) × archetype (A–E,
  conversation-derived, sets treatment). An expensive account nobody can cure is not a priority.
- **The honest ceiling.** Archetype coverage sits near 31–34% because right-party contact does.
  The remaining book stays on tier-default treatment, and the product says so rather than inventing
  an archetype for it.
- **Voice is the only channel we own.** Every account is worked one way — a voice touch — or handed
  off. The product does not pretend to a bot/human/field capacity split; the interesting asymmetry is
  voice-we-execute vs recommendation-somebody-else-must-execute, which is what the Action Queue tracks.
- **Compliance is enforced, not displayed.** Contact window and the 3-per-week frequency cap are
  applied at assignment, not at dial time. Disputing customers are suppressed from collections
  contact entirely — the balance keeps aging and the screen admits it.
- **Attribution that does not over-claim.** The cost of the broken loop is charged only to delinquent
  accounts aging behind a recommendation that has breached its SLA. Everything else reads "not our
  loop to claim".

## Structure

Plain `<script src>` tags in dependency order — deliberately **not** ES modules, so the page opens
over `file://` without a server.

```
data.js         teams, action types, reason taxonomy, policy matrix, hero accounts
generate.js     seeded PRNG (mulberry32) → 820 accounts, byte-identical every load
state.js        STATE + mutate() + derive(); every aggregate derived, never stored
ui.js           shared render helpers
view-*.js       today / worklist / queue / measure / drawer
app.js          router + shell
```

`derive()` is the single source of truth for every number on every screen, which is why the Action
Queue badge, the Today tiles and What's Working cannot disagree with each other.

Charts are hand-rolled — CSS flex bars and inline SVG. No frameworks, no CDN, no network calls.
