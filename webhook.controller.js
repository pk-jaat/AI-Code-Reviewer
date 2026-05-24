'use strict';

/**
 * controllers/webhook.controller.js
 * Receives verified webhook payloads and dispatches to event handlers.
 */

const pullRequestService = require('../services/pullRequest.service');
const logger             = require('../utils/logger');

/**
 * Map of GitHub event names to handler functions.
 * Add new events here as the project grows.
 */
const EVENT_HANDLERS = {
  pull_request: pullRequestService.handle,
  ping:         handlePing,
};

/**
 * Main dispatch handler.
 * Called after signature verification middleware succeeds.
 */
async function handle(req, res, next) {
  const event    = req.githubEvent;
  const delivery = req.githubDelivery;
  const payload  = req.body;

  logger.info(`Webhook received`, { event, delivery });

  const handler = EVENT_HANDLERS[event];

  if (!handler) {
    logger.info(`No handler registered for event: ${event}`, { delivery });
    return res.status(200).json({ message: `Event "${event}" received but not processed` });
  }

  try {
    const result = await handler(payload, { event, delivery });
    return res.status(200).json({ message: 'Webhook processed', result });
  } catch (err) {
    next(err);
  }
}

/**
 * Handles the GitHub "ping" event sent when a webhook is first created.
 */
function handlePing(payload) {
  logger.info('GitHub ping received — webhook is configured correctly', {
    zen:    payload.zen,
    hookId: payload.hook_id,
  });
  return { status: 'pong', zen: payload.zen };
}

module.exports = { handle };
