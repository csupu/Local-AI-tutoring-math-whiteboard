# Security

## Reporting a problem

Use **Report a vulnerability** on the repository's Security tab if it is available. Otherwise open an issue that says you found a security problem, without the details, and the owner will arrange a private way to share them.

## What protects you

- **Mathematics is parsed, never run.** Handwriting, typed steps and AI replies go through a small grammar with limits on size and time. Nothing is passed to `eval`, a shell or a code interpreter.
- **AI drawing is limited.** A model can only ask for a fixed list of drawing actions, each checked before use. It can't change or delete your work.
- **OpenCode is used only as a model service.** The coding agent is never started, so there are no terminal, file or repository tools to misuse.
- **Keys stay in your browser**, in local storage for this site. They go only to the service they belong to, and are left out of exports and sync. Anyone who can use your browser profile can read them, so don't save keys on a shared computer.
- **The Windows app listens only on this computer** and refuses other websites, unless you pair one with a code. Pairing lets a site use Ollama and see a hardware summary, nothing else.
- **A hosted server never contacts AI services.** Browsers do that directly, so the server has no keys to leak and can't be used to reach other machines.
- **Hosted accounts** use a username and an scrypt-hashed password, with sign-in limits, size limits and full deletion. There is no email, so a lost password can't be reset.
- ChatGPT sign-in tokens are kept in `%LOCALAPPDATA%\MathTutor\chatgpt.json` in the Windows app, readable by your Windows account.

Never expose Ollama's port to the internet. It has no sign-in of its own.

The installer is not code-signed, so Windows may show a warning. Compare the file with `SHA256SUMS.txt` on the release page.
