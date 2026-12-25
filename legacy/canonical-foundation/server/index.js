const http = require('node:http');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 8787);
const ADMIN_TOKEN = process.env.HOK_STAGING_ADMIN_TOKEN || 'staging-only-change-me';
const leads = [];

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': process.env.HOK_ALLOWED_ORIGIN || 'http://localhost:8787',
    'Access-Control-Allow-Headers': 'content-type, authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  });
  res.end(payload);
}

function readBody(req) {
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

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function createLead(body) {
  const enquiryType = clean(body.enquiryType, 120);
  const message = clean(body.message, 1200);
  if (!enquiryType || !message) return { error: 'enquiry_type_and_message_required' };
  return {
    id: `lead_${crypto.randomUUID()}`,
    enquiryType,
    message,
    source: clean(body.source, 80) || 'canonical_site',
    status: 'NEW',
    createdAt: new Date().toISOString(),
    audit: [{ event: 'LEAD_CREATED', at: new Date().toISOString(), actor: 'staging_web' }],
  };
}

function requestHandler(req, res) {
  if (req.method === 'OPTIONS') return json(res, 204, {});
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    return json(res, 200, { ok: true, service: 'house-of-keysha-staging-api', mode: 'staging', version: 1 });
  }

  if (req.method === 'POST' && url.pathname === '/api/leads') {
    return readBody(req).then((body) => {
      const lead = createLead(body);
      if (lead.error) return json(res, 400, { ok: false, error: lead.error });
      leads.push(lead);
      return json(res, 201, { ok: true, lead: { id: lead.id, status: lead.status, createdAt: lead.createdAt } });
    }).catch((error) => json(res, error.message === 'payload_too_large' ? 413 : 400, { ok: false, error: error.message }));
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/leads') {
    if (req.headers.authorization !== `Bearer ${ADMIN_TOKEN}`) return json(res, 401, { ok: false, error: 'unauthorized' });
    return json(res, 200, { ok: true, mode: 'staging', leads });
  }

  return json(res, 404, { ok: false, error: 'not_found' });
}

function start(port = PORT) {
  const server = http.createServer(requestHandler);
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

if (require.main === module) {
  start().then(() => console.log(`House of Keysha staging API listening on http://localhost:${PORT}`));
}

module.exports = { createLead, requestHandler, start, leads };
