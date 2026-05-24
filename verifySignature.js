'use strict';

/**
 * utils/verifySignature.js
 * Verifies GitHub webhook HMAC-SHA256 signatures.
 *
 * GitHub signs every payload with your webhook secret using HMAC-SHA256 and
 * sends the digest in the X-Hub-Signature-256 header as:
 *   sha256=<hex-digest>
 *
 * We compute the same HMAC on the raw request body and compare using
 * crypto.timingSafeEqual() to prevent timing-based side-channel attacks.
 */

const crypto = require('crypto');
const env    = require('../config/env');

/**
 * @param {Buffer} rawBody   — raw request body buffer (req.rawBody)
 * @param {string} signature — value of X-Hub-Signature-256 header
 * @returns {boolean}
 */
function verifySignature(rawBody, signature) {
  if (!signature) return false;

  // Signature header format: "sha256=<hex>"
  if (!signature.startsWith('sha256=')) return false;

  const digest = Buffer.from(
    'sha256=' + crypto
      .createHmac('sha256', env.githubWebhookSecret)
      .update(rawBody)
      .digest('hex'),
    'utf8'
  );

  const checksum = Buffer.from(signature, 'utf8');

  // Lengths must match before timingSafeEqual (it throws otherwise)
  if (digest.length !== checksum.length) return false;

  return crypto.timingSafeEqual(digest, checksum);
}

module.exports = { verifySignature };
