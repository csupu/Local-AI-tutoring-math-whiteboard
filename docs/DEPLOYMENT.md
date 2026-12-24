# Hosting the website

Nothing here has been published. Each option needs the owner's decision.

## Option A: plain files, free

Any static host works. Reading, checking, practice and saved work all run in the visitor's browser. There are no accounts or sync, and no server to look after.

- **GitHub Pages:** in the repository's Settings, Pages, choose GitHub Actions. Then run the **Publish website** workflow from the Actions tab.
- **Elsewhere:** run `npm run build` in `frontend` and upload `dist`.

If the host lets you set headers, copy the content security policy in `backend/app/security.py`, and add `https://cdn.jsdelivr.net` and `https://raw.githubusercontent.com` if you narrow `connect-src`.

## Option B: a server with optional accounts

```
docker build -f deploy/Dockerfile -t mathtutor .
docker run -p 8080:8080 -v mathtutor-data:/data -e MATHTUTOR_ALLOWED_HOSTS=math.example.org mathtutor
```

Put it behind HTTPS. Sign-in cookies need it.

| Setting | Why |
|---|---|
| `MATHTUTOR_ALLOWED_HOSTS` | The names this server answers to |
| `FORWARDED_ALLOW_IPS` | Your proxy's address. Without it every visitor shares one rate limit. Use `*` only when nothing can reach the server except through the proxy |
| `/data` volume | Accounts and synced work. Back it up |

Run **one copy** of the server. It uses SQLite and counts requests in memory.

### Built-in limits

12 MB for one request, about 200 MB for one account, 10 sign-ins a minute, 5 new accounts in 10 minutes, 120 checks a minute and 300 requests a minute in total, all for each address.

### Before opening it to the public

- Write a privacy notice. If children may use it, check the rules where you live, such as COPPA or GDPR.
- Set up backups and a way for people to contact you.
- Remember that a lost password can't be reset.

## Cost

Option A fits free hosting. Option B needs a small server with about 512 MB of memory (an estimate, not measured) and a disk that survives restarts, which many free plans lack. AI use costs the host nothing, because visitors connect their own services.

## What a host must never do

Don't point the public site at your own computer's Ollama, and don't open Ollama's port to the internet.
