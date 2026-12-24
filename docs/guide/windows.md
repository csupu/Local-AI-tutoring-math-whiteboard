# MathTutor on Windows

Needs 64-bit Windows 10 or 11 and a modern browser. No graphics card is needed.

## Install

- **Installer:** run `MathTutor-<version>-setup.exe`. It installs for you alone and needs no administrator. Windows may warn that the publisher is unknown, because the file is not signed.
- **Portable:** unzip `MathTutor-<version>-portable.zip` anywhere and open `MathTutor.exe`.

MathTutor opens in your browser at http://localhost:5173. Close it from Settings, **This computer**. Closing the browser tab leaves it running.

## Update

Run the newer installer over the old one, or replace the portable folder. Your work is kept separately.

## Remove

Use Windows Settings, Apps. Your work stays in `%LOCALAPPDATA%\MathTutor` and in your browser. To remove that too, first choose **Delete all my work** in Settings, Data and privacy, then uninstall and delete the folder.

## If it doesn't open

- Something else may be using port 5173. Close it, or set the environment variable `MATHTUTOR_PORT` to another number. Whiteboards in the browser belong to one address, so export them before you change it.
- If nothing opens at all, MathTutor shows a message that says why. Include it when you ask for help.

## Use it from your phone or another computer

MathTutor answers only this computer. For private access from your own devices, install [Tailscale](https://tailscale.com) on both and run `tailscale serve 5173`. Set `MATHTUTOR_ALLOWED_HOSTS` to the name Tailscale gives you, then restart MathTutor. Don't forward a router port to it, because the Windows app has no sign-in.
