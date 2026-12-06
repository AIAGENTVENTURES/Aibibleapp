# Selah (working name)

A free Bible app you install from the browser. It opens to the text instantly, works offline, and has an AI study team that answers from Scripture, using the reader's own Claude API key.

## What's in it

- **Read:** BSB, KJV, ASV and YLT, one small file per chapter, cached on the device. Book and chapter picker, search, highlights, notes, bookmarks, compare translations, cross-references, read aloud, swipe between chapters, dark mode.
- **Ask:** a ministry team of seven roles (Teacher, Scholar, Pastor, Apologist, Life coach, Small group leader, Kids). Answers cite verses as `[[John 3:16]]`; the app inserts the verse text from its own copy and flags any quote that doesn't match a translation. Messages that suggest someone may be in danger show crisis help (988) at once.
- **Sermons:** paste notes or a transcript, or upload a .txt, .vtt or .srt file. The app finds the verses and builds a study: summary, outline, Scripture cited, quotes, application, discussion questions.
- **Plans:** short reading plans with no streaks or guilt.
- **Me:** account (email code sign-in, sync, delete account), install the app, add your AI key (stored encrypted on this device only), choose a model and answer depth, offline download, saved items, giving.

## How the AI works

Requests go straight from the reader's device to Anthropic with their own key. There is no server in between, so the app costs nothing to run beyond static hosting. The key is encrypted with a device-only key in IndexedDB and never leaves the device except in requests to `api.anthropic.com`.

## Run it

```
npm install
npm run data       # downloads the Bible text and cross-references into public/ (once)
npm run dev
npm run build      # data + typecheck + production build in dist/
npm test
```

`npm run build:preview` makes a small build (one file per translation, no service worker) for hosts that limit file counts.

## Sources and licenses

- Berean Standard Bible: public domain (CC0) since April 30, 2023.
- King James Version, American Standard Version (1901), Young's Literal Translation: public domain.
- Text files come from scrollmapper/bible_databases. Cross-references are from OpenBible.info (CC BY), filtered to the strongest links.
- Code: MIT (see LICENSE).

The data script refuses any translation that isn't marked as openly licensed in `scripts/translations.json`.

## Accounts

Signing in is required for AI study; reading is open to everyone. See [docs-accounts.md](docs-accounts.md) to switch accounts on.

## Hosting

Every push to `main` builds the app and publishes it to GitHub Pages (`.github/workflows/deploy.yml`). Pull requests run the tests (`.github/workflows/ci.yml`).
