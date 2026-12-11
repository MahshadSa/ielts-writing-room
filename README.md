# IELTS Writing Room

A private practice room for IELTS Academic Writing Task 1 and Task 2. Write under exam conditions, get marked by Claude with the same `MARK` and `RECHECK` commands as your IELTS Claude Project, revise, and keep every essay, mark and Error Log row in a private GitHub repo.

![Mark and revise screen](docs/mark-and-revise.png)

## What it does

| Screen | What you get |
|---|---|
| **Today** | Practice heatmap for the last 6 months (active writing minutes per day), streak, exam countdown, latest study card, Start Task 1 / Task 2 |
| **Writing room** | Prompt panel (Cambridge book and test, starter bank, or other), chart photo upload, planning box, exam-style editor with spellcheck off, live word count with 150/250 warning, exam timer (20/40 min, locks at zero) or free timer, autosave |
| **Mark and revise** | Copies a `MARK` prompt for Claude, reads the reply back, shows 4 criterion bands with evidence, overall half-band range and confidence, top 3 fixes highlighted in your text, study card (focus fix and what to look up) and Error Log rows to copy. Then revise into v2 and `RECHECK`: word diff, whether each fix landed, what still limits the band, whether the band moves |
| **Library** | Every writing with versions and bands, filtered by task, type and topic |
| **Resources** | Official links (band descriptors, British Council and IDP tests, familiarisation test, Write & Improve), Cambridge test order, and the contents of your Grammar, Vocabulary and Collocations books |
| **Criteria** | Plain-language summary of bands 5 to 8 for the four criteria, linked to the [official band descriptors](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-writing-band-descriptors.pdf) |
| **Settings** | MARK rules, exam date, target band, GitHub saving, backup file |

Starter bank: 65 Task 2 prompts across the five essay types and 45 Task 1 prompts with drawn figures (line, bar, pie, table, combined charts, maps and processes). All original wording in the style of IELTS Academic, mostly non-health topics. "Surprise me" avoids topics you used recently.

## How a practice session works

1. **Today > Start Task 2** (or Task 1).
2. Choose the source. For a Cambridge book, type the book and test number and the prompt; for Task 1, add a phone photo of the chart.
3. Plan, then write. Exam mode locks the editor when time runs out.
4. **Finish and mark > Copy marking prompt.** Paste it into your IELTS Claude Project (attach the chart photo for Task 1). Copy Claude's whole reply, paste it back, press **Show marking**.
5. Copy the Error Log rows into your Error Log. Read the study card: it names exact units and pages in your Grammar, Vocabulary and Collocations books (Claude picks from their contents, so it never guesses), plus topic units for the prompt's subject.
6. **Revise into v2**, edit, **Go to recheck**, and repeat the copy and paste with the `RECHECK` prompt.

Scoring needs no API key: you paste to Claude yourself, so it runs on your Claude plan and follows your Project instructions.

## Cambridge prompt bank (private)

Prompts and Task 1 figures from your own Cambridge IELTS books live only in the private data repo (`prompts/`), never in this public app repo. In the Writing room, choose *Cambridge book* and click a test (or type the book and test number): the prompt and figure fill in, with the source shown as *Cambridge IELTS 14 Academic, Test 2, Writing Task 1, p. 52*. That citation also goes into the MARK prompt and `essay.md`. For Task 1, **Copy figure** puts the chart on your clipboard to paste into Claude. Books 18 and 19 stay hidden until you tick *Unlock* in Settings (week 9 of your plan).

## Where your writings are saved

- **In the browser** (IndexedDB), instantly, on every keystroke.
- **In your private data repo**, about 15 seconds after each change, as one commit per save. The status pill at the top right shows *Saved 10:42*, *Unsaved*, *Saving...* or *Sync failed*. Click it to sync now.

Each writing is a folder you can read on GitHub:

```
ielts-writing-data/
  settings.json            your MARK rules, exam date, target band (never the token)
  activity.json            minutes written per day, for the heatmap
  prompts/
    cambridge.json         your Cambridge IELTS Writing prompts (book, test, task, page, type, topic, text)
    img/c14-t2-task1.png   Task 1 figures, cropped from your own books
  writings/
    2026-12-10_task2_mxhp.../
      writing.json         everything the app needs (all versions, marks, chart photo)
      essay.md             readable copy: prompt, plan, each version, bands, fixes, Error Log rows
```

Open the app on another device, connect it to the same repo, and your writings appear there. If two devices edit the same essay, the most recent edit wins. Deleting a writing in the app deletes its folder in the repo (it stays in the git history).

## Setup

### 1. Repos

| Repo | Visibility | Holds |
|---|---|---|
| `ielts-writing-room` | public (free GitHub Pages) | the app code only, no personal data |
| `ielts-writing-data` | **private** | your writings, marks, settings |

The app is served at `https://<your-user>.github.io/ielts-writing-room/`. (With GitHub Pro you can keep both in one private repo instead: set *Folder in repo* to `data` in Settings and point the app at the app repo.)

### 2. Make a token (once a year)

1. Go to [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new).
2. **Name:** IELTS Writing Room. **Expiration:** the longest offered.
3. **Repository access:** *Only select repositories* > `ielts-writing-data`.
4. **Permissions > Repository permissions > Contents:** *Read and write*. Leave everything else as is.
5. Generate, and copy the token (`github_pat_...`).

This token can only read and write files in `ielts-writing-data`. It cannot touch the app or any other repo.

### 3. Connect each device

Open the app > **Settings > Save to GitHub**: your GitHub user, `ielts-writing-data`, the token > **Connect and sync**. Do this once per browser (laptop, phone). The token is stored only in that browser.

If the token expires, the pill shows *Sync failed*: make a new token and connect again. Nothing is lost, because the browser still has everything.

## Running it locally

No build step. Open `index.html` directly, or serve the folder:

```
npx http-server .
```

## Files

| File | Purpose |
|---|---|
| `index.html` | page and styles (sage `#779970`, slate neutrals, mauve accent) |
| `app.js` | screens, timer, MARK and RECHECK prompts, reply parsing, highlights, diff |
| `sync.js` | saving to GitHub through the Git Data API |
| `bank.js` | starter prompts and figure data (charts, tables, maps, processes) |
| `books.js` | contents of Cambridge Grammar for IELTS, Cambridge Vocabulary for IELTS and English Collocations in Use (Intermediate), plus topic and task maps to units |
| `docs/` | screenshots |

## Privacy and security

- The app loads no third-party scripts, fonts or trackers. A Content Security Policy only lets it talk to `api.github.com`, so even a bug could not send data anywhere else.
- Marking happens in your own Claude chat; the app only copies text to your clipboard.
- The token is a fine-grained token limited to `ielts-writing-data`, Contents only. It is stored in the browser on each device and never written to the repo, `settings.json` or backups.
- **Keep this GitHub Pages site the only one under your account,** or give other sites a custom domain: every project page under `<user>.github.io` shares one browser storage area, so another site there could read the token.
- Lost a device or the token? Revoke it in [GitHub settings](https://github.com/settings/personal-access-tokens) and make a new one. Nothing is lost.
- Deleted writings disappear from the repo but stay in its git history, like any git repo.

## Not in this version

Speaking, progress charts, flashcards and Obsidian export are left out on purpose.
