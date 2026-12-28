const { Cashfree } = require('cashfree-pg');

const environment = (process.env.CASHFREE_ENVIRONMENT || 'SANDBOX').toUpperCase()
  .includes('PROD') ? Cashfree.PRODUCTION : Cashfree.SANDBOX;

let client = null;

function getCashfree() {
  if (!process.env.CASHFREE_APP_ID || !process.env.CASHFREE_SECRET_KEY) {
    throw new Error('Cashfree credentials are not configured');
  }
  if (!client) client = new Cashfree(environment, process.env.CASHFREE_APP_ID, process.env.CASHFREE_SECRET_KEY);
  return client;
}

async function createOrder(order) {
  return getCashfree().PGCreateOrder(order);
}

async function fetchOrder(orderId) {
  return getCashfree().PGFetchOrder(orderId);
}

async function fetchPayments(orderId) {
  return getCashfree().PGFetchPayments ? getCashfree().PGFetchPayments(orderId) : getCashfree().PGOrderFetchPayments(orderId);
}

function verifyWebhookSignature(signature, timestamp, rawBody) {
  if (!signature || !timestamp || !rawBody) throw new Error('Missing webhook signature');
  return getCashfree().PGVerifyWebhookSignature(signature, rawBody, timestamp);
}

module.exports = { createOrder, fetchOrder, fetchPayments, verifyWebhookSignature };
