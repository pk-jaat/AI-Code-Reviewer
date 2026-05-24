'use strict';

/**
 * middleware/verifyWebhook.js
 * Express middleware that validates the GitHub webhook signature.
 * Rejects any request that cannot be verified as coming from GitHub.
 */

const { verifySignature } = require('../utils/verifySignature');
const logger              = require('../utils/logger');

function verifyWebhook(req, res, next) {
  const signature = req.headers['x-hub-signature-256'];
  const event     = req.headers['x-github-event'];
  const delivery  = req.headers['x-github-delivery'];

  // Attach GitHub metadata to request for downstream use
  req.githubEvent    = event;
  req.githubDelivery = delivery;

  if (!signature) {
    logger.warn('Webhook rejected: missing X-Hub-Signature-256 header', { delivery });
    return res.status(401).json({ error: 'Missing signature header' });
  }

  if (!req.rawBody) {
    logger.error('Raw body not available — ensure express.json verify option is set');
    return res.status(500).json({ error: 'Internal signature verification error' });
  }

  const isValid = verifySignature(req.rawBody, signature);

  if (!isValid) {
    logger.warn('Webhook rejected: invalid signature', { delivery, event });
    return res.status(403).json({ error: 'Invalid webhook signature' });
  }

  logger.debug('Webhook signature verified', { delivery, event });
  next();
}

module.exports = verifyWebhook;
