# Test results

December 24, 2026, on Windows 11 with Edge 159, Python 3.12 and Node 24.

| Check | Result |
|---|---|
| Math engine and service | 86 passed |
| Frontend units | 38 passed |
| Whole app in a browser | 11 passed |
| Types and lint | No problems |
| Windows installer | Installs, updates over a running copy, starts in about 2 seconds, uninstalls, keeps saved work |

The browser tests cover the demo, writing and correcting, export, setup, practice, a failing tutor, sessions, copy and paste, every page at phone and tablet size, and accounts on two devices. The reader and math engine in them are real. AI services are stand-ins.

## Tried for real, by driving the app with a script

- Handwriting and tutoring through Ollama. [Reading scores](RECOGNITION_RESULTS.md) are kept apart from the tests.
- An image of a handwritten equation, read by gemma4:12b as `2x+3=11`, which is right.
- Ollama switched off: the built-in reader and the checker took over and said so.
- A board from the first version: copied into Sessions with all its strokes, original kept.
- The plain website from a subfolder, including reading and a reload while offline.
- Dark colors.

## Not tested

- Cloud providers and ChatGPT sign-in with real accounts.
- A real pen, phone or tablet. Sizes were simulated and strokes were scripted.
- Safari and Firefox.
- The Docker image and the GitHub workflows, which have not run yet.
- Starting Ollama from inside the app.
- Pairing the website with the Windows app in a browser.
- Linux and macOS.

## Screens

[Desktop](images/desktop.png), [tablet](images/tablet.png) and [phone](images/phone.png), all from the demo.
