# BoilerBoard — Build Spec for Claude Code

Build me a Chrome extension (Manifest V3) called **BoilerBoard**. It turns my Purdue Brightspace (purdue.brightspace.com) into a personal dashboard with a task sidebar, and pulls in my Gradescope (www.gradescope.com) deadlines. It replaces "Better Campus", an extension I currently use. That one is built mainly for Canvas, its themes clash with Brightspace, and it nags me about paid features. BoilerBoard must be **built only for Brightspace, 100% free, with no upsells, accounts, or popups ever.**

**Design reference:** `docs/mockup.html` is the approved baseline for layout, features, and behavior (open it in a browser and click around). Every section, component, and interaction in it must exist and work the same way. You're encouraged to improve the visual polish beyond the mockup: spacing, typography, hierarchy, micro-animations, hover/empty/loading states, and replacing the emoji icons with a clean bundled SVG icon set (e.g., Lucide, MIT-licensed). Keep the black & gold identity, and don't move, remove, or rearrange sections. Where this spec and the mockup disagree, this spec wins. Note: the mockup loads Google Fonts from the web for convenience only; the real extension must bundle fonts locally (see Section 0).

---

## 0. Repo, security & privacy setup (do this FIRST)

### Private GitHub repo
- `git init`, then create a **PRIVATE** GitHub repo named `boilerboard` with `gh repo create boilerboard --private --source=. --remote=origin`. If `gh` isn't installed or authenticated, stop and tell me exactly what to run. **Never create a public repo.** Before the first push, verify it's private with `gh repo view --json visibility`.
- Commit in small, logical steps with clear messages. Push after each major feature.
- Turn on GitHub secret scanning / push protection and Dependabot alerts if available for the repo (`gh api` or tell me where to click).

### No secrets, ever
- This extension needs **no API keys, tokens, client IDs, or passwords**. It uses my existing logged-in browser session only. If you ever think you need a secret, stop and ask me instead.
- `.gitignore` must cover: `node_modules/`, `dist/`, `*.zip`, `.env*`, `*.pem` (Chrome extension signing keys), `*.crx`, `.DS_Store`, coverage, and any real data dumps.
- **Never commit real data from my accounts** (grades, course lists, Brightspace/Gradescope responses, screenshots of real data). Demo/fixture data must be 100% fake.
- Add a pre-commit check (e.g., a simple `npm run check-secrets` script, or gitleaks if easily installable) that scans staged files for secrets and for `.pem`/`.env` files. Run it before every commit.

### Extension security
- Manifest V3. Set a strict `content_security_policy` for extension pages (`script-src 'self'; object-src 'self'`).
- **No remotely hosted code.** Bundle every script, font and icon. Load nothing from CDNs or Google Fonts at runtime; download the fonts (Inter, Space Grotesk, both open-license) into the package and keep their license files.
- No `eval`, `new Function`, or obfuscated code (normal minification is fine).
- **Treat all Brightspace/Gradescope content as untrusted.** Announcements contain professor-written HTML. Sanitize it with a bundled sanitizer (DOMPurify) or render as text. Never put fetched strings into `innerHTML` unsanitized. The same goes for my own inputs (course nicknames, manual tasks).
- Validate every `chrome.runtime` message (check sender is this extension; check message shape). No `externally_connectable`. Keep `web_accessible_resources` to the minimum needed, limited to the two host domains.
- Only ever send requests to purdue.brightspace.com and www.gradescope.com. Never send my data anywhere else.

### Privacy & legal (Chrome Web Store User Data Policy + common sense)
- **All data stays on my device.** Settings go in `chrome.storage.sync` (Google's own Chrome sync, which the user controls). Fetched data goes in `chrome.storage.local`. No analytics, telemetry, tracking, ads, crash reporting, or third-party services. Nothing is sold or transferred.
- Collect only what the features need (data minimization). Cached Brightspace/Gradescope data expires after 30 days if not refreshed.
- Settings page has **"Delete all my BoilerBoard data"** (clears sync + local storage) and **JSON export** of everything stored.
- `PRIVACY.md`: a plain-English privacy policy covering what data is read (courses, assignments, due dates, grades, announcements, from my own logged-in session), where it's stored (locally / Chrome sync), that it's never transmitted to the developer or third parties, how to delete it, and a contact email placeholder `<YOUR_EMAIL>` for me to fill in. It must satisfy the Chrome Web Store "Limited Use" requirements.
- `LICENSE`: MIT (includes the standard no-warranty clause).
- `DISCLAIMER` section in README and a one-line footer in Settings: "BoilerBoard is an independent student project, not affiliated with or endorsed by Purdue University, D2L/Brightspace, or Gradescope/Turnitin. Grade calculations are estimates; your official grade is whatever your instructor and Brightspace record."
- **Don't use Purdue's logos, the Purdue name as the extension name, or official branding.** Use an original "BoilerBoard" icon (gold "B" mark on black) in 16/32/48/128 px.
- Only read the logged-in user's own data. Be polite to servers: cache, rate-limit, fetch courses one after another, never more often than every few minutes.

---

## 1. Data sources

### Brightspace (D2L "Valence" REST API)
- Use the logged-in session. First call `/d2l/api/versions/` to discover supported LP/LE versions; never hardcode versions. All endpoint paths live in one config file. **Verify each endpoint** and handle 401/403/404 gracefully. Likely endpoints:
  - `/d2l/api/lp/{ver}/enrollments/myenrollments/`: courses (also returns past semesters and non-course org units)
  - `/d2l/api/le/{ver}/{orgUnitId}/dropbox/folders/`: assignments, due dates, my submissions
  - `/d2l/api/le/{ver}/{orgUnitId}/quizzes/`: quizzes, due dates, attempts
  - `/d2l/api/le/{ver}/{orgUnitId}/discussions/forums/` and `.../forums/{forumId}/topics/`: discussions with due dates
  - `/d2l/api/le/{ver}/{orgUnitId}/calendar/events/myEvents/`: all calendar events, including exams
  - `/d2l/api/le/{ver}/{orgUnitId}/news/`: announcements
  - `/d2l/api/le/{ver}/{orgUnitId}/grades/`, `/grades/categories/`, `/grades/values/myGradeValues/`, `/grades/final/values/myGradeValue`: grade structure and my grades
- De-duplicate items that show up in multiple sources (e.g., an assignment that's also a calendar event).

### Gradescope (no public API)
- Parse my course dashboard and each course's assignments table (name, release date, due date, late due date, submission status/score) from the HTML. **All selectors in one file** so I can fix them when Gradescope changes.
- Match each Gradescope course to a Brightspace course: auto-guess by course number, with a dropdown in Settings to fix it.

### Refresh
- Background refresh every ~30 min via `chrome.alarms` from the service worker (fetch with `credentials: "include"`). Also refresh when I open a Brightspace or Gradescope tab, plus a manual Refresh button.
- If a fetch fails because my session expired, don't error loudly: mark that source "stale since <time>", show a small "Log in to refresh" notice, and retry on my next visit. If service-worker fetches can't get session cookies, fall back to fetching from the content script while a tab is open, and note in the README which approach worked.

---

## 2. UI locations

### A. Replaced Brightspace homepage (primary view)
- Replace **only** the main org homepage (`/d2l/home` with no course id). Course homepages (`/d2l/home/{orgUnitId}`) stay native, plus the sidebar.
- **No flash of the original page:** inject a CSS file at `document_start` that hides the native homepage content, then render BoilerBoard. If BoilerBoard fails to load, un-hide the original page so I'm never stuck with a blank homepage.
- A switch in the Brightspace navbar toggles BoilerBoard ↔ original Brightspace homepage (remembered).
- The Brightspace navbar stays but is re-themed. Add a "Session kept alive" pill when keep-alive is active.
- Homepage contents, in order:
  1. **Header:** "Good evening, <first name>", today's date, "N due in the next 48 hours · N overdue", source status (Brightspace / Gradescope last-synced times), Refresh button, "Export to phone" (.ics) button.
  2. **Week strip (Mon–Sun):** each day shows (1) **one dot per course** that has something due that day, in that course's color (gray for Personal tasks); a course's dot dims once everything it has due that day is done, and hovering shows what's due; (2) a **fill bar** underneath showing that day's workload relative to the busiest day. **No numeric counts.** Today is outlined in gold. Clicking a day filters the sidebar task list to that day (click again to clear).
  3. **Course cards:** color band, nickname (colored), official name, pencil "rename/recolor" button, drag handle, "Next up" (task + countdown), "N due this week", a **Grades** button, and quick-link chips. **No grades on cards.**
  4. **Announcements feed:** latest across all courses, newest first, course color bar, NEW badge for unread, 2-line preview (sanitized), "Open ↗" link to the original. Marking read is remembered.

### B. Task sidebar on EVERY Brightspace page
- Collapsible right-hand sidebar injected into all Brightspace pages (collapse state remembered). Contents, top to bottom:
  - **Streak card:** "N days without missing a deadline" (a deadline counts as missed only if not submitted by its final/late due date).
  - **Stats:** tasks done this week; on-time rate this semester.
  - **Weekly progress rings:** three concentric rings (All / Brightspace / Gradescope), done vs. total for Mon–Sun, % and "x/y this week" in the center, with a legend.
  - **Task list** (see section 3), with filter chips (All / Brightspace / Gradescope / Manual), a "Hide completed" toggle, and a "+ Add a task" inline form.
- Sidebar must not break Brightspace's layout: push or overlay content cleanly, and work at laptop widths.

### C. Chrome side panel (`chrome.sidePanel`)
- Same sidebar content, for when I'm on Gradescope or other sites.

---

## 3. Task list
- **Sources:** Brightspace assignments, quizzes & exams, discussions, all calendar events; Gradescope assignments; manual tasks I add (title, course or "Personal", due date/time, priority).
- **Layout:** time buckets: **Overdue / Today / Tomorrow / This week / Later.** Within a bucket: incomplete first, then priority (high → low), then due time.
- **Each task shows:** left color bar in course color, checkbox, type icon, title, course nickname (in color), source tag (BRIGHTSPACE / GRADESCOPE / MANUAL), "✓ submitted" when auto-detected, due label (countdown like "2h 27m left" if < 24h, weekday + time if < 7 days, date otherwise; red "Overdue"), priority bars (click to cycle Low/Medium/High), and link to open the item.
- **Late windows:** if an item is past due but Gradescope/Brightspace allows late submission, show "Late submission open until <time>" and don't count it as missed yet.
- **Completion:** auto-mark done when a submission/attempt is detected; I can also check/uncheck manually. My manual override wins and is remembered.
- **Priority:** Low/Medium/High on every task (imported default Medium), editable inline.

---

## 4. Alerts
- **Icon badge:** count of incomplete tasks due in the next 48 hours (red background if anything is overdue).
- **Desktop notifications** (`chrome.notifications` + `chrome.alarms`) at **3 days, 24 hours, and 1 hour** before each deadline, only if not done. Clicking opens the task. Never duplicate a notification. Settings toggle per timing. **Notifications never include grades.**

---

## 5. Courses
- **Rename + recolor** from the pencil on each card: nickname text field (max 24 chars, official name shown below), a 10-color palette + custom color picker, Reset button. Changes apply instantly everywhere: cards, dots, tasks, sidebar, notifications, and Brightspace's own course tiles/selector/navbar.
- **Pin & drag-to-reorder** courses; order used everywhere.
- **Hide** past-semester courses and junk org units (auto-suggest hiding past semesters), with a "show hidden" view.
- **Quick links** per course (label + URL), auto-adding the matched Gradescope course link.

---

## 6. Grades (only in the Grades view)
- **Never show grades** on the homepage, cards, sidebar, or notifications. Professors often leave the gradebook un-updated (unentered items show as 0), so a scary fake grade shouldn't be in my face.
- **Grades view** opens from Brightspace's navbar "Grades" link (BoilerBoard intercepts it on the homepage) and from each card's Grades button. Overview table: course, **"Brightspace shows"** (raw, zeros included; red if far below my real grade), **"Your real grade"** + letter, and badges ("N entered by you", "N posted as 0", "Up to date"), with an Open button per course.
- **Per-course grade predictor** (import Brightspace's categories/weights/items as the starting point, then fully editable):
  - Add/remove/rename categories, set weights (warn if they don't total 100%), points vs. percent, add items not in Brightspace, mark extra credit, **drop lowest N** per category.
  - Two input modes (segmented toggle):
    1. **"My actual scores":** I can enter my real score on any item that's ungraded **or posted as 0**. My entry counts toward "Your real grade" only while Brightspace has no grade or a 0. When Brightspace posts a real grade (store the Brightspace value at the time I entered mine to detect the change), **the official grade wins**, my entry is cleared, and I get an in-app notice like "COM 21700: professor posted 5 grades, 3 of your entries replaced."
    2. **"What-if":** hypothetical scores on items with no score yet. These affect only "Projected", never "Your real grade". "Reset what-ifs" button.
  - Four numbers on top: **Brightspace shows / Your real grade / Projected / What do I need?** The target solver (A, A-, B+, B, C, or custom) shows the average needed on everything remaining, or says "locked in" / "out of reach" / "needs extra credit".
  - Item chips are visually distinct: posted by professor (solid), entered by me (gold), posted as 0 (red), what-if (dashed gold), dropped (struck through).
  - Configurable letter scale per course (default A ≥ 93, A- ≥ 90, B+ ≥ 87, B ≥ 83, B- ≥ 80, C+ ≥ 77, C ≥ 73, C- ≥ 70, D ≥ 60).
  - When Brightspace grades refresh, update scores but keep my scheme edits.

---

## 7. Keep-alive
- **On by default**, with a toggle. While a Brightspace tab is open, prevent Brightspace's idle-timeout logout by making the same request the "your session is about to expire → stay signed in" dialog makes (inspect Brightspace's JS/network calls to find it), at most every 10 minutes.
- **Do NOT** attempt to bypass or automate Purdue's Microsoft SSO / MFA re-authentication. If the session truly expired, show "Please log in again."

---

## 8. Phone export
- "Export to phone" downloads an `.ics` of all incomplete deadlines (course nickname in title, link in description, 1-hour-before alarm) for import into Google Calendar.

---

## 9. Storage
- Settings & my edits (nicknames, colors, order, hidden courses, quick links, grade schemes, my entered scores, letter scales, manual tasks, completion overrides, priorities, notification settings, theme) → `chrome.storage.sync`, split into chunks to respect quotas (~100 KB total, 8 KB/item). Fall back to local with a warning if exceeded.
- Fetched/cached data → `chrome.storage.local`.
- JSON export/import of everything; "Delete all my data" button.

---

## 10. Visual style
- Purdue black & gold identity from `docs/mockup.html` (polish encouraged, see Design reference): near-black backgrounds (#0B0B0C / #141416), gold accents (#CFB991, highlight #DAAA00), white/gray text, Inter for UI and Space Grotesk for numbers/headings (bundled locally), rounded cards, subtle borders, quick smooth animations. Good contrast and readable at laptop sizes.
- **Themes that actually fit Brightspace:** accent presets (Old Gold default, Rush, Steel, Field) applied consistently to BoilerBoard AND to Brightspace's re-themed navbar and course pages. All Brightspace style overrides in one CSS file so they're easy to fix when Brightspace updates.

---

## 11. Chrome Web Store readiness
- Build it store-ready even though I'll start with "Load unpacked".
- Permissions: **only** `storage`, `alarms`, `notifications`, `sidePanel`; host permissions **only** `https://purdue.brightspace.com/*` and `https://www.gradescope.com/*`. Nothing else. Justify each permission in one sentence in `store/permissions.md`.
- Single purpose: "Organize Purdue Brightspace and Gradescope deadlines and grades."
- `/store` folder: a 1280×800 screenshot from demo mode, short + long descriptions, permission justifications, and the privacy-practices answers (data types handled, not sold/transferred, Limited Use compliant) ready to paste into the store form.
- `npm run package` outputs a clean `.zip` (no tests, source maps, fixtures, or dev files). Version number in `manifest.json`, bumped every release.

---

## 12. Quality
- Plain JS/HTML/CSS or Vite + vanilla TypeScript; minimal dependencies (pin versions, run `npm audit`).
- **Demo mode** with realistic FAKE data (5 courses, all task types, a course with posted-as-0 grades, Gradescope items, announcements, a late-window item) so every feature works without logging in. Toggle in Settings.
- Unit tests: grade math (weights, drops, extra credit, entered-score replacement, what-if, target solver, impossible/locked targets), bucket sorting, de-duplication, streak calculation, notification scheduling, HTML sanitization.
- Debug panel in Settings: raw API/scrape responses (viewable only, never auto-exported), per-source last-success time, errors.
- README: install via Load unpacked, how to update (`git pull` + reload), each feature, matching Gradescope courses, where to fix endpoints/selectors, how to share with a friend (GitHub ZIP → Load unpacked), and how to publish to the Chrome Web Store as Unlisted.

---

## 13. Process
1. Write a short plan + file structure, then do Section 0 (private repo, .gitignore, secret check, LICENSE, PRIVACY.md).
2. Build in this order, testing and committing each before moving on: data layer + demo mode → replaced homepage → Brightspace sidebar → side panel → badge + notifications → course customization → grades view + predictor → keep-alive → .ics export → themes → store packaging → visual polish pass (mockup as baseline, improved where possible).
3. Run all tests and the secret check, push to the private repo, and confirm visibility is private.
4. Finish with a step-by-step checklist of exactly what I should click to verify every feature with my real Purdue accounts.
