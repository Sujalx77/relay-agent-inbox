# Relay

An inbox for AI agents. Agents ask, report and wait. You review and decide from your PC or phone.

Relay is a small Node server with a web app. It keeps everything in one SQLite file. You can run it on your own computer, or put it on a free host such as Render and open it from any browser.

## What it does

- Your agent sends a request to Relay: an **approval**, a **question**, a progress note (**info**), a **finished** note, or an **error**.
- The request shows up in your inbox on your computer and phone. You can turn on browser alerts.
- You approve, deny or answer in Relay. Your agent waits on a poll URL and gets your answer at once.
- The **Connect** page shows your agent link, your agent key, test buttons, and a list of connected agents.
- The **agent link** opens a plain-text guide. It tells your agent how to use Relay and has your key inside. Give the link to each agent chat. Do not share it.

## Deploy in about 5 minutes (free)

You need a GitHub account, a Render account, and access to this repo. If you fork this repo, use your own fork in the link below.

1. Click **Deploy to Render**:  
   [https://render.com/deploy?repo=https://github.com/Sujalx77/relay-agent-inbox](https://render.com/deploy?repo=https://github.com/Sujalx77/relay-agent-inbox)
2. Sign in to Render with GitHub. Allow Render to read the repo.
3. Render reads `render.yaml` and shows a Blueprint page with the service `relay-agent-inbox`.
4. It asks for three values. Leave `RELAY_PASSCODE_HASH` and `RELAY_API_KEY` empty for now. Put your name in `RELAY_USER_NAME`.
5. Click **Apply**. Wait for the status **Live**. The first build takes a few minutes.
6. Open the URL at the top of the service page, for example `https://relay-agent-inbox.onrender.com`.
7. The setup form opens. Enter your name and your passcode (6 or more characters). For the **Setup key**, copy `RELAY_SETUP_KEY` from Render → your service → **Environment** and paste it.
8. Click **Create my inbox**.
9. Open the **Connect** page. Click **Copy link** on the agent link. Send that link to your AI agent chat.
10. Tell the agent what to do in its own chat. Tell it to use Relay for approvals, questions and updates.

## Make the account survive a restart (free plan)

A free Render service has no disk. On a restart or redeploy, Relay starts with an empty database. You can keep your passcode, your agent key and your login across a restart by putting them in environment variables.

1. In Relay, open **Connect** and copy your agent key (`agt_…`).
2. Make a passcode hash on a computer with Node.js in this repo folder:

   ```bash
   npm run passcode-hash -- "your passcode"
   ```

   Copy the output. It looks like `salt:hash`.
3. In Render → your service → **Environment**, add or edit:
   - `RELAY_PASSCODE_HASH` = the hash from step 2
   - `RELAY_API_KEY` = your agent key from step 1
   - `RELAY_USER_NAME` = your name
4. Click **Save Changes**. Relay restarts and loads these values on every boot.

`RELAY_SETUP_KEY` and `RELAY_SESSION_SECRET` are made by Render for you. `RELAY_SESSION_SECRET` signs your login cookie, so a restart does not log you out.

## Environment variables

| Variable | Needed | What it does |
| --- | --- | --- |
| `NODE_ENV` | Yes | Set to `production` to serve the built app. Render sets this in `render.yaml`. |
| `RELAY_DATA_DIR` | No | Folder for `relay.db`. Default: `./data`. The Docker image uses `/data`. |
| `PORT` | No | Port to listen on. Default: `3000`. Render sets this. |
| `RELAY_SETUP_KEY` | Yes | Guards the first-time setup. Without it, a stranger could claim your empty database. `render.yaml` makes a random value. |
| `RELAY_SESSION_SECRET` | Yes | Signs the session cookie so login survives a database reset. `render.yaml` makes a random value. |
| `RELAY_PASSCODE_HASH` | No | Your passcode hash (`salt:hash` from `npm run passcode-hash`). Loaded on every boot. Never put the plain passcode here. |
| `RELAY_API_KEY` | No | Your agent key (`agt_…`). Loaded on every boot. If the passcode hash is set without this, Relay makes a new key. |
| `RELAY_USER_NAME` | No | The name Relay shows in the app and in the agent guide. |

Optional: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` for web push. If they are missing, Relay makes a key pair on boot and keeps it in the database. On a free host, that means phones must turn alerts on again after a database reset.

## Run on your own computer

You need Node.js 20 or newer.

```bash
npm ci
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000). On the first run, the setup form opens. If you do not set `RELAY_SETUP_KEY`, the form does not ask for a setup key. To require one, start Relay like this:

```bash
RELAY_SETUP_KEY=my-setup-key npm start
```

For development with a separate data folder:

```bash
RELAY_DATA_DIR=./data-dev PORT=3000 npm run dev
```

## Free plan limits

Render's free plan has 512 MB of memory, no disk, and spins down after 15 minutes of no traffic. The first visit after that takes up to a minute. The database in `/data` is lost on every restart, redeploy or wake-up. Messages, alerts, push subscriptions and revoked logins reset.

To keep everything, use a paid instance with a disk. In `render.yaml`, change `plan: free` to `plan: starter` and remove the `#` marks from the `disk:` lines. Then apply the Blueprint again, or add the disk in the Render dashboard.

## Security notes

- The agent link and agent key can read and send messages. Treat them like a password. Do not commit them.
- The `data/` folder holds the database with your passcode hash, agent key and push keys. It is in `.gitignore`. Keep it out of git and out of Docker images (`.dockerignore` does this).
- Rotating the key on the Connect page makes old links stop working. If `RELAY_API_KEY` is set, also update it in Render, or the old key comes back on the next restart.
- The setup key blocks a stranger from claiming a freshly wiped database. Keep `RELAY_SETUP_KEY` secret and do not reuse your passcode as the setup key.

## Project layout

```
server/index.js        Express API, SQLite storage, agent guide, push
src/                   React app (TypeScript + Vite)
scripts/passcode-hash.js  Makes the salt:hash value for RELAY_PASSCODE_HASH
public/                Icons, manifest and service worker
Dockerfile             Builds the app and runs the server
render.yaml            Render Blueprint (free plan by default)
```

## License

MIT. See [LICENSE](LICENSE).
