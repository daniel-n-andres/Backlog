# Backlog

A small Keep-style checklist board for a handful of people.

- Sign in with Google or Yahoo; only addresses on an allowlist get in.
- Create lists, add items, tick them off.
- Assign a list to one or more people. A list is visible only to the people
  assigned to it; a new list is assigned to its creator.
- Give each item its own assignee (shown as `@handle`) and free-text details.
  A filter shows only the items assigned to you.
- Every item keeps a history: what was changed, when and by whom, plus when it
  was created, last modified and completed.
- Lists are ordered by their latest edit. Items keep the order they were
  entered in; completed ones sit at the bottom of their list.
- Data lives in one SQLite file. A backup endpoint and a macOS launchd job pull a
  copy to your machine every 2 days.

No npm dependencies and no build step: Node 24+ (`node:http`, `node:sqlite`) and
plain ES modules in the browser.

## Run locally

```bash
npm run dev
```

Open <http://localhost:8080/auth/dev> to sign in as `dev@example.com` without Google
(`/auth/dev?email=second@example.com` for the second user). Dev login is switched off on Fly.

```bash
npm test
```

## Configuration

| Variable | Purpose |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | OAuth client from Google Cloud Console. Optional if Yahoo is set. |
| `YAHOO_CLIENT_ID`, `YAHOO_CLIENT_SECRET` | Client ID (Consumer Key) and secret of a Yahoo app. Optional. |
| `ALLOWED_EMAILS` | Comma-separated addresses that may sign in, whichever provider they use. They can be assigned before their first sign-in. Empty = nobody. |
| `BACKUP_TOKEN` | Long random string; required by `GET /api/backup` |
| `BASE_URL` | Optional, e.g. `https://my-backlog.fly.dev`. Derived from the request when unset. |
| `DB_PATH` | SQLite file, `/data/backlog.db` on Fly |

The sign-in rule is `isAllowed()` in [src/access.js](src/access.js).

## Deploy to Fly.io

1. Create the app and its volume (app names are global on Fly.io, pick your own):

   ```bash
   fly apps create YOUR-APP
   ```

   ```bash
   fly volumes create backlog_data --size 1 --region fra -a YOUR-APP
   ```

2. In Google Cloud Console, create an **OAuth client ID** of type *Web application*
   at <https://console.cloud.google.com/auth/clients> with the authorised redirect URI
   `https://YOUR-APP.fly.dev/auth/callback`.

   While the consent screen is in *Testing* status, Google only lets listed test users
   sign in. Add them at <https://console.cloud.google.com/auth/audience> (max. 100),
   or press *Publish app* on that page so that only `ALLOWED_EMAILS` decides.

   Optional, for "Sign in with Yahoo": create an app at
   <https://developer.yahoo.com/apps/create/> with the redirect URI
   `https://YOUR-APP.fly.dev/auth/yahoo/callback`, and under *OpenID Connect
   Permissions* tick **Profile** and **Email**. Its Consumer Key and Consumer Secret
   go into `YAHOO_CLIENT_ID` and `YAHOO_CLIENT_SECRET`. The sign-in page shows a
   button for each provider that has both values set.

3. Set the secrets:

   ```bash
   fly secrets set -a YOUR-APP GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... ALLOWED_EMAILS=you@gmail.com,other@gmail.com BACKUP_TOKEN=$(openssl rand -hex 32)
   ```

   Note the `BACKUP_TOKEN` value for the sync step (generate it first and paste it if
   you prefer to see it).

4. Deploy:

   ```bash
   fly deploy -a YOUR-APP --ha=false
   ```

   `fly.toml` carries no app name, so pass `-a YOUR-APP` to `fly` commands.

The app runs on a single machine because SQLite lives on one volume. Do not scale
beyond one machine.

## Sync to this Mac

```bash
cp sync/sync.env.example sync/sync.env
```

Fill in `BACKLOG_URL` and `BACKUP_TOKEN`, then:

```bash
sync/install.sh
```

This installs the launchd agent `com.backlog.sync`. It runs at login and hourly while
the Mac is awake, and downloads a snapshot when the last one is at least 2 days old.

- Latest copy: `backup/backlog.db`; the 10 newest dated copies sit next to it.
- Log: `~/Library/Logs/backlog-sync.log`
- Pull now: `sync/sync.sh --force`
- Remove: `sync/install.sh --uninstall`

The sync is one-way (Fly → Mac). Changes made to the local copy are not sent back.

## Layout

Server (`src/`):

- `main.js` – reads the environment, opens the database, starts the server
- `server.js` – wires repositories, services and routes; maps errors to responses
- `http/` – router, route modules (API, sign-in, backup), response helpers, static files
- `board.js` – what a user can do with lists and items, and the access rule
- `auth.js` – sessions and the allowlist check
- `oauth.js` – the sign-in round trip to a provider and back
- `providers/` – one OpenID Connect client, configured for Google and for Yahoo
- `access.js` – who may sign in
- `validation.js`, `errors.js` – input checks and the errors they raise
- `item-changes.js` – works out which fields of an item an edit changes
- `crypto.js` – hashing and constant-time comparison
- `db/` – schema and migrations, and one repository each for users, sessions and notes

Browser (`public/js/`):

- `model.js` – page state and every change to it; notifies the view
- `main.js` – draws the board and wires the page controls
- `note-card.js`, `item-row.js`, `item-dialog.js`, `item-history.js` – the pieces of UI
- `api.js`, `dom.js`, `people.js`, `time.js` – small helpers

Other:

- `test/` – end-to-end tests against an in-memory database (`npm test`)
- `sync/` – backup script and launchd installer

## Licence

MIT, see [LICENSE](LICENSE).
