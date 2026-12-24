# Decisions

1. **Providers run in the browser.** Keys never reach a server, and a hosted site can't be used to attack other machines. The cost is that a service must allow requests from web pages.
2. **Models return plain LaTeX lines, not JSON.** The first version failed partly because small vision models broke the JSON or spent the reply thinking.
3. **The built-in reader is the default.** It needs no account or graphics card. Stronger readers are suggested when they exist.
4. **SymPy decides correctness, in one Python package used by every edition.** Pyodide runs the same files, so results can't differ.
5. **Port 5173 for the app.** Browsers tie saved boards to an address, and this is the address of the first version.
6. **tldraw 3.15.6, pinned.** Its license allows use with the watermark. Later versions need a key.
7. **No desktop window.** The app opens in the browser that is already there, which keeps the download near 31 MB.
8. **Copy and paste for ChatGPT Free and Claude plans.** Their makers don't offer a sign-in that other apps may use.
9. **OpenCode as a model service only.** The agent has tools that could touch files, so it is never started.
10. **Usernames without email.** Less personal data to protect, at the cost of no password reset.
11. **Last edit wins in sync.** Merging two drawings of one board is not attempted.
12. **AGPL readers were not used** (Texo, FormulaNet and TeXlet), because their terms conflict with a proprietary app.

## License of this project

The owner chose "all rights reserved", and it is unchanged. It fits the bundled parts: most are MIT, BSD, Apache-2.0 or OFL, and tldraw has its own license, which allows bundling with its text and watermark kept. Two effects to know about:

- People may not legally reuse or redistribute the code, so outside contributions will be rare. If that is not the aim, MIT or Apache-2.0 would suit the original code, while tldraw would keep its own terms.
- The published terms don't say that someone who downloads the app may run it. Add a short permission to use it before the first public release.

The built-in reader's model is downloaded from the ink-on project, which is Apache-2.0. It is derived from CoMER, whose repository states no license. MathTutor therefore links to the file and does not bundle it. This is an engineering note, not legal advice.
