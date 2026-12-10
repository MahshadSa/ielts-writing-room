# IELTS Writing Room

A private, local practice room for IELTS Academic Writing. No server, no install, no API key.

**Open it:** double-click `index.html` (Chrome, Edge, Firefox or Safari).

## How a session works
1. **Today** > Start Task 1 or Task 2.
2. **Writing room**: choose a source (Cambridge book, starter bank, or other), type or pick the prompt, plan, then write. Exam mode locks the editor at 20 or 40 minutes. Everything autosaves.
3. **Finish and mark** > *Copy marking prompt* (it starts with MARK and your five MARK steps) > paste it into your IELTS Claude Project (attach the chart photo for Task 1) > paste Claude's whole reply back > *Show marking*.
4. Read the bands, top 3 fixes and the study card (focus fix and what to look up). Copy the Error Log rows into your Error Log.
5. **Revise into v2**, edit, then *Go to recheck*: the recheck prompt starts with RECHECK. Repeat the copy/paste. You see a v1 to v2 diff and whether each fix landed.

## Your data
- Stored only in this browser (IndexedDB). A different browser or device starts empty.
- **Settings > Export backup** regularly and commit the file to `backups/` in this repo. Import restores it on another machine.
- Your MARK command is built in as the default. Edit it in **Settings** if your Project rules change.

## Files
- `index.html` page and styles
- `app.js` the app
- `bank.js` starter prompts (24 Task 2, 12 Task 1 with drawn charts), original wording

Official criteria: [IELTS Writing band descriptors (PDF)](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-writing-band-descriptors.pdf)
