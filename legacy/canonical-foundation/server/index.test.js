const test = require('node:test');
const assert = require('node:assert/strict');
const { createLead, start, leads } = require('./index');

function request(base, path, options = {}) {
  return fetch(`${base}${path}`, options).then(async (res) => ({ status: res.status, body: await res.json() }));
}

test('createLead validates required fields', () => {
  assert.equal(createLead({}).error, 'enquiry_type_and_message_required');
  const lead = createLead({ enquiryType: 'Editorial', message: 'A lawful project brief' });
  assert.equal(lead.status, 'NEW');
  assert.equal(lead.source, 'canonical_site');
});

test('staging API exposes health and protected lead listing', async (t) => {
  const server = await start(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const health = await request(base, '/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.mode, 'staging');

  const created = await request(base, '/api/leads', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enquiryType: 'Press', message: 'Please send collaboration details', source: 'test' }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.ok, true);
  assert.ok(leads.some((lead) => lead.id === created.body.lead.id));

  const denied = await request(base, '/api/admin/leads');
  assert.equal(denied.status, 401);
  const allowed = await request(base, '/api/admin/leads', { headers: { authorization: 'Bearer staging-only-change-me' } });
  assert.equal(allowed.status, 200);
  assert.ok(allowed.body.leads.length >= 1);
});
