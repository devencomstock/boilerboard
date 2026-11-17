# Permission justifications

Single purpose: **Organize Purdue Brightspace and Gradescope deadlines and grades.**

Paste each line into the matching box of the Chrome Web Store "Privacy practices" tab.

| Permission | Justification |
| --- | --- |
| `storage` | Saves your settings and edits (course nicknames, manual tasks, grade-predictor entries) and caches your fetched deadlines on your own device. |
| `alarms` | Schedules the 30-minute background refresh and the 3-day / 24-hour / 1-hour deadline reminders. |
| `notifications` | Shows a desktop reminder before a deadline you have not finished yet; reminders can be turned off per timing. |
| `sidePanel` | Shows the same task list in Chrome's side panel so it is available while you are on Gradescope or any other site. |
| Host `https://purdue.brightspace.com/*` | Reads your own courses, due dates, announcements and grades from your logged-in Brightspace session, and adds the dashboard and task sidebar to Brightspace pages. |
| Host `https://www.gradescope.com/*` | Reads your own Gradescope course list and assignment due dates / submission status from your logged-in session. |

**Remote code:** No. Every script, font and icon is bundled in the package; nothing is
loaded from a CDN, and there is no `eval` or `new Function`.

Not requested: `tabs`, `cookies`, `webRequest`, `scripting`, `activeTab`, `<all_urls>`,
`identity`, or any other permission or host.
