import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createMemoryWorkspace } from '../server/store.js';
import { MemoryAgent } from '../server/agent.js';
import { createHindsightClient } from '../server/hindsight.js';
import { createSeed } from './fixtures/sample-data.js';

test('installed Hindsight SDK sends real HTTP retain, recall, and reflect requests', async () => {
  const received = [];
  const mock = express();
  mock.use(express.json());
  mock.use((req, res) => {
    received.push({
      method: req.method,
      path: req.path,
      body: req.body,
      auth: req.headers.authorization,
    });
    if (req.path.endsWith('/recall'))
      return res.json({
        results: [{ id: 'recall-1', text: 'Priya prefers concise agendas.', type: 'world' }],
      });
    if (req.path.endsWith('/reflect'))
      return res.json({
        text: 'Open with the revised pricing proposal.',
        structured_output: {
          summary: 'Open with the revised pricing proposal.',
          talkingPoints: ['Pricing'],
          questions: [],
          watchouts: [],
          approach: 'Concise',
        },
      });
    res.json({
      success: true,
      bank_id: 'contract-priya',
      items_count: req.body?.items?.length || 0,
    });
  });
  const server = mock.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const store = createMemoryWorkspace(createSeed());
  try {
    const client = createHindsightClient({
      baseUrl: `http://127.0.0.1:${server.address().port}`,
      apiKey: 'test-key-not-a-real-secret',
    });
    const agent = new MemoryAgent(store, { client, prefix: 'contract' });
    const b = await agent.prepare((await store.read()).meetings[0]);
    assert.equal(b.provider, 'hindsight');
    assert.match(b.summary, /revised pricing/);
    const retain = received.find((r) => r.body?.items);
    assert.ok(retain.body.items.every((i) => i.document_id));
    assert.equal(retain.body.async, false);
    assert.ok(received.every((r) => r.path.includes('contract-priya')));
    assert.ok(received.every((r) => r.auth === 'Bearer test-key-not-a-real-secret'));
    assert.ok(received.some((r) => r.path.endsWith('/memories/recall')));
    assert.ok(
      received.some((r) => r.path.endsWith('/reflect') && r.body.context.includes('authoritative')),
    );
    assert.ok(received.find((r) => r.path.endsWith('/reflect')).body.response_schema);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('a rejected API key produces an actionable error without leaking the key', async () => {
  const mock = express();
  mock.use((_req, res) => res.status(401).json({ detail: 'nope' }));
  const server = mock.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const client = createHindsightClient({
      baseUrl: `http://127.0.0.1:${server.address().port}`,
      apiKey: 'secret-value',
    });
    await assert.rejects(
      client.check(),
      (e) => /rejected the API key/.test(e.message) && !e.message.includes('secret-value'),
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
