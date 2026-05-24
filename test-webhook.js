#!/usr/bin/env node
'use strict';

/**
 * scripts/test-webhook.js
 * Sends a locally signed pull_request webhook payload to the running server.
 * Useful for development without needing ngrok or a live GitHub repo.
 *
 * Usage:
 *   GITHUB_WEBHOOK_SECRET=mysecret node scripts/test-webhook.js
 *   # or just:
 *   npm run test:webhook
 */

require('dotenv').config();

const crypto = require('crypto');
const http   = require('http');

const SECRET = process.env.GITHUB_WEBHOOK_SECRET;
const PORT   = process.env.PORT || 3000;
const HOST   = process.env.TEST_HOST || 'localhost';

if (!SECRET) {
  console.error('ERROR: GITHUB_WEBHOOK_SECRET is not set in .env');
  process.exit(1);
}

// ─── Sample pull_request payload ─────────────────────────────────────────────

const SAMPLE_PAYLOAD = {
  action: 'opened',
  number: 42,
  pull_request: {
    number:  42,
    title:   'feat: add webhook listener',
    state:   'open',
    draft:   false,
    merged:  false,
    html_url: 'https://github.com/octocat/hello-world/pull/42',
    user: {
      login:    'octocat',
      type:     'User',
      html_url: 'https://github.com/octocat',
    },
    base: { ref: 'main',    sha: 'abc123' },
    head: { ref: 'feature/webhook', sha: 'def456' },
    commits:       3,
    additions:    120,
    deletions:     15,
    changed_files:  4,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  repository: {
    id:             12345,
    name:           'hello-world',
    full_name:      'octocat/hello-world',
    private:        false,
    html_url:       'https://github.com/octocat/hello-world',
    default_branch: 'main',
    owner: { login: 'octocat' },
  },
  sender: { login: 'octocat' },
};

// ─── Sign the payload ─────────────────────────────────────────────────────────

const body      = JSON.stringify(SAMPLE_PAYLOAD);
const signature = 'sha256=' + crypto
  .createHmac('sha256', SECRET)
  .update(Buffer.from(body))
  .digest('hex');

const deliveryId = `test-${Date.now()}`;

// ─── Send the request ─────────────────────────────────────────────────────────

const options = {
  hostname: HOST,
  port:     PORT,
  path:     '/webhooks/github',
  method:   'POST',
  headers: {
    'Content-Type':          'application/json',
    'Content-Length':        Buffer.byteLength(body),
    'X-GitHub-Event':        'pull_request',
    'X-GitHub-Delivery':     deliveryId,
    'X-Hub-Signature-256':   signature,
    'User-Agent':            'GitHub-Hookshot/test',
  },
};

console.log(`\nSending test pull_request webhook to http://${HOST}:${PORT}/webhooks/github`);
console.log(`Delivery ID : ${deliveryId}`);
console.log(`Signature   : ${signature.slice(0, 20)}…\n`);

const req = http.request(options, (res) => {
  let data = '';
  res.on('data', (chunk) => { data += chunk; });
  res.on('end', () => {
    const status = res.statusCode;
    const icon   = status === 200 ? '✓' : '✗';
    console.log(`${icon} Response ${status}:`);
    try {
      console.log(JSON.stringify(JSON.parse(data), null, 2));
    } catch {
      console.log(data);
    }

    if (status !== 200) {
      console.error('\nTest failed. Is the server running?  npm run dev');
      process.exit(1);
    }
  });
});

req.on('error', (err) => {
  console.error(`\nConnection error: ${err.message}`);
  console.error('Make sure the server is running first:  npm run dev');
  process.exit(1);
});

req.write(body);
req.end();
