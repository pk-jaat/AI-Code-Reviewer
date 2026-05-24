# GitHub Webhook Listener

A secure, production-ready webhook listener for GitHub `pull_request` events built with Node.js, Express, Octokit, and Winston.

---

## Features

- HMAC-SHA256 signature verification (timing-safe)
- Structured JSON logging with Winston
- Octokit REST integration for fetching changed files with auto-pagination
- Clean architecture — config / middleware / routes / controllers / services / utils
- Graceful shutdown handling
- Local test script (no ngrok required for unit testing)

---

## Folder Structure

```
github-webhook/
├── src/
│   ├── server.js                   # Entry point, graceful shutdown
│   ├── app.js                      # Express factory, middleware stack
│   ├── config/
│   │   └── env.js                  # Validated environment config
│   ├── routes/
│   │   └── webhook.routes.js       # POST /webhooks/github
│   ├── controllers/
│   │   └── webhook.controller.js   # Event dispatcher
│   ├── services/
│   │   └── pullRequest.service.js  # PR extraction + Octokit file fetch
│   ├── middleware/
│   │   ├── verifyWebhook.js        # Signature verification
│   │   ├── requestLogger.js        # Timing + structured request logs
│   │   ├── notFound.js             # 404 handler
│   │   └── errorHandler.js        # Global error handler
│   └── utils/
│       ├── logger.js               # Winston logger
│       ├── verifySignature.js      # HMAC-SHA256 helper
│       └── formatters.js          # Human-readable log formatter
├── scripts/
│   └── test-webhook.js            # Local signed payload sender
├── logs/                          # Auto-created at runtime
├── .env.example
├── package.json
└── README.md
```

---

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Generate a secure webhook secret:

```bash
openssl rand -hex 32
```

Edit `.env`:

```env
PORT=3000
NODE_ENV=development
GITHUB_WEBHOOK_SECRET=<paste secret here>
GITHUB_TOKEN=ghp_<your PAT here>
LOG_LEVEL=info
```

### 3. Start the server

```bash
# Development (auto-reload)
npm run dev

# Production
npm start
```

---

## GitHub Setup Instructions

### Step 1 — Expose your local server

Use [ngrok](https://ngrok.com) to get a public HTTPS URL:

```bash
ngrok http 3000
# → Forwarding: https://abc123.ngrok.io → localhost:3000
```

### Step 2 — Create the webhook on GitHub

1. Go to your repository → **Settings** → **Webhooks** → **Add webhook**
2. Fill in:

| Field | Value |
|-------|-------|
| Payload URL | `https://abc123.ngrok.io/webhooks/github` |
| Content type | `application/json` |
| Secret | The value from `GITHUB_WEBHOOK_SECRET` in your `.env` |
| Which events? | Choose **Let me select individual events** |
| Events | Check **Pull requests** (and **Pushes** if needed) |

3. Click **Add webhook**
4. GitHub sends a `ping` event — you should see `✓ pong` in your logs.

### Step 3 — Create a GitHub Personal Access Token (PAT)

The token is needed to fetch changed files via Octokit.

1. GitHub → **Settings** → **Developer settings** → **Personal access tokens** → **Tokens (classic)**
2. Click **Generate new token**
3. Required scopes: `repo` (or `public_repo` for public repos only)
4. Copy the token into `GITHUB_TOKEN` in your `.env`

---

## Webhook Testing Guide

### Option A — Local test script (no GitHub needed)

With the server running:

```bash
npm run test:webhook
```

Expected output:

```
Sending test pull_request webhook to http://localhost:3000/webhooks/github
Delivery ID : test-1703123456789
Signature   : sha256=a1b2c3d4e5f6…

✓ Response 200:
{
  "message": "Webhook processed",
  "result": { ... }
}
```

### Option B — cURL with a manually signed payload

```bash
SECRET="your_webhook_secret"
PAYLOAD='{"action":"opened","number":1,"pull_request":{"number":1,"title":"Test PR","state":"open","draft":false,"merged":false,"html_url":"https://github.com/test/repo/pull/1","user":{"login":"testuser","type":"User","html_url":"https://github.com/testuser"},"base":{"ref":"main","sha":"abc"},"head":{"ref":"feature","sha":"def"},"commits":1,"additions":10,"deletions":2,"changed_files":1,"created_at":"2024-01-01T00:00:00Z","updated_at":"2024-01-01T00:00:00Z"},"repository":{"id":1,"name":"repo","full_name":"test/repo","private":false,"html_url":"https://github.com/test/repo","default_branch":"main","owner":{"login":"test"}},"sender":{"login":"testuser"}}'

SIG="sha256=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" | sed 's/^.* //')"

curl -X POST http://localhost:3000/webhooks/github \
  -H "Content-Type: application/json" \
  -H "X-GitHub-Event: pull_request" \
  -H "X-GitHub-Delivery: test-curl-001" \
  -H "X-Hub-Signature-256: $SIG" \
  -d "$PAYLOAD"
```

### Option C — GitHub webhook redeliver

1. Repository → **Settings** → **Webhooks** → click your webhook
2. Scroll to **Recent Deliveries**
3. Click any delivery → **Redeliver**

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Health check |
| `POST` | `/webhooks/github` | GitHub webhook receiver |

---

## Handled PR Actions

| Action | Description |
|--------|-------------|
| `opened` | New PR created |
| `reopened` | Closed PR reopened |
| `synchronize` | New commits pushed to PR branch |
| `closed` | PR closed (check `merged` field for merge vs close) |

Other actions (`labeled`, `assigned`, `review_requested`, etc.) are acknowledged with HTTP 200 but not processed.

---

## Log Output Example

```
┌─────────────────────────────────────────────
│  Pull Request OPENED
├─────────────────────────────────────────────
│  Repo    : octocat/hello-world
│  PR #    : 42 — feat: add webhook listener
│  Author  : @octocat (User)
│  Branch  : feature/webhook → main
│  State   : open
│  Stats   : +120 -15 across 4 file(s)
│  URL     : https://github.com/octocat/hello-world/pull/42
├─────────────────────────────────────────────
│  Changed Files (4):
    [added   ] src/server.js (+80/-0)
    [added   ] src/app.js (+55/-0)
    [modified] package.json (+12/-1)
    [added   ] README.md (+200/-0)
└─────────────────────────────────────────────
```

---

## Deployment Guide

### Railway / Render / Fly.io

1. Push code to GitHub
2. Connect repo to your platform
3. Set environment variables in the platform dashboard (same as `.env`)
4. Deploy — the platform provides the public HTTPS URL for the webhook

### Docker

```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
EXPOSE 3000
CMD ["node", "src/server.js"]
```

```bash
docker build -t github-webhook-listener .
docker run -p 3000:3000 --env-file .env github-webhook-listener
```

### Environment variables for production

```env
NODE_ENV=production
PORT=3000
GITHUB_WEBHOOK_SECRET=<32-byte random hex>
GITHUB_TOKEN=<PAT with repo scope>
LOG_LEVEL=info
```

---

## Extending the Listener

To add a new event (e.g. `push`):

1. Create `src/services/push.service.js`
2. Register it in `src/controllers/webhook.controller.js`:
   ```js
   const pushService = require('../services/push.service');
   const EVENT_HANDLERS = {
     pull_request: pullRequestService.handle,
     push:         pushService.handle,   // ← add here
     ping:         handlePing,
   };
   ```
3. No other files need to change.
