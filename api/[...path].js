const crypto = require('node:crypto');

function send(res, status, body, origin = '') {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', origin || '');
  res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.end(payload);
}

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function getStore() {
  if (!globalThis.__hokStagingLeads) globalThis.__hokStagingLeads = [];
  return globalThis.__hokStagingLeads;
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 32_000) reject(new Error('payload_too_large'));
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch { reject(new Error('invalid_json')); }
    });
    req.on('error', reject);
  });
}

module.exports = async function handler(req, res) {
  const origin = process.env.HOK_ALLOWED_ORIGIN || '';
  if (req.method === 'OPTIONS') return send(res, 204, {}, origin);
  const path = new URL(req.url, 'https://house-of-keysha-staging.local').pathname;

  if (req.method === 'GET' && path === '/api/health') {
    return send(res, 200, { ok: true, service: 'house-of-keysha-vercel-staging-api', mode: 'staging', version: 1 }, origin);
  }

  if (req.method === 'POST' && path === '/api/leads') {
    try {
      const body = await parseBody(req);
      const enquiryType = clean(body.enquiryType, 120);
      const message = clean(body.message, 1200);
      if (!enquiryType || !message) return send(res, 400, { ok: false, error: 'enquiry_type_and_message_required' }, origin);
      const now = new Date().toISOString();
      const lead = {
        id: `lead_${crypto.randomUUID()}`,
        enquiryType,
        message,
        source: clean(body.source, 80) || 'canonical_site',
        status: 'NEW',
        createdAt: now,
        audit: [{ event: 'LEAD_CREATED', at: now, actor: 'vercel_staging_web' }],
      };
      getStore().push(lead);
      return send(res, 201, { ok: true, lead: { id: lead.id, status: lead.status, createdAt: lead.createdAt } }, origin);
    } catch (error) {
      return send(res, error.message === 'payload_too_large' ? 413 : 400, { ok: false, error: error.message }, origin);
    }
  }

  if (req.method === 'GET' && path === '/api/admin/leads') {
    const expected = process.env.HOK_STAGING_ADMIN_TOKEN;
    if (!expected) return send(res, 503, { ok: false, error: 'staging_admin_token_not_configured' }, origin);
    if (req.headers.authorization !== `Bearer ${expected}`) return send(res, 401, { ok: false, error: 'unauthorized' }, origin);
    return send(res, 200, { ok: true, mode: 'staging', leads: getStore() }, origin);
  }

  return send(res, 404, { ok: false, error: 'not_found' }, origin);
};
