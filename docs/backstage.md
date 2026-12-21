# Backstage

The band's management app, replacing Notion. First priority: gigs, contracts and payments.

## Stack

- Vue 3 + Vite single-page app in `app/`, served at app.6minutewarning.com from Firebase Hosting.
- Firebase Authentication with Google sign-in, limited to band members.
- Firestore for records. Files (contracts, photos) stay in the band's shared Google Drive; Firestore holds the links.
- Cloud Functions (`functions/`, Node 22, region northamerica-northeast1, Blaze plan) for work the browser can't do. Today that is the assistant API; contract filling, email as manager@6minutewarning.com and calendar sync are planned.
- Colours come from `theme/theme.css`, shared with the site.

## Access

Sign-in is Google only. A person can use Backstage only if their email has a document in `users/` (keyed by lowercase email) with a role: admin, manager, director or member. brett@6minutewarning.com is the owner and becomes an admin on first sign-in; admins add everyone else on the Access page. A person can have several addresses (Gmail and firstname@6minutewarning.com); each address has its own `users/` record pointing at the same `people/` entry, and any of them signs in as that person with the same role. Whoever has the scheduler job on Roster books rehearsals; `users/` records given the older `scheduler` duty still count. `node tools/notion-people.mjs` exports the Notion People list to `.local/people-import.json` (git-ignored), and admins import that file on the Access page: active members and crew get their Notion address plus firstname@6minutewarning.com, subs join the roster without sign-in access, and existing roles are kept. Notion holds voice part, band jobs and who a sub covers in one free-text Role, so the import reads only what it can trust (status, "<name>'s sub", sound technician, bookkeeper, music director, scheduling, wardrobe or outfits) and lists every guess and everything it couldn't map for the admin to check before applying. It never replaces a voice part, jobs or covers already set in Backstage unless the admin ticks that person. Backstage is the source of truth for the roster from then on: change people on Roster, not in Notion. Member emails live in Firestore, never in this public repo. `firestore/firestore.rules` enforces this, and `firestore/rules.test.ts` covers it.

## Records

| Collection | Holds |
|---|---|
| `gigs` | name, date, possible dates, times, venue, presenter contact, stage, fee, deposit, format, outfit, performers, rehearsals needed (count, note, who set it) |
| `contracts` | gig, status, generated PDF, sent date and recipient, reminders, signed copy |
| `payments` | gig, kind (deposit, balance, merch), amount, due date, received date |
| `gigs/{id}/expenses` | kind (travel, meals, gear rental, hotel, other), description, amount; managers only |
| `people` | name, status (member, sub, crew, alumni), voice part, band jobs, who a sub covers, phone, sign-in addresses, and the old Notion role text |
| `venues` | name, address |
| `presenters` | name, email, phone, and the tech contact's name, email and phone |
| `tours` | name, leave and return dates, whether they're rough, places, a plan of show, travel and free days, what's covered, pay, commit-by date, poll and committed lineup; answers under `tours/{id}/answers` |
| `tasks` | to-dos on a manager's Home: a new venue's missing address, and presenter follow-ups that were done, snoozed or added by hand |
| `rehearsals` | date, start, end, place, address, the gig ids it prepares for (`gigs`, empty for a whole-band rehearsal), notes, band calendar event; `replies/{person}` holds each singer's yes or no |
| `events` | every status change on a gig, for the timeline and calendar sync |
| `inquiries` | booking form submissions: who, event type, date, place, budget, message, and status: new, replied, booked, declined (Not a fit) or spam |
| `pushTokens` | one per device that gets notifications: its Firebase Cloud Messaging token, whose it is, and the topics it gets |

## Contract process

Contracts go out as a normal email with the PDF attached. The app enforces the steps around it:

| Step | Rule |
|---|---|
| Generate | The PDF is filled from the gig using the band's Google Doc template; the manager reviews it before it can be sent. |
| Send | It's sent from manager@ with the PDF attached; the sent date and recipient are recorded, and the calendar event is updated. |
| Chase | Reminders go out 5 and 10 days after sending if no signed copy has come back; after that the gig is flagged overdue. |
| Signed | A gig can't move to Confirmed until the signed copy is uploaded. The copy is filed in Drive under the gig. |
| Payments | Deposit and balance each have a due date; overdue payments are flagged. |

Contracts that presenters send use the same record, uploaded instead of generated.

## Look

Backstage uses the public site's identity: Archivo at 125% width for headings, uppercase buttons and small blue letter-spaced labels, the wordmark with a Backstage tag, and blue date blocks. The lineup shows as a six-segment dial drawn from the 6 in the logo. Colours and fonts come from `theme/theme.css`.

## Home

Home is the signed-in person's to-do list. Under Needs you, each poll carries what a singer needs to answer it: day and date, show and call time, sets, venue and address, their pay, who is already in, and a warning when they are already booked that day or the day either side. They answer I'm in, Can't make it, or pick the date they will know by. Managers also get a to-do for every new venue and presenter, and every booking inquiry from the website that isn't spam, with Reply (opens a drafted email), Turn into a gig (opens New gig filled in from the inquiry), Not a fit (optionally sending a polite no) and Spam. Replying moves an inquiry to Leads, where it stays until it becomes a gig or not a fit.

Managers also get Get back to: every presenter the band owes a message, with why, how late it is, an Email button that opens their mail app with the message drafted, a done button and Snooze, which hides it for a week. There are three kinds:

| Kind | Shows when | Done means |
|---|---|---|
| Gig | A tentative gig's lineup is full (send the quote); a contracting gig has no contract, from 60 days before the date; a sent contract is unsigned, from 45 days before; the band dropped a gig (tell the presenter) | Quote sent moves the gig to Contracting; Contract sent marks the contract sent; Chase sent brings it back in 5 days; Done closes a dropped gig's message |
| Reply | A manager adds a reply they owe with who, what they asked and a reply-by date; `inquiry` can hold a website inquiry's id. New website inquiries have their own card under Needs you | Closed |
| Season | While a season is being booked, presenters who booked that season in the last three years and have nothing booked this time | Closed for that season this year |

| Season | Ask from | Due | Gigs |
|---|---|---|---|
| Spring and festival | Jan 5 | Jan 31 | March to May |
| Summer outdoor | Feb 15 | Mar 31 | June to August |
| Fall concert | May 1 | Jun 15 | September to mid-November |
| Holiday | Aug 15 | Sep 30 | Nov 15 to December |

Gig and season follow-ups come from the gigs; a `tasks` document with `kind: followup` is written only when one is done, snoozed or added by hand.

Next rehearsal and Next gig show the next of each, sooner one first; Coming up lists the rest of both by date.

## Rehearsals

The Rehearsals page lists what's coming. Each rehearsal shows time, place with a map link, notes, what it's for, and who's coming. Everyone expected is counted as coming until they tap Can't make it; I can come after all undoes it. A whole-band rehearsal expects every active member; a rehearsal for a gig expects the singers booked on that gig, subs included, or every active member while the gig has no lineup yet.

Whoever has the scheduler job on Roster (Joseph) and managers book, edit and cancel them. The booking form suggests a week after the last rehearsal, at the same time and place. Ticking the calendar box puts the rehearsal on the band calendar (`6MW rehearsal: <gig>`) and invites the singers expected.

Whoever has the scheduler job gets these to-dos on Home. They are derived from the records, not stored in `tasks`, so booking clears them:

- Book the next rehearsal, when nothing is booked from today on.
- Book N more rehearsals before a gig, when the music director's `rehearsals.needed` on the gig is more than the rehearsals listing that gig on or before its date.

Push reminders for these to-dos belong to 6MW-48. The `pushTokens` route works without Blaze: a daily Apps Script can apply the rules in `schedulerTodos()` (`app/src/lib/schedule.ts`) and notify a scheduler topic.

## Rehearsals needed

The music director says how many rehearsals the band needs before each gig. When a gig's lineup fills, or changes after the last answer (a sub comes in, someone drops), the music director gets a to-do on Home: the date and time left, who is singing with subs marked, the set length, the last answer and who has joined or left since. The answer is a number and an optional note, such as "2 full + 1 sectional for Sam". A first guess can go in on the gig page before the lineup is known. Everyone sees the number on the gig page; the music director and managers can change it there.

It is stored on the gig as `rehearsals`:

| Field | Holds |
|---|---|
| `needed` | whole number of rehearsals, 0 to 20 |
| `note` | free text, up to 200 characters |
| `by` | email of whoever answered |
| `at` | server time of the answer |
| `lineupKey` | the performer ids the answer was for, sorted and comma-joined |

The answer is for the current lineup when `lineupKey` equals `lineupKey(gig.performers)` from `app/src/lib/rehearsals.ts`; `needsRehearsalAnswer` says when the director owes a new one. Rehearsal booking reads `needed` as the target count.

## Gig page

The top shows the date, name and the same decision facts, then the dial and the answer buttons. When someone can't make it, anyone chooses Find a sub or Drop the gig. Find a sub offers one sub at a time: people who cover that member first, then the same voice part, then other subs, each with the reason, with Call and Text buttons that fill in the ask, then They said yes or Said no. Everyone's answers sits in a closed section for recording answers given elsewhere. Managers get a Manage section: stage, contract, sets, call time, outfit, money, presenter, lineup, sound tech and the payout.

## Payout

The fee less the gig's expenses is split eight ways: six singers, the sound tech and the group account. Each share is rounded down to the nearest $25 and the group account takes what's left, so a $3,100 fee with $600 of travel and meals pays $300 each and $400 to the group. A sub gets the same share as the member they replace. With no sound tech on the gig, that share goes to the group; an open singer seat keeps its share until someone fills it.

The payout card on the gig's Manage section holds the fee, the expenses, the working, and one line per person with a Paid tick. Pay per singer is calculated unless a manager sets it by hand; set-by-hand pay shows a tag and can be reset, and the new gig form previews it from the fee. Singers and the sound tech see that figure as Your pay, with the date once they're marked paid. Only managers can read expenses.

## Adding a gig

New gig is a button at the top of Gigs that opens its own page. Saving asks the band by default and lands on the gig with a Send to WhatsApp step. Venue and Presenter are search boxes over every venue and presenter used before; typing loosely still finds them. Picking a venue fills in the presenter most often booked there, and picking a presenter fills in their usual venue, when that field is still empty. Typing a name that isn't on the list adds it and opens the matching to-do. Time is a list of half hours starting at 7:30pm.

## Gig requests from the assistant

Brett's assistant, a person or an AI agent, adds gig requests without the web app. Each request lands like a gig made on New gig: tentative, the venue and presenter matched to ones used before (loose match, as in the search boxes) or added with a to-do, and the band asked only when the request says so. Every request also gets a manager to-do on Home, a card showing the dates, facts, contact, fee and any gig already on those days, with Open gig and Mark checked. The gig page shows a From the assistant chip, and the gig records who sent it in `createdBy`.

The assistant calls the assistant API, a Cloud Function, with an API key. It does not sign in to Backstage and has no `users/` record.

### Getting a key

An admin makes one on Access, under API keys: say what it is for (`Muse`, `Calendar import script`) and press Make key. The key, `6mw_` and 64 hex characters, shows once, with Copy key; give it to the program as `BACKSTAGE_API_KEY`. Each program gets its own key, so one can be cut off without touching the others, and the Assistant activity page names the key behind every change.

Backstage keeps only `apiKeys/{id}`, where the id is the SHA-256 of the whole key, with `label`, `hint` (the last 4 characters, shown as "ends …b4c1"), `createdBy`, `createdAt` and `lastUsedAt`, which the function sets on every call. Only admins read, make or delete these records, and nobody edits one; `firestore/rules.test.ts` covers that. Revoke deletes the record, and the function looks the key up on every call, so the next call with it gets 401. No deploy is needed for either.

A lost key is not recovered: revoke it and make another.

#### The shared key, until Muse moves

Before named keys, every holder shared one key in Secret Manager, `ASSISTANT_API_KEY`. It still works, and its changes are recorded as `Shared key`. To move Muse over:

1. On Access, under API keys, make a key labelled `Muse` and copy it.
2. Set Muse's `BACKSTAGE_API_KEY` to it.
3. Check Muse's next call works: the key's row on Access says "Last used just now", and Assistant activity shows `assistant (Muse)` on its changes.
4. Retire the shared key: take `secrets: [apiKey]`, `defineSecret` and the `SHARED` fallback out of `functions/src/index.ts` and `functions/src/auth.ts`, merge, then delete the secret with `npx firebase functions:secrets:destroy ASSISTANT_API_KEY --project six-minute-warning`. Until then, whoever has Firebase access prints it with `npx firebase functions:secrets:access ASSISTANT_API_KEY --project six-minute-warning`.

### Sending a request

Node 22.18 or later, from a checkout of this repo:

```
export BACKSTAGE_API_KEY=…
node tools/gig-request.mts --dry-run request.json   # prints the plan; saves nothing
node tools/gig-request.mts request.json             # use - for stdin
```

```json
{
  "name": "Festival of Trees Gala",
  "dates": ["2026-12-12", "2026-12-05"],
  "time": "7:30pm",
  "venue": "Winspear Centre",
  "presenter": { "name": "Lee Park", "email": "lee@example.com", "phone": "780-555-0199" },
  "fee": 3100,
  "perSinger": 300,
  "sets": "2 × 45 min",
  "notes": "Lee emailed manager@ on Sept 28. 400 guests, dinner first.",
  "ask": false
}
```

| Field | Required | Notes |
|---|---|---|
| `name` | yes | Up to 120 characters |
| `date` or `dates` | yes | `YYYY-MM-DD`. `dates` lists up to 6 possible days in any order; the gig is filed under the earliest and keeps them all in `dateOptions` |
| `time` | no | Show time. `7:30 PM`, `19:30` and `7:30pm` all become `7:30pm`; anything else is kept as written. Blank means not set yet |
| `venue` | no | Matched to an existing venue; a new name adds the venue and an "add the address" to-do |
| `presenter` | no | A name, or `{ name, email, phone }`. Matched to an existing presenter; a new one is added with a "complete contact and tech details" to-do. With a known venue and no presenter, the presenter most often booked there is filled in, and the other way round |
| `fee` | no | Total fee in dollars; only managers see it |
| `perSinger` | no | Each singer's pay in dollars |
| `sets` | no | Up to 60 characters, such as `2 × 45 min` |
| `notes` | no | Up to 2000 characters; singers see these on the gig |
| `ask` | no | `true` opens the band poll for every active member. Default `false`: a manager asks the band from the gig page after checking the request |

The script prints the new gig's id and link, whether it added a venue or presenter, and how many members it asked. Unknown fields, bad dates and negative amounts are refused with every problem listed. A gig with the same name and earliest date is refused with a link to the existing one.

### What the API does

`tools/gig-request.mts` plans the documents and `commit`s them. The documents come from `planRequest` in `app/src/lib/request.ts`.

## Assistant API

One HTTPS function, `assistant`, in `functions/src/`. Every call is `POST` with a JSON body and the header `Authorization: Bearer <key>`:

```
https://northamerica-northeast1-six-minute-warning.cloudfunctions.net/assistant
```

The function runs with the Admin SDK, so Firestore rules do not apply to it. It enforces its own limits instead. It reads and writes the collections in the table below, never `users/`, `pushTokens/`, `apiKeys/` or `audit/`. Each write runs in a transaction that reads the document, applies the change and writes an `audit/{id}` record in the same commit, so the audit does not depend on the caller. The record is `{ path, before, after, by: "assistant", at, reason, key, keyLabel }`; `key` is the id of the API key that made the call (`ASSISTANT_API_KEY` for the shared key) and `keyLabel` its label then, which Assistant activity shows as `assistant (Muse)`; `at` is the commit time, `reason` is required (1 to 500 characters) and the Assistant activity page and Undo read it unchanged. A change that leaves the document as it was writes no record. A request that fails writes nothing.

The function refuses a gig without a name and a `YYYY-MM-DD` date, a tour without a name, `start` and `end` in order and a `days` list, and any change to an existing `events/` entry. Other shapes are the caller's to keep; the app's own rules still apply when a manager later edits the record.

| `action` | Body (besides `action`) | Reply |
|---|---|---|
| `get` | `path` | `doc` |
| `list` | `collection` (up to 2000 documents) | `docs` |
| `query` | `collection`, `where: [{field, op, value}]`, `orderBy: [{field, desc?}]`, `limit` (default 500) | `docs` |
| `set`, `update`, `delete` | `path`, `data` (not for delete), `now`, `reason`, `dryRun` | `audit` (path to audit id), `docs` (path to the saved document) |
| `commit` | `changes: [{op, path, data, now}]` (up to 200), `reason`, `dryRun` | as above; all or nothing |

`update` merges top-level or dotted keys into the document (`"money.fee": 3200`); `{"$delete": true}` removes a field. `set` replaces the whole document. `now` lists fields set to the commit time (`at`, `createdAt`, `handledAt`); the audit copy gets the same value. `{"$time": "2026-10-01T19:00:00Z"}` writes a timestamp, and timestamps come back in that form. `where` ops are `==`, `!=`, `<`, `<=`, `>`, `>=`, `in` and `array-contains`. `dryRun: true` returns each change's `before` and `after` and saves nothing. Errors are `{ "error": "..." }` with 400 for a bad request, 401 for a missing, wrong or revoked key, 404 for a missing document and 409 for an event log entry.

Cloud Functions logs hold the server side. `functions/test/assistant.test.ts` covers the API against the Firestore emulator, including a check that its collection list matches the audit path rule in `firestore/firestore.rules`.

### Undo

Managers see every record, newest first with a field diff, under Assistant activity in the account menu (`/activity`). Undo writes `before` back, or deletes a created document, in one commit with its own audit record marked `undoOf`, written by the manager's browser under the rules. It refuses when the document has changed since the assistant's write, since that would lose the newer edit. Undo passes the same rules as a manager's own edit, so some restores are refused: an event log entry (nobody deletes those), an inquiry (its `handledBy` must be the manager), and a gig, expense or answer whose restored `by` or `at` names someone else.

### Tool

`tools/assistant.mts` wraps the API for a shell. It needs `BACKSTAGE_API_KEY`; `BACKSTAGE_API_URL` overrides the endpoint. Paths are Firestore paths such as `gigs/2026-12-05-tree-gala` or `gigs/2026-12-05-tree-gala/answers/kyle`. Reads print JSON; writes print the audit ids and the saved documents. `--dry-run` shows `before` and `after` without saving.

```
node tools/assistant.mts get gigs/2026-12-05-tree-gala
node tools/assistant.mts list venues
node tools/assistant.mts query gigs --where "stage == tentative" --where "date >= 2026-10-01" --order date --limit 20
node tools/assistant.mts update gigs/2026-12-05-tree-gala '{"time":"7:30pm","money.fee":3200}' --reason "Presenter moved the start and raised the fee"
node tools/assistant.mts set gigs/2026-12-05-tree-gala/expenses/pizza '{"kind":"meals","description":"Pizza","amount":40,"by":"assistant"}' --now at --reason "Receipt from Kyle"
node tools/assistant.mts delete venues/old-hall --reason "Duplicate of Old Town Hall"
```

### Calendar import

`tools/calendar-import.mts` brings the band calendar's future events into Backstage, once or whenever the calendar has grown. Give it the calendar's events as JSON, and it writes a plan file before anything is saved:

```
node tools/calendar-import.mts plan events.json plan.json
node tools/calendar-import.mts apply plan.json --dry-run
node tools/calendar-import.mts apply plan.json
```

`planImport` in `app/src/lib/calendarImport.ts` does the matching. Past events are ignored. Expense notes, recordings and rehearsals are skipped. A tour event (a title with "tour") becomes a tour, with the events inside its dates as its days, unless a tour already overlaps those dates. Any other event becomes a gig: the stage comes from the title ("tentative", "contracting", "confirmed"; no word means confirmed) and the description goes in the notes. An event whose day already has a gig is matched to it instead of duplicated; where several gigs share the day it picks the one with matching words in the name and otherwise skips the event for a person to settle. Matched records only gain what they lack: `calendarEventId`, notes when empty, a start time when empty. Nothing in Backstage is overwritten, and a disagreement about stage is listed in the plan's notes. `apply` sends the whole plan as one `commit`, so each record gets an audit row and Undo works.

### Collections

| Path | Fields | Through the API |
|---|---|---|
| `gigs/{id}` | name, date, dateOptions, time, venue, presenter, stage, notes, contact{name,email,phone}, money{fee,deposit,paid,merch,perSinger}, contract, performers, soundTech, sets, outfit, call{…}, rehearsals{needed,note,by,at,lineupKey}, createdAt, createdBy, via | create, update, delete; send `rehearsals.at` in `now` |
| `gigs/{id}/answers/{person}` | answer (yes, no, later), until, by, at; or dates{day: answer}, times | answer for a singer; name them in `by` and send `at` in `now` |
| `gigs/{id}/expenses/{id}` | kind, description, amount, by, at | create, update, delete; send `at` in `now` |
| `tours/{id}` | name, start, end, runs (each `{ id, leave, home, version, driveOut, driveHome, hotels, pay, note, committed? }`, at most 20, no overlaps), rough, places, days, version, covered, notCovered, perSinger, commitBy, notes, stage, call, lineup, createdAt, createdBy | create, update, delete |
| `tours/{id}/answers/{person}` | answer (all, some, no, later, runs), runs (`{ [runId]: { in, v } }` when answer is runs; `v` is the run version answered), days, until, note, version, by, at | as gig answers |
| `rehearsals/{id}` | date, start, end, place, address, gigs, notes, calendarEventId, createdBy, createdAt | create, update, delete |
| `rehearsals/{id}/replies/{person}` | answer (yes, no), by, at | as gig answers |
| `people/{id}` | name, status, part, phone, emails, voice, jobs, covers | create, update, delete |
| `venues/{id}` | name, address | create, update, delete |
| `presenters/{id}` | name, email, phone, techName, techEmail, techPhone | create, update, delete |
| `tasks/{id}` | kind, target, title, open, createdBy, createdAt; follow-ups add reason, name, email, due, snoozedUntil and more | create, update, delete |
| `contracts/{id}`, `payments/{id}` | free-form | create, update, delete |
| `inquiries/{id}` | name, email, message, status, handledBy, handledAt, gig | read; update status, `handledBy` and `handledAt` (in `now`) |
| `events/{id}` | gig, kind, detail, by, at | create; never changed after |
| `users/{email}`, `pushTokens/{id}`, `audit/{id}` | | refused; the server writes `audit/` itself |

## On phones

Backstage installs to the home screen: on Android, Chrome's menu, Install app; on iPhone, Safari's Share, Add to Home Screen. The manifest's colours come from `theme/theme.css` at build time.

## Notifications

Managers turn on notifications from Home, once per phone. On iPhone that works only after Add to Home Screen. Each device saves a token to `pushTokens`; the booking form's Apps Script reads the tokens for a topic and sends through the Firebase Cloud Messaging HTTP API, and does not use Cloud Functions; moving that to functions is ticketed separately (6MW-48). `app/public/sw.js` shows the notification and opens the link it carries. Setup is in `site/apps-script/README.md`. Moving these to Cloud Functions is ticketed separately (6MW-48).

## Band poll

A manager adds the gig, then anyone opens the poll on its page, which asks every active singer and everyone with the sound tech job. Crew without it, such as the bookkeeper, are never asked. Open polls show on Home, with the ones waiting on you under To do, answerable there. Members answer Yes or No themselves; anyone can record an answer given in WhatsApp or by phone. The lineup is six singer seats plus a required sound seat: the first six singer yeses, in the order they came in, tick "Who's on it", and the first sound yes becomes the gig's sound tech. A sound yes never fills a singer seat. Lineup full needs both; an open sound seat shows as a gap on Home and the gig page, and the dial's hand turns blue when sound is in, as in the logo.

When someone says no, anyone can choose to find a sub or abandon the gig. Finding a sub for a singer offers the subs who cover them, then subs who sing that part; finding one for sound offers the people who cover the sound tech, then anyone else with the sound tech job. Whoever calls records the answer. Abandoning cancels the gig. Polls opened before sound had its own seat keep working: the sound tech in them now fills the sound seat, and non-performers in them are no longer waited on.

## Roster

Roster is grouped, not alphabetical: the band (the six singers in voice-part order, T1, T2, T3/VP, T4, Bari/VP, Bass, each with their subs nested beneath), Sound (the sound tech and their subs), subs not linked to anyone yet, others who aren't asked about gigs, and alumni, collapsed. Managers tap Edit on anyone to change their name, phone, status, voice part, band jobs (band leader, music director, scheduler, wardrobe, sound tech, bookkeeper) and who they cover. Jobs on Roster describe who does what; what someone can do in the app is still set under Access.

"Share to WhatsApp" opens WhatsApp with the gig and its link filled in. Any member can put a hold on the 6 Minute Warning Google Calendar (`6MW HOLD: <gig>`), which invites every roster address of everyone not yet marked no, then confirm it (`6MW CONFIRMED GIG: <gig>`) once the lineup is full. The description follows the band's gig event layout. "Pull calendar replies" turns accepted and declined invites into answers. Google asks for calendar access each time, and the account needs "Make changes to events" on that calendar.

## Possible dates

Possible dates are alternatives for one performance, not the days of a multi-day run. A request can offer several, for example Nov 27, Nov 28 or Dec 4, and New gig takes up to six with "+ Another possible date".

Each singer answers per date: I'm in, Can't or Not sure, one tap each on Home and the gig page, with a clash warning per date. Each date has its own dial; the date that reached six first is marked Filled first, otherwise the one with the most yeses is marked Most in. Gigs shows the same dials in the date column. A manager locks a date on the gig page: the other dates are removed, and each answer for that date carries over into the poll with who gave it and when.

Data, for anything that writes gigs, such as the API:

| Field | Holds |
|---|---|
| `gigs/{id}.dateOptions` | 2 to 6 `YYYY-MM-DD` strings, sorted, the first equal to `date`. Absent on a gig with one date. Managers and the assistant set it when adding a gig; only managers remove it. |
| `gigs/{id}.date` | The earliest possible date until one is locked, so date sorting and queries keep working. The id is made from it. |
| `gigs/{id}/answers/{personId}` | On a gig with possible dates: `{ dates: { 'YYYY-MM-DD': 'yes' \| 'no' \| 'later' }, times: { 'YYYY-MM-DD': timestamp }, by, at, until? }`. Every key must be one of `dateOptions`, and `times` has the same keys: when each date was last answered, which orders the yeses on that date. `until` is the earliest "know by" date while any date is `later`. A single-date answer is refused while the dates are open. On a gig with one date: `{ answer, by, at, until? }`. |

Locking is one batch: the gig's `date` becomes the chosen date and `dateOptions` is deleted, each answer is rewritten as `{ answer: dates[chosen], by, at: times[chosen], until? }`, the lineup is filled if six said yes, and answers with nothing for that date are deleted. The rules accept that rewrite only when it matches the old answer for the locked date.

## Tours

A tour is one record spanning every day away, travel included, with one poll for the whole span. Managers add it from New tour on Gigs; rough dates are fine. New tours start with a travel day at each end and show days between; managers mark each day Show, Travel or Free, add the city, and turn a show day into a gig once there's a venue.

Singers see the tour on Home with the dates, weekdays off work, what the band pays, what they pay, what they earn, the commit-by date and who's going. They answer All of it, Can't go, Part of it (tap the days they can't be there, with an optional note), or the date they'll know by. Moving the dates asks everyone again, since an answer only counts for the dates it was given against.

The tour page shows a strip of days, each with the lineup dial filling toward six; tap a day to see who's there, who's away and who hasn't answered. When someone's absence leaves show days short, anyone can find a sub for those days or for the whole tour: a sub's yes covers just the missing days. Once every show day has six, a manager commits the lineup, which records who sings each show day and fills in any linked gigs. Moving the dates after that reopens it.

## Deploys

Merging to `main` deploys Backstage to https://six-minute-warning.web.app, releases the Firestore rules and deploys the Cloud Functions. Pull requests get their own preview URL, and CI adds that URL to the Firebase sign-in domains so people can log in on it. CI authenticates through workload identity federation, so no service account key exists. The `github-deploy` service account holds the roles a functions deploy needs: Cloud Functions Admin, Cloud Run Admin, Service Account User, Secret Manager Admin, Artifact Registry Admin and Cloud Scheduler Admin. `npm run test:rules` runs the rules tests and the functions tests against the Firestore emulator (Java needed); CI runs them on every pull request.

Two settings outside the deploy keep the assistant API reachable (6MW-104):

1. Cloud Run's invoker check is off on the `assistant` service. The 6minutewarning.com org policy refuses an `allUsers` invoker, so with the check on, Google answers 401 before the function sees the key. CI runs `gcloud run services update assistant --region northamerica-northeast1 --no-invoker-iam-check` after every deploy, so a deploy cannot turn it back on.
2. The function's runtime account, `56775590825-compute@developer.gserviceaccount.com`, holds `roles/datastore.user`, without which every Firestore read is a 500. A deploy does not change project IAM, and `github-deploy` cannot grant roles, so this was granted once by hand.

After that, CI calls the API with a well-formed key nobody made. The function looks it up in Firestore and answers its own 401, which proves both settings; any other answer fails the job with the command that fixes it.

## Roles

| Role | Can do |
|---|---|
| Singer | Read gigs and the roster, edit gig notes and the lineup, add to the event log |
| Music director | Same as singer, plus set how many rehearsals each gig needs, with a to-do on Home when a lineup fills or changes |
| Scheduler (a job on Roster, on any role) | Book, edit and cancel rehearsals |
| Manager | All of the above, plus create and delete gigs, edit money, contract state and presenter contacts, and manage the roster, venues and payments |
| Admin | All of the above, plus grant and remove sign-in access, and make and revoke API keys |

## View as

An admin can pick a role or a person under View as in the account menu and see Backstage as they would: their Home to-dos and polls, gig pages without Manage, no Access tab. A bar under the header names who is being viewed and has Stop; every button and field on the page is disabled meanwhile, so nothing is recorded as them, and the Firestore rules still check the admin's real sign-in.

Every role check reads `auth.access` or a flag computed from it in `stores/auth.ts` (`isManager`, `canBook` and the rest), which already holds the viewed role and person, so a new role check belongs there as another computed. Only the account menu reads `auth.realAccess` and `auth.realEmail`.

## Phases

| ID | Phase | Ships |
|---|---|---|
| P1 | Foundation | Monorepo, Firebase project, sign-in, one-time import of the Notion gigs and people |
| P2 | Gigs | Gig list with money and contract state, gig detail with lineup and sound tech, roster, and a Notion gig import (`node tools/notion-gigs.mjs`). |
| P2b | Band poll | Ask the band about a gig, find subs, abandon, and hold then confirm the gig on the band calendar |
| P3 | Generate contracts | Fill the Drive template from the gig and save the PDF to Drive |
| P4 | Send and track | Email from manager@, reminders, signed-copy upload, the Confirmed gate |
| P5 | Payments | Due dates, received amounts, overdue flags |
| P6 | Presenter contracts | Upload and track contracts presenters send |

The design mockup lives at `/admin/` on the site with sample data.
