# MathTutor

Math whiteboard: handwriting to text, exact step checking, tutoring. One codebase, three editions: `local` (Windows app), `hosted` (server with optional accounts), `static` (plain files, math engine in the browser).

Read `docs/ARCHITECTURE.md` before changing how parts connect, and `docs/DECISIONS.md` before undoing something that looks odd.

## Commands

- Setup: `./scripts/setup.ps1 -Dev`. Run: `./start.cmd`, http://localhost:5173.
- Backend tests: `backend/.venv/Scripts/python -m pytest -q`
- In `frontend/`: `npm run check`, `npm run lint`, `npm test`, `npm run build`, then `npm run e2e` (uses the build)
- Windows downloads: `./scripts/build-windows.ps1`

## Rules

- Never overwrite a line the student corrected, and never change or delete student ink from AI output.
- The math engine decides right or wrong. An AI model never does.
- All provider calls go through `frontend/src/providers/index.ts`, which enforces local-only mode and cost rules. The hosted server never calls AI services.
- Never evaluate text from handwriting, users or models. Use `backend/mathcore/parse.py`.
- Don't pick paid models automatically. Ask before a large download.
- No made-up results, progress or connection states. Benchmarks say whether the writing was human or scripted.
- Don't commit keys, model weights, boards or handwriting datasets.
- tldraw stays at 3.15.6 with its watermark visible. Version 4 and later needs a paid key.
- Tests and experiments must set `MATHTUTOR_DATA` to a throwaway folder.
- Interface text: American English, plain verbs, sentence case.
- Pushing, publishing and releasing need the owner's clear approval.
