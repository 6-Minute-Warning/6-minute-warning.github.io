# Fresh-tester UX test

Can a singer with no knowledge of Backstage (the band's app, `app/`) reach the screen that does their job from Home in 2 actions? Each job goes to a fresh agent (Haiku) signed in as Taylor (`taylor@example.test`, a member) on a phone-sized window. It sees only what fits in the window and gets 2 actions (click, scroll, dropdown pick, key press). Looking is free. A job passes when the tester ends on the job's screen with what the job needs inside the window.

Run it by hand after every UX fix, never in CI.

## A round

1. Emulators and the app, against the emulators:

   ```bash
   npx firebase emulators:start --only auth,firestore
   VITE_EMULATORS=1 npm run dev -w @6mw/app
   ```

2. Reset the data and write the briefs (from the repo root or `app/`; `--url` is the dev server, default `http://localhost:5173`):

   ```bash
   npm run ux -w @6mw/app -- --seed --serve --url http://localhost:5173
   ```

   It prints `runs/<time>-<label>/Tn/brief.md` for each job and waits. Each tester is an agent that reads its brief and uses only the `hq` command named in it (`hq look`, `hq click "Answer run 6"`, `hq done PASS "why"`). When every tester has said `done`, the runner judges where each one ended, prints PASS or FAIL per job with the actions taken, and writes `results.json`. Pictures, logs and briefs stay in `app/e2e/ux/runs/<time>-<label>/`, which git ignores. `--wait 15` is how many minutes it waits for a tester.

3. Fix, `--seed` again, rerun. Every round starts from the same data.

`--agents` launches the testers itself with the `claude` command (needs it signed in) instead of waiting for you.

## Other commands

```bash
npm run ux -w @6mw/app -- --check               # no agents: follows each job's path from Home, says whether the answer shows and in how many actions
npm run ux -w @6mw/app -- --probe /,/gigs        # prints what the window shows at each path as Taylor sees it (add --whole for the full page)
npm run ux:seed -w @6mw/app                     # reset the emulator only
npm run ux -w @6mw/app -- --serve --job T1,T4    # some jobs; --actions 3 changes the budget
```

`--seed` and `ux:seed` wipe the Firestore emulator first, then write the OSAC (Organization of Saskatchewan Arts Councils) tour: the 7-run tour `tours/osac-2028` (`osac-2028.json`) and six singers. Taylor (a member) answered runs 1, 2, 3 and 5 in and can't do run 4. Runs 6 and 7 are open. It refuses to run against anything but a local emulator.

## Files

- `jobs.mjs`: the jobs in a singer's words, the screen that does each (`done`), and `path`, the route from Home that `--check` follows.
- `run.mjs`: seeds, opens a signed-in page per job, hands out briefs, judges where each tester ended.
- `browser.mjs`: one headless Chromium, a page per tester, the action budget, the window's text.
- `hqb.mjs`: the command a tester types.
- `brief.mjs`: what the tester is told.
- `seed.mjs`, `osac-2028.json`: the test data.
- `lib.mjs`: finds Playwright and a headless Chromium, signs in through the auth emulator's Google popup.

## Writing a job

```js
{ id: 'T3', ask: "I said I'm in for the March Saskatchewan trip, but I can't do the La Ronge show on March 24 anymore. Get to where I can tell the band.",
  done: { screens: ['gig', 'tour'], see: "La Ronge[\\s\\S]*\\[button: Can't do run 5\\]" }, path: [['scroll', 'down'], ['click', 'Run 5'], ['scroll', 'down']] }
```

- `ask` is what the person would say, never a screen's name.
- `screens` are route names: `home`, `gigs`, `gig`, `tour`, `rehearsals`, `roster`.
- `see` is a regex tested against the window's text at the end, where controls read `[button: Save]`, `[link: Run 4]`, `[field "Notes" = ...]`, `[dropdown "Run" = ...]`. Make it demand what the job needs in view: the names, the dates, the control that does it. Use `--probe` to read what a window says.
- After a redesign moves a job, change `done` and `path`, run `--check`, then the testers.

## Setup notes

- Playwright comes from outside the repo. Set `UX_PLAYWRIGHT_FROM` to the `package.json` of a project that has it (e.g. `UX_PLAYWRIGHT_FROM=$HOME/Documents/dev/sc-time-tracker/package.json`), or add `playwright` as a devDependency of `app`. It uses the cached headless shell under `~/.cache/ms-playwright`.
- Headless Chromium reports notifications as blocked, so Home shows the blocked-notifications card above "Needs you".
