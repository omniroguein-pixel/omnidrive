# OmniDrive

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fomniroguein-pixel%2Fomnidrive&env=APP_PASSCODE,APP_SECRET,TOKEN_ENCRYPTION_KEY,GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET,NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY&envDescription=See%20.env.example%20for%20setup%20details&project-name=omnidrive&repository-name=omnidrive)
[![Production](https://img.shields.io/badge/vercel-live-black?logo=vercel)](https://omnidrive-three.vercel.app)

One file browser across every Google Drive account you connect. Built on Next.js 16 (App Router) and Supabase.

## What works

- Connect any number of personal Google accounts (each one is a separate OAuth consent).
- One merged root listing plus per-folder browsing, with an account badge on every file.
- Search across all connected drives in one query.
- Upload files or whole folders (nested structure is recreated) to the current folder or to an account root, automatically placed in the account with the most free space — or the account you pick in the root view.
- Create folders at any level, including the merged root, where a selector chooses which account receives new items.
- Download (including Google Docs/Sheets/Slides export) with HTTP Range support.
- Rename, move to trash (files and folders), copy and move files, including copying/moving between accounts.
- Per-account storage bars and a combined total.

## Architecture

| Piece | Where | Notes |
| --- | --- | --- |
| App gate | `proxy.ts` + `lib/crypto.ts` | Passcode → HMAC-signed httpOnly cookie. |
| Google OAuth | `app/api/google/*` | `drive` scope, `access_type=offline`, forced account chooser. |
| Token storage | `lib/db.ts`, `lib/crypto.ts` | Refresh/access tokens encrypted with AES-256-GCM before insert. |
| Drive calls | `lib/google.ts` | Token refresh, listing, search, mutating, export and resumable upload. |
| UI | `components/DriveApp.tsx` | Client-driven; nothing sensitive reaches the browser. |

There is deliberately no local file index. Listings and searches hit the Drive API live, which keeps results correct with zero sync lag. An index (Drive `changes.list` + a `vd_files` table) is the next step if you want instant global search at large scale.

## Setup

### 1. Google Cloud

1. Create a project at https://console.cloud.google.com.
2. **APIs & Services → Library → Google Drive API → Enable.**
3. **APIs & Services → OAuth consent screen**: choose **External**, fill the app name and support email, keep it in **Testing**, and add every Google account you will connect under **Test users**.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application.**
5. Add authorized redirect URIs:
   - `http://localhost:3000/api/google/callback`
   - `https://<your-vercel-domain>/api/google/callback` (add later, before deploying)
6. Copy the client ID and client secret into `.env.local`.

> Testing-mode quirk: Google expires refresh tokens after **7 days** while the consent screen is in Testing. For a personal tool, publish the app (**OAuth consent screen → Publish app → In production**). You will see an "unverified app" warning on first consent — use *Advanced → Go to app*. Publishing without verification is allowed for personal use and removes the 7-day expiry; it stays capped at 100 users.

### 2. Supabase

Run [`supabase/001_init.sql`](supabase/001_init.sql) in your Supabase project's SQL editor. The file is idempotent.

### 3. Environment

`.env.local` already has generated secrets. Fill in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`:

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Origin used to build the OAuth redirect URI. |
| `APP_PASSCODE` | The only credential needed to open the app. |
| `APP_SECRET` | Signs the session cookie. |
| `TOKEN_ENCRYPTION_KEY` | 32-byte hex key that encrypts Google tokens at rest. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth client. |
| `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Server-side storage. |

### 4. Run

```bash
npm run dev
```

Open http://localhost:3000, enter `APP_PASSCODE`, then **Connect Google account** once per account.

## Deploy to Vercel

### Option A — Vercel Git integration (easiest)

1. Import the GitHub repo in Vercel.
2. Set every variable from `.env.local` in **Project → Settings → Environment Variables**, with `APP_URL=https://<domain>`.
3. Add `https://<domain>/api/google/callback` to the OAuth client's redirect URIs.
4. Pushes to `master` deploy automatically.

### Option B — GitHub Actions workflow

This repo includes `.github/workflows/deploy.yml`, which builds and deploys to Vercel on every push to `master`.

Add these repository secrets in **GitHub → Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `VERCEL_TOKEN` | Vercel account token (Vercel → Settings → Tokens) |
| `VERCEL_ORG_ID` | `team_rtknpfJ2n8mzdqOL9PMfa9yK` |
| `VERCEL_PROJECT_ID` | `prj_kY3VoR72PKq4IOwV9AA8gtAIq7V9` |

The app runtime env vars (`GOOGLE_*`, `SUPABASE_*`, `APP_*`, `TOKEN_ENCRYPTION_KEY`) still live in **Vercel Project → Settings → Environment Variables**; the workflow pulls them during `vercel pull`.

## Known limits

- **Vercel response ceiling:** serverless functions cap response bodies at 4.5 MB, so downloading a very large file through the app's proxy can fail on Vercel. Uploads are not affected (browser → Google directly). Options: use **Open in Google Drive** for huge files, or self-host the app on a machine/VPS.
- **Cross-account copy/move** streams through the function, so very large transfers can hit the platform's execution time limit. Copying stays safest for files in the low GB range; for bigger ones, download and re-upload.
- **Scope:** the app requests the full `drive` scope because you asked for full read/write. That scope is "restricted"; Google requires verification + a CASA assessment before it can be used by the general public. Personal use is fine.
- **Folders cannot be moved across accounts yet**; files can.

## Scripts

```bash
npm run dev     # development
npm run build   # production build
npm run lint    # eslint
```
