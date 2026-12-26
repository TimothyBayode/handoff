import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createModel, parseDraftResponse, providerEndpoint } from '../server/model.js';

async function provider(t, handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}/v1`;
}

test('provider endpoints require plain URLs and complete credentials', () => {
  assert.equal(providerEndpoint('https://api.example/v1/'), 'https://api.example/v1');
  for (const url of ['file:///tmp/model', 'https://user:secret@api.example/v1', 'https://api.example/v1?key=x', 'https://api.example/v1#x']) {
    assert.throws(() => providerEndpoint(url), { code: 'BAD_AI_URL' });
  }
  assert.throws(() => createModel({ url: 'http://127.0.0.1:1234/v1' }), { code: 'AI_CONFIG_INCOMPLETE' });
  assert.throws(() => createModel({ url: 'http://127.0.0.1:1234/v1', apiKey: 'key', name: 'model' }), { code: 'BAD_AI_KEY' });
  assert.deepEqual(createModel().health ? { configured: false } : {}, { configured: false });
});

test('unconfigured provider health is explicit and makes no request', async () => {
  assert.deepEqual(await createModel().health(), { configured: false, available: false, name: null });
});

test('provider model sends the server key and validates structured drafts', async t => {
  const requests = [];
  const url = await provider(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ method: req.method, url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
    res.setHeader('Content-Type', 'application/json');
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'fixture-model' }] }));
    if (req.headers.authorization !== 'Bearer fixture-ai-key') {
      res.statusCode = 401;
      return res.end('{}');
    }
    const payload = JSON.parse(body);
    const name = payload.response_format.json_schema.name;
    if (name === 'follow_up_drafts') {
      const schema = payload.response_format.json_schema.schema.properties.drafts;
      const drafts = Array.from({ length: schema.minItems }, (_, index) => ({
        row: index + 1, text: 'Would you mind sharing an update?',
      }));
      return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ drafts }) } }] }));
    }
    return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ok: true }) } }] }));
  });
  const model = createModel({ url, apiKey: 'fixture-ai-key', name: 'fixture-model' });
  assert.deepEqual(await model.health(), { configured: true, available: true, name: 'fixture-model' });
  const invoices = [{ id: 'INV-1', overdueDays: 3 }, { id: 'INV-2', overdueDays: 1 }];
  const drafts = await model.draft(invoices);
  assert.deepEqual(drafts, [
    { invoiceId: 'INV-1', question: 'Would you mind sharing an update?' },
    { invoiceId: 'INV-2', question: 'Would you mind sharing an update?' },
  ]);
  const completion = requests.find(request => request.url.endsWith('/chat/completions'));
  assert.equal(completion.auth, 'Bearer fixture-ai-key');
  assert.equal(completion.body.model, 'fixture-model');
  assert.equal(completion.body.response_format.type, 'json_schema');
  assert.doesNotMatch(JSON.stringify(completion.body), /INV-1|INV-2/);
  const completed = await model.complete({
    name: 'fixture', system: 'Return JSON.', rows: [{ row: 1 }], schema: { type: 'object' },
    parse: value => value,
  });
  assert.deepEqual(completed, { ok: true });
});

test('provider errors and oversized responses do not leak into drafts', async t => {
  const url = await provider(t, (req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.endsWith('/models')) { res.statusCode = 503; return res.end('{}'); }
      res.end('x'.repeat(70_000));
    });
  });
  const model = createModel({ url, apiKey: 'fixture-ai-key', name: 'fixture-model' });
  assert.deepEqual(await model.health(), { configured: true, available: false, name: 'fixture-model' });
  await assert.rejects(model.draft([{ id: 'A', overdueDays: 1 }]), { code: 'MODEL_OUTPUT_INVALID' });
});

test('draft output must link one question to each row in order', () => {
  const invoices = [{ id: 'A' }, { id: 'B' }];
  const text = 'Would you mind sharing an update?';
  const output = rows => JSON.stringify({ drafts: rows.map(row => ({ row, text })) });
  for (const raw of ['not JSON', output([]), output([1]), output([1, 1]), output([2, 1]), output([1, 3])]) {
    assert.throws(() => parseDraftResponse(raw, invoices), { code: 'MODEL_OUTPUT_INVALID' });
  }
  assert.deepEqual(parseDraftResponse(output([1, 2]), invoices), invoices.map(({ id }) => ({ invoiceId: id, question: text })));
});

test('model output cannot replace invoice facts with figures or statements', () => {
  for (const text of ['Invoice: Sample Studio, $12.50', 'Could you send 90 Pi?', 'Could you send ? fifty?',
    'This was already paid. Could you confirm?', 'Could you confirm?\nSend it now.', 'Short?', 'x'.repeat(120) + '?']) {
    assert.throws(() => parseDraftResponse(JSON.stringify({ drafts: [{ row: 1, text }] }), [{ id: 'A' }]), { code: 'MODEL_OUTPUT_INVALID' });
  }
});
