# BoilerBoard Privacy Policy

_Last updated: November 16, 2026_

BoilerBoard is a free Chrome extension that organizes your Purdue Brightspace and
Gradescope deadlines and grades into a personal dashboard. This policy explains, in
plain English, what it reads, where that information lives, and how to delete it.

**The short version: everything stays on your device. Nothing is ever sent to the
developer or to anyone else.**

## What BoilerBoard reads

BoilerBoard only reads **your own** information, using the Brightspace and Gradescope
session you are already logged in to in your browser. It never sees or stores your
password, and it does not take part in Purdue's login or two-factor process.

From **purdue.brightspace.com**:

- your first name (for the greeting) and your list of courses
- assignments, quizzes, discussions and calendar events, with their due dates
- whether you have submitted or attempted them
- course announcements
- your grades and each course's grade categories and weights

From **www.gradescope.com**:

- your list of courses
- each course's assignments, release / due / late-due dates, and your submission
  status and score

It also stores what you type into BoilerBoard yourself: course nicknames and colors,
manual tasks, priorities, completion check-marks, quick links, grade-predictor
settings and the scores you enter.

BoilerBoard does **not** read your browsing history, other websites, other students'
information, or anything outside those two sites.

## Where it is stored

- **Fetched Brightspace / Gradescope data** is cached in `chrome.storage.local`, which
  lives only in your Chrome profile on your computer. Cached data that has not been
  refreshed for 30 days is deleted automatically.
- **Your settings and edits** are stored in `chrome.storage.sync`. This is Chrome's own
  sync feature: if you have Chrome Sync turned on, Google syncs it between your own
  signed-in browsers, under your Google account and your control. If your settings
  grow beyond Chrome's sync quota, BoilerBoard keeps them in local storage instead and
  tells you.

## What is never done with it

- It is **never transmitted** to the developer, to any server operated by the
  developer, or to any third party. BoilerBoard has no server.
- BoilerBoard only ever makes network requests to `purdue.brightspace.com` and
  `www.gradescope.com`, the same sites you are already using.
- **No analytics, telemetry, tracking, advertising, or crash reporting.**
- Your data is **never sold**, never transferred, never used for advertising, never
  used to determine creditworthiness or for lending purposes, and never read by a
  human other than you.
- No remote code: every script, font and icon ships inside the extension.

## Chrome Web Store "Limited Use" disclosure

BoilerBoard's use of information received from Brightspace and Gradescope adheres to
the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including the Limited Use requirements. Specifically:

- Data is used only to provide the extension's single, user-facing purpose:
  organizing your Purdue Brightspace and Gradescope deadlines and grades.
- Data is not transferred to anyone, except as you yourself choose (for example, by
  exporting a file) or as Chrome Sync does on your behalf.
- Data is not used or transferred for advertising, including personalized ads.
- No human reads your data.

## Your controls

- **Delete everything:** Settings → _Delete all my BoilerBoard data_ erases both sync
  and local storage. Uninstalling the extension also removes its local data.
- **Export:** Settings → _Export JSON_ downloads everything BoilerBoard has stored.
  The export is a file on your computer; BoilerBoard does not upload it anywhere.
- **Calendar export:** _Export to phone_ creates an `.ics` file on your computer. What
  you do with that file (for example importing it into Google Calendar) is up to you.
- **Notifications:** desktop notifications can be turned off per timing in Settings.
  Notifications never include grades.

## Children

BoilerBoard is intended for university students and is not directed at children
under 13.

## Changes

If this policy changes, the updated version will be published in this file with a new
"Last updated" date, and material changes will be noted in the release notes.

## Contact

Questions or requests: open an issue at <https://github.com/devencomstock/boilerboard/issues> (please never include grades or personal details).

## Disclaimer

BoilerBoard is an independent student project, not affiliated with or endorsed by
Purdue University, D2L/Brightspace, or Gradescope/Turnitin. Grade calculations are
estimates; your official grade is whatever your instructor and Brightspace record.
