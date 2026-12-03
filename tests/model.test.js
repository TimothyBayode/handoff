import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createModel, localEndpoint, parseDraftResponse } from '../server/model.js';
import { createService } from '../server/service.js';
import { openStore } from '../server/store.js';
import { sampleCsv } from '../shared/invoices.js';

// These are wire-protocol fixtures, not simulated proof of local model inference.
async function provider(t, handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}/v1`;
}
function workspace(t, model) {
  const store = openStore();
  t.after(() => store.close());
  const service = createService(store,model);
  const input = service.importCsv({name:'Invoice.csv',content:sampleCsv()});
  const grant = service.grant({inputIds:[input.id],tools:['read_invoices','draft_reminders']});
  return { store, service, grant };
}
test('cloud URLs, credentials, and alternate protocols are refused', () => {
  for (const url of ['https://api.example/v1','http://example.org/v1','http://user:secret@localhost/v1','file:///tmp/model','http://localhost/v1?key=x']) {
    assert.throws(() => localEndpoint(url));
  }
  assert.equal(localEndpoint('http://127.0.0.1:12434/engines/v1/'),'http://127.0.0.1:12434/engines/v1');
});
test('partial configuration is refused', () => {
  assert.throws(() => createModel({name:'local'}));
  assert.throws(() => createModel({url:'http://localhost/v1'}));
});
test('unconfigured model health is explicit and makes no request', async () => {
  assert.deepEqual(await createModel().health(), {configured:false,available:false,name:null});
});
test('oversized HTTP model responses are refused without saving drafts', async t => {
  const url = await provider(t, (req,res) => {
    req.resume();
    req.on('end', () => { res.setHeader('Content-Type','application/json'); res.end('x'.repeat(70_000)); });
  });
  const { service, grant } = workspace(t,createModel({url,name:'fixture-model'}));
  await assert.rejects(service.run({grantId:grant.id,mode:'local-model'}), error => error.code === 'MODEL_OUTPUT_INVALID');
  assert.equal(service.snapshot().drafts.length,0);
});
test('draft output must link one question to each row in order', () => {
  const invoices = [{id:'A'},{id:'B'}];
  const text = 'Would you mind sharing an update?';
  const output = rows => JSON.stringify({drafts:rows.map(row=>({row,text}))});
  for (const raw of ['not JSON',output([]),output([1]),output([1,1]),output([2,1]),output([1,3])]) {
    assert.throws(() => parseDraftResponse(raw,invoices), {code:'MODEL_OUTPUT_INVALID'});
  }
  assert.deepEqual(parseDraftResponse(output([1,2]),invoices),invoices.map(({id})=>({invoiceId:id,question:text})));
});
test('model output cannot replace the invoice facts with a figure or statement', () => {
  for (const text of ['Invoice: Sample Studio, $12.50', 'Could you send 90 Pi?', 'Could you send € fifty?',
    'This was already paid. Could you confirm?', 'Could you confirm?\nSend it now.', 'Short?', 'x'.repeat(120)+'?']) {
    assert.throws(() => parseDraftResponse(JSON.stringify({drafts:[{row:1,text}]}),[{id:'A'}]), {code:'MODEL_OUTPUT_INVALID'});
  }
});
test('real HTTP adapter uses only row ages and inserts invoice facts in Handoff', async t => {
  let captured;
  const url = await provider(t, async (req,res) => {
    res.setHeader('Content-Type','application/json');
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({data:[{id:'fixture-model'}]}));
    let body = '';
    for await (const chunk of req) body += chunk;
    captured = JSON.parse(body);
    const invoices = JSON.parse(captured.messages[1].content);
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({drafts:invoices.map(({row}) => ({row,text:'Would you mind sharing an update?'}))})}}]}));
  });
  const model = createModel({url,name:'fixture-model'});
  assert.equal((await model.health()).available,true);
  const { service, grant } = workspace(t,model);
  await service.run({grantId:grant.id,mode:'local-model'});
  const {drafts,runs}=service.snapshot();
  assert.equal(drafts.length,2);
  assert.deepEqual(JSON.parse(captured.messages[1].content),runs[0].report.due.map((invoice,index)=>({row:index+1,overdue_days:invoice.overdueDays})));
  assert.match(drafts.find(draft=>draft.invoice_id==='INV-101').body,/invoice INV-101 for 12\.5 Pi, due .*\. Would you mind sharing an update\? Thank you\./);
  assert.equal(captured.tools,undefined);
  assert.equal(captured.response_format.type,'json_schema');
  const schema=captured.response_format.json_schema.schema.properties.drafts;
  assert.deepEqual([schema.minItems,schema.maxItems],[2,2]);
  assert.deepEqual(schema.prefixItems.map(item=>item.properties.row.const),[1,2]);
  assert.doesNotMatch(JSON.stringify(captured),/INV-10[1-4]|12\.5 Pi|Studio North/);
});
test('revocation during inference discards output and wins over concurrent runs', async t => {
  let signalReady;
  const ready = new Promise(resolve => { signalReady = resolve; });
  const url = await provider(t, (req,res) => {
    req.resume();
    req.on('end', () => { signalReady(); res.on('close', () => res.destroy()); });
  });
  const { service, grant } = workspace(t,createModel({url,name:'fixture-model'}));
  const first = service.run({grantId:grant.id,mode:'local-model'});
  const rejected = assert.rejects(first,error => error.code === 'GRANT_REVOKED');
  await ready;
  await assert.rejects(service.run({grantId:grant.id}),error => error.code === 'RUN_BUSY');
  service.revoke(grant.id);
  await rejected;
  assert.equal(service.snapshot().drafts.length,0);
  assert.equal(service.snapshot().runs[0].state,'blocked');
});
