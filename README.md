# MathTutor

A math whiteboard that reads your handwriting, checks every step and helps you when you are stuck.

![The whiteboard with four steps. The wrong one has a red cross and is circled.](docs/images/desktop.png)

- **Write by hand.** Use a pen, finger or mouse. Your writing turns into text you can correct.
- **Get each step checked.** A math engine, not an AI, decides whether a step follows from the one before.
- **Ask for a hint, a question or a full solution.** The tutor can circle a mistake or draw a graph on the board. Anything it draws can be removed without touching your work.
- **Practice and see your progress.** Problems are generated and graded exactly, and progress uses only what you really did.

It works with no account, no API key and no payment. If you want a stronger tutor you can add Ollama on your own computer, or a cloud service you already use.

## Two ways to use it

| | Website | Windows app |
|---|---|---|
| Install | Nothing. It can be added to your home screen. | An installer or a portable ZIP |
| Handwriting | Built-in reader, or a cloud model | The same, plus models on your graphics card through Ollama |
| Checking steps | In the browser | In the app |
| Saved work | In your browser, with optional sync if the site offers accounts | In your browser and a database on your computer |
| Offline | Yes, after the first visit | Yes |

**The website and downloads are not published yet.** Until they are, you can run MathTutor from this folder.

## Run it from this folder

On Windows, install [Node 22 or newer](https://nodejs.org) and [uv](https://docs.astral.sh/uv/) or Python 3.12, then double-click `start.cmd`. The first start installs what it needs. MathTutor then opens at http://localhost:5173.

To build the installer and portable ZIP, see [developer setup](docs/guide/development.md).

## Guides

- [Using the website](docs/guide/website.md)
- [Installing on Windows, updating and removing](docs/guide/windows.md)
- [Local AI with Ollama and a graphics card](docs/guide/local-ai.md)
- [AI providers and free options](docs/guide/providers.md)
- [When handwriting is read wrong](docs/guide/handwriting.md)
- [Developer setup](docs/guide/development.md)
- [Hosting it yourself](docs/DEPLOYMENT.md)

## How well does it read handwriting?

On 71 lines written by real people, the best local reader we tried got the mathematics right on about half. That set is hard and includes university-level notation. Expect to correct some lines. MathTutor shows you what it read before it says anything is wrong. [Full results and limits](docs/RECOGNITION_RESULTS.md).

## Privacy

Your boards stay in your browser unless you sign in to sync. Handwriting goes to a cloud company only if you connect one and choose it. **Keep everything on this computer** in Settings blocks all cloud services. Keys for AI services stay in your browser and are never exported or synced. See [SECURITY.md](SECURITY.md).

## License

Proprietary, all rights reserved. See [LICENSE](LICENSE). The parts made by others keep their own licenses, listed in [licenses.txt](frontend/public/licenses.txt). The whiteboard is built with [tldraw](https://tldraw.dev). Versions before this notice had different wording, and permissions already given for them still stand.
