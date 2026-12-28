# GHOSTLINE 1.1

A terminal training range for threat intelligence, LLM-abuse investigation and hunt operations. It runs offline on Windows and Linux with Python 3.8 or newer and nothing else to install.

    python ghostline.pyz          the single-file build
    ./play.sh                     from this folder, Linux
    play.cmd                      from this folder, Windows

Use Windows Terminal on Windows for the best animation. Options: `--no-anim`, `--ascii` for old consoles, `--profile NAME`.

## What is in it

| Mode | What you do | Skills |
| --- | --- | --- |
| Daily Run | About ten minutes: cards, technique mapping, one live query. The same run for everyone each day. | all |
| Academy | 11 short courses: 38 lessons you can poke at, 47 practice tasks and a quiz each. Everything earns XP. | all |
| Missions | 11 guided missions, 67 challenges. SQL runs against a real database of seeded telemetry. | SQL, abuse, IO, dark web, hunt, frameworks |
| Case Desk | A full investigation. You write the report, it gets graded. Six operations and six writing drills. | writing, everything |
| Detection Forge | Tune a rule from thresholds for half the XP, or write a Python detector for all of it. It is scored on data you have not seen. | Python |
| Dead Reckoning | Live response on an antenna controller. The hiding place changes every time. | OT response |
| Boss Battles, Signal or Noise, Card Review | Speed, triage and spaced repetition. | recall |

Every data set mixes hostile activity with benign look-alikes: a campus sharing one address, a coding agent in a build system, a penetration tester, a real fan club. Finding the bad is half the score. Leaving the innocent alone is the other half.

New here? Open the Academy: `python ghostline.pyz learn`. In a mission, type `learn` to open the lesson behind the question.

## Getting around

- Type `/words` in any menu to jump to a lesson, mission, case, detector, boss or technique, like `/hydra`.
- `back` leaves a screen and `quit!` leaves the game.
- In the SQL console, Tab completes tables and columns, and the up arrow brings back earlier queries. The standard Windows build of Python has no Tab completion, so end a word with `?` there to list what fits.

The SQL console also has `.peek`, `.sort`, `.more`, `.history`, `.run`, `.edit` and `.save`. The case bench adds:

| Command | What it does |
| --- | --- |
| `.pin 3`, `.pin all payment_fp`, `.pins`, `.unpin` | Keep results as evidence. Pins stay with the case. |
| `.links` | Show which details your pins share, rarest first, and how many others share them. |
| `.write bottom line`, `.add indicators`, `.tech valid accounts` | Write into a section, add your pins to it, or find and add a technique. |
| `.board`, `.check` | Pins beside the report, and a draft check that gives no answers away. |

## Move your progress

    python ghostline.pyz export mine.json      on the first computer
    python ghostline.pyz import mine.json      on the second one

An import keeps the best of both saves. The Ghostline app reads the same file, and *Save my progress* on its Record page makes one for the terminal game. Saves from version 1.0 open as they are.

## How reports are graded

1. **Objective checks, offline.** Entities found, false positives, current technique IDs, structure, calibrated language, bottom line. Ground truth comes from the generator, so this half is not a matter of opinion.
2. **Analyst review.** Submitting writes `REVIEW_PACKET.md` in the case folder. Give that file to Claude in any chat and ask for a review, then paste the reply into the case with *Import a review*. The final grade is the average of both halves.

A verdict only applies to the exact version of the report it reviewed. Your first submission earns the objective XP; later revisions can still raise the review score.

Optional: the *Live review* button calls the Claude API directly. It needs `pip install anthropic` and credentials: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`. Set `GHOSTLINE_MODEL` to the model ID you want to use; the current IDs are at https://platform.claude.com/docs/en/about-claude/models/overview. Some models require 30-day data retention on the account.

**Only use the synthetic cases.** Do not put real mission, customer or government data in a report here, above all if you send it for review.

## Training a crew

    python ghostline.pyz --crew nightwatch     everyone gets the same evidence in missions and cases
    python ghostline.pyz roster                leaderboard of the profiles in this save folder

Saves live in `~/.ghostline`. Point `GHOSTLINE_HOME` at a shared folder to share a leaderboard. XP lives in a plain JSON file, so treat it as motivation and not as an assessment record.

## Add your own missions

Drop a JSON file in `~/.ghostline/packs`. Check it first with `python ghostline.pyz validate my-pack.json`.

```json
{
  "id": "my-first-pack", "title": "My Pack", "track": "Homebrew", "level": 1,
  "skills": ["hunt", "sql"], "brief": "One paragraph of story.", "world": "enclave",
  "challenges": [
    {"type": "choice", "q": "Question?", "options": ["Right", "Wrong"], "answer": 0, "xp": 15, "why": "Explain it.", "hints": ["A nudge"]},
    {"type": "multi", "q": "Pick all that apply", "options": ["Yes", "Also yes", "No"], "answer": [0, 1]},
    {"type": "order", "q": "Put these in order", "items": ["first", "second", "third"]},
    {"type": "sort", "q": "Good or bad?", "buckets": ["Good", "Bad"], "items": [["a fox", 0], ["a leak", 1]]},
    {"type": "text", "q": "Which protocol?", "accept": ["modbus"]},
    {"type": "map", "q": "Name the technique", "accept": ["T1543.002"]},
    {"type": "sql", "mode": "entities", "q": "Who is the rogue writer?", "truth": ["rogue_writer"], "solution": "SELECT ..."},
    {"type": "sql", "mode": "result", "q": "How many DNS queries?", "solution": "SELECT COUNT(*) FROM dns"}
  ]
}
```

Worlds: `llmapi`, `enclave`, `social`, `market`. Skills: `sql python abuse darkweb io hunt tradecraft frameworks writing`. New worlds are one function in `ghostline/worlds.py`; copy `market`, the shortest.

## Technique data

Bundled: ATT&CK 20.1 (Enterprise and ICS) and ATLAS 2026.12, with revoked IDs and their replacements. Search it with `python ghostline.pyz find <words>`. ATT&CK and ATLAS are works of The MITRE Corporation, reproduced under their terms of use.

## The app

`mobile/` holds the phone and desktop app: the same worlds, lessons, cases and grading in the browser. To run it on this machine:

    cd mobile && python -m http.server 8000      then open http://localhost:8000

Saving to a Claude account, file downloads and Claude's own review work only when it runs as a Claude artifact. `python mobile/export.py` copies missions, cases and technique data from the terminal game into `mobile/data`. The app bundles sql.js and Pyodide; their licenses sit beside them.

## Build the single file

    python build.py                               writes dist/ghostline.pyz

## Lessons

Lessons live in `mobile/js/lessons.js`, shared with the app. After a change, run `node mobile/export_lessons.js` and then `python build.py`.

## Tests

    cd tests && python -m unittest

All people, companies, addresses and actors in the data are fictional.

## License

GHOSTLINE is released under the MIT License; see `LICENSE`. Bundled third-party parts keep their own terms: sql.js (`mobile/js/sql-asm.LICENSE.txt`), Pyodide and the Python standard library (`mobile/py/LICENSE.txt`), and the ATT&CK and ATLAS data described above.
