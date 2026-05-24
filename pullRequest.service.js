'use strict';

/**
 * services/pullRequest.service.js
 * Handles pull_request webhook events.
 *
 * For each relevant action it:
 *  1. Extracts PR metadata from the payload
 *  2. Fetches changed files via Octokit REST API
 *  3. Logs a structured summary
 *  4. Returns a result object for the HTTP response
 */

const { Octokit }  = require('@octokit/rest');
const logger       = require('../utils/logger');
const env          = require('../config/env');
const { formatPRSummary } = require('../utils/formatters');

// Actions we care about; ignore 'labeled', 'assigned', etc.
const HANDLED_ACTIONS = new Set(['opened', 'reopened', 'synchronize', 'closed']);

// Lazily initialise Octokit once (reuse across requests)
let _octokit = null;
function getOctokit() {
  if (!_octokit) {
    _octokit = new Octokit({
      auth:       env.githubToken || undefined,
      userAgent:  'github-webhook-listener/1.0.0',
      timeZone:   'UTC',
      log: {
        debug: (msg) => logger.debug(`[octokit] ${msg}`),
        info:  (msg) => logger.info(`[octokit] ${msg}`),
        warn:  (msg) => logger.warn(`[octokit] ${msg}`),
        error: (msg) => logger.error(`[octokit] ${msg}`),
      },
    });
  }
  return _octokit;
}

/**
 * Entry point called by the webhook controller.
 *
 * @param {Object} payload  — raw GitHub webhook payload
 * @param {Object} meta     — { event, delivery }
 * @returns {Object}        — structured PR summary
 */
async function handle(payload, meta) {
  const action = payload.action;

  if (!HANDLED_ACTIONS.has(action)) {
    logger.info(`pull_request action "${action}" skipped`, meta);
    return { skipped: true, action };
  }

  // ── 1. Extract metadata from the payload ────────────────────────────────
  const pr   = extractPRMetadata(payload);
  const repo = extractRepoMetadata(payload);

  // ── 2. Fetch changed files via Octokit ──────────────────────────────────
  const changedFiles = await fetchChangedFiles(repo.owner, repo.name, pr.number);

  // ── 3. Build the full summary ────────────────────────────────────────────
  const summary = {
    event:    'pull_request',
    action,
    delivery: meta.delivery,
    repo,
    pr,
    changedFiles,
    processedAt: new Date().toISOString(),
  };

  // ── 4. Log a human-readable summary ─────────────────────────────────────
  logger.info(formatPRSummary(summary));
  logger.info('PR details', summary);

  return summary;
}

/**
 * Extracts PR-level fields from the webhook payload.
 */
function extractPRMetadata(payload) {
  const { pull_request: pr } = payload;
  return {
    number:    pr.number,
    title:     pr.title,
    state:     pr.state,
    url:       pr.html_url,
    isDraft:   pr.draft,
    merged:    pr.merged || false,
    author: {
      login:    pr.user.login,
      type:     pr.user.type,
      url:      pr.user.html_url,
    },
    base: {
      branch: pr.base.ref,
      sha:    pr.base.sha,
    },
    head: {
      branch: pr.head.ref,
      sha:    pr.head.sha,
    },
    stats: {
      commits:   pr.commits,
      additions: pr.additions,
      deletions: pr.deletions,
      changed:   pr.changed_files,
    },
    createdAt: pr.created_at,
    updatedAt: pr.updated_at,
  };
}

/**
 * Extracts repository fields from the webhook payload.
 */
function extractRepoMetadata(payload) {
  const { repository: r } = payload;
  return {
    id:         r.id,
    name:       r.name,
    fullName:   r.full_name,
    owner:      r.owner.login,
    private:    r.private,
    url:        r.html_url,
    defaultBranch: r.default_branch,
  };
}

/**
 * Uses Octokit to list all files changed in a PR.
 * Handles pagination automatically.
 *
 * @param {string} owner
 * @param {string} repo
 * @param {number} pullNumber
 * @returns {Array<{ filename, status, additions, deletions, changes }>}
 */
async function fetchChangedFiles(owner, repo, pullNumber) {
  if (!env.githubToken) {
    logger.warn('GITHUB_TOKEN not set — skipping changed-file fetch (rate limit applies)');
    return [];
  }

  try {
    const octokit = getOctokit();

    // paginate() automatically follows Link headers to collect all pages
    const files = await octokit.paginate(
      octokit.rest.pulls.listFiles,
      { owner, repo, pull_number: pullNumber, per_page: 100 }
    );

    return files.map((f) => ({
      filename:  f.filename,
      status:    f.status,           // added | modified | removed | renamed
      additions: f.additions,
      deletions: f.deletions,
      changes:   f.changes,
      patch:     f.patch ? '[patch available]' : undefined,
    }));
  } catch (err) {
    logger.error('Failed to fetch changed files via Octokit', {
      error: err.message,
      owner, repo, pullNumber,
    });
    return [];
  }
}

module.exports = { handle };
