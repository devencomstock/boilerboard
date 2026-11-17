# BoilerBoard

A free Chrome extension (Manifest V3) that turns Purdue Brightspace into a personal
dashboard with a task sidebar, and pulls in Gradescope deadlines. Built only for
Brightspace. No accounts, no upsells, no popups, ever.

> **Status:** under construction. This README is completed as features land.

## Disclaimer

BoilerBoard is an independent student project, not affiliated with or endorsed by
Purdue University, D2L/Brightspace, or Gradescope/Turnitin. Grade calculations are
estimates; your official grade is whatever your instructor and Brightspace record.

## Plan

There is deliberately **no build step**: the `extension/` folder is the extension.
Load it unpacked and it runs; `git pull` + reload updates it. Third-party code
(DOMPurify, the Inter and Space Grotesk fonts, Lucide icons) is copied into
`extension/` at pinned versions by `npm run vendor` and committed with its licenses,
so nothing is ever fetched at runtime.

Build order: data layer + demo mode → replaced homepage → Brightspace sidebar → side
panel → badge + notifications → course customization → grades view + predictor →
keep-alive → `.ics` export → themes → store packaging → visual polish.

## File structure

```
extension/                 the unpacked extension (load this folder)
  manifest.json
  icons/                   original gold-B-on-black mark, 16/32/48/128
  fonts/                   Inter + Space Grotesk (woff2) and their licenses
  vendor/                  DOMPurify (pinned) + license
  src/
    config/endpoints.js            every Brightspace API path, in one place
    config/gradescope-selectors.js every Gradescope selector, in one place
    lib/                   pure logic (unit-tested): tasks, grades, streak, ics, ...
    data/                  Brightspace + Gradescope fetching and normalizing
    background/            service worker: refresh alarms, badge, notifications
    content/               scripts + CSS injected into Brightspace / Gradescope
      brightspace-theme.css        every Brightspace style override, in one place
    ui/                    homepage, sidebar, grades view, shared CSS
    pages/                 side panel and settings pages
docs/mockup.html           approved design reference
scripts/                   check-secrets, vendor, make-icons, package
store/                     Chrome Web Store listing material
tests/                     unit tests (node --test)
```

## Security and privacy

- No API keys, tokens, or passwords: BoilerBoard only uses your existing logged-in
  browser session. See [PRIVACY.md](PRIVACY.md).
- `npm run check-secrets` runs before every commit (git hook in `.githooks/`) and
  blocks secrets, `.pem` / `.env` files and anything that looks like real account data.

## License

[MIT](LICENSE)
