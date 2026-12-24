# Architecture

```
Browser (React, tldraw)
  board/        whiteboard, ink, export, AI drawings
  recognition/  group strokes into lines, draw a picture, read it, fall back, record
  tutor/        checks, hints, AI replies, drawing demonstrations
  providers/    one adapter per kind of AI service, one gate for privacy and cost
  lib/          settings, IndexedDB, sync, math client
      |                         |
      | /api (local, hosted)    | direct HTTPS, or http://localhost:11434
      v                         v
Python service (FastAPI)     AI services and Ollama
  mathcore/   parse, check, explain, practice
  app/        records, accounts, system report, ChatGPT sign-in
```

## Editions

The page asks `/api/info` once at start. With no answer it is a plain website, and the same `mathcore` Python files run in the browser through Pyodide.

| | static | hosted | local |
|---|---|---|---|
| Math engine | Pyodide worker | service | service |
| Second copy of work | none | account, if signed in | SQLite |
| Ollama | direct or paired app | same | direct |
| ChatGPT plan sign-in | no | no | yes |

## From ink to a marked step

1. `recognition/ink.ts` groups strokes into lines by position. A line's strokes give it a fingerprint, so unchanged writing is never read twice.
2. After the pause, `manager.ts` walks the plan: chosen reader, the same reader with heavier strokes, then each backup. Every try has an id, a time limit, a cancel signal and a kind of error. A reply for ink that has since changed is dropped.
3. `latex.ts` cleans the reply without solving or correcting it. The built-in reader can check the result, and a disagreement shows both.
4. `mathcore/check.py` compares each line with the one before: verified, incorrect, ambiguous, unsupported or unable.
5. Before a step is called wrong, `tutor/blocks.ts` tries characters that look alike. If one makes the step right, the student is asked what they wrote.

## AI on the board

Models can return only the actions in `board/draw.ts`. Each is validated, capped and placed in free space, and its shapes carry a tag. Removing a drawing deletes only tagged shapes.

## Storage

IndexedDB `mathtutor` is the main copy. Records have a kind, an id and an update time, and the newest edit wins. `lib/sync.ts` sends changes to `/api/records`. A Web Lock stops two tabs from editing one session. Settings are in local storage under `mathtutor.settings`, keys apart from them under `mathtutor.keys`.

## Limits on input

`mathcore/parse.py` is a hand-written grammar that builds SymPy objects directly, with limits on length, depth and powers. Checks run in a separate process that is stopped if it takes too long.
