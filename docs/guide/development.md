# Developer setup

Needs Node 22 or newer and [uv](https://docs.astral.sh/uv/) or Python 3.12 or newer.

```powershell
./scripts/setup.ps1 -Dev
```

**Run the built app:** `./start.cmd`. After changing the pages, run `npm run build` in `frontend`.

**Run with live reload,** in two terminals:

```powershell
$env:MATHTUTOR_PORT = 5174; backend/.venv/Scripts/python backend/main.py --no-browser
```

```powershell
cd frontend; npm run dev
```

Set `MATHTUTOR_DATA` to an empty folder so that tests and experiments never touch real work.

## Checks

| Check | Command |
|---|---|
| Math engine and service | `backend/.venv/Scripts/python -m pytest -q` |
| Types | `npm run check` in `frontend` |
| Style | `npm run lint` in `frontend` |
| Units | `npm test` in `frontend` |
| Whole app in a browser | `npm run build`, then `npm run e2e` in `frontend` |
| Handwriting benchmark | `node scripts/benchmark/run.mjs <samples.json> <results.json> comer ollama/gemma4:12b` |

The browser tests use the real built-in reader and math engine. AI services are stand-ins, so they say nothing about how well a model reads or teaches. The benchmark is the test that uses real models.

## Build the Windows downloads

```powershell
./scripts/build-windows.ps1
```

This writes a portable ZIP to `release/`, and an installer if [Inno Setup 6](https://jrsoftware.org/isinfo.php) is installed. Pass `-InnoSetup <path to ISCC.exe>` if it is somewhere unusual.

Run `node scripts/make-licenses.mjs` after changing dependencies.

## Release

1. Set the version in `frontend/package.json` and `backend/app/config.py`, and update `CHANGELOG.md`. A test checks that the two match.
2. Push a tag such as `v1.0.0`. GitHub builds the downloads and a **draft** release.
3. Read the draft and publish it by hand.

## Linux and macOS

The service and pages have no Windows-only requirements, and the automated checks are set up for Linux. There is no installer for either yet, and neither has been tried by hand.
