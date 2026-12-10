# BoilerBoard

**Know your real grade, what you need on the final, and everything you owe, without
digging through Brightspace.**

BoilerBoard is a free Chrome extension for Purdue students. It turns Brightspace into a
clean dashboard, puts every deadline from Brightspace and Gradescope in one list, adds
your evening exams and finals automatically, and gives you a grade predictor that shows
where you actually stand. No account, no ads, no upsells, no popups, ever.

![BoilerBoard homepage](store/screenshot-1280x800.png)

<sub>Screenshots use demo mode: every course, grade and name in them is made up.</sub>

---

## Grades: see where you really stand

Brightspace's gradebook only adds up what has been posted. During the semester, and
especially in finals week, that number can be far from reality: exams come back on paper
or in Gradescope long before they reach Brightspace, missing work shows up as a 0, and the
gradebook often doesn't match the syllabus. BoilerBoard's grade predictor fixes all of
that, course by course.

![Grade predictor](docs/screenshot-predictor.png)

### Your real grade, today

Got your midterm back but it isn't in Brightspace yet? Type the score you got. **Your real
grade** updates instantly, right next to what **Brightspace shows**. When your professor
posts the official grade, it replaces yours automatically and you get a notice, so your
numbers never drift out of date.

### "What do I need on the final?"

Pick the grade you're aiming for and BoilerBoard tells you exactly what it takes:

- **On everything left:** "You need an average of 84.5% on everything remaining for an A-."
- **On one exam:** "You need 78 / 100 on the Final for a B+." It also tells you when a
  grade is already locked in, or out of reach even with a perfect score.

The target letters come from **your course's own letter scale**. If your professor lowers
the cutoffs (say, an A starts at 88), change the scale once and every answer follows.

### What-ifs and curves

- **What-if mode:** try hypothetical scores ("what if I get a 70 on the final?") and see
  **Projected** move, without touching your real grade.
- **Curves:** professor announced +4 points? Enter it in the **Curve** box and your real
  grade, projected grade and "what do I need" all include it.

### Make the gradebook match the syllabus

Professors' gradebooks are often incomplete or set up differently from the syllabus.
**Edit scheme** lets you build the gradebook the way your course really works, without
ever changing anything in Brightspace:

- Grade by **category weights** (Homework 20%, Exams 50%…) or by **total points**
- **Drop the lowest** N scores in a category
- Count a category **by points**, or with **every item counting equally**
- **Extra credit:** a single bonus item, or a whole category worth a few extra percent
  (extra credit shows in green)
- **Add** missing items or a whole Final category, **move** items between categories,
  **insert and reorder** rows, **rename** anything, change max points
- Set the **letter scale** to your professor's cutoffs

Your setup is saved as you go. New assignments from Brightspace still appear in it
without undoing your changes, and **Reset scheme** starts over from the gradebook any time.

### Built to be trusted

- **Checked math.** Weighted categories, drops, points vs. percent, both kinds of extra
  credit, total-points courses, your entered scores and both "what do I need" solvers are
  covered by tests with answers worked out by hand.
- **Mistake catching.** A score higher than an item's max is outlined in red, and a
  warning appears when your category weights don't add up to 100%.
- **Private by design.** Grades appear only on the Grades page: never on the homepage,
  the sidebar or in notifications, and they never leave your computer.
- **Guided.** A walkthrough opens the first time you visit Grades and shows every feature.
  Replay it any time with the **Walkthrough** button.

![Grades overview in the Light style](docs/screenshot-grades-light.png)

---

## Everything due, in one place

- **One task list** with assignments, quizzes, discussions and calendar events from
  Brightspace plus your **Gradescope** assignments, sorted into Overdue, Today, Tomorrow,
  This week and Later. Work you submit is checked off automatically.
- **Your exams, added for you.** Evening exams and finals come straight from Purdue's
  published exam schedules, matched to your exact sections, with the rooms. Add your seat
  when you get it, or add any other exam yourself.
- **A sidebar on every Brightspace page.** Collapse it with the arrow or **Ctrl+B**
  (**⌘B** on Mac). It's also in Chrome's side panel on any other site.
- **The week at a glance.** One dot per course on each day it has something due, a bar
  for how heavy the day is, and arrows to look ahead to next week.
- **Reminders** 3 days, 24 hours and 1 hour before anything unfinished, plus a toolbar
  badge with what's due in the next 48 hours.
- **Your own tasks**, one-off or repeating every week ("Weekly reading").
- **Late windows** shown clearly, never counted as missed until they close.
- **Deadline streak** and on-time rate, if you like that kind of thing.
- **Export to phone:** download your deadlines as a calendar file for Google or Apple
  Calendar.
- **Stay signed in:** stops Brightspace's idle logout while a tab is open.

## Make it yours

- **Styles:** Dark, Light or Minimal, plus four accent colors (Old Gold, Rush, Steel,
  Field) that also restyle Brightspace's navbar.
- **Rename, recolor, reorder, pin or hide** courses, and add quick links to each one.
  Click a course name to jump to its regular Brightspace page.
- **One switch** flips between BoilerBoard and the original Brightspace homepage.
- A short **getting-started tour** shows you everything on your first visit.

---

## Install

BoilerBoard isn't on the Chrome Web Store yet, so you install it directly. It takes about
a minute.

1. On this page, click the green **Code** button, then **Download ZIP**. You don't need a
   GitHub account.
2. Unzip it into a folder you'll keep, such as Documents. Chrome runs the extension from
   that folder, so deleting the folder removes it.
3. Open **`chrome://extensions`** in Chrome and turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the **`extension`** folder inside the unzipped
   folder.
5. Open [Brightspace](https://purdue.brightspace.com/d2l/home) and log in as usual.
   BoilerBoard takes it from there.

Want to look around first? Open BoilerBoard's settings (the gear icon) and turn on
**Demo mode** to explore with made-up data.

**To update:** download the ZIP again, replace the contents of your folder, then press the
circular reload arrow on the BoilerBoard card in `chrome://extensions` and refresh
Brightspace. Your settings, tasks and gradebooks are kept.

**To remove:** click **Remove** on the BoilerBoard card in `chrome://extensions`.

---

## Privacy and safety

- **Everything stays on your computer.** Your courses, deadlines and grades are stored in
  Chrome on your own device. Nothing is sent to the developer or anyone else, and there's
  no analytics or tracking of any kind.
- **No account, no password.** BoilerBoard uses the Brightspace and Gradescope session
  you're already logged in to. It never sees or stores your password, and it never touches
  Purdue's Microsoft login or two-factor sign-in.
- **It only talks to Brightspace and Gradescope:** `purdue.brightspace.com` and
  `www.gradescope.com`. No other website, ever.
- **Read-only.** It never submits work, posts anything or changes anything in Brightspace
  or Gradescope. The one thing it sends is the same "stay signed in" request Brightspace's
  own timeout warning sends.
- **Minimal permissions:** storage, alarms (scheduled refreshes), notifications
  (reminders) and the side panel, plus access to the two sites above.
- **Your data, your call.** Export it or delete all of it from Settings at any time.
- **Open source.** Anyone can read exactly what it does. Only the owner can change this
  repository.

Full details: [Privacy policy](PRIVACY.md).

---

## Disclaimer

BoilerBoard is an independent student project. It is not affiliated with or endorsed by
Purdue University, D2L/Brightspace, or Gradescope/Turnitin.

Grade calculations are **estimates** based on the gradebook and on what you enter. Your
official grade is whatever your instructor and Brightspace record. Exam dates and rooms
come from Purdue's published schedules as of the date shown in Settings and can change;
always confirm with your instructor.

---

## Questions

**Is it really free?** Yes. No paid version, no ads, no account.

**Does it work for any Purdue student?** It's built for anyone with a
`purdue.brightspace.com` login and reads your own courses automatically. It doesn't work
on other schools' Brightspace sites.

**Can it change my grades in Brightspace?** No. Everything you type in the predictor lives
only in BoilerBoard on your computer.

**Does it read my syllabus?** No. Brightspace's gradebook is the starting point, and Edit
scheme lets you match it to the syllabus yourself in a few minutes.

**Why does Chrome warn about Developer mode?** Chrome shows that for any extension
installed outside the Web Store. You can review all of BoilerBoard's code in this
repository.

**Something looks wrong or broke after a Brightspace update?** Open an issue on this
repository with what you saw (never include your grades or personal details).

---

<sub>[MIT License](LICENSE) · Maintainers: see the [maintainer guide](docs/DEVELOPMENT.md).</sub>
