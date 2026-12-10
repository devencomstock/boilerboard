# BoilerBoard

A free Chrome extension (Manifest V3) that turns Purdue Brightspace into a personal
dashboard with a task sidebar, pulls in your Gradescope deadlines and your evening and
final exams, and gives you a grade predictor that tells you what your grade really is
and what you need to get the grade you want. Built only for Brightspace. No accounts,
no upsells, no popups, ever.

![BoilerBoard homepage in demo mode](store/screenshot-1280x800.png)

## Know your real grade, and what you need on the final

Brightspace's gradebook only adds up what the professor has posted. Halfway through a
semester (and especially during finals week) that number is often far from where you
actually stand: grades come back on paper or on Gradescope long before they reach
Brightspace, some show up as a 0 until they are entered, and the gradebook may not even
match the syllabus. BoilerBoard's predictor fixes that.

![Grade predictor in demo mode](docs/screenshot-predictor.png)

- **Your real grade, not just what is posted.** Type the score you actually got on
  anything the professor has not posted yet, or posted as 0. "Your real grade" uses it
  right away; when the official grade appears in Brightspace, it replaces yours
  automatically and you get a notice.
- **What do I need?** Pick a target letter and see the average you need on everything
  that is left, or ask about one item: "You need 78 / 100 on the Final for an A-." The
  target letters come from the course's own letter scale, so if your professor lowers
  the cutoffs, the answer changes with them.
- **What-ifs.** Try hypothetical scores without touching your real grade; "Projected"
  shows where they would land you.
- **Curves.** Enter an announced curve (points added to the final percentage) and every
  number includes it, except what Brightspace shows. Changed letter cutoffs go in the
  letter scale.
- **Make the gradebook match the syllabus.** "Edit scheme" lets you fix what the
  professor's gradebook gets wrong without ever changing Brightspace: category weights
  or total points, drop the lowest N, points vs. every item counting equally, extra
  credit (a single item, or a whole category worth a few bonus percent), move items
  between categories, add missing items or a whole Final category, insert and reorder
  rows, rename anything, and set the letter scale. Changes save as you make them, and
  new grade items from Brightspace still show up without undoing your edits.
- **Checked math.** Weighted averages, drops, points vs. percent, extra credit, total
  points courses, entered scores and the target solvers are covered by tests with
  hand-worked answers ([tests/grades-audit.test.mjs](tests/grades-audit.test.mjs)).
- **Private.** Grades appear only on the Grades page: never on the homepage, the
  sidebar or in notifications, and they never leave your computer.

A built-in walkthrough opens the first time you visit Grades and shows every part of it.

![Grades overview in the Light style](docs/screenshot-grades-light.png)

## Disclaimer

BoilerBoard is an independent student project, not affiliated with or endorsed by
Purdue University, D2L/Brightspace, or Gradescope/Turnitin. Grade calculations are
estimates; your official grade is whatever your instructor and Brightspace record.

## Install (Load unpacked)

There is no build step: the `extension/` folder *is* the extension.

1. Get the code: `git clone https://github.com/devencomstock/boilerboard.git`
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the **`extension`** folder inside the repo
   (not the repo root).
5. Open <https://purdue.brightspace.com/d2l/home> while logged in.

To look around without logging in, open the extension's **Settings** (gear icon in the
sidebar, or right-click the toolbar icon → Options) and turn on **Demo mode**.

## Update

```bash
git pull
```

Then open `chrome://extensions` and press the reload arrow on the BoilerBoard card, and
reload any open Brightspace tabs. Reloading only the Brightspace tab is not enough: Chrome
keeps running the old background worker. If that happens, the homepage shows a banner
saying so and fetches with the new code from the page until you reload the card.

Errors listed on the card stay there until you press **Clear all**, so an old error can
still show after it has been fixed.

## Features

| Feature | Where | Notes |
| --- | --- | --- |
| Getting-started tour | Homepage, first visit | Walks through every feature, pointing at each control. Skip at any step; replay from the navbar gear (**Tour**) or Settings → Features. |
| Replaced homepage | `purdue.brightspace.com/d2l/home` | Only the main homepage. Course homepages stay native. The switch in the navbar flips between BoilerBoard and the original page and is remembered. If BoilerBoard ever fails to load, the original page comes back by itself. |
| Week strip | Homepage | One dot per course with something due that day (faded once it is all done), and a bar for that day's workload. Click a day to filter the task list; click again to clear. The arrows next to the title show next week, the week after, or earlier weeks. |
| Exam countdowns | Homepage | "in 4 days" for every upcoming exam. Evening and final exams from Purdue's published schedules and exams on Brightspace's calendar appear by themselves; add the rest with **+ add an exam date** (or "Add a task" → Exam in the sidebar). Each exam can carry a location (building + room) and a seat; the pencil on an exam adds or changes them later, and they go into the .ics export. |
| Course cards | Homepage | Click the course name to open its regular Brightspace page. Next up, due this week, Grades button, quick links. Pencil = rename / recolor / quick links / pin / hide. Drag the handle to reorder. No grades on cards. |
| Announcements | Homepage | Newest first across courses, sanitized preview, NEW badge until you open it. |
| Task sidebar | Every Brightspace page | Streak, stats, weekly rings, task list with filters, hide-completed and add-a-task. Collapse with the arrow or **Ctrl+B** (**⌘B** on Mac); remembered. The shortcut does nothing while you are typing, so it still means bold in Brightspace's editors. It is not injected while you are taking a quiz. |
| Side panel | Any site | Click the BoilerBoard toolbar icon. Same sidebar. |
| Tasks | Sidebar / side panel | Brightspace assignments, quizzes, discussions and calendar events (exams included), Gradescope assignments, and your manual tasks (one-off, or repeating every week or two until a date; each week is checked off separately, and deleting one deletes the series). Auto-checked when a submission is detected; your manual check/uncheck always wins. |
| Late windows | Task list | "Late submission open until …" and not counted as missed until that passes. |
| Badge | Toolbar icon | Unfinished tasks due in the next 48 hours; red if anything is overdue. |
| Notifications | Desktop | 3 days, 24 hours and 1 hour before a deadline, only if unfinished, never duplicated, each timing switchable. Never include grades. |
| Grades view | Navbar **Grades** pill, or a card's **Grades** button | The only place grades appear. Shows what Brightspace shows next to your real grade. |
| Grade predictor | Grades → Open | Enter scores for items that are ungraded or posted as 0, try what-ifs, pick a target, and ask what you need on everything remaining or on one item (say, the final). **Edit scheme** is where you match the syllabus by hand: category weights or total points, drops, points vs. percent, extra credit, the letter scale, and adding, inserting, reordering or moving categories and items. BoilerBoard does not read syllabi. The **Curve** box adds an announced curve (percentage points, per course) to your real grade, projected grade and "what do I need"; it never changes what Brightspace shows. When the professor posts a real grade it replaces your entry and you get a notice. |
| Grades walkthrough | Grades page, first visit | Steps through the predictor, what-do-I-need, actual vs what-if scores, the curve and every part of Edit scheme, opening the predictor as it goes. Skip at any step; replay with **Walkthrough** on the Grades page. |
| Keep-alive | Navbar pill | On by default. See below. |
| Export to phone | Homepage button | Downloads `boilerboard.ics` with every unfinished deadline. In Google Calendar: Settings → Import & export → Import. |
| Styles and accents | Navbar gear, or Settings → Appearance | **Style:** Dark (default), Light (warm off-white, Brightspace's navbar stays light) or Minimal (monochrome, flat; course colors become small dots, no accent). **Accent:** Old Gold, Rush, Steel, Field, used for highlights, Brightspace's navbar and course-page links (Dark and Light). |
| Your data | Settings | Export JSON, import JSON, delete everything. |

Courses whose Brightspace gradebook is points-based start in **Total points** mode: there are
no weights to fill in, so each category shows its share of the points instead. Switch to
**Category weights** in Edit scheme if the syllabus gives percentages.

A few rules worth knowing:

- **Missed deadline** = a submittable item that was not done by its final (late) due
  date. Exams and plain calendar events can't be "submitted", so they are never overdue.
- **Overdue bucket** shows unfinished work for 7 days after its final deadline, then
  drops it from the list (it still counts against the streak and on-time rate until
  you check it off).
- **Quiz completion** is detected from the quiz's grade item (Brightspace does not let
  students list their own quiz attempts), so a quiz is auto-checked once it has a
  non-zero grade. Discussions are not auto-detected; check those off yourself.

## Evening and final exams from Purdue's schedules

BoilerBoard ships with Purdue's published evening exam and final exam schedules for one semester
([extension/src/lib/exam-schedule-data.js](extension/src/lib/exam-schedule-data.js)) and adds
your exams by itself: date, time and the rooms listed for that exam. No database and no
download; the file is part of the extension.

- **Matching** uses the registration number (CRN) of the sections Brightspace says you are
  in, so it is exact even when a course page merges several sections. Courses with one exam
  time for everyone match by course number.
- **Rooms:** large courses list several rooms; all of them are shown until you type the
  one you were assigned (pencil on the exam). Add your seat there too.
- An exam already on Brightspace's calendar, or one you added by hand at the same time,
  is not duplicated.
- Hover the **Exams** heading on the homepage to see which schedule is bundled, how many of
  your sections were read and how many exams matched.
- Evening exams are numbered ("Evening exam 2 of 3"); finals are labeled "Final exam".
  A final held in the instructor's office has no date or room in the schedule, so it is
  left out. Dates can change after the files were made. Settings → Features shows which semester and
  date the bundled schedule is from, and has a switch to turn it off.

**Each semester:** download both new PDFs (evening and final exam schedules), then

```bash
pdftotext -layout current_evening_exam_schedule_PWL.pdf evening.txt
```

```bash
pdftotext -layout current_final_exam_schedule_PWL.pdf finals.txt
```

```bash
node scripts/build-exam-schedule.mjs evening.txt finals.txt
```

and release a new version. The PDF itself is not kept in the repo.

## Matching Gradescope courses

BoilerBoard guesses the Gradescope course for each Brightspace course by department and
course number ("ECE 362" on Gradescope matches "ECE 36200" on Brightspace). To fix a
wrong or missing match: **Settings → Courses**, and pick the right Gradescope course
from the dropdown next to the Brightspace course (or "None"). The matched course's
Gradescope link is added to that course's quick links automatically.

Gradescope courses with no Brightspace match still show their assignments, under the
Gradescope course's own name.

## How refreshing works

- The service worker refreshes about every 30 minutes (`chrome.alarms`), when you open a
  Brightspace or Gradescope tab, and when you press Refresh. Courses are fetched one
  after another with a pause between requests, and never more often than every 3 minutes.
- If your session has expired, nothing errors loudly: the source is marked "stale since
  …" with a "Log in to refresh" link, and it retries on your next visit.
- **Which fetch approach is used:** the service worker fetches with your session cookies
  (`credentials: "include"`). If those requests get bounced to a login page while you
  have a logged-in tab open, the content script on that tab fetches instead. The approach
  that last succeeded is shown in **Settings → Debug** ("Fetch approach that last
  worked") and in the tooltip of the Brightspace / Gradescope status on the homepage.
  **Confirmed on a real install (2026-11-16): the service worker approach works for both
  Brightspace and Gradescope**; the content-script path is only a fallback.
- **Which page is "the homepage":** `/d2l/home`, plus `/d2l/home/{id}` when `{id}` is the
  organization or campus page (at Purdue: `6606` and `6824`, the page search engines
  link to). Those ids are the same for every student; they are not personal. Course
  homepages are never replaced.

## Keep-alive

While a Brightspace tab is open, BoilerBoard makes the same request Brightspace's own
"your session is about to expire → stay signed in" dialog makes
(`POST /d2l/lp/auth/session/extend`), at most once every 10 minutes across all tabs.
It never touches Purdue's Microsoft login or MFA. If the session has truly expired the
pill says "Please log in again".

## Where to fix things when a site changes

| What broke | File |
| --- | --- |
| A Brightspace API route or page link | [extension/src/config/endpoints.js](extension/src/config/endpoints.js) |
| A Gradescope selector | [extension/src/config/gradescope-selectors.js](extension/src/config/gradescope-selectors.js) |
| Brightspace navbar / page styling, sidebar push | [extension/src/content/brightspace-theme.css](extension/src/content/brightspace-theme.css) |
| Where the homepage / navbar controls are mounted | [extension/src/content/main.js](extension/src/content/main.js) |
| How raw API data becomes tasks | [extension/src/data/brightspace.js](extension/src/data/brightspace.js), [extension/src/data/gradescope.js](extension/src/data/gradescope.js) |

**Settings → Debug → Show details** lists every request from the last refresh with its
status and the start of the raw response, which is usually enough to see what changed.
Those raw captures are view-only: they are never exported and never leave your device.

## Share with a friend

Send them the link to this repository. They:

1. Click **Code → Download ZIP** on GitHub (no GitHub account needed) and unzip it into a
   folder they will keep. (Or send them `dist/boilerboard-<version>.zip` from
   `npm run package`.)
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and
   choose the **`extension`** folder inside it (or the unzipped package folder).
3. Open Brightspace while logged in. The getting-started tour shows them around.

Anyone can download and read the code; only the owner can change it. `main` is protected
(no deletion or force-push, and outside changes must come through a reviewed pull request).

Their data stays on their own computer; nothing is shared between you.

It works for any student with a `purdue.brightspace.com` login: courses, the homepage
and the API versions are discovered at runtime, nothing is tied to one account. It has
only been tested on one student account so far, it does not work on other schools'
Brightspace sites, and instructor accounts are untested. To update, they replace the
folder with a newer copy and press the reload arrow on the BoilerBoard card.

## Publish to the Chrome Web Store (Unlisted)

1. Fill in `<YOUR_EMAIL>` in [PRIVACY.md](PRIVACY.md) and host that file at a public URL.
2. Bump `version` in [extension/manifest.json](extension/manifest.json) (every upload
   needs a higher version) and in `package.json`.
3. `npm test`, then `npm run package` → `dist/boilerboard-<version>.zip`.
4. Go to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
   (one-time $5 registration), **New item**, upload the zip.
5. **Store listing:** paste from [store/description.md](store/description.md), upload
   [store/screenshot-1280x800.png](store/screenshot-1280x800.png) and
   `extension/icons/icon128.png`.
6. **Privacy practices:** paste from [store/permissions.md](store/permissions.md) and
   [store/privacy-practices.md](store/privacy-practices.md), and add the privacy policy URL.
7. **Distribution → Visibility: Unlisted**, then **Submit for review**.

## Development

```bash
npm install
```

```bash
npm test
```

```bash
npm run check-secrets:all
```

```bash
npm run package
```

- `npm install` also points git at `.githooks/`, so the secret check runs before every
  commit. It blocks secrets, `.pem` / `.env` files and anything that looks like real
  account data. BoilerBoard needs no API keys, tokens or passwords.
- `npm run vendor` re-copies the pinned third-party assets (DOMPurify, Inter and Space
  Grotesk fonts, Lucide icons) into `extension/`. `npm run icons` redraws the icon.
- `node scripts/dev-server.mjs` serves a preview at <http://localhost:4173/> that runs
  the real UI on fake demo data outside of Chrome's extension APIs.
- Dependencies are dev-only and pinned; the shipped extension has no runtime dependencies
  beyond the vendored files. `npm audit` reports 0 vulnerabilities.

## File structure

```
extension/                 the unpacked extension (load this folder)
  manifest.json
  icons/                   original gold-B-on-black mark, 16/32/48/128
  fonts/                   Inter + Space Grotesk (woff2) and their licenses
  vendor/                  DOMPurify (pinned) + third-party licenses
  src/
    config/endpoints.js            every Brightspace API path, in one place
    config/gradescope-selectors.js every Gradescope selector, in one place
    lib/                   pure logic (unit-tested): tasks, grades, notify, ics, sanitize, storage, demo
    data/                  Brightspace + Gradescope fetching, normalizing, refresh orchestration
    background/            service worker: refresh alarms, badge, notifications
    content/               scripts + CSS injected into Brightspace / Gradescope
      brightspace-theme.css        every Brightspace style override, in one place
    ui/                    homepage, sidebar, grades view, navbar tools, shared CSS
    pages/                 side panel and settings pages
docs/mockup.html           approved design reference
docs/theme-mockups.html    design mockups for the Light and Minimal styles (static, not shipped)
docs/screenshot-*.png      README screenshots (demo mode, fake data)
dev/preview.html           development preview (not shipped)
scripts/                   check-secrets, vendor, make-icons, package, dev-server
store/                     Chrome Web Store listing material
tests/                     unit tests (node --test)
```

## Security and privacy

- Manifest V3, permissions limited to `storage`, `alarms`, `notifications`, `sidePanel`
  and the two hosts. Strict CSP for extension pages. No remote code, no `eval`.
- All Brightspace/Gradescope content is treated as untrusted: announcement HTML goes
  through the bundled DOMPurify, everything else is rendered as text.
- Requests only ever go to `purdue.brightspace.com` and `www.gradescope.com`.
- Everything stays on your device. See [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE). Third-party licenses are in `extension/vendor/` and `extension/fonts/`.
